"""Production contract for articulated characters. No external kit required."""
from collections import Counter
import json
import math

GROUPS = ("head", "hair", "upper_body", "lower_body", "accessories")
EMOTIONS = ("happy", "angry", "sad", "relaxed", "surprised")
VOWELS = ("aa", "ih", "ou", "ee", "oh")
CLOSURES = ("blink", "blink_L", "blink_R", "blink_smile", "blink_smile_L", "blink_smile_R")
KEYS = CLOSURES + VOWELS + tuple(f"{part}_{mood}" for part in ("eye", "mouth", "brow")
                                  for mood in EMOTIONS)
V3_REFERENCES = ("proportions", "t_pose", "finger_separation", "neutral_face",
              "attachment_and_layers", "asymmetry")
V3_MESH = ("proportions", "rest_pose", "finger_topology", "eyelids_and_lashes",
        "lip_loops", "neck_and_layers", "joint_loops")
V3_RIG = ("smart_uv", "texture_references", "hand_rest", "hand_weights", "arm_twist",
       "face_fit", "smiling_lids", "lip_transfer", "weighted_gaze", "expression_mix",
       "hair_contacts", "skirt_contacts", "body_motion", "pose_and_contact")
V3_FINAL = ("combined_playback", "expression_roundtrip", "motion_roundtrip", "visual_compare")


REFERENCES = V3_REFERENCES + ("base_and_layers",)
MESH = V3_MESH + ("uncovered_surface",)
RIG = V3_RIG + ("body_invariance", "facial_motion")
FINAL = V3_FINAL + ("outfit_restore",)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def checks(names):
    return {name: {"verified": False, "result": "", "evidence": ""} for name in names}


def template():
    return {"mesh": checks(MESH), "rig": checks(RIG), "final": checks(FINAL),
            "components": [], "textures": {name: [] for name in GROUPS},
            "motion": {}, "expressions": dict.fromkeys(KEYS, ""),
            "hand_test": {"file": "", "report": ""}}


def observations(directory, record, names, recorded_file):
    hashes = {}
    for name in names:
        item = record.get(name, {})
        require(item.get("verified") is True and isinstance(item.get("result"), str)
                and item["result"].strip(), f"{name} の観察結果が未確認です")
        hashes[name] = recorded_file(directory, item["evidence"])
    return hashes


def validate_groups(data):
    ids, groups = data["components"], data["textures"]
    require(isinstance(ids, list) and ids and all(isinstance(k, str) and k.strip() for k in ids)
            and len(ids) == len(set(ids)), "分離した全部品のIDを重複なく登録してください")
    require(set(groups) == set(GROUPS) and all(isinstance(v, list) for v in groups.values()),
            "テクスチャの5分類が必要です")
    require(Counter(x for row in groups.values() for x in row) == Counter(ids),
            "部品を一度ずつテクスチャ分類に割り当ててください")
    require(set(data["motion"]) == set(ids), "全部品の可動・固定を記録してください")
    for k, item in data["motion"].items():
        require(item.get("mode") in ("fixed", "spring", "skinned", "rigid")
                and isinstance(item.get("reason"), str) and item["reason"].strip(),
                f"{k} の動かし方または固定理由が未記入です")


def validate_keys(mapping):
    require(set(mapping) == set(KEYS)
            and all(isinstance(s, str) and s.strip() for s in mapping.values())
            and len({s.strip() for s in mapping.values()}) == len(KEYS),
            "目11・口10・眉5の独立した26キーを実際の制御名に対応させてください")


def mix(mood=None, strength=1., *, closure=None, blink=0., vowel=None, voice=0.,
        gaze=(0., 0.), overrides=None):
    """Resolve automatic input under an authored face, per region. Return canonical keys."""
    require(mood is None or mood in EMOTIONS, "未知の感情")
    require(closure is None or closure in CLOSURES, "未知の閉眼")
    require(vowel is None or vowel in VOWELS, "未知の口形")
    overrides = overrides or {}
    require(set(overrides) <= {"eye", "mouth", "brow"}, "未知の部位")
    fields = {part: overrides.get(part, mood) for part in ("eye", "mouth", "brow")}
    require(all(v is None or v in EMOTIONS for v in fields.values()), "未知の部位表情")
    require(all(0 <= v <= 1 for v in (strength, blink, voice))
            and len(gaze) == 2 and all(-1 <= v <= 1 for v in gaze), "表情の強度が範囲外です")
    result = dict.fromkeys(KEYS, 0.)
    for part, expression in fields.items():
        if expression:
            result[f"{part}_{expression}"] = strength
    if closure and blink:
        if fields["eye"]:
            result[f"eye_{fields['eye']}"] = 0.
        result[closure] = blink
    elif not (fields["eye"] and strength):
        result["blink"] = blink
    if vowel and not (fields["mouth"] and strength):
        result[vowel] = voice
    return result, (0., 0.) if (closure and blink or fields["eye"] and strength) else gaze


def validate_hand(root, spec, recorded_file, expressions):
    source = recorded_file(root / "work", spec["file"])
    report = recorded_file(root / "evidence", spec["report"])
    data = json.loads((root / "evidence" / spec["report"]).read_text(encoding="utf-8"))
    require(data["sha256"] == source, "手の検査対象が変わりました")
    require(data["version"] == 1 and data["clips"], "手の変形検査が必要です")
    require(data.get("hz", 0) >= 12, "変形試験は毎秒12回以上必要です")
    shapes = data.get("morphs", {})
    for name in expressions.values():
        require(shapes.get(name), f"試験GLBの変形に {name} がありません")
    require(len({shapes[k] for k in expressions.values()}) == len(KEYS),
            "同一変形の別名を独立した表情として使えません")
    for side in ("L", "R"):
        hand = data["hands"][side]
        require(hand["weighted"] == 15 and hand["edges"] > 0 and hand["moving"] == 15,
                f"{side} 手の15関節を曲げる試験が必要です")
        for name, clip in data["clips"].items():
            peak = clip[side]["ratio"]
            require(clip["samples"] >= 3 and isinstance(peak, (int, float))
                    and math.isfinite(peak) and 0 < peak <= 2,
                    f"{name} {side} 手の局所伸長を再確認してください ({peak})")
    return {"hand_model": source, "hand_report": report}
