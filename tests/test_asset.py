import contextlib
import io
import json
from pathlib import Path
import struct
import tempfile
import unittest

from tools import asset


class ReviewTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "v1"
        with contextlib.redirect_stdout(io.StringIO()):
            asset.init(self.root)
            (self.root / "brief.md").write_text("静物の配置試験", encoding="utf-8")
            asset.preflight(self.root, "general", "静物の陶器")
            (self.root / "delivery/pot.obj").write_text("v 0 0 0")
            (self.root / "evidence/test.log").write_text("test fixture")
            asset.snapshot(self.root)
        self.file = self.root / "review.json"
        self.data = json.loads(self.file.read_text())
        for i, item in enumerate(self.data["items"].values()):
            item.update(points=5 if i % 4 == 0 else 4, reason="fixture", evidence="test.log")

    def score(self):
        self.file.write_text(json.dumps(self.data))
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = asset.evaluate(self.root)
        return code, buf.getvalue()

    def test_threshold(self):
        code, output = self.score()
        self.assertEqual(code, 0)
        self.assertIn("85/100", output)
        self.data["items"]["A1"]["points"] = 4
        self.assertEqual(self.score()[0], 1)

    def test_blocker(self):
        self.data["blockers"] = ["必須機能の退行"]
        self.assertEqual(self.score()[0], 1)

    def test_item_and_group_minimum(self):
        for key, item in self.data["items"].items():
            item["points"] = 3 if key.startswith("A") else 5
        self.assertEqual(self.score()[0], 1)
        for item in self.data["items"].values():
            item["points"] = 5
        self.data["items"]["B1"]["points"] = 2
        self.assertEqual(self.score()[0], 1)

    def test_missing_or_external_evidence(self):
        (self.root / "evidence/empty").touch()
        for path in ("", "absent", "empty", "../brief.md", str(self.root / "brief.md")):
            self.data["items"]["C2"]["evidence"] = path
            code, output = self.score()
            self.assertEqual(code, 2)
            self.assertIn("C2", output)
            self.assertNotIn("/100", output)

    def test_ungraded_and_invalid(self):
        item = self.data["items"]["E1"]
        item["points"] = None
        self.assertEqual(self.score()[0], 2)
        for value in (True, -1, 6, 4.5, "5"):
            item["points"] = value
            with self.assertRaises(ValueError):
                self.score()

    def test_changed_files(self):
        for name in ("brief.md", "delivery/pot.obj", "delivery/extra.png"):
            path = self.root / name
            old = path.read_bytes() if path.exists() else None
            path.write_text("changed")
            with self.assertRaises(ValueError):
                self.score()
            if old is not None:
                path.write_bytes(old)

    def test_no_overwrite(self):
        with self.assertRaises(FileExistsError):
            asset.init(self.root)
        with self.assertRaises(FileExistsError):
            asset.snapshot(self.root)

    def test_legacy_score_is_reference_only(self):
        self.data["version"] = 1
        self.data.pop("production")
        (self.root / "plan.json").unlink()
        code, output = self.score()
        self.assertEqual(code, 2)
        self.assertNotIn("採用候補", output)

    def test_missing_production_in_new_review(self):
        self.data.pop("production")
        with self.assertRaisesRegex(ValueError, "制作方式"):
            self.score()

    def test_inspect(self):
        path = self.root / "test.glb"
        path.write_bytes(b"bad")
        with self.assertRaises(ValueError):
            asset.inventory(path)
        doc = {
            "asset": {"version": "2.0"},
            "accessors": [{"count": 6}, {"count": 5}],
            "meshes": [{"primitives": [
                {"indices": 0, "targets": [{}, {}]},
                {"mode": 5, "attributes": {"POSITION": 1}},
                {"mode": 6, "attributes": {"POSITION": 1}},
                {"mode": 1, "indices": 0},
            ]}],
            "skins": [{"joints": [1, 2]}],
        }
        data = json.dumps(doc).encode()
        data += b" " * (-len(data) % 4)
        path.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 20 + len(data),
                                     len(data), b"JSON") + data)
        info = asset.inventory(path)
        self.assertEqual(info["triangles"], 8)
        self.assertEqual(info["max_morph_targets"], 2)
        self.assertEqual(info["joints_per_skin"], [2])
