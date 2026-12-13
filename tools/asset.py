"""Create and review versioned 3D asset deliveries. Python 3.9+, stdlib only."""

import argparse
import hashlib
import json
from pathlib import Path
import struct
import sys
from uuid import UUID


if __package__:
    from . import humanoid
else:
    import humanoid

VERSION = 4
GROUPS = {
    "A": "原案の再現", "B": "形状と質感", "C": "用途での挙動",
    "D": "編集と再利用", "E": "納品と実行",
}
IDS = [f"{group}{i}" for group in GROUPS for i in range(1, 5)]
PARTS = ("head", "body")
VIEWS = ("front", "left", "right", "back")
STAGES = ("parts", "materials", "expressions", "rig", "physics", "assembly",
          "optimization", "runtime")
BRIEF = """# 制作記録

- ユーザーが指定した方式・ツール・必須工程と、自分の仮定の区別
- 対象・目的・実際の表示距離・納品形式
- 原案・出典・利用条件・外部送信の範囲
- 維持する特徴三つ・左右差・推測した箇所
- 実寸・単位・軸・原点・接合位置
- 必須機能・交換部品・許容できない破綻
- C2 通常／C3 限界／C4 複合／D3 派生の試験条件
- 使用先・端末・容量・描画・読み込みの予算
- 比較対象・画角・照明・動作と時刻
- 入力・ツールの版・生成設定・費用・再出力手順
- 版の変更点・意図・仮定
"""


def require(condition, message):
    if not condition:
        raise ValueError(message)


def init(root):
    root.mkdir(parents=True, exist_ok=False)
    for name in ("source", "work", "delivery", "evidence"):
        (root / name).mkdir()
    (root / "brief.md").write_text(BRIEF, encoding="utf-8")
    print(f"{root} を作成。brief.md を記入し、3D生成前に preflight を実行してください。")


def inventory(path):
    """Read the default mesh definitions, without decompressing or rendering."""
    with path.open("rb") as stream:
        header = stream.read(20)
        require(len(header) == 20, f"{path} のヘッダー不足")
        magic, version, size, length, kind = struct.unpack("<4sIII4s", header)
        require(magic == b"glTF" and version == 2 and size == path.stat().st_size
                and kind == b"JSON" and 0 < length <= size - 20,
                f"{path} は読み取れる GLB 2.0 ではありません")
        doc = json.loads(stream.read(length))
    require(isinstance(doc, dict) and doc.get("asset", {}).get("version") == "2.0",
            "glTF 2.0 の情報がありません")
    meshes = doc.get("meshes", [])
    triangles = targets = 0
    for mesh in meshes:
        for part in mesh["primitives"]:
            targets = max(targets, len(part.get("targets", [])))
            mode = part.get("mode", 4)
            if mode not in (4, 5, 6):
                continue
            idx = part["indices"] if "indices" in part else part["attributes"]["POSITION"]
            count = doc["accessors"][idx]["count"]
            triangles += count // 3 if mode == 4 else max(0, count - 2)
    return {
        "bytes": size, "meshes": len(meshes), "triangles": triangles,
        "materials": len(doc.get("materials", [])),
        "joints_per_skin": [len(s["joints"]) for s in doc.get("skins", [])],
        "max_morph_targets": targets, "animations": len(doc.get("animations", [])),
    }


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def write_new(path, data):
    with path.open("x", encoding="utf-8") as stream:
        json.dump(data, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def recorded_file(directory, relative):
    require(isinstance(relative, str) and relative.strip() and not Path(relative).is_absolute(),
            f"{directory.name}/ 内の相対パスを指定してください")
    path = directory / relative
    require(not directory.is_symlink() and not path.is_symlink()
            and path.resolve().is_relative_to(directory.resolve())
            and path.is_file() and path.stat().st_size > 0, f"証拠または原本が不正です {path}")
    return digest(path)


def check_image_header(path):
    with path.open("rb") as stream:
        header = stream.read(16)
    kind = path.suffix.lower()
    valid = (
        (kind == ".png" and header.startswith(b"\x89PNG\r\n\x1a\n"))
        or (kind in (".jpeg", ".jpg") and header.startswith(b"\xff\xd8\xff"))
        or (kind == ".webp" and header[:4] == b"RIFF" and header[8:12] == b"WEBP")
    )
    require(valid, f"画像の形式と拡張子が一致しません {path}")


def prepare(root):
    require((root / "brief.md").is_file() and not (root / "plan.json").exists(),
            "init 後、preflight 前に実行してください")
    for name in (*PARTS, "full"):
        (root / "source" / name).mkdir(exist_ok=True)
    write_new(root / "references.json", humanoid.checks(humanoid.REFERENCES))


def make_plan(root, workflow, scope, version=VERSION):
    require(workflow in ("integrated", "general") and isinstance(scope, str) and scope.strip(),
            "--workflow と --scope に制作方式と適用理由を明記してください")
    brief = (root / "brief.md").read_text(encoding="utf-8").strip()
    require(brief not in ("", BRIEF.strip()), "brief.md に依頼と工程を記入してください")
    plan = {"workflow": workflow, "scope": scope.strip(), "inputs": {}}
    if workflow == "integrated":
        source = root / "source"
        parts = PARTS if version < 3 else (*PARTS, "full")
        for part in parts:
            for view in (("front", "right", "back") if part == "full" else VIEWS):
                paths = [path for path in (source / part).glob(view + ".*")
                         if path.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")]
                require(len(paths) == 1, f"source/{part}/{view} の画像が1枚必要です")
                relative = paths[0].relative_to(source).as_posix()
                value = recorded_file(source, relative)
                check_image_header(paths[0])
                require(value not in plan["inputs"].values(), f"参照画像が重複しています {relative}")
                plan["inputs"][relative] = value
        if version >= 3:
            references = root / "references.json"
            require(references.is_file(), "prepare で references.json を作り、資料を確認してください")
            plan["references"] = digest(references)
            plan["proof"] = humanoid.observations(root / "evidence",
                json.loads(references.read_text(encoding="utf-8")),
                humanoid.V3_REFERENCES if version == 3 else humanoid.REFERENCES, recorded_file)
            plan["version"] = version
    return plan


def preflight(root, workflow, scope):
    plan = make_plan(root, workflow, scope)
    path = root / "plan.json"
    if path.exists():
        require(json.loads(path.read_text(encoding="utf-8")) == plan,
                "制作方式・適用理由・入力が着手時と異なります。新しい版で確認してください")
    else:
        require(not (root / "review.json").exists(), "採点済みの版に後付けできません")
        require(not any(p.is_file() and p.name != ".DS_Store"
                        for p in (root / "delivery").rglob("*")),
                "納品物の作成後に preflight を後付けできません。新しい版で開始してください")
        write_new(path, plan)
    if workflow == "integrated" and not (root / "production.json").exists():
        write_new(root / "production.json", {
            **humanoid.template(),
            "tripo": {part: {"task_id": "", "model_id": "", "file": ""} for part in PARTS},
            "stages": {name: {"verified": False, "result": "", "evidence": ""} for name in STAGES},
        })
    print("制作方式", workflow, plan["scope"])
    if workflow == "integrated":
        print("全身三面図と部位8枚を確認。全身を除外し、頭部4枚と身体4枚を別々に送信してください。")


def production_manifest(root, version=VERSION, checkpoint=None):
    path = root / "plan.json"
    require(path.is_file(), "制作前の preflight 記録がありません")
    plan = json.loads(path.read_text(encoding="utf-8"))
    require(plan == make_plan(root, plan["workflow"], plan["scope"], version),
            "着手時から参照画像が変更されています")
    hashes = {"plan": digest(path)}
    record = root / "production.json"
    if plan["workflow"] == "general":
        require(not checkpoint, "check は統合方式専用です")
        require(not record.exists(), "統合方式の実績を general に変更できません")
        return hashes
    require(record.is_file(), "production.json に統合方式の実績を記録してください")
    data = json.loads(record.read_text(encoding="utf-8"))
    hashes["production"] = digest(record)
    tasks, models, files = set(), set(), set()
    for part in PARTS:
        item = data["tripo"][part]
        for field, seen in (("task_id", tasks), ("model_id", models)):
            value = item[field]
            require(isinstance(value, str) and value.strip(), f"Tripo {part} の {field} が未記入です")
            try:
                value = UUID(value.strip())
            except ValueError as exc:
                raise ValueError(f"Tripo {part} の {field} は UUID が必要です") from exc
            require(value.int and value not in (models if seen is tasks else tasks),
                    f"Tripo {part} の {field} を生成結果と照合してください")
            require(value not in seen, f"頭部と身体の {field} が同じです")
            seen.add(value)
        value = recorded_file(root / "work", item["file"])
        require(value not in files, "頭部と身体の生成原本が同じです")
        files.add(value)
        hashes[part] = value
    if version >= 3:
        # Bind observations to their inputs. Later edits to other stages are expected.
        proof = {"plan": hashes["plan"], "tripo": data["tripo"],
                 "originals": {k: hashes[k] for k in PARTS}}
        phases = (humanoid.V3_MESH, humanoid.V3_RIG) if version == 3 else (humanoid.MESH, humanoid.RIG)
        for phase, names in zip(("mesh", "rig"), phases):
            proof[phase] = data[phase]
            proof[phase + "_files"] = humanoid.observations(
                root / "evidence", data[phase], names, recorded_file)
            if phase == "rig":
                humanoid.validate_groups(data)
                humanoid.validate_keys(data["expressions"])
                proof.update(humanoid.validate_hand(root, data["hand_test"], recorded_file, data["expressions"]))
                for field in ("components", "textures", "motion", "expressions", "hand_test"):
                    proof[field] = data[field]
            stamp = root / (phase + ".check.json")
            if checkpoint == phase:
                require(not (root / "review.json").exists(), "採点記録のある版は変更できません")
                if not stamp.exists():
                    require(not any(p.is_file() and p.name != ".DS_Store"
                                    for p in (root / "delivery").rglob("*")),
                            "納品後に検査を後付けできません")
                    write_new(stamp, proof)
            require(stamp.is_file() and not stamp.is_symlink() and
                    json.loads(stamp.read_text(encoding="utf-8")) == proof,
                    f"{phase} の事前検査が未実施、または検査後に内容が変わりました")
            hashes[phase + "_check"] = digest(stamp)
            if checkpoint == phase:
                print(phase, "の検査記録を確認しました")
                return hashes
        hashes.update(humanoid.observations(root / "evidence", data["final"],
                                            humanoid.V3_FINAL if version == 3 else humanoid.FINAL, recorded_file))
    for stage in STAGES:
        item = data["stages"][stage]
        require(item.get("verified") is True, f"必須工程 {stage} が未確認です")
        require(isinstance(item["result"], str) and item["result"].strip(),
                f"必須工程 {stage} の結果が未記入です")
        hashes[stage] = recorded_file(root / "evidence", item["evidence"])
    return hashes


def manifest(root):
    directory = root / "delivery"
    require(directory.is_dir() and not directory.is_symlink(), "delivery/ が必要です")
    files = {}
    for path in sorted(directory.rglob("*")):
        require(not path.is_symlink(), f"リンクは納品対象外です {path}")
        if path.is_file() and path.name != ".DS_Store":
            files[path.relative_to(directory).as_posix()] = digest(path)
    require(files and any((directory / f).stat().st_size for f in files),
            "delivery/ に納品ファイルが必要です")
    return files


def snapshot(root):
    brief = root / "brief.md"
    production = production_manifest(root)
    files = manifest(root)
    report = {
        "version": VERSION, "files": files, "brief_sha256": digest(brief),
        "production": production,
        "blockers": [], "next": "",
        "items": {key: {"points": None, "reason": "", "evidence": ""} for key in IDS},
    }
    write_new(root / "review.json", report)
    print(f"{root}/review.json を作成。採点理由と証拠を記録してください。")


def has_evidence(root, value):
    if not isinstance(value, str) or not value.strip() or Path(value).is_absolute():
        return False
    directory = root / "evidence"
    path = (directory / value).resolve()
    return (not directory.is_symlink() and path.is_relative_to(directory.resolve())
            and path.is_file() and path.stat().st_size > 0)


def evaluate(root):
    report = json.loads((root / "review.json").read_text(encoding="utf-8"))
    require(report["version"] in (1, 2, 3, VERSION), "採点基準の版が一致しません")
    legacy = report["version"] == 1
    if legacy:
        require(not (root / "plan.json").exists(), "採点記録に制作方式の情報がありません")
        print("旧版の参考記録。制作方式の検査は未実施です。")
    else:
        require("production" in report, "採点記録に制作方式の情報がありません")
        require(report["production"] == production_manifest(root, report["version"]),
                "制作方式・生成原本・工程の証拠が変更されています")
    if report["version"] in (2, 3):
        legacy = json.loads((root / "plan.json").read_text(encoding="utf-8"))["workflow"] == "integrated"
        if legacy:
            print(f"旧基準 v{report['version']} の記録。人型の追加検査は未実施です。")
    require(report["files"] == manifest(root) and
            report["brief_sha256"] == digest(root / "brief.md"),
            "納品物または試験条件が変わりました。新しい版で再評価してください")
    require(set(report["items"]) == set(IDS), "採点項目が一致しません")
    blockers = report["blockers"]
    require(isinstance(blockers, list) and all(isinstance(x, str) and x.strip()
                                             for x in blockers), "blockers は問題のリストです")
    points = {}
    for key in IDS:
        item = report["items"][key]
        value = item["points"]
        if value is None:
            continue
        require(type(value) is int and 0 <= value <= 5, f"{key} は0〜5の整数または null")
        if (isinstance(item["reason"], str) and item["reason"].strip()
                and has_evidence(root, item["evidence"])):
            points[key] = value
    pending = [key for key in IDS if key not in points]
    reasons = list(blockers)
    for group, name in GROUPS.items():
        values = [v for k, v in points.items() if k.startswith(group)]
        print(f"{group} {name}  {sum(values)}/{5 * len(values)}（確認 {len(values)}/4）"
              if values else f"{group} {name}  未確認")
        if len(values) == 4 and sum(values) < 15:
            reasons.append(f"{name} が15点未満")
    reasons.extend(f"{key} が3点未満" for key, value in points.items() if value < 3)
    total = sum(points.values())
    if pending:
        print("未確認", ", ".join(pending))
        if points:
            print(f"確認分のみ {total}/{len(points) * 5}")
    else:
        print(f"総合 {total}/100")
        if total < 85:
            reasons.append("85点未満")
    for reason in reasons:
        print("要対応", reason)
    print("次の改善", report["next"] or "未記入")
    print("判定", "保留" if pending or legacy else "要改善" if reasons else "採用候補")
    return 2 if pending or legacy else 1 if reasons else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["init", "prepare", "check", "preflight", "snapshot", "score", "inspect"])
    parser.add_argument("path", type=Path, help="版のフォルダ。inspect は GLB / VRM ファイル")
    parser.add_argument("--workflow", choices=["integrated", "general"])
    parser.add_argument("--scope", help="依頼の範囲と制作方式の適用理由")
    parser.add_argument("--stage", choices=["mesh", "rig"])
    args = parser.parse_args()
    try:
        if args.action == "inspect":
            print(json.dumps(inventory(args.path), indent=2))
        elif args.action == "init":
            init(args.path)
        elif args.action == "prepare":
            prepare(args.path)
        elif args.action == "check":
            require(args.stage, "--stage mesh または rig が必要です")
            production_manifest(args.path, checkpoint=args.stage)
        elif args.action == "preflight":
            preflight(args.path, args.workflow, args.scope)
        elif args.action == "snapshot":
            snapshot(args.path)
        else:
            return evaluate(args.path)
    except (OSError, ValueError, TypeError, KeyError, IndexError, AttributeError) as exc:
        print(f"入力エラー {exc}", file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
