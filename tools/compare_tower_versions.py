#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""对比 baseline/current 的英雄塔和成长塔档案，并生成改动报告。"""

from __future__ import annotations

import csv
import html
import json
import re
import zipfile
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape as xml_escape


COMPARE_TOWER_TYPES = {"hero_tower", "growth_tower"}
REPORT_TOWER_TYPES = {"hero_tower", "growth_tower", "unknown"}
KNOWN_SCRIPT_MECHANISMS = [
    {
        "name": "图腾塔传送效果",
        "tower_id": "h06L",
        "tower_name": "图腾",
        "tower_type": "hero_tower",
        "ability_id": "A03W",
        "ability_name": "AOws",
        "old_or_new_contains": ["$41303357", "A03W"],
        "line_contains": ["SetUnitAbilityLevelSwapped", "$41303357"],
        "field": "script.A03W.level_formula",
    },
    {
        "name": "月之女神精灵守卫伤害公式",
        "tower_id": "h097",
        "tower_name": "月之女神",
        "tower_type": "hero_tower",
        "ability_id": "A0W0",
        "ability_name": "精灵守卫",
        "old_or_new_contains": ["$41305730", "精灵守卫"],
        "line_contains": ["$41305730", "精灵守卫"],
        "field": "script.A0W0.spirit_guard_damage_formula",
    }
]
UNIT_FIELDS = [
    "life",
    "armor",
    "attack",
    "attack_type",
    "attack_interval",
    "attack_range",
    "weapon_type",
    "movement",
    "model",
    "icon",
]
CHANGE_COLUMNS = [
    "塔名",
    "塔ID",
    "塔类型",
    "变化分类",
    "变化字段",
    "旧值",
    "新值",
    "变化类型",
    "可信度",
    "需要人工核对",
    "技能ID",
    "技能名",
]


def compact(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def table_path(root: Path, name: str) -> Path:
    direct = root / name
    nested = root / "tables" / name
    if direct.exists():
        return direct
    return nested


def read_csv_rows(root: Path, name: str) -> list[dict[str, str]]:
    path = table_path(root, name)
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def tower_key(row: dict[str, str]) -> tuple[str, str, str]:
    tower_type = compact(row.get("tower_type"))
    tower_id = compact(row.get("tower_id"))
    tower_name = compact(row.get("tower_name"))
    return (tower_type, tower_id or f"name:{tower_name}", tower_name)


def find_profile_path(root: Path, row: dict[str, str]) -> Path | None:
    raw_path = compact(row.get("profile_path"))
    if raw_path:
        path = Path(raw_path)
        if path.exists():
            return path
    tower_type = compact(row.get("tower_type"))
    tower_id = compact(row.get("tower_id"))
    folder_name = {"hero_tower": "hero_towers", "growth_tower": "growth_towers", "unknown": "unknown_towers"}.get(tower_type, "unknown_towers")
    base = root / "tower_profiles" / folder_name
    if tower_id and base.exists():
        matches = list(base.glob(f"{tower_id}_*"))
        if matches:
            return matches[0]
    tower_name = compact(row.get("tower_name"))
    if tower_name and base.exists():
        matches = list(base.glob(f"*_{tower_name}"))
        if matches:
            return matches[0]
    return None


def load_tower_profiles(root: Path) -> dict[tuple[str, str, str], dict[str, Any]]:
    rows = [row for row in read_csv_rows(root, "tower_profiles_index.csv") if compact(row.get("tower_type")) in COMPARE_TOWER_TYPES]
    profiles: dict[tuple[str, str, str], dict[str, Any]] = {}
    for row in rows:
        profile_path = find_profile_path(root, row)
        payload: dict[str, Any] = {}
        if profile_path:
            payload = read_json(profile_path / "tower_profile.json", {})
        if not payload:
            payload = {
                "tower_id": row.get("tower_id", ""),
                "tower_name": row.get("tower_name", ""),
                "tower_type": row.get("tower_type", ""),
                "classification_confidence": row.get("confidence", ""),
                "needs_manual_review": row.get("needs_manual_review", "") == "true",
                "unit_data": {},
                "skills": [],
            }
        payload["_index_row"] = row
        profiles[tower_key(row)] = payload
    return profiles


def load_bindings(root: Path) -> dict[tuple[str, str, str, str], dict[str, str]]:
    result: dict[tuple[str, str, str, str], dict[str, str]] = {}
    for row in read_csv_rows(root, "tower_skill_bindings.csv"):
        tower_type = compact(row.get("tower_type"))
        if tower_type not in COMPARE_TOWER_TYPES:
            continue
        tower_id = compact(row.get("tower_id"))
        tower_name = compact(row.get("tower_name"))
        ability_id = compact(row.get("ability_id"))
        key = (tower_type, tower_id or f"name:{tower_name}", tower_name, ability_id)
        result[key] = row
    return result


def load_raw_fields(root: Path) -> dict[tuple[str, str, str, str, str, str, str], dict[str, str]]:
    result: dict[tuple[str, str, str, str, str, str, str], dict[str, str]] = {}
    profile_rows = read_csv_rows(root, "tower_profiles_index.csv")
    type_by_tower = {(compact(row.get("tower_id")), compact(row.get("tower_name"))): compact(row.get("tower_type")) for row in profile_rows}
    for row in read_csv_rows(root, "tower_skill_raw.csv"):
        tower_id = compact(row.get("tower_id"))
        tower_name = compact(row.get("tower_name"))
        tower_type = type_by_tower.get((tower_id, tower_name), "")
        if tower_type not in COMPARE_TOWER_TYPES:
            continue
        key = (
            tower_type,
            tower_id or f"name:{tower_name}",
            tower_name,
            compact(row.get("ability_id")),
            compact(row.get("source_file")),
            compact(row.get("level")),
            compact(row.get("raw_field")),
        )
        result[key] = row
    return result


def skill_map(profile: dict[str, Any]) -> dict[str, dict[str, Any]]:
    result: dict[str, dict[str, Any]] = {}
    for skill in profile.get("skills", []) or []:
        ability_id = compact(skill.get("ability_id"))
        if ability_id:
            result[ability_id] = skill
    return result


def truthy(value: Any) -> bool:
    text = compact(value).lower()
    return text in {"1", "true", "yes", "是"}


def add_change(
    changes: list[dict[str, Any]],
    tower: dict[str, Any],
    change_type: str,
    field: str,
    old_value: Any,
    new_value: Any,
    category: str,
    ability_id: str = "",
    ability_name: str = "",
    confidence: str = "",
    needs_manual_review: bool | str | None = None,
) -> None:
    tower_type = compact(tower.get("tower_type"))
    if tower_type not in REPORT_TOWER_TYPES:
        return
    if needs_manual_review is None:
        needs_manual_review = bool(tower.get("needs_manual_review"))
    if isinstance(needs_manual_review, str):
        needs_manual_review = truthy(needs_manual_review)
    changes.append(
        {
            "tower_name": compact(tower.get("tower_name")),
            "tower_id": compact(tower.get("tower_id")),
            "tower_type": tower_type,
            "category": category,
            "change_field": field,
            "old_value": compact(old_value),
            "new_value": compact(new_value),
            "change_type": change_type,
            "confidence": confidence or compact(tower.get("classification_confidence")) or "medium",
            "needs_manual_review": bool(needs_manual_review),
            "ability_id": ability_id,
            "ability_name": ability_name,
        }
    )


def compare_profiles(old_profiles: dict[tuple[str, str, str], dict[str, Any]], new_profiles: dict[tuple[str, str, str], dict[str, Any]]) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    all_keys = sorted(set(old_profiles) | set(new_profiles))
    for key in all_keys:
        old = old_profiles.get(key)
        new = new_profiles.get(key)
        tower = new or old or {}
        if old is None and new is not None:
            add_change(changes, new, "新增", "tower", "", new.get("tower_name", ""), "tower")
            continue
        if new is None and old is not None:
            add_change(changes, old, "删除", "tower", old.get("tower_name", ""), "", "tower")
            continue
        if old is None or new is None:
            continue
        for field in UNIT_FIELDS:
            old_value = (old.get("unit_data") or {}).get(field, "")
            new_value = (new.get("unit_data") or {}).get(field, "")
            if compact(old_value) != compact(new_value):
                add_change(changes, new, "修改", f"unit_data.{field}", old_value, new_value, "tower_base")
        old_skills = skill_map(old)
        new_skills = skill_map(new)
        for ability_id in sorted(set(old_skills) | set(new_skills)):
            old_skill = old_skills.get(ability_id)
            new_skill = new_skills.get(ability_id)
            skill = new_skill or old_skill or {}
            ability_name = compact(skill.get("ability_name"))
            if old_skill is None and new_skill is not None:
                add_change(changes, new, "新增", f"skill.{ability_id}", "", ability_name, "skill", ability_id, ability_name, skill.get("confidence", ""), skill.get("needs_manual_review"))
                continue
            if new_skill is None and old_skill is not None:
                add_change(changes, old, "删除", f"skill.{ability_id}", ability_name, "", "skill", ability_id, ability_name, skill.get("confidence", ""), skill.get("needs_manual_review"))
                continue
            for field in ("ability_name", "tooltip", "description", "cooldown", "mana_cost", "range", "area", "targets"):
                old_value = (old_skill or {}).get(field, "")
                new_value = (new_skill or {}).get(field, "")
                if compact(old_value) != compact(new_value):
                    add_change(changes, new, "修改", f"skill.{ability_id}.{field}", old_value, new_value, "skill", ability_id, compact((new_skill or {}).get("ability_name")), (new_skill or {}).get("confidence", ""), (new_skill or {}).get("needs_manual_review"))
            old_values = (old_skill or {}).get("damage_or_value_fields", {}) or {}
            new_values = (new_skill or {}).get("damage_or_value_fields", {}) or {}
            for field in sorted(set(old_values) | set(new_values)):
                if compact(old_values.get(field, "")) != compact(new_values.get(field, "")):
                    add_change(changes, new, "修改", f"skill_value.{ability_id}.{field}", old_values.get(field, ""), new_values.get(field, ""), "skill_value", ability_id, compact((new_skill or {}).get("ability_name")), (new_skill or {}).get("confidence", ""), (new_skill or {}).get("needs_manual_review"))
    return changes


def compare_bindings(old_bindings: dict[tuple[str, str, str, str], dict[str, str]], new_bindings: dict[tuple[str, str, str, str], dict[str, str]], new_profiles: dict[tuple[str, str, str], dict[str, Any]], old_profiles: dict[tuple[str, str, str], dict[str, Any]]) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    for key in sorted(set(old_bindings) | set(new_bindings)):
        old = old_bindings.get(key)
        new = new_bindings.get(key)
        tower_key = key[:3]
        tower = new_profiles.get(tower_key) or old_profiles.get(tower_key) or {"tower_type": key[0], "tower_id": key[1], "tower_name": key[2]}
        ability_id = key[3]
        if old is None and new is not None:
            add_change(changes, tower, "新增", f"skill_binding.{ability_id}", "", new.get("ability_name", ""), "skill_binding", ability_id, new.get("ability_name", ""), new.get("confidence", ""), new.get("needs_manual_review"))
        elif new is None and old is not None:
            add_change(changes, tower, "删除", f"skill_binding.{ability_id}", old.get("ability_name", ""), "", "skill_binding", ability_id, old.get("ability_name", ""), old.get("confidence", ""), old.get("needs_manual_review"))
    return changes


def compare_raw_fields(old_raw: dict[tuple[str, str, str, str, str, str, str], dict[str, str]], new_raw: dict[tuple[str, str, str, str, str, str, str], dict[str, str]], new_profiles: dict[tuple[str, str, str], dict[str, Any]], old_profiles: dict[tuple[str, str, str], dict[str, Any]]) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    for key in sorted(set(old_raw) | set(new_raw)):
        old = old_raw.get(key)
        new = new_raw.get(key)
        tower_key = key[:3]
        tower = new_profiles.get(tower_key) or old_profiles.get(tower_key) or {"tower_type": key[0], "tower_id": key[1], "tower_name": key[2]}
        ability_id, source_file, level, raw_field = key[3], key[4], key[5], key[6]
        field_name = f"raw.{ability_id}.{raw_field}" + (f"[{level}]" if level else "")
        if old is None and new is not None:
            add_change(changes, tower, "新增", field_name, "", new.get("raw_value", ""), "skill_raw", ability_id, new.get("ability_name", ""), new.get("confidence", ""), True)
        elif new is None and old is not None:
            add_change(changes, tower, "删除", field_name, old.get("raw_value", ""), "", "skill_raw", ability_id, old.get("ability_name", ""), old.get("confidence", ""), True)
        elif old is not None and new is not None and compact(old.get("raw_value")) != compact(new.get("raw_value")):
            add_change(changes, tower, "修改", field_name, old.get("raw_value", ""), new.get("raw_value", ""), "skill_raw", ability_id, new.get("ability_name", ""), new.get("confidence", ""), True)
            changes[-1]["source_file"] = source_file
    return changes


def build_summary(changes: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    summary = {
        "hero_tower": {"新增": 0, "删除": 0, "修改": 0},
        "growth_tower": {"新增": 0, "删除": 0, "修改": 0},
        "unknown_tower": {"新增": 0, "删除": 0, "修改": 0},
    }
    tower_changes: dict[tuple[str, str, str], set[str]] = {}
    for item in changes:
        key = (item["tower_type"], item["tower_id"], item["tower_name"])
        tower_changes.setdefault(key, set()).add(item["change_type"])
    for (tower_type, _tower_id, _tower_name), types in tower_changes.items():
        summary_key = "unknown_tower" if tower_type == "unknown" else tower_type
        if summary_key not in summary:
            continue
        if "新增" in types:
            summary[summary_key]["新增"] += 1
        elif "删除" in types:
            summary[summary_key]["删除"] += 1
        elif "修改" in types:
            summary[summary_key]["修改"] += 1
    return summary


def load_profile_index_rows(root: Path) -> list[dict[str, str]]:
    return read_csv_rows(root, "tower_profiles_index.csv")


def profile_identity(row: dict[str, str]) -> str:
    tower_id = compact(row.get("tower_id"))
    tower_name = compact(row.get("tower_name"))
    return tower_id or f"name:{tower_name}"


def row_to_tower(row: dict[str, str]) -> dict[str, Any]:
    return {
        "tower_id": compact(row.get("tower_id")),
        "tower_name": compact(row.get("tower_name")),
        "tower_type": compact(row.get("tower_type")) or "unknown",
        "classification_confidence": compact(row.get("confidence")) or "low",
        "needs_manual_review": truthy(row.get("needs_manual_review")) or compact(row.get("tower_type")) == "unknown",
    }


def compare_unknown_towers(old_rows: list[dict[str, str]], new_rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    """只比较 unknown 的出现、消失和分类变化，不比较 unknown 的技能细节。"""
    changes: list[dict[str, Any]] = []
    old_by_id = {profile_identity(row): row for row in old_rows}
    new_by_id = {profile_identity(row): row for row in new_rows}
    for identity in sorted(set(old_by_id) | set(new_by_id)):
        old = old_by_id.get(identity)
        new = new_by_id.get(identity)
        old_type = compact((old or {}).get("tower_type"))
        new_type = compact((new or {}).get("tower_type"))
        if old is None and new_type == "unknown":
            add_change(changes, row_to_tower(new or {}), "新增", "unknown_tower", "", compact(new.get("tower_name")), "unknown")
        elif new is None and old_type == "unknown":
            add_change(changes, row_to_tower(old or {}), "删除", "unknown_tower", compact(old.get("tower_name")), "", "unknown")
        elif old_type == "unknown" and new_type in COMPARE_TOWER_TYPES:
            tower = row_to_tower(new or {})
            add_change(changes, tower, "修改", "tower_type", "unknown", new_type, "unknown_transition", needs_manual_review=True)
        elif old_type in COMPARE_TOWER_TYPES and new_type == "unknown":
            tower = row_to_tower(new or old or {})
            add_change(changes, tower, "修改", "tower_type", old_type, "unknown", "unknown_transition", needs_manual_review=True)
    return changes


def read_script_lines(root: Path) -> list[str]:
    script_path = root / "raw" / "war3map.j"
    if not script_path.exists():
        return []
    return script_path.read_text(encoding="utf-8", errors="replace").splitlines()


def line_matches_all(line: str, needles: list[str]) -> bool:
    return all(needle in line for needle in needles)


def find_script_line(lines: list[str], mechanism: dict[str, Any]) -> tuple[int, str] | None:
    for index, line in enumerate(lines, start=1):
        if line_matches_all(line, mechanism["line_contains"]):
            return index, compact(line)
    return None


def profile_for_script_mechanism(
    profiles: dict[tuple[str, str, str], dict[str, Any]],
    mechanism: dict[str, Any],
) -> dict[str, Any]:
    tower_type = mechanism["tower_type"]
    tower_id = mechanism["tower_id"]
    tower_name = mechanism["tower_name"]
    key = (tower_type, tower_id, tower_name)
    if key in profiles:
        return profiles[key]
    for (_type, _id, _name), profile in profiles.items():
        if _type == tower_type and (_id == tower_id or _name == tower_name):
            return profile
    return {
        "tower_id": tower_id,
        "tower_name": tower_name,
        "tower_type": tower_type,
        "classification_confidence": "medium",
        "needs_manual_review": True,
    }


def compare_script_mechanisms(
    baseline_dir: Path,
    current_dir: Path,
    old_profiles: dict[tuple[str, str, str], dict[str, Any]],
    new_profiles: dict[tuple[str, str, str], dict[str, Any]],
) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    old_lines = read_script_lines(baseline_dir)
    new_lines = read_script_lines(current_dir)
    if not old_lines or not new_lines:
        return changes

    for mechanism in KNOWN_SCRIPT_MECHANISMS:
        old_hit = find_script_line(old_lines, mechanism)
        new_hit = find_script_line(new_lines, mechanism)
        if not old_hit or not new_hit or old_hit[1] == new_hit[1]:
            continue
        tower = profile_for_script_mechanism(new_profiles or old_profiles, mechanism)
        add_change(
            changes,
            tower,
            "修改",
            mechanism["field"],
            old_hit[1],
            new_hit[1],
            "script_mechanism",
            mechanism["ability_id"],
            mechanism["ability_name"],
            "medium",
            True,
        )
        changes[-1]["source_file"] = "war3map.j"
        changes[-1]["old_line"] = old_hit[0]
        changes[-1]["new_line"] = new_hit[0]
        changes[-1]["mechanism_name"] = mechanism["name"]
    return changes


def report_payload(baseline: Path, current: Path, changes: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "baseline": str(baseline),
        "current": str(current),
        "summary": build_summary(changes),
        "changes": changes,
    }


def write_json_report(path: Path, payload: dict[str, Any]) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def write_markdown_report(path: Path, payload: dict[str, Any]) -> None:
    lines = ["# 英雄塔 / 成长塔改动报告", ""]
    names = {"hero_tower": "英雄塔", "growth_tower": "成长塔", "unknown_tower": "unknown_towers"}
    lines.append("## 总览")
    for tower_type, title in names.items():
        data = payload["summary"].get(tower_type, {})
        lines.append(f"- {title}: 新增 {data.get('新增', 0)}，删除 {data.get('删除', 0)}，修改 {data.get('修改', 0)}")
    groups = [
        ("hero_tower", "英雄塔改动"),
        ("growth_tower", "成长塔改动"),
        ("unknown", "unknown_towers 变化"),
        ("skill", "技能改动"),
    ]
    for group_type, title in groups:
        lines.extend(["", f"## {title}"])
        for item in payload["changes"]:
            if group_type in COMPARE_TOWER_TYPES and item["tower_type"] != group_type:
                continue
            if group_type == "unknown" and item["tower_type"] != "unknown":
                continue
            if group_type == "skill" and not item.get("ability_id"):
                continue
            lines.append(
                f"- [{item['change_type']}] {item['tower_name']}({item['tower_id']}) "
                f"{item['change_field']}: {item['old_value']} -> {item['new_value']} "
                f"可信度={item['confidence']} 人工核对={item['needs_manual_review']}"
            )
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def write_html_report(path: Path, payload: dict[str, Any]) -> None:
    data = json.dumps(payload, ensure_ascii=False)
    html_text = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>英雄塔 / 成长塔改动报告</title>
  <style>
    body {{ font-family: system-ui, "Microsoft YaHei", sans-serif; margin: 16px; color: #17202a; }}
    button {{ margin: 4px 6px 8px 0; padding: 4px 10px; }}
    table {{ border-collapse: collapse; width: 100%; font-size: 13px; }}
    th, td {{ border: 1px solid #d6dde5; padding: 6px; vertical-align: top; }}
    th {{ background: #f5f7fa; }}
    .新增 {{ color: #147a3d; font-weight: 700; }}
    .删除 {{ color: #69737d; text-decoration: line-through; }}
    .修改 {{ color: #c92323; font-weight: 700; }}
    details {{ margin: 4px 0; }}
    pre {{ white-space: pre-wrap; max-height: 220px; overflow: auto; background: #f7f7f7; padding: 8px; }}
  </style>
</head>
<body>
  <h1>英雄塔 / 成长塔改动报告</h1>
  <section id="summary"></section>
  <section>
    <h2>英雄塔改动</h2>
    <p id="heroSection"></p>
    <h2>成长塔改动</h2>
    <p id="growthSection"></p>
    <h2>unknown_towers 变化</h2>
    <p id="unknownSection"></p>
  </section>
  <div id="filters"></div>
  <table>
    <thead><tr><th>变化</th><th>塔</th><th>类型</th><th>字段</th><th>旧值</th><th>新值</th><th>技能</th><th>核对</th><th>详情</th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
  <script>
    const REPORT = {data};
    let filter = "all";
    const typeName = {{hero_tower:"英雄塔", growth_tower:"成长塔", unknown:"unknown_towers"}};
    function showSummary() {{
      const s = REPORT.summary || {{}};
      summary.innerHTML = `<h2>总览</h2>
        <p>英雄塔：新增 ${{s.hero_tower?.新增||0}}，删除 ${{s.hero_tower?.删除||0}}，修改 ${{s.hero_tower?.修改||0}}</p>
        <p>成长塔：新增 ${{s.growth_tower?.新增||0}}，删除 ${{s.growth_tower?.删除||0}}，修改 ${{s.growth_tower?.修改||0}}</p>
        <p>unknown_towers：新增 ${{s.unknown_tower?.新增||0}}，删除 ${{s.unknown_tower?.删除||0}}，修改 ${{s.unknown_tower?.修改||0}}</p>`;
      const changes = REPORT.changes || [];
      heroSection.textContent = `共 ${{changes.filter(row => row.tower_type === "hero_tower").length}} 条变化`;
      growthSection.textContent = `共 ${{changes.filter(row => row.tower_type === "growth_tower").length}} 条变化`;
      unknownSection.textContent = `共 ${{changes.filter(row => row.tower_type === "unknown").length}} 条变化`;
    }}
    function match(row) {{
      if (filter === "all") return true;
      if (filter === "manual") return row.needs_manual_review;
      if (filter === "hero_tower" || filter === "growth_tower" || filter === "unknown") return row.tower_type === filter;
      return row.change_type === filter;
    }}
    function setFilter(value) {{ filter = value; render(); }}
    function renderFilters() {{
      const items = [["all","全部"],["hero_tower","英雄塔"],["growth_tower","成长塔"],["unknown","unknown"],["新增","新增"],["删除","删除"],["修改","修改"],["manual","需要人工核对"]];
      filters.innerHTML = items.map(([v,t]) => `<button onclick="setFilter('${{v}}')">${{t}}</button>`).join("");
    }}
    function esc(v) {{ return String(v ?? "").replace(/[&<>"]/g, c => ({{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}}[c])); }}
    function render() {{
      rows.innerHTML = (REPORT.changes || []).filter(match).map(row => `
        <tr>
          <td class="${{row.change_type}}">${{esc(row.change_type)}}</td>
          <td>${{esc(row.tower_name)}}<br>${{esc(row.tower_id)}}</td>
          <td>${{esc(typeName[row.tower_type] || row.tower_type)}}</td>
          <td>${{esc(row.change_field)}}</td>
          <td>${{esc(row.old_value)}}</td>
          <td>${{esc(row.new_value)}}</td>
          <td>${{esc(row.ability_id)}} ${{esc(row.ability_name)}}</td>
          <td>${{row.needs_manual_review ? "是" : "否"}}<br>${{esc(row.confidence)}}</td>
          <td><details><summary>展开</summary><pre>${{esc(JSON.stringify(row, null, 2))}}</pre></details></td>
        </tr>`).join("");
    }}
    showSummary(); renderFilters(); render();
  </script>
</body>
</html>
"""
    path.write_text(html_text, encoding="utf-8")


def column_letter(index: int) -> str:
    result = ""
    index += 1
    while index:
        index, remainder = divmod(index - 1, 26)
        result = chr(65 + remainder) + result
    return result


def write_xlsx_report(path: Path, payload: dict[str, Any]) -> None:
    rows = [CHANGE_COLUMNS]
    for item in payload["changes"]:
        rows.append(
            [
                item.get("tower_name", ""),
                item.get("tower_id", ""),
                item.get("tower_type", ""),
                item.get("category", ""),
                item.get("change_field", ""),
                item.get("old_value", ""),
                item.get("new_value", ""),
                item.get("change_type", ""),
                item.get("confidence", ""),
                "是" if item.get("needs_manual_review") else "否",
                item.get("ability_id", ""),
                item.get("ability_name", ""),
            ]
        )
    sheet_rows: list[str] = []
    for row_index, row in enumerate(rows, start=1):
        cells = []
        for col_index, value in enumerate(row):
            ref = f"{column_letter(col_index)}{row_index}"
            cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{xml_escape(compact(value))}</t></is></c>')
        sheet_rows.append(f'<row r="{row_index}">{"".join(cells)}</row>')
    worksheet = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
        '<sheetData>' + "".join(sheet_rows) + '</sheetData>'
        f'<autoFilter ref="A1:L{len(rows)}"/>'
        '</worksheet>'
    )
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
        zf.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        zf.writestr("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="塔改动" sheetId="1" r:id="rId1"/></sheets></workbook>')
        zf.writestr("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        zf.writestr("xl/worksheets/sheet1.xml", worksheet)


def write_reports(out_dir: Path, payload: dict[str, Any]) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    write_json_report(out_dir / "tower_change_report.json", payload)
    write_markdown_report(out_dir / "tower_change_report.md", payload)
    write_html_report(out_dir / "tower_change_report.html", payload)
    write_xlsx_report(out_dir / "tower_change_report.xlsx", payload)


def compare_tower_versions(baseline_dir: Path, current_dir: Path, out_dir: Path) -> dict[str, Any]:
    old_profiles = load_tower_profiles(baseline_dir)
    new_profiles = load_tower_profiles(current_dir)
    changes = []
    changes.extend(compare_profiles(old_profiles, new_profiles))
    changes.extend(compare_bindings(load_bindings(baseline_dir), load_bindings(current_dir), new_profiles, old_profiles))
    changes.extend(compare_raw_fields(load_raw_fields(baseline_dir), load_raw_fields(current_dir), new_profiles, old_profiles))
    changes.extend(compare_unknown_towers(load_profile_index_rows(baseline_dir), load_profile_index_rows(current_dir)))
    changes.extend(compare_script_mechanisms(baseline_dir, current_dir, old_profiles, new_profiles))
    payload = report_payload(baseline_dir, current_dir, changes)
    write_reports(out_dir, payload)
    return payload


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description="对比英雄塔/成长塔版本并生成改动报告")
    parser.add_argument("--baseline", type=Path, default=Path("data") / "baseline")
    parser.add_argument("--current", type=Path, default=Path("data") / "current")
    parser.add_argument("--out", type=Path, default=Path("data") / "diff" / "latest")
    args = parser.parse_args(argv)
    payload = compare_tower_versions(args.baseline, args.current, args.out)
    print(f"改动总数: {len(payload['changes'])}")
    print(f"报告目录: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
