import contextlib
import io
import json
from pathlib import Path
import struct
import tempfile
import unittest
from uuid import uuid4
import zlib

from tools import asset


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
        directory.mkdir()
        for i, side in enumerate(asset.VIEWS):
            pixel = i + 4 * asset.PARTS.index(part)
            (directory / f"{side}.png").write_bytes(
                b"\x89PNG\r\n\x1a\n"
                + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(bytes([0, pixel]))) + chunk(b"IEND", b""))

    def start(self):
        asset.preflight(self.root, "integrated", "頭部と身体を独立生成")

    def complete(self):
        for part in asset.PARTS:
            self.views(part)
        self.start()
        (self.root / "delivery/model.glb").write_bytes(b"delivery fixture")
        data = json.loads(self.record.read_text())
        for part, item in data["tripo"].items():
            item.update(task_id=str(uuid4()), model_id=str(uuid4()), file=f"{part}.glb")
            (self.root / "work" / item["file"]).write_bytes(part.encode())
        for name, item in data["stages"].items():
            item.update(verified=True, result="test observation", evidence=f"{name}.log")
            (self.root / "evidence" / item["evidence"]).write_text(name)
        self.record.write_text(json.dumps(data))
        return data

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

    def test_codex_and_claude_share_the_same_rules(self):
        root = Path(__file__).resolve().parents[1]
        claude = (root / "CLAUDE.md").read_text(encoding="utf-8")
        self.assertIn("@AGENTS.md", claude.splitlines())
        for rules in (claude, (root / "AGENTS.md").read_text(encoding="utf-8")):
            for term in ("初回から統合方式", "Tripo", "全身一括生成", "docs/workflow.md",
                         "preflight", "snapshot", "score"):
                self.assertIn(term, rules)
