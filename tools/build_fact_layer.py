#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成第二层第一步事实层样例。

这一层只把第一层证据整理成可核对事实，不生成玩家版技能说明。
所有事实必须能回链到 source_evidence_id。
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_VERSION_DIR = ROOT / "data" / "current"
DEFAULT_SAMPLE_TOWERS = ["h097:hero_tower", "h073:hero_tower", "h06L:hero_tower", "h04O:hero_tower"]
DEFAULT_SCOPE = "第二层第一步样例事实层；仅用于结构验收，不是最终玩家说明"
ALL_HERO_SCOPE = "第二层全部英雄塔事实层；仅用于原始证据统计，不是最终玩家说明"
SCOPE = DEFAULT_SCOPE
CURRENT_SCOPE = DEFAULT_SCOPE
DEFAULT_EXCLUDED_HERO_TOWER_IDS = {"h02S"}


FACT_COLUMNS = [
    "fact_id",
    "version",
    "scope",
    "fact_type",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "fact_key",
    "value",
    "value_status",
    "source_evidence_id",
    "evidence_type",
    "source_file",
    "source_line",
    "confidence",
    "needs_manual_review",
    "notes",
]

SOURCE_LINK_COLUMNS = [
    "fact_id",
    "evidence_id",
    "relation",
    "source_file",
    "source_line",
    "notes",
]

UNRESOLVED_COLUMNS = [
    "queue_id",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "issue_type",
    "evidence_id",
    "evidence_type",
    "source_file",
    "source_line",
    "raw_field",
    "raw_value",
    "notes",
]

COVERAGE_COLUMNS = [
    "evidence_id",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "evidence_type",
    "evidence_group",
    "raw_field",
    "coverage_status",
    "target_fact_id",
    "source_file",
    "source_line",
    "notes",
]

SCRIPT_CLASSIFICATION_COLUMNS = [
    "evidence_id",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "classification",
    "source_file",
    "source_line",
    "raw_field",
    "raw_value",
    "notes",
]

MISSING_TEXT_COLUMNS = [
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "binding_fact_id",
    "binding_evidence_id",
    "reason",
    "needs_manual_review",
    "notes",
]

SKILL_RESOLUTION_COLUMNS = [
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "resolution_status",
    "has_game_text",
    "has_script_summary",
    "has_damage_evidence",
    "is_common_binding",
    "source_evidence_id",
    "source_file",
    "source_line",
    "confidence",
    "needs_manual_review",
    "notes",
]

HERO_FACT_SUMMARY_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "skill_binding_count",
    "skill_resolution_count",
    "game_text_skill_count",
    "game_text_row_count",
    "script_summary_skill_count",
    "damage_only_skill_count",
    "common_binding_count",
    "missing_skill_text_count",
    "manual_review_skill_count",
    "has_hero_skill_detail_profile",
    "profile_path",
    "notes",
]

MECHANIC_FIELD_HINTS = {
    "cool": "cooldown",
    "cd": "cooldown",
    "area": "range",
    "aoe": "range",
    "rng": "range",
    "range": "range",
    "dur": "duration",
    "herodur": "duration",
    "chance": "probability",
    "prob": "probability",
}

SKILL_TEXT_GROUPS = {
    "skill_button",
    "skill_detail",
    "skill_learn",
    "skill_upgrade",
    "talent_description",
    "damage_description",
    "cooldown_description",
    "range_description",
    "probability_description",
    "trigger_condition",
    "skill_related_text",
}


def compact(value: Any) -> str:
    if value is None:
        return ""
    return str(value).replace("\ufeff", "").strip()


def bool_text(value: Any) -> str:
    return "true" if str(value).strip().lower() in {"1", "true", "yes", "y"} else "false"


def split_ids(value: Any) -> list[str]:
    text = compact(value)
    if not text:
        return []
    parts: list[str] = []
    for chunk in text.replace("、", ";").replace(",", ";").split(";"):
        item = compact(chunk)
        if item and item not in parts:
            parts.append(item)
    return parts


def read_csv_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def read_csv_rows_with_lines(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    rows: list[dict[str, str]] = []
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for line_number, row in enumerate(reader, start=2):
            copied = dict(row)
            copied["_source_line"] = str(line_number)
            rows.append(copied)
    return rows


def parse_sample_specs(sample_tower_ids: list[str]) -> list[dict[str, str]]:
    specs: list[dict[str, str]] = []
    for item in sample_tower_ids:
        text = compact(item)
        if not text:
            continue
        if ":" in text:
            tower_id, tower_type = text.split(":", 1)
        else:
            tower_id, tower_type = text, ""
        specs.append({"tower_id": compact(tower_id), "tower_type": compact(tower_type)})
    return specs


def sample_display_names(sample_tower_ids: list[str]) -> list[str]:
    return [compact(item) for item in sample_tower_ids if compact(item)]


def sample_spec_for_tower(sample_specs: list[dict[str, str]], tower_id: str) -> dict[str, str] | None:
    for spec in sample_specs:
        if spec.get("tower_id") == tower_id:
            return spec
    return None


def hero_tower_specs_from_table(
    version_dir: Path,
    exclude_tower_ids: set[str] | None = None,
) -> list[str]:
    """从当前版本英雄塔表读取英雄塔清单；h02S 按用户口径排除为成长塔。"""
    excluded = exclude_tower_ids if exclude_tower_ids is not None else DEFAULT_EXCLUDED_HERO_TOWER_IDS
    candidates = [
        version_dir / "hero_towers" / "hero_towers.csv",
        version_dir / "tables" / "hero_towers.csv",
    ]
    rows: list[dict[str, str]] = []
    for path in candidates:
        rows = read_csv_rows(path)
        if rows:
            break
    specs: list[str] = []
    seen: set[str] = set()
    for row in rows:
        tower_id = compact(row.get("tower_id"))
        if not tower_id or tower_id in excluded or tower_id in seen:
            continue
        specs.append(f"{tower_id}:hero_tower")
        seen.add(tower_id)
    return specs


def write_csv(path: Path, rows: list[dict[str, Any]], columns: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in columns})


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8-sig")


def load_version(version_dir: Path) -> str:
    info_path = version_dir / "version_info.json"
    if not info_path.exists():
        return version_dir.name
    try:
        data = json.loads(info_path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError:
        data = json.loads(info_path.read_text(encoding="utf-8"))
    return compact(data.get("version") or data.get("id") or version_dir.name)


def hero_skill_table_rows_for_samples(version_dir: Path, sample_specs: list[dict[str, str]]) -> list[dict[str, str]]:
    path = version_dir / "hero_skill_text" / "英雄塔技能数据检查表.csv"
    version = load_version(version_dir)
    rows: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()
    for table_row in read_csv_rows_with_lines(path):
        tower_id = compact(table_row.get("建筑ID"))
        spec = sample_spec_for_tower(sample_specs, tower_id)
        if not tower_id or not spec:
            continue
        requested_type = compact(spec.get("tower_type"))
        if requested_type and requested_type != "hero_tower":
            continue
        tower_name = compact(table_row.get("英雄塔"))
        tower_type = requested_type or "hero_tower"
        profile_path = compact(table_row.get("档案路径"))
        for raw_field in ["学习按钮ID", "学到技能ID", "按钮内技能ID"]:
            for ability_id in split_ids(table_row.get(raw_field)):
                key = (tower_id, ability_id, raw_field)
                if key in seen:
                    continue
                seen.add(key)
                rows.append(
                    {
                        "evidence_id": f"DER-HERO-{len(rows) + 1:06d}",
                        "version": version,
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "hero_skill_table_derived_binding",
                        "tower_id": tower_id,
                        "tower_name": tower_name,
                        "tower_type": tower_type,
                        "ability_id": ability_id,
                        "ability_name": "",
                        "source_table": "hero_skill_text/英雄塔技能数据检查表.csv",
                        "source_file": "hero_skill_text/英雄塔技能数据检查表.csv",
                        "source_line": compact(table_row.get("_source_line")),
                        "raw_field": raw_field,
                        "raw_value": ability_id,
                        "raw_context": "; ".join(
                            filter(
                                None,
                                [
                                    f"actual_unit_id={compact(table_row.get('实际单位ID'))}",
                                    f"learn_button_id={compact(table_row.get('学习按钮ID'))}",
                                    f"profile_path={profile_path}",
                                ],
                            )
                        ),
                        "is_game_tooltip": "false",
                        "is_script_generated": "true",
                        "confidence": compact(table_row.get("可信度")) or "medium",
                        "needs_manual_review": "true",
                        "notes": "英雄塔技能数据检查表派生绑定；不是原始地图字段，需回查档案和 war3map.j",
                        "has_source_file": "true",
                        "has_source_line": "true",
                        "has_tower_id": "true",
                        "has_ability_id": "true",
                        "is_direct_game_text": "false",
                        "is_formula_source": "false",
                        "is_binding_only": "true",
                        "review_priority": "30",
                        "_sample_tower_type": requested_type,
                    }
                )
    return rows


def tower_identity_lookup(version_dir: Path) -> dict[str, dict[str, str]]:
    lookup: dict[str, dict[str, str]] = {}
    candidates = [
        (version_dir / "hero_towers" / "hero_towers.csv", "hero_tower"),
        (version_dir / "growth_towers" / "growth_towers.csv", "growth_tower"),
        (version_dir / "tables" / "hero_towers.csv", "hero_tower"),
        (version_dir / "tables" / "growth_towers.csv", "growth_tower"),
    ]
    for path, tower_type in candidates:
        for row in read_csv_rows(path):
            tower_id = compact(row.get("tower_id") or row.get("单位ID"))
            tower_name = compact(row.get("tower_name") or row.get("名称"))
            if tower_id and tower_name and tower_id not in lookup:
                lookup[tower_id] = {
                    "tower_name": tower_name,
                    "tower_type": tower_type,
                }
    return lookup


def hero_script_summary_rows_for_samples(version_dir: Path, sample_specs: list[dict[str, str]]) -> list[dict[str, str]]:
    profile_root = version_dir / "hero_skill_text" / "tower_skill_profiles"
    version = load_version(version_dir)
    rows: list[dict[str, str]] = []
    if not profile_root.exists():
        return rows
    for profile_path in profile_root.glob("*/skill_profile.json"):
        try:
            data = json.loads(profile_path.read_text(encoding="utf-8-sig"))
        except (OSError, json.JSONDecodeError):
            continue
        tower_id = compact(data.get("tower_id"))
        spec = sample_spec_for_tower(sample_specs, tower_id)
        if not tower_id or not spec:
            continue
        requested_type = compact(spec.get("tower_type"))
        if requested_type and requested_type != "hero_tower":
            continue
        tower_name = compact(data.get("tower_name"))
        tower_type = requested_type or compact(data.get("classification")) or "hero_tower"
        for panel in data.get("skill_panels") or []:
            ability_id = compact(panel.get("ability_id"))
            summary = compact(panel.get("summary"))
            if not ability_id or not summary:
                continue
            rules = [compact(item) for item in panel.get("actual_rules") or [] if compact(item)]
            source_lines = [compact(item) for item in panel.get("source_lines") or [] if compact(item)]
            value = "；".join([summary, *rules])
            rows.append(
                {
                    "evidence_id": f"DER-SUM-{len(rows) + 1:06d}",
                    "version": version,
                    "evidence_type": "script_summary",
                    "evidence_group": "hero_skill_panel_summary",
                    "tower_id": tower_id,
                    "tower_name": tower_name,
                    "tower_type": tower_type,
                    "ability_id": ability_id,
                    "ability_name": compact(panel.get("name")),
                    "source_table": "hero_skill_text/tower_skill_profiles/*/skill_profile.json",
                    "source_file": "war3map.j" if source_lines else str(profile_path.relative_to(version_dir)).replace("\\", "/"),
                    "source_line": ";".join(source_lines),
                    "raw_field": "summary",
                    "raw_value": value,
                    "raw_context": str(profile_path.relative_to(version_dir)).replace("\\", "/"),
                    "is_game_tooltip": "false",
                    "is_script_generated": "true",
                    "confidence": compact(panel.get("confidence")) or compact(data.get("confidence")) or "medium",
                    "needs_manual_review": bool_text(panel.get("needs_manual_review")),
                    "notes": "英雄塔技能排查档案脚本摘要；不是游戏内中文 tooltip，不能当作游戏内技能描述",
                    "has_source_file": "true",
                    "has_source_line": "true" if source_lines else "false",
                    "has_tower_id": "true",
                    "has_ability_id": "true",
                    "is_direct_game_text": "false",
                    "is_formula_source": "false",
                    "is_binding_only": "false",
                    "review_priority": "35",
                    "_sample_tower_type": requested_type,
                }
            )
    return rows


def evidence_rows_for_towers(version_dir: Path, sample_tower_ids: list[str]) -> list[dict[str, str]]:
    evidence_path = version_dir / "tower_database" / "evidence" / "all_evidence.csv"
    sample_specs = parse_sample_specs(sample_tower_ids)
    evidence_rows = read_csv_rows(evidence_path)
    rows: list[dict[str, str]] = []
    seen_links: set[tuple[str, str]] = set()
    bindings_by_ability: dict[str, list[dict[str, str]]] = defaultdict(list)
    tower_identities = tower_identity_lookup(version_dir)

    for row in evidence_rows:
        evidence_id = compact(row.get("evidence_id"))
        if not evidence_id:
            continue
        tower_ids = split_ids(row.get("tower_id"))
        for spec in sample_specs:
            tower_id = spec["tower_id"]
            requested_type = spec["tower_type"]
            if tower_id not in tower_ids:
                continue
            row_type = compact(row.get("tower_type"))
            type_conflict = requested_type and row_type and requested_type not in split_ids(row_type)
            if type_conflict and row.get("evidence_type") in {"tower_skill_binding", "skill_text"}:
                continue
            copied = dict(row)
            copied["tower_id"] = tower_id
            identity = tower_identities.get(tower_id)
            if identity:
                copied["tower_name"] = identity["tower_name"]
            if requested_type and (not row_type or type_conflict):
                if type_conflict:
                    copied["notes"] = "; ".join(
                        filter(
                            None,
                            [
                                compact(copied.get("notes")),
                                f"样例塔类型按用户口径修正为 {requested_type}，原证据类型为 {row_type}",
                            ],
                        )
                    )
                copied["tower_type"] = requested_type
            elif identity and not compact(copied.get("tower_type")):
                copied["tower_type"] = identity["tower_type"]
            copied["_sample_tower_type"] = requested_type
            rows.append(copied)
            seen_links.add((evidence_id, tower_id))
            if copied.get("evidence_type") == "tower_skill_binding" and compact(copied.get("ability_id")):
                bindings_by_ability[compact(copied.get("ability_id"))].append(
                    {
                        "tower_id": tower_id,
                        "tower_name": compact(copied.get("tower_name")),
                        "tower_type": compact(copied.get("tower_type")),
                        "ability_name": compact(copied.get("ability_name")),
                        "binding_evidence_id": evidence_id,
                        "_sample_tower_type": requested_type,
                    }
                )

    for copied in hero_skill_table_rows_for_samples(version_dir, sample_specs):
        evidence_id = compact(copied.get("evidence_id"))
        tower_id = compact(copied.get("tower_id"))
        ability_id = compact(copied.get("ability_id"))
        if not evidence_id or not tower_id or not ability_id:
            continue
        if (evidence_id, tower_id) in seen_links:
            continue
        rows.append(copied)
        seen_links.add((evidence_id, tower_id))
        bindings_by_ability[ability_id].append(
            {
                "tower_id": tower_id,
                "tower_name": compact(copied.get("tower_name")),
                "tower_type": compact(copied.get("tower_type")),
                "ability_name": compact(copied.get("ability_name")),
                "binding_evidence_id": evidence_id,
                "_sample_tower_type": compact(copied.get("_sample_tower_type")),
            }
        )

    for copied in hero_script_summary_rows_for_samples(version_dir, sample_specs):
        evidence_id = compact(copied.get("evidence_id"))
        tower_id = compact(copied.get("tower_id"))
        if not evidence_id or not tower_id:
            continue
        if (evidence_id, tower_id) in seen_links:
            continue
        rows.append(copied)
        seen_links.add((evidence_id, tower_id))

    for row in evidence_rows:
        evidence_id = compact(row.get("evidence_id"))
        ability_id = compact(row.get("ability_id"))
        if not evidence_id or not ability_id:
            continue
        if row.get("evidence_type") != "skill_text":
            continue
        if split_ids(row.get("tower_id")):
            continue
        for binding in bindings_by_ability.get(ability_id, []):
            tower_id = binding["tower_id"]
            if (evidence_id, tower_id) in seen_links:
                continue
            copied = dict(row)
            copied["tower_id"] = tower_id
            copied["tower_name"] = binding["tower_name"]
            copied["tower_type"] = binding["tower_type"]
            if not compact(copied.get("ability_name")):
                copied["ability_name"] = binding["ability_name"]
            copied["_sample_tower_type"] = binding["_sample_tower_type"]
            copied["notes"] = "; ".join(
                filter(
                    None,
                    [
                        compact(copied.get("notes")),
                        "通过样例塔技能绑定的技能ID关联到塔；原文本证据 tower_id 为空，需人工核对",
                        f"binding_evidence_id={binding['binding_evidence_id']}",
                    ],
                )
            )
            rows.append(copied)
            seen_links.add((evidence_id, tower_id))
    return rows


def enrich_evidence_context(rows: list[dict[str, str]]) -> list[dict[str, str]]:
    tower_lookup: dict[str, dict[str, str]] = defaultdict(dict)
    ability_lookup: dict[tuple[str, str], str] = {}

    for row in rows:
        tower_id = compact(row.get("tower_id"))
        if tower_id:
            if compact(row.get("tower_name")) and not tower_lookup[tower_id].get("tower_name"):
                tower_lookup[tower_id]["tower_name"] = compact(row.get("tower_name"))
            if compact(row.get("tower_type")) and not tower_lookup[tower_id].get("tower_type"):
                tower_lookup[tower_id]["tower_type"] = compact(row.get("tower_type"))
        ability_id = compact(row.get("ability_id"))
        ability_name = compact(row.get("ability_name"))
        if tower_id and ability_id and ability_name:
            ability_lookup[(tower_id, ability_id)] = ability_name

    enriched: list[dict[str, str]] = []
    for row in rows:
        copied = dict(row)
        tower_id = compact(copied.get("tower_id"))
        ability_id = compact(copied.get("ability_id"))
        if tower_id:
            copied["tower_name"] = compact(copied.get("tower_name")) or tower_lookup[tower_id].get("tower_name", "")
            copied["tower_type"] = compact(copied.get("tower_type")) or tower_lookup[tower_id].get("tower_type", "")
        if tower_id and ability_id:
            copied["ability_name"] = compact(copied.get("ability_name")) or ability_lookup.get((tower_id, ability_id), "")
        enriched.append(copied)
    return enriched


def make_fact(
    *,
    fact_id: str,
    version: str,
    fact_type: str,
    fact_key: str,
    value: str,
    value_status: str,
    evidence: dict[str, str],
    notes: str = "",
    needs_manual_review: str | None = None,
) -> dict[str, Any]:
    review = bool_text(evidence.get("needs_manual_review")) if needs_manual_review is None else bool_text(needs_manual_review)
    return {
        "fact_id": fact_id,
        "version": version,
        "scope": CURRENT_SCOPE,
        "fact_type": fact_type,
        "tower_id": compact(evidence.get("tower_id")),
        "tower_name": compact(evidence.get("tower_name")),
        "tower_type": compact(evidence.get("tower_type")),
        "ability_id": compact(evidence.get("ability_id")),
        "ability_name": compact(evidence.get("ability_name")),
        "fact_key": fact_key,
        "value": value,
        "value_status": value_status,
        "source_evidence_id": compact(evidence.get("evidence_id")),
        "evidence_type": compact(evidence.get("evidence_type")),
        "source_file": compact(evidence.get("source_file")),
        "source_line": compact(evidence.get("source_line")),
        "confidence": compact(evidence.get("confidence")) or "medium",
        "needs_manual_review": review,
        "notes": notes,
    }


def source_link_for_fact(fact: dict[str, Any]) -> dict[str, Any]:
    return {
        "fact_id": fact["fact_id"],
        "evidence_id": fact["source_evidence_id"],
        "relation": "primary_source",
        "source_file": fact["source_file"],
        "source_line": fact["source_line"],
        "notes": "第二层事实直接来源于第一层证据",
    }


def mechanic_key(raw_field: str) -> str:
    field = raw_field.lower()
    for prefix, key in MECHANIC_FIELD_HINTS.items():
        if field.startswith(prefix) or prefix in field:
            return key
    return ""


def safe_segment(value: str, fallback: str = "unknown") -> str:
    text = compact(value) or fallback
    for char in '<>:"/\\|?*':
        text = text.replace(char, "_")
    return text[:80] or fallback


def build_tower_facts(version: str, rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    facts: list[dict[str, Any]] = []
    seen_identity: set[str] = set()
    for row in rows:
        tower_id = compact(row.get("tower_id"))
        if tower_id and tower_id not in seen_identity:
            facts.append(
                make_fact(
                    fact_id=f"TWR-{len(facts) + 1:06d}",
                    version=version,
                    fact_type="tower_identity",
                    fact_key="tower_name",
                    value=compact(row.get("tower_name")) or "未找到",
                    value_status="已找到" if compact(row.get("tower_name")) else "未找到",
                    evidence=row,
                    notes="样例塔身份事实；只证明塔ID、塔名、塔类型来源",
                )
            )
            seen_identity.add(tower_id)
        if row.get("evidence_type") == "skill_text" and row.get("evidence_group") == "tower_description":
            facts.append(
                make_fact(
                    fact_id=f"TWR-{len(facts) + 1:06d}",
                    version=version,
                    fact_type="tower_description",
                    fact_key=compact(row.get("raw_field")) or "description",
                    value=compact(row.get("raw_value")),
                    value_status="塔本体说明",
                    evidence=row,
                    notes="塔本体说明，只进塔事实，不进入技能说明事实",
                )
            )
    return facts


def build_skill_facts(version: str, rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    facts: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for row in rows:
        if row.get("evidence_type") != "tower_skill_binding":
            continue
        tower_id = compact(row.get("tower_id"))
        ability_id = compact(row.get("ability_id"))
        key = (tower_id, ability_id, compact(row.get("source_evidence_id")))
        if not tower_id or not ability_id or key in seen:
            continue
        seen.add(key)
        is_common = ability_id in {"A04B", "A04D"}
        notes = "A04B/A04D 先按疑似通用绑定处理，不能直接当作塔专属技能" if is_common else "塔与技能ID绑定事实"
        evidence_notes = compact(row.get("notes"))
        if evidence_notes:
            notes = "; ".join([notes, evidence_notes])
        facts.append(
            make_fact(
                fact_id=f"SKL-{len(facts) + 1:06d}",
                version=version,
                fact_type="skill_binding",
                fact_key="ability_id",
                value=ability_id,
                value_status="疑似通用绑定" if is_common else "已找到",
                evidence=row,
                notes=notes,
                needs_manual_review="true" if is_common else row.get("needs_manual_review"),
            )
        )
    return facts


def build_skill_text_facts(version: str, rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    facts: list[dict[str, Any]] = []
    for row in rows:
        if row.get("evidence_type") != "skill_text":
            continue
        if compact(row.get("evidence_group")) not in SKILL_TEXT_GROUPS:
            continue
        if not compact(row.get("ability_id")):
            continue
        notes = "技能中文文本事实；脚本动态文字仍需人工核对" if bool_text(row.get("is_script_generated")) == "true" else "技能中文文本事实"
        evidence_notes = compact(row.get("notes"))
        if evidence_notes:
            notes = "; ".join([notes, evidence_notes])
        facts.append(
            make_fact(
                fact_id=f"TXT-{len(facts) + 1:06d}",
                version=version,
                fact_type="skill_text",
                fact_key=compact(row.get("evidence_group")) or "skill_text",
                value=compact(row.get("raw_value")),
                value_status="游戏内技能文字" if bool_text(row.get("is_game_tooltip")) == "true" else "疑似技能文字",
                evidence=row,
                notes=notes,
            )
        )
    return facts


def build_script_summary_facts(version: str, rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    facts: list[dict[str, Any]] = []
    for row in rows:
        if row.get("evidence_type") != "script_summary":
            continue
        if not compact(row.get("ability_id")):
            continue
        facts.append(
            make_fact(
                fact_id=f"SUM-{len(facts) + 1:06d}",
                version=version,
                fact_type="script_skill_summary",
                fact_key=compact(row.get("raw_field")) or "summary",
                value=compact(row.get("raw_value")),
                value_status="脚本摘要，不是游戏内文本",
                evidence=row,
                notes="脚本摘要事实；不能当作游戏内中文技能描述",
            )
        )
    return facts


def build_damage_facts(version: str, rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    facts: list[dict[str, Any]] = []
    for row in rows:
        if row.get("evidence_type") != "damage_formula":
            continue
        facts.append(
            make_fact(
                fact_id=f"DMG-{len(facts) + 1:06d}",
                version=version,
                fact_type="damage_formula",
                fact_key="formula_text",
                value=compact(row.get("raw_value")),
                value_status="脚本公式，未翻译",
                evidence=row,
                notes="脚本伤害公式事实，只保存原始公式，不写玩家说明",
                needs_manual_review="true",
            )
        )
    return facts


def build_mechanic_facts(version: str, rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    facts: list[dict[str, Any]] = []
    for row in rows:
        if row.get("evidence_type") != "raw_field":
            continue
        key = mechanic_key(compact(row.get("raw_field")))
        if not key:
            continue
        facts.append(
            make_fact(
                fact_id=f"MEC-{len(facts) + 1:06d}",
                version=version,
                fact_type="mechanic_raw_field",
                fact_key=key,
                value=compact(row.get("raw_value")),
                value_status="原始字段，需核对",
                evidence=row,
                notes=f"从原始字段 {compact(row.get('raw_field'))} 提取的机制候选，不直接等同玩家描述",
                needs_manual_review="true",
            )
        )
    return facts


def build_ability_raw_facts(version: str, rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    facts: list[dict[str, Any]] = []
    for row in rows:
        if row.get("evidence_type") != "raw_field":
            continue
        raw_field = compact(row.get("raw_field"))
        if mechanic_key(raw_field):
            continue
        status = "脚本命中线索，需核对" if raw_field.startswith("命中技能ID") else "原始字段，需核对"
        facts.append(
            make_fact(
                fact_id=f"RAW-{len(facts) + 1:06d}",
                version=version,
                fact_type="ability_raw_field",
                fact_key=raw_field or "raw_field",
                value=compact(row.get("raw_value")),
                value_status=status,
                evidence=row,
                notes=f"技能原始字段 {raw_field}；只保存原始值，不解释成玩家效果",
                needs_manual_review="true",
            )
        )
    return facts


def classify_script_ref(row: dict[str, str]) -> str:
    group = compact(row.get("evidence_group"))
    if "命中直接技能ID" in group:
        return "direct_ability_id_hit"
    if "命中塔ID" in group:
        return "tower_id_hit"
    if "已知隐藏机制" in group:
        return "known_hidden_mechanism"
    if compact(row.get("ability_id")):
        return "ability_related_script_ref"
    return "script_ref"


def build_script_ref_classification(rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    output: list[dict[str, Any]] = []
    for row in rows:
        if row.get("evidence_type") != "script_ref":
            continue
        classification = classify_script_ref(row)
        output.append(
            {
                "evidence_id": compact(row.get("evidence_id")),
                "tower_id": compact(row.get("tower_id")),
                "tower_name": compact(row.get("tower_name")),
                "tower_type": compact(row.get("tower_type")),
                "ability_id": compact(row.get("ability_id")),
                "ability_name": compact(row.get("ability_name")),
                "classification": classification,
                "source_file": compact(row.get("source_file")),
                "source_line": compact(row.get("source_line")),
                "raw_field": compact(row.get("raw_field")),
                "raw_value": compact(row.get("raw_value")),
                "notes": "脚本引用分类，只作为核对线索，不提升为玩家说明",
            }
        )
    return output


def build_unresolved_queue(all_facts: list[dict[str, Any]], rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    queue: list[dict[str, Any]] = []
    for fact in all_facts:
        if fact.get("needs_manual_review") != "true":
            continue
        queue.append(
            {
                "queue_id": f"UNR-{len(queue) + 1:06d}",
                "tower_id": fact.get("tower_id", ""),
                "tower_name": fact.get("tower_name", ""),
                "tower_type": fact.get("tower_type", ""),
                "ability_id": fact.get("ability_id", ""),
                "ability_name": fact.get("ability_name", ""),
                "issue_type": "fact_needs_manual_review",
                "evidence_id": fact.get("source_evidence_id", ""),
                "evidence_type": fact.get("evidence_type", ""),
                "source_file": fact.get("source_file", ""),
                "source_line": fact.get("source_line", ""),
                "raw_field": fact.get("fact_key", ""),
                "raw_value": fact.get("value", ""),
                "notes": fact.get("notes", ""),
            }
        )
    for row in rows:
        if row.get("evidence_type") in {"script_ref"}:
            queue.append(
                {
                    "queue_id": f"UNR-{len(queue) + 1:06d}",
                    "tower_id": row.get("tower_id", ""),
                    "tower_name": row.get("tower_name", ""),
                    "tower_type": row.get("tower_type", ""),
                    "ability_id": row.get("ability_id", ""),
                    "ability_name": row.get("ability_name", ""),
                    "issue_type": "script_ref_not_promoted_to_fact",
                    "evidence_id": row.get("evidence_id", ""),
                    "evidence_type": row.get("evidence_type", ""),
                    "source_file": row.get("source_file", ""),
                    "source_line": row.get("source_line", ""),
                    "raw_field": row.get("raw_field", ""),
                    "raw_value": row.get("raw_value", ""),
                    "notes": "脚本引用只作为核对线索，第一步不提升为技能事实",
                }
            )
    return queue


def build_skill_resolution_rows(
    skill_facts: list[dict[str, Any]],
    skill_text_facts: list[dict[str, Any]],
    script_summary_facts: list[dict[str, Any]],
    damage_facts: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    text_keys = {(compact(fact.get("tower_id")), compact(fact.get("ability_id"))) for fact in skill_text_facts}
    summary_keys = {(compact(fact.get("tower_id")), compact(fact.get("ability_id"))) for fact in script_summary_facts}
    damage_keys = {(compact(fact.get("tower_id")), compact(fact.get("ability_id"))) for fact in damage_facts}
    tower_damage_keys = {compact(fact.get("tower_id")) for fact in damage_facts if compact(fact.get("tower_id"))}
    rows: list[dict[str, Any]] = []
    for fact in skill_facts:
        tower_id = compact(fact.get("tower_id"))
        ability_id = compact(fact.get("ability_id"))
        if not tower_id or not ability_id:
            continue
        key = (tower_id, ability_id)
        is_common = ability_id in {"A04B", "A04D"} or compact(fact.get("value_status")) == "疑似通用绑定"
        has_text = key in text_keys
        has_summary = key in summary_keys
        has_damage = key in damage_keys
        tower_has_damage = tower_id in tower_damage_keys

        if is_common:
            status = "excluded_common_binding"
            notes = "疑似通用绑定，不作为样例塔玩家技能文本缺口"
        elif has_text:
            status = "game_text_found"
            notes = "已找到游戏内中文技能文本或动态 tooltip 文本"
        elif has_summary:
            status = "script_summary_found_no_game_text"
            notes = "未找到游戏内 tooltip，但已找到脚本排查摘要；不能当作游戏内中文技能描述"
        elif has_damage:
            status = "script_damage_found_no_game_text"
            notes = "未找到游戏内 tooltip，但该技能ID已有脚本伤害证据"
        elif tower_has_damage:
            status = "tower_script_damage_found_no_skill_text"
            notes = "未找到该技能ID的游戏内 tooltip，但该塔已有脚本伤害证据；需人工核对技能归属"
        else:
            status = "missing_text_needs_review"
            notes = "未找到可绑定到该塔和技能ID的中文技能描述；不能用塔本体说明替代技能说明"

        rows.append(
            {
                "tower_id": tower_id,
                "tower_name": fact.get("tower_name", ""),
                "tower_type": fact.get("tower_type", ""),
                "ability_id": ability_id,
                "ability_name": fact.get("ability_name", ""),
                "resolution_status": status,
                "has_game_text": bool_text(has_text),
                "has_script_summary": bool_text(has_summary),
                "has_damage_evidence": bool_text(has_damage or tower_has_damage),
                "is_common_binding": bool_text(is_common),
                "source_evidence_id": fact.get("source_evidence_id", ""),
                "source_file": fact.get("source_file", ""),
                "source_line": fact.get("source_line", ""),
                "confidence": fact.get("confidence", ""),
                "needs_manual_review": "true" if status != "game_text_found" else fact.get("needs_manual_review", ""),
                "notes": notes,
            }
        )
    return rows


def build_missing_skill_text_queue(skill_facts: list[dict[str, Any]], skill_resolution: list[dict[str, Any]]) -> list[dict[str, Any]]:
    unresolved_keys = {
        (compact(row.get("tower_id")), compact(row.get("ability_id"))): row
        for row in skill_resolution
        if compact(row.get("resolution_status")) == "missing_text_needs_review"
    }
    rows: list[dict[str, Any]] = []
    for fact in skill_facts:
        key = (compact(fact.get("tower_id")), compact(fact.get("ability_id")))
        if not key[0] or not key[1] or key not in unresolved_keys:
            continue
        resolution = unresolved_keys[key]
        rows.append(
            {
                "tower_id": fact.get("tower_id", ""),
                "tower_name": fact.get("tower_name", ""),
                "tower_type": fact.get("tower_type", ""),
                "ability_id": fact.get("ability_id", ""),
                "ability_name": fact.get("ability_name", ""),
                "binding_fact_id": fact.get("fact_id", ""),
                "binding_evidence_id": fact.get("source_evidence_id", ""),
                "reason": "未找到可绑定到该塔和技能ID的中文技能描述",
                "needs_manual_review": "true",
                "notes": resolution.get("notes", "不能用塔本体说明替代技能说明"),
            }
        )
    return rows


def build_coverage_report(rows: list[dict[str, str]], all_facts: list[dict[str, Any]], unresolved: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    fact_ids_by_evidence: dict[str, list[str]] = defaultdict(list)
    for fact in all_facts:
        evidence_id = compact(fact.get("source_evidence_id"))
        if evidence_id:
            fact_ids_by_evidence[evidence_id].append(compact(fact.get("fact_id")))
    unresolved_ids = {compact(row.get("evidence_id")) for row in unresolved if compact(row.get("evidence_id"))}
    coverage: list[dict[str, Any]] = []
    unaccounted = 0
    for row in rows:
        evidence_id = compact(row.get("evidence_id"))
        target_ids = fact_ids_by_evidence.get(evidence_id, [])
        if target_ids:
            status = "promoted_to_fact"
            notes = "已提升为第二层事实"
        elif evidence_id in unresolved_ids:
            status = "unresolved"
            notes = "已进入未解决/人工核对队列"
        else:
            status = "unaccounted"
            notes = "未进入事实或未解决队列，需要修正"
            unaccounted += 1
        coverage.append(
            {
                "evidence_id": evidence_id,
                "tower_id": compact(row.get("tower_id")),
                "tower_name": compact(row.get("tower_name")),
                "tower_type": compact(row.get("tower_type")),
                "ability_id": compact(row.get("ability_id")),
                "ability_name": compact(row.get("ability_name")),
                "evidence_type": compact(row.get("evidence_type")),
                "evidence_group": compact(row.get("evidence_group")),
                "raw_field": compact(row.get("raw_field")),
                "coverage_status": status,
                "target_fact_id": ";".join(target_ids),
                "source_file": compact(row.get("source_file")),
                "source_line": compact(row.get("source_line")),
                "notes": notes,
            }
        )
    return coverage, unaccounted


def render_gap_report(summary: dict[str, Any], missing_text: list[dict[str, Any]], script_rows: list[dict[str, Any]]) -> str:
    lines = [
        "# 第二层样例事实缺口报告",
        "",
        f"- 样例证据总数: {summary['input_evidence_rows']}",
        f"- 未交代证据: {summary['unaccounted_evidence_rows']}",
        f"- 缺中文技能描述绑定: {len(missing_text)}",
        f"- 脚本引用分类: {len(script_rows)}",
        "",
        "## 缺中文技能描述",
        "",
    ]
    if missing_text:
        lines.extend(["| 塔ID | 塔名 | 类型 | 技能ID | 技能名 | 原因 |", "| --- | --- | --- | --- | --- | --- |"])
        for row in missing_text[:80]:
            lines.append(
                f"| {row['tower_id']} | {row['tower_name']} | {row['tower_type']} | {row['ability_id']} | {row['ability_name']} | {row['reason']} |"
            )
    else:
        lines.append("- 未发现。")
    lines.extend(["", "## 说明", "", "- 这里不把塔本体说明当技能说明。", "- 这里不把脚本引用翻译为玩家效果。"])
    return "\n".join(lines) + "\n"


def render_sample_profile(
    tower_id: str,
    facts_by_table: dict[str, list[dict[str, Any]]],
    missing_text: list[dict[str, Any]],
    skill_resolution: list[dict[str, Any]],
) -> str:
    tower_facts = [row for row in facts_by_table["tower_facts"] if row.get("tower_id") == tower_id]
    tower_name = tower_facts[0].get("tower_name", tower_id) if tower_facts else tower_id
    tower_type = tower_facts[0].get("tower_type", "") if tower_facts else ""
    lines = [
        f"# {tower_id}_{tower_name}",
        "",
        f"- 塔ID: {tower_id}",
        f"- 塔名: {tower_name}",
        f"- 塔类型: {tower_type or '未找到'}",
        "- 说明: 第二层样例事实档案，不是玩家版技能说明。",
        "",
        "## 事实统计",
        "",
    ]
    for table_name, rows in facts_by_table.items():
        count = sum(1 for row in rows if row.get("tower_id") == tower_id)
        lines.append(f"- {table_name}: {count}")
    lines.extend(["", "## 技能绑定", ""])
    skill_rows = [row for row in facts_by_table["skill_facts"] if row.get("tower_id") == tower_id]
    resolution_by_ability = {
        compact(row.get("ability_id")): row
        for row in skill_resolution
        if row.get("tower_id") == tower_id and compact(row.get("ability_id"))
    }
    status_text = {
        "game_text_found": "已找到游戏内中文技能文本",
        "script_summary_found_no_game_text": "未找到游戏内中文技能文本；只有脚本摘要",
        "script_damage_found_no_game_text": "未找到游戏内中文技能文本；只有该技能ID脚本伤害证据",
        "tower_script_damage_found_no_skill_text": "只有脚本伤害证据，未找到游戏内中文技能文本",
        "excluded_common_binding": "疑似通用绑定，已排除为塔专属文本缺口",
        "missing_text_needs_review": "未找到中文技能文本，需人工核对",
    }
    if skill_rows:
        lines.extend(["| 技能ID | 技能名 | 文本判定 | 来源证据 | 需核对 |", "| --- | --- | --- | --- | --- |"])
        for row in skill_rows:
            resolution = resolution_by_ability.get(compact(row.get("ability_id")), {})
            display_status = status_text.get(compact(resolution.get("resolution_status")), row["value_status"])
            lines.append(
                f"| {row['ability_id']} | {row['ability_name']} | {display_status} | {row['source_evidence_id']} | {row['needs_manual_review']} |"
            )
    else:
        lines.append("- 未找到技能绑定事实。")
    lines.extend(["", "## 已找到中文技能文本", ""])
    text_rows = [row for row in facts_by_table["skill_text_facts"] if row.get("tower_id") == tower_id]
    if text_rows:
        for row in text_rows:
            source = compact(row.get("source_file"))
            if compact(row.get("source_line")):
                source = f"{source}:{compact(row.get('source_line'))}"
            value = compact(row.get("value")).replace("\n", " ")
            lines.append(
                f"- {row.get('ability_id', '')} / {row.get('fact_key', '')}"
                f"（{source}，来源证据 {row.get('source_evidence_id', '')}，需核对 {row.get('needs_manual_review', '')}）：{value}"
            )
    else:
        lines.append("- 未找到。")
    lines.extend(["", "## 脚本摘要（不是游戏内文本）", ""])
    summary_rows = [row for row in facts_by_table.get("script_summary_facts", []) if row.get("tower_id") == tower_id]
    if summary_rows:
        for row in summary_rows:
            source = compact(row.get("source_file"))
            if compact(row.get("source_line")):
                source = f"{source}:{compact(row.get('source_line'))}"
            value = compact(row.get("value")).replace("\n", " ")
            lines.append(
                f"- {row.get('ability_id', '')} / {row.get('fact_key', '')}"
                f"（{source}，来源证据 {row.get('source_evidence_id', '')}，需核对 {row.get('needs_manual_review', '')}）：{value}"
            )
    else:
        lines.append("- 未找到。")
    lines.extend(["", "## 技能解析状态", ""])
    resolution_rows = [row for row in skill_resolution if row.get("tower_id") == tower_id]
    if resolution_rows:
        lines.extend(["| 技能ID | 状态 | 游戏文本 | 脚本摘要 | 伤害证据 | 说明 |", "| --- | --- | --- | --- | --- | --- |"])
        for row in resolution_rows:
            lines.append(
                f"| {row['ability_id']} | {row['resolution_status']} | {row['has_game_text']} | {row['has_script_summary']} | {row['has_damage_evidence']} | {row['notes']} |"
            )
    else:
        lines.append("- 未生成解析状态。")
    lines.extend(["", "## 缺中文技能描述", ""])
    missing_rows = [row for row in missing_text if row.get("tower_id") == tower_id]
    if missing_rows:
        for row in missing_rows:
            lines.append(f"- {row['ability_id']} / {row['ability_name']}: {row['reason']}（来源 {row['binding_evidence_id']}）")
    else:
        lines.append("- 没有未解释的中文技能文本缺口；已找到文本、脚本摘要、伤害证据或通用绑定排除原因的技能，详见上方技能解析状态。")
    return "\n".join(lines) + "\n"


def source_hero_skill_profile_exists(profile_dir: Path, tower_id: str) -> bool:
    try:
        version_dir = profile_dir.parents[2]
    except IndexError:
        return False
    source_root = version_dir / "hero_skill_text" / "tower_skill_profiles"
    if not source_root.exists():
        return False
    return any(path.is_file() for path in source_root.glob(f"{tower_id}_*/skill_profile.json"))


def build_hero_tower_fact_summary(
    version: str,
    tower_specs: list[str],
    facts_by_table: dict[str, list[dict[str, Any]]],
    missing_text: list[dict[str, Any]],
    skill_resolution: list[dict[str, Any]],
    profile_dir: Path,
) -> list[dict[str, Any]]:
    summary_rows: list[dict[str, Any]] = []
    tower_ids = [spec["tower_id"] for spec in parse_sample_specs(tower_specs)]
    for tower_id in tower_ids:
        tower_rows = [row for rows in facts_by_table.values() for row in rows if row.get("tower_id") == tower_id]
        resolution_rows = [row for row in skill_resolution if row.get("tower_id") == tower_id]
        skill_rows = [row for row in facts_by_table["skill_facts"] if row.get("tower_id") == tower_id]
        text_rows = [row for row in facts_by_table["skill_text_facts"] if row.get("tower_id") == tower_id]
        missing_rows = [row for row in missing_text if row.get("tower_id") == tower_id]
        tower_name = next((compact(row.get("tower_name")) for row in tower_rows if compact(row.get("tower_name"))), tower_id)
        tower_type = next((compact(row.get("tower_type")) for row in tower_rows if compact(row.get("tower_type"))), "hero_tower")
        status_counts = defaultdict(int)
        manual_review_count = 0
        for row in resolution_rows:
            status_counts[compact(row.get("resolution_status"))] += 1
            if row.get("needs_manual_review") == "true":
                manual_review_count += 1
        has_table_detail_profile = any(
            compact(row.get("source_file")) == "hero_skill_text/英雄塔技能数据检查表.csv"
            or compact(row.get("source_evidence_id")).startswith("DER-HERO-")
            for row in skill_rows
        )
        has_detail_profile = has_table_detail_profile or source_hero_skill_profile_exists(profile_dir, tower_id)
        notes: list[str] = []
        if not has_detail_profile:
            notes.append("未在英雄塔技能数据检查表找到详细学习技能档案")
        if not text_rows:
            notes.append("未找到游戏内中文技能文本")
        if missing_rows:
            notes.append("存在未解释中文技能文本缺口")
        profile_path = profile_dir / f"{safe_segment(tower_id)}_{safe_segment(tower_name)}.md"
        summary_rows.append(
            {
                "version": version,
                "tower_id": tower_id,
                "tower_name": tower_name,
                "tower_type": tower_type,
                "skill_binding_count": len(skill_rows),
                "skill_resolution_count": len(resolution_rows),
                "game_text_skill_count": status_counts["game_text_found"],
                "game_text_row_count": len(text_rows),
                "script_summary_skill_count": status_counts["script_summary_found_no_game_text"],
                "damage_only_skill_count": status_counts["script_damage_found_no_game_text"]
                + status_counts["tower_script_damage_found_no_skill_text"],
                "common_binding_count": status_counts["excluded_common_binding"],
                "missing_skill_text_count": len(missing_rows),
                "manual_review_skill_count": manual_review_count,
                "has_hero_skill_detail_profile": bool_text(has_detail_profile),
                "profile_path": str(profile_path),
                "notes": "；".join(notes) if notes else "已按当前证据分类",
            }
        )
    return summary_rows


def render_hero_tower_fact_summary(summary_rows: list[dict[str, Any]]) -> str:
    total = len(summary_rows)
    with_game_text = sum(1 for row in summary_rows if int(row.get("game_text_skill_count") or 0) > 0)
    without_detail = [row for row in summary_rows if row.get("has_hero_skill_detail_profile") != "true"]
    without_game_text = [row for row in summary_rows if int(row.get("game_text_skill_count") or 0) == 0]
    lines = [
        "# 全部英雄塔事实层统计",
        "",
        f"- 英雄塔数量: {total}",
        f"- 至少找到 1 个游戏内中文技能文本的英雄塔: {with_game_text}",
        f"- 未找到游戏内中文技能文本的英雄塔: {len(without_game_text)}",
        f"- 缺英雄塔技能数据检查表详细档案的英雄塔: {len(without_detail)}",
        "",
        "## 逐塔统计",
        "",
        "| 塔ID | 塔名 | 技能绑定 | 游戏内中文技能ID | 中文文本行 | 脚本摘要技能 | 只有伤害证据技能 | 通用绑定 | 缺口 | 备注 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in summary_rows:
        lines.append(
            "| {tower_id} | {tower_name} | {skill_binding_count} | {game_text_skill_count} | "
            "{game_text_row_count} | {script_summary_skill_count} | {damage_only_skill_count} | "
            "{common_binding_count} | {missing_skill_text_count} | {notes} |".format(**row)
        )
    return "\n".join(lines) + "\n"


def fact_schema(scope: str = DEFAULT_SCOPE) -> dict[str, Any]:
    return {
        "scope": scope,
        "fact_columns": FACT_COLUMNS,
        "source_link_columns": SOURCE_LINK_COLUMNS,
        "unresolved_columns": UNRESOLVED_COLUMNS,
        "skill_resolution_columns": SKILL_RESOLUTION_COLUMNS,
        "rules": [
            "没有 evidence_id 的第一层记录不进入事实层",
            "塔本体说明只进入 tower_facts，不进入 skill_text_facts",
            "A04B/A04D 标为疑似通用绑定，需要人工核对",
            "脚本伤害公式只保存原文，不翻译为玩家说明",
            "脚本摘要只进入 script_summary_facts，不当作游戏内中文技能描述",
            "样例塔证据必须进入事实、未解决队列，或覆盖报告标出未交代",
        ],
    }


def render_audit(summary: dict[str, Any], sample_tower_ids: list[str]) -> str:
    lines = [
        "# 第二层第一步事实层审计",
        "",
        f"- scope: {summary['scope']}",
        f"- version: {summary['version']}",
        f"- 统计塔: {', '.join(sample_tower_ids)}",
        f"- 第一层证据行: {summary['input_evidence_rows']}",
        f"- 事实总数: {summary['total_facts']}",
        f"- 需要人工核对事实: {summary['manual_review_facts']}",
        f"- 未解决队列: {summary['unresolved_rows']}",
        "",
        "## 分表数量",
        "",
        f"- 塔事实: {summary['tower_facts_rows']}",
        f"- 技能绑定事实: {summary['skill_facts_rows']}",
        f"- 技能文本事实: {summary['skill_text_facts_rows']}",
        f"- 脚本摘要事实: {summary['script_summary_facts_rows']}",
        f"- 伤害公式事实: {summary['damage_facts_rows']}",
        f"- 机制候选事实: {summary['mechanic_facts_rows']}",
        f"- 技能原始字段事实: {summary['ability_raw_facts_rows']}",
        f"- 技能解析状态: {summary['skill_resolution_rows']}",
        f"- 缺中文技能描述: {summary['missing_skill_text_rows']}",
        f"- 未交代证据: {summary['unaccounted_evidence_rows']}",
        "",
        "## 重要说明",
        "",
        "- 这是第二层事实层，只整理传入塔清单。",
        "- 这里仍然不是玩家版技能说明。",
        "- 每条事实必须有 source_evidence_id，可回查第一层 all_evidence.csv。",
    ]
    return "\n".join(lines) + "\n"


def generate_fact_layer(
    version_dir: Path = DEFAULT_VERSION_DIR,
    sample_tower_ids: list[str] | None = None,
    output_dir: Path | None = None,
    scope: str = DEFAULT_SCOPE,
    profile_dir_name: str = "sample_profiles",
) -> dict[str, Any]:
    global CURRENT_SCOPE
    sample_tower_ids = sample_tower_ids or DEFAULT_SAMPLE_TOWERS
    previous_scope = CURRENT_SCOPE
    CURRENT_SCOPE = scope
    try:
        version = load_version(version_dir)
        rows = enrich_evidence_context(evidence_rows_for_towers(version_dir, sample_tower_ids))

        outputs = {
            "tower_facts": build_tower_facts(version, rows),
            "skill_facts": build_skill_facts(version, rows),
            "skill_text_facts": build_skill_text_facts(version, rows),
            "script_summary_facts": build_script_summary_facts(version, rows),
            "damage_facts": build_damage_facts(version, rows),
            "mechanic_facts": build_mechanic_facts(version, rows),
            "ability_raw_facts": build_ability_raw_facts(version, rows),
        }
        all_facts = [fact for facts in outputs.values() for fact in facts]
        source_links = [source_link_for_fact(fact) for fact in all_facts if fact.get("source_evidence_id")]
        unresolved = build_unresolved_queue(all_facts, rows)
        script_classification = build_script_ref_classification(rows)
        skill_resolution = build_skill_resolution_rows(
            outputs["skill_facts"],
            outputs["skill_text_facts"],
            outputs["script_summary_facts"],
            outputs["damage_facts"],
        )
        missing_text = build_missing_skill_text_queue(outputs["skill_facts"], skill_resolution)
        coverage, unaccounted = build_coverage_report(rows, all_facts, unresolved)

        output_dir = output_dir or version_dir / "tower_database" / "fact_layer"
        write_json(output_dir / "fact_schema.json", fact_schema(scope))
        for name, facts in outputs.items():
            write_csv(output_dir / f"{name}.csv", facts, FACT_COLUMNS)
            write_json(output_dir / f"{name}.json", facts)
        write_csv(output_dir / "fact_source_links.csv", source_links, SOURCE_LINK_COLUMNS)
        write_json(output_dir / "fact_source_links.json", source_links)
        write_csv(output_dir / "unresolved_fact_queue.csv", unresolved, UNRESOLVED_COLUMNS)
        write_json(output_dir / "unresolved_fact_queue.json", unresolved)
        write_csv(output_dir / "fact_coverage_report.csv", coverage, COVERAGE_COLUMNS)
        write_json(output_dir / "fact_coverage_report.json", coverage)
        write_csv(output_dir / "script_ref_classification.csv", script_classification, SCRIPT_CLASSIFICATION_COLUMNS)
        write_json(output_dir / "script_ref_classification.json", script_classification)
        write_csv(output_dir / "missing_skill_text_queue.csv", missing_text, MISSING_TEXT_COLUMNS)
        write_json(output_dir / "missing_skill_text_queue.json", missing_text)
        write_csv(output_dir / "skill_resolution.csv", skill_resolution, SKILL_RESOLUTION_COLUMNS)
        write_json(output_dir / "skill_resolution.json", skill_resolution)

        summary = {
            "version": version,
            "scope": scope,
            "sample_tower_ids": sample_display_names(sample_tower_ids),
            "input_evidence_rows": len(rows),
            "tower_facts_rows": len(outputs["tower_facts"]),
            "skill_facts_rows": len(outputs["skill_facts"]),
            "skill_text_facts_rows": len(outputs["skill_text_facts"]),
            "script_summary_facts_rows": len(outputs["script_summary_facts"]),
            "damage_facts_rows": len(outputs["damage_facts"]),
            "mechanic_facts_rows": len(outputs["mechanic_facts"]),
            "ability_raw_facts_rows": len(outputs["ability_raw_facts"]),
            "total_facts": len(all_facts),
            "manual_review_facts": sum(1 for fact in all_facts if fact.get("needs_manual_review") == "true"),
            "source_link_rows": len(source_links),
            "unresolved_rows": len(unresolved),
            "script_ref_classification_rows": len(script_classification),
            "skill_resolution_rows": len(skill_resolution),
            "missing_skill_text_rows": len(missing_text),
            "coverage_rows": len(coverage),
            "unaccounted_evidence_rows": unaccounted,
        }
        write_json(output_dir / "fact_manifest.json", summary)
        (output_dir / "fact_audit.md").write_text(render_audit(summary, sample_tower_ids), encoding="utf-8-sig")
        (output_dir / "fact_gap_report.md").write_text(
            render_gap_report(summary, missing_text, script_classification),
            encoding="utf-8-sig",
        )
        profile_dir = output_dir / profile_dir_name
        profile_dir.mkdir(parents=True, exist_ok=True)
        for tower_id in sorted({row.get("tower_id", "") for row in rows if row.get("tower_id")}):
            tower_name = next(
                (row.get("tower_name", "") for row in rows if row.get("tower_id") == tower_id and row.get("tower_name")),
                tower_id,
            )
            (profile_dir / f"{safe_segment(tower_id)}_{safe_segment(tower_name)}.md").write_text(
                render_sample_profile(tower_id, outputs, missing_text, skill_resolution),
                encoding="utf-8-sig",
            )
        hero_summary = build_hero_tower_fact_summary(
            version,
            sample_tower_ids,
            outputs,
            missing_text,
            skill_resolution,
            profile_dir,
        )
        write_csv(output_dir / "hero_tower_fact_summary.csv", hero_summary, HERO_FACT_SUMMARY_COLUMNS)
        write_json(output_dir / "hero_tower_fact_summary.json", hero_summary)
        (output_dir / "hero_tower_fact_summary.md").write_text(
            render_hero_tower_fact_summary(hero_summary),
            encoding="utf-8-sig",
        )
        return summary
    finally:
        CURRENT_SCOPE = previous_scope


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="生成第二层第一步事实层样例。")
    parser.add_argument("--version-dir", default=str(DEFAULT_VERSION_DIR), help="版本目录，默认 data/current")
    parser.add_argument(
        "--sample-towers",
        default=",".join(DEFAULT_SAMPLE_TOWERS),
        help="逗号分隔的样例塔ID，可写 h02S:growth_tower 指定类型",
    )
    parser.add_argument("--all-heroes", action="store_true", help="统计 hero_towers.csv 中全部英雄塔，默认排除 h02S")
    parser.add_argument("--output-dir", default="", help="输出目录；全部英雄默认写到 tower_database/all_hero_fact_layer")
    args = parser.parse_args(argv)

    version_dir = Path(args.version_dir)
    if args.all_heroes:
        sample_towers = hero_tower_specs_from_table(version_dir)
        output_dir = Path(args.output_dir) if args.output_dir else version_dir / "tower_database" / "all_hero_fact_layer"
        scope = ALL_HERO_SCOPE
        profile_dir_name = "profiles"
    else:
        sample_towers = [item.strip() for item in args.sample_towers.split(",") if item.strip()]
        output_dir = Path(args.output_dir) if args.output_dir else None
        scope = DEFAULT_SCOPE
        profile_dir_name = "sample_profiles"
    summary = generate_fact_layer(
        version_dir,
        sample_towers,
        output_dir=output_dir,
        scope=scope,
        profile_dir_name=profile_dir_name,
    )
    print(f"事实总数: {summary['total_facts']}")
    print(f"统计塔: {', '.join(summary['sample_tower_ids'])}")
    print(f"需要人工核对事实: {summary['manual_review_facts']}")
    print(f"未解决队列: {summary['unresolved_rows']}")
    print(f"输出目录: {output_dir or (version_dir / 'tower_database' / 'fact_layer')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
