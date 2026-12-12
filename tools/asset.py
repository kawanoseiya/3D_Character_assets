"""Create and review versioned 3D asset deliveries. Python 3.9+, stdlib only."""

import argparse
import hashlib
import json
from pathlib import Path
import struct
import sys


VERSION = 1
GROUPS = {
    "A": "原案の再現", "B": "形状と質感", "C": "用途での挙動",
    "D": "編集と再利用", "E": "納品と実行",
}
IDS = [f"{group}{i}" for group in GROUPS for i in range(1, 5)]
BRIEF = """# 制作記録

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
    print(f"{root} を作成。brief.md を記入し、納品一式を delivery/ に置いてください。")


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
    require(brief.read_text(encoding="utf-8").strip() not in ("", BRIEF.strip()),
            "brief.md に用途と試験条件を記入してください")
    files = manifest(root)
    report = {
        "version": VERSION, "files": files, "brief_sha256": digest(brief),
        "blockers": [], "next": "",
        "items": {key: {"points": None, "reason": "", "evidence": ""} for key in IDS},
    }
    with (root / "review.json").open("x", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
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
    require(report["version"] == VERSION, "採点基準の版が一致しません")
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
    print("判定", "保留" if pending else "要改善" if reasons else "採用候補")
    return 2 if pending else 1 if reasons else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["init", "snapshot", "score", "inspect"])
    parser.add_argument("path", type=Path, help="版のフォルダ。inspect は GLB / VRM ファイル")
    args = parser.parse_args()
    try:
        if args.action == "inspect":
            print(json.dumps(inventory(args.path), indent=2))
        elif args.action == "init":
            init(args.path)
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
