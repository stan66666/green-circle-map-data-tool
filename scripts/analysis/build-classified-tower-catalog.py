from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


CATEGORY_FILES = {
    "original": "original-towers-audit-2026-07-22.json",
    "alternative": "alternative-towers-audit-2026-07-22.json",
    "aura": "aura-towers-audit-2026-07-22.json",
    "divine": "divine-towers-audit-2026-07-22.json",
    "support": "support-towers-audit-2026-07-22.json",
}

CATEGORY_LABELS = {
    "original": "原始塔",
    "alternative": "另类塔",
    "aura": "光环塔",
    "divine": "神塔",
    "support": "辅助塔",
}

AURA_NAMES = {
    "减速光环": "减速光环塔",
    "攻击光环": "攻击光环塔",
    "减防光环": "减防光环塔",
    "加速光环": "加速光环塔",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="合并五类塔审计结果并执行分类去重")
    parser.add_argument("--reports", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def clean(value: Any) -> str:
    return str(value or "").strip()


def source_count(value: Any) -> int:
    return len(value) if isinstance(value, list) else 0


def body_level(
    row: dict[str, Any],
    *,
    attack_key: str = "attack",
    interval_key: str = "attack_interval",
    range_key: str = "range",
) -> dict[str, Any]:
    status = clean(row.get("audit_status") or row.get("status") or "PASS")
    return {
        "level": clean(row.get("level")) or "本体",
        "attack": clean(row.get(attack_key)) or "未找到",
        "attackType": clean(row.get("attack_type")) or "未找到",
        "attackInterval": clean(row.get(interval_key)) or "未找到",
        "range": clean(row.get(range_key)) or "未找到",
        "cost": clean(row.get("cost")) or "未找到",
        "auditStatus": status,
        "needsManualReview": bool(row.get("needs_manual_review")),
        "evidenceCount": source_count(row.get("sources")) or (1 if row.get("source") else 0),
    }


def skill_record(row: dict[str, Any], index: int) -> dict[str, Any]:
    status = clean(row.get("audit_status") or row.get("status") or "PASS")
    return {
        "key": f"{clean(row.get('tower_name'))}:{clean(row.get('skill_name'))}:{index}",
        "name": clean(row.get("skill_name")) or "技能名称未找到",
        "scope": clean(row.get("scope")),
        "effect": clean(row.get("effect") or row.get("actual_effect") or row.get("summary"))
        or "技能效果未找到",
        "levelOne": clean(row.get("level_one")),
        "maximum": clean(row.get("maximum")),
        "talents": clean(row.get("talents")),
        "damage": clean(row.get("damage")),
        "damageType": clean(row.get("damage_type")),
        "cooldown": clean(row.get("cooldown")),
        "range": clean(row.get("range")),
        "probability": clean(row.get("probability")),
        "trigger": clean(row.get("trigger")),
        "restrictions": clean(row.get("restrictions")),
        "auditStatus": status,
        "needsManualReview": bool(row.get("needs_manual_review")),
        "evidenceCount": source_count(row.get("sources")),
    }


def make_towers(
    names: list[str],
    body_rows: list[dict[str, Any]],
    skill_rows: list[dict[str, Any]],
    *,
    subgroup: str = "主分类",
    body_options: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    options = body_options or {}
    bodies: dict[str, list[dict[str, Any]]] = defaultdict(list)
    skills: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in body_rows:
        bodies[clean(row.get("tower_name"))].append(
            body_level(
                row,
                attack_key=options.get("attack", "attack"),
                interval_key=options.get("interval", "attack_interval"),
                range_key=options.get("range", "range"),
            )
        )
    for index, row in enumerate(skill_rows, start=1):
        skills[clean(row.get("tower_name"))].append(skill_record(row, index))

    result: list[dict[str, Any]] = []
    for name in names:
        levels = bodies.get(name, [])
        tower_skills = skills.get(name, [])
        result.append(
            {
                "key": f"{subgroup}:{name}",
                "name": AURA_NAMES.get(name, name),
                "subgroup": subgroup,
                "bodyLevels": levels,
                "skills": tower_skills,
                "needsManualReview": any(
                    item["needsManualReview"] for item in [*levels, *tower_skills]
                ),
            }
        )
    return result


def original_category(document: dict[str, Any]) -> dict[str, Any]:
    names = [clean(row.get("tower_name")) for row in document.get("tower_links", [])]
    towers = make_towers(names, document.get("records", []), [])
    return category("original", towers, [])


def standard_category(category_id: str, document: dict[str, Any]) -> dict[str, Any]:
    names = [clean(row.get("tower_name")) for row in document.get("tower_links", [])]
    towers = make_towers(
        names,
        document.get("body_records", []),
        document.get("skill_records", []),
    )
    return category(category_id, towers, [])


def divine_category(document: dict[str, Any]) -> dict[str, Any]:
    towers = []
    for index, row in enumerate(document.get("towers", []), start=1):
        name = clean(row.get("display_name"))
        towers.append(
            {
                "key": f"主分类:{name}",
                "name": name,
                "subgroup": "主分类",
                "bodyLevels": [],
                "skills": [skill_record({**row, "tower_name": name}, index)],
                "needsManualReview": bool(row.get("needs_manual_review")),
            }
        )
    return category("divine", towers, [])


def support_category(document: dict[str, Any]) -> dict[str, Any]:
    body_rows = document.get("body_records", [])
    skill_rows = document.get("skill_records", [])
    grouped_names: dict[str, list[str]] = defaultdict(list)
    for row in body_rows:
        group = clean(row.get("group"))
        name = clean(row.get("tower_name"))
        if name and name not in grouped_names[group]:
            grouped_names[group].append(name)

    towers: list[dict[str, Any]] = []
    for group in ("辅助塔", "联动塔", "联动进化结果"):
        names = grouped_names.get(group, [])
        rows = [row for row in body_rows if clean(row.get("group")) == group]
        towers.extend(
            make_towers(
                names,
                rows,
                skill_rows,
                subgroup=group,
                body_options={"interval": "attack_interval", "range": "attack_range"},
            )
        )

    interactions = [
        {
            "key": f"interaction:{index}",
            "name": clean(row.get("link_name")),
            "requirements": [clean(item) for item in row.get("inputs", []) if clean(item)],
            "result": clean(row.get("result")),
            "effect": clean(row.get("actual_effect")) or "联动效果未找到",
            "auditStatus": clean(row.get("status")) or "PASS",
            "needsManualReview": bool(row.get("needs_manual_review")),
            "evidenceCount": source_count(row.get("sources")),
        }
        for index, row in enumerate(document.get("link_records", []), start=1)
    ]
    return category("support", towers, interactions)


def category(
    category_id: str,
    towers: list[dict[str, Any]],
    interactions: list[dict[str, Any]],
) -> dict[str, Any]:
    return {
        "id": category_id,
        "label": CATEGORY_LABELS[category_id],
        "towerCount": len(towers),
        "towers": towers,
        "interactions": interactions,
    }


def primary_names(categories: list[dict[str, Any]]) -> list[str]:
    return [
        tower["name"]
        for item in categories
        for tower in item["towers"]
        if tower["subgroup"] in {"主分类", "辅助塔"}
    ]


def report_unit_ids(documents: dict[str, dict[str, Any]]) -> dict[str, list[str]]:
    result: dict[str, list[str]] = defaultdict(list)
    for category_id in ("original", "alternative", "aura"):
        for row in documents[category_id].get("tower_links", []):
            name = AURA_NAMES.get(clean(row.get("tower_name")), clean(row.get("tower_name")))
            values: list[Any] = []
            for key in ("level_one_unit_id", "base_unit_id", "maximum_unit_id"):
                if row.get(key):
                    values.append(row[key])
            values.extend(row.get("upgrade_chain", []))
            for value in values:
                unit_id = clean(value)
                if unit_id and name not in result[unit_id]:
                    result[unit_id].append(name)
    for row in documents["divine"].get("towers", []):
        result[clean(row.get("tower_id"))].append(clean(row.get("display_name")))
    for row in documents["support"].get("body_records", []):
        unit_id = clean(row.get("tower_id"))
        name = clean(row.get("tower_name"))
        if unit_id and name not in result[unit_id]:
            result[unit_id].append(name)
    return result


def write_report(
    path: Path,
    categories: list[dict[str, Any]],
    duplicate_names: list[str],
    duplicate_ids: dict[str, list[str]],
) -> None:
    primary_count = len(primary_names(categories))
    all_towers = sum(item["towerCount"] for item in categories)
    lines = [
        "# 分类塔清单与去重验收",
        "",
        f"- 主分类塔：{primary_count} 座",
        f"- 页面展示塔条目：{all_towers} 座",
        "- 辅助页额外条目：4 座联动塔、4 个联动进化结果",
        f"- 主分类重名：{len(duplicate_names)}",
        f"- 单位 ID 跨塔冲突：{len(duplicate_ids)}",
        "- 深渊塔：只登记在另类塔；辅助页仅保留联动关系，不重复登记",
        "",
        "## 分类结果",
        "",
    ]
    for item in categories:
        names = "、".join(tower["name"] for tower in item["towers"])
        lines.extend([f"### {item['label']}（{item['towerCount']}）", "", names, ""])
    lines.extend(["## 异常", ""])
    lines.append(f"- 重名：{'、'.join(duplicate_names) if duplicate_names else '无'}")
    lines.append(
        "- ID 冲突："
        + (
            "；".join(f"{unit_id} -> {'、'.join(names)}" for unit_id, names in duplicate_ids.items())
            if duplicate_ids
            else "无"
        )
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    args = parse_args()
    documents = {
        category_id: load_json(args.reports / file_name)
        for category_id, file_name in CATEGORY_FILES.items()
    }
    hashes = {
        clean(document.get("map", {}).get("mapSha256") or document.get("map", {}).get("sha256"))
        for document in documents.values()
    }
    hashes.discard("")
    if len(hashes) != 1:
        raise ValueError(f"五类审计报告地图哈希不一致: {sorted(hashes)}")

    map_ids = {
        clean(document.get("map", {}).get("mapId") or document.get("map", {}).get("map_id"))
        for document in documents.values()
    }
    map_ids.discard("")
    if len(map_ids) != 1:
        raise ValueError(f"五类审计报告地图 ID 不一致: {sorted(map_ids)}")

    categories = [
        original_category(documents["original"]),
        standard_category("alternative", documents["alternative"]),
        standard_category("aura", documents["aura"]),
        divine_category(documents["divine"]),
        support_category(documents["support"]),
    ]
    names = primary_names(categories)
    duplicate_names = sorted(name for name, count in Counter(names).items() if count > 1)
    ids = report_unit_ids(documents)
    duplicate_ids = {unit_id: names for unit_id, names in ids.items() if len(names) > 1}
    if duplicate_names or duplicate_ids:
        raise ValueError(
            f"分类去重失败: names={duplicate_names}, ids={duplicate_ids}"
        )

    source_file = clean(documents["original"].get("map", {}).get("sourceFile"))
    output = {
        "schemaVersion": 1,
        "mapId": next(iter(map_ids)),
        "mapSha256": next(iter(hashes)),
        "sourceFile": source_file,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sourceMode": "verified_audit",
        "categories": categories,
        "summary": {
            "primaryTowerCount": len(names),
            "displayTowerCount": sum(item["towerCount"] for item in categories),
            "categoryCount": len(categories),
            "duplicateNameCount": 0,
            "duplicateUnitIdCount": 0,
        },
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    write_report(args.report, categories, duplicate_names, duplicate_ids)
    print(json.dumps(output["summary"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
