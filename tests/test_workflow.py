import contextlib
import io
import json
from pathlib import Path
import struct
import tempfile
import unittest
from uuid import uuid4
import zlib

from tools import asset, humanoid


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        capture = contextlib.redirect_stdout(io.StringIO())
        capture.__enter__()
        self.addCleanup(capture.__exit__, None, None, None)
        self.root = Path(directory.name) / "v001"
        asset.init(self.root)
        (self.root / "brief.md").write_text("Tripoで人型を新規制作", encoding="utf-8")
        self.record = self.root / "production.json"

    def views(self, part):
        def chunk(kind, data):
            return (struct.pack(">I", len(data)) + kind + data
                    + struct.pack(">I", zlib.crc32(kind + data)))

        directory = self.root / "source" / part
        directory.mkdir(exist_ok=True)
        views = ("front", "right", "back") if part == "full" else asset.VIEWS
        for i, side in enumerate(views):
            pixel = i + 4 * (*asset.PARTS, "full").index(part)
            (directory / f"{side}.png").write_bytes(
                b"\x89PNG\r\n\x1a\n"
                + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(bytes([0, pixel]))) + chunk(b"IEND", b""))

    def start(self):
        asset.preflight(self.root, "integrated", "頭部と身体を独立生成")

    def observations(self, items):
        for name, item in items.items():
            item.update(verified=True, result="test observation", evidence=f"{name}.log")
            (self.root / "evidence" / item["evidence"]).write_text(name)

    def references(self):
        asset.prepare(self.root)
        for part in (*asset.PARTS, "full"):
            self.views(part)
        path = self.root / "references.json"
        checks = json.loads(path.read_text())
        self.observations(checks)
        path.write_text(json.dumps(checks))

    def complete(self, stop=None):
        self.references()
        self.start()
        data = json.loads(self.record.read_text())
        for part, item in data["tripo"].items():
            item.update(task_id=str(uuid4()), model_id=str(uuid4()), file=f"{part}.glb")
            (self.root / "work" / item["file"]).write_bytes(part.encode())
        for k in ("mesh", "rig", "final", "stages"):
            self.observations(data[k])
        data["components"] = ["face"]
        data["textures"]["head"] = ["face"]
        data["motion"]["face"] = {"mode": "skinned", "reason": "expression"}
        data["expressions"] = {k: k for k in humanoid.KEYS}
        data["hand_test"] = {"file": "trial.glb", "report": "trial.json"}
        trial = self.root / "work/trial.glb"
        trial.write_bytes(b"test motion fixture")
        report = {"version": 1, "sha256": asset.digest(trial), "hz": 12,
                  "morphs": {k: str(i) for i, k in enumerate(humanoid.KEYS)},
                  "hands": {k: {"weighted": 15, "moving": 15, "edges": 20} for k in "LR"},
                  "clips": {"test": {"samples": 3, "L": {"ratio": 1.2}, "R": {"ratio": 1.1}}}}
        (self.root / "evidence/trial.json").write_text(json.dumps(report))
        self.record.write_text(json.dumps(data))
        for phase in ("mesh", "rig"):
            if stop == phase:
                return data
            asset.production_manifest(self.root, checkpoint=phase)
        (self.root / "delivery/model.glb").write_bytes(b"delivery fixture")
        return data

    def test_full_three_views_and_preflight_observations(self):
        self.references()
        f = self.root / "source/full/right.png"
        f.rename(f.with_suffix(".tmp"))
        with self.assertRaisesRegex(ValueError, "full/right"):
            self.start()
        f.with_suffix(".tmp").rename(f)
        (self.root / "evidence/finger_separation.log").unlink()
        with self.assertRaisesRegex(ValueError, "finger_separation"):
            self.start()
        self.assertFalse((self.root / "plan.json").exists())

    def test_body_and_face_proofs_are_required_at_the_right_stage(self):
        self.references()
        path = self.root / "references.json"
        refs = json.loads(path.read_text())
        refs.pop("base_and_layers")
        path.write_text(json.dumps(refs))
        with self.assertRaisesRegex(ValueError, "base_and_layers"):
            self.start()

    def test_surface_motion_and_restore_cannot_be_skipped(self):
        data = self.complete("mesh")
        for phase, names in (("mesh", ("uncovered_surface",)),
                             ("rig", ("body_invariance", "facial_motion")),
                             ("final", ("outfit_restore",))):
            stage = None if phase == "final" else phase
            for name in names:
                data[phase][name]["verified"] = False
                self.record.write_text(json.dumps(data))
                with self.assertRaisesRegex(ValueError, name):
                    asset.production_manifest(self.root, checkpoint=stage)
                data[phase][name]["verified"] = True
            self.record.write_text(json.dumps(data))
            asset.production_manifest(self.root, checkpoint=stage)

    def test_order_and_checkpoints(self):
        self.complete("mesh")
        with self.assertRaisesRegex(ValueError, "mesh"):
            asset.production_manifest(self.root, checkpoint="rig")
        asset.production_manifest(self.root, checkpoint="mesh")
        (self.root / "evidence/lip_loops.log").write_text("changed")
        with self.assertRaisesRegex(ValueError, "mesh"):
            asset.production_manifest(self.root, checkpoint="rig")

    def test_rig_requires_verified_hand_motion_and_distinct_morphs(self):
        self.complete("rig")
        path = self.root / "evidence/trial.json"
        original = path.read_text()
        for problem in ("stretch", "motion", "keys", "copy", "wrong_file"):
            report = json.loads(original)
            if problem == "stretch":
                report["clips"]["test"]["L"]["ratio"] = 6.65
            elif problem == "motion":
                report["hands"]["R"]["moving"] = 14
            elif problem == "keys":
                del report["morphs"]["aa"]
            elif problem == "copy":
                report["morphs"]["blink_smile"] = report["morphs"]["blink"]
            else:
                report["sha256"] = "wrong"
            path.write_text(json.dumps(report))
            with self.subTest(problem=problem), self.assertRaises(ValueError):
                asset.production_manifest(self.root, checkpoint="rig")
        self.assertFalse((self.root / "rig.check.json").exists())

    def test_incomplete_classification_and_motion(self):
        original = self.complete("rig")
        for field in ("textures", "motion", "expressions"):
            data = json.loads(json.dumps(original))
            if field == "textures":
                data["textures"]["hair"].append("face")
            else:
                data[field].popitem()
            self.record.write_text(json.dumps(data))
            with self.subTest(field=field), self.assertRaises(ValueError):
                asset.production_manifest(self.root, checkpoint="rig")

    def test_mix(self):
        self.assertEqual(len(set(humanoid.KEYS)), 26)
        keys, gaze = humanoid.mix("happy", .5, blink=.7, vowel="ee", voice=1, gaze=(.3, .4))
        self.assertEqual((keys["blink"], keys["ee"], gaze), (0, 0, (0, 0)))
        self.assertEqual(keys["mouth_happy"], .5)
        keys, _ = humanoid.mix("happy", closure="blink_smile_R", blink=.8)
        self.assertEqual((keys["eye_happy"], keys["blink_smile_R"]), (0, .8))
        keys, gaze = humanoid.mix(vowel="ou", voice=.4, gaze=(.3, .4))
        self.assertEqual((keys["ou"], gaze), (.4, (.3, .4)))

    def test_old_mesh_alone_cannot_be_submitted(self):
        (self.root / "delivery/model.glb").write_bytes(b"existing mesh")
        with self.assertRaisesRegex(ValueError, "preflight"):
            asset.snapshot(self.root)
        with self.assertRaisesRegex(ValueError, "後付け"):
            asset.preflight(self.root, "general", "事後記録")
        self.assertFalse((self.root / "review.json").exists())

    def test_whole_body_only_and_duplicate_references(self):
        self.views("body")
        with self.assertRaisesRegex(ValueError, "head/front"):
            self.start()
        self.views("head")
        image = self.root / "source/head/front.png"
        image.write_bytes(b"image placeholder")
        with self.assertRaisesRegex(ValueError, "拡張子"):
            self.start()
        image.write_bytes((self.root / "source/body/front.png").read_bytes())
        with self.assertRaisesRegex(ValueError, "重複"):
            self.start()
        self.assertFalse((self.root / "plan.json").exists())

    def test_locked_method_and_inputs(self):
        self.complete()
        self.start()
        with self.assertRaises(ValueError):
            asset.preflight(self.root, "general", "比較だけにする")
        (self.root / "source/head/front.png").write_bytes(b"another image")
        with self.assertRaises(ValueError):
            self.start()
        with self.assertRaises(ValueError):
            asset.snapshot(self.root)

    def test_one_task_or_one_mesh_is_insufficient(self):
        data = self.complete()
        for field in ("task_id", "model_id"):
            changed = json.loads(json.dumps(data))
            changed["tripo"]["head"][field] = changed["tripo"]["body"][field]
            self.record.write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError, field):
                asset.snapshot(self.root)
        self.record.write_text(json.dumps(data))
        (self.root / "work/head.glb").write_bytes(b"body")
        with self.assertRaisesRegex(ValueError, "生成原本"):
            asset.snapshot(self.root)

    def test_placeholder_id(self):
        data = self.complete()
        data["tripo"]["head"]["task_id"] = "TODO"
        self.record.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, "UUID"):
            asset.snapshot(self.root)

    def test_all_stages_require_observations_and_files(self):
        data = self.complete()
        for name in asset.STAGES:
            for field, value in (("verified", False), ("result", " "), ("evidence", "../brief.md"),
                                 ("evidence", "missing.log")):
                with self.subTest(stage=name, field=field):
                    changed = json.loads(json.dumps(data))
                    changed["stages"][name][field] = value
                    self.record.write_text(json.dumps(changed))
                    with self.assertRaises(ValueError):
                        asset.snapshot(self.root)

    def test_proof_bound_to_delivery(self):
        self.complete()
        asset.snapshot(self.root)
        review = self.root / "review.json"
        data = json.loads(review.read_text())
        for item in data["items"].values():
            item.update(points=5, reason="test", evidence="runtime.log")
        review.write_text(json.dumps(data))
        self.assertEqual(asset.evaluate(self.root), 0)
        for file in ("evidence/physics.log", "work/body.glb"):
            path = self.root / file
            original = path.read_bytes()
            path.write_bytes(b"changed")
            with self.assertRaises(ValueError):
                asset.evaluate(self.root)
            path.write_bytes(original)

    def test_legacy_integrated_is_not_a_v3_review(self):
        self.complete()
        plan = self.root / "plan.json"
        plan.write_text(json.dumps(asset.make_plan(self.root, "integrated", "旧版", version=2)))
        with self.assertRaises(ValueError):
            asset.snapshot(self.root)
        review = {"version": 2, "production": asset.production_manifest(self.root, version=2),
                  "files": asset.manifest(self.root), "brief_sha256": asset.digest(self.root / "brief.md"),
                  "items": {k: {"points": 5, "reason": "test", "evidence": "runtime.log"}
                            for k in asset.IDS}, "next": "", "blockers": []}
        (self.root / "review.json").write_text(json.dumps(review))
        self.assertEqual(asset.evaluate(self.root), 2)

    def test_proof_cannot_be_added_after_delivery(self):
        self.complete("rig")
        (self.root / "delivery/model.glb").write_bytes(b"x")
        with self.assertRaisesRegex(ValueError, "後付け"):
            asset.production_manifest(self.root, checkpoint="rig")
        with self.assertRaisesRegex(ValueError, "rig"):
            asset.snapshot(self.root)

    def test_codex_and_claude_share_the_same_rules(self):
        root = Path(__file__).resolve().parents[1]
        claude = (root / "CLAUDE.md").read_text(encoding="utf-8")
        self.assertIn("@AGENTS.md", claude.splitlines())
        for rules in (claude, (root / "AGENTS.md").read_text(encoding="utf-8")):
            for term in ("初回から統合方式", "Tripo", "全身一括生成", "docs/workflow.md",
                         "preflight", "snapshot", "score", "docs/humanoid.md", "check --stage mesh",
                         "check --stage rig", "hand-check.cjs"):
                self.assertIn(term, rules)
