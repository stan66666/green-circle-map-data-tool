#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""提取英雄塔/成长塔的脚本机制详情。

目标不是替代 tower_profile，而是在基础塔档案之外补充更细的机制层：
隐藏技能、召唤物、伤害公式、天赋数组和脚本证据。
"""

from __future__ import annotations

import csv
import importlib.util
import json
import re
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
SCRIPT_INDEX_PATH = ROOT / "tools" / "build_script_index.py"
ANALYZE_W3X_PATH = ROOT / "tools" / "analyze_w3x.py"
_SCRIPT_INDEX_MODULE = None
_ANALYZE_MODULE = None

TOWER_TYPES = {"hero_tower", "growth_tower"}
TYPE_FOLDER = {
    "hero_tower": "hero_towers",
    "growth_tower": "growth_towers",
    "unknown": "unknown_towers",
}
EXCLUDED_HERO_SKILL_SUMMON_TOWER_IDS = {"h05Z"}

KNOWN_HIDDEN_MECHANISMS = [
    {
        "tower_id": "h097",
        "ability_id": "A0W0",
        "ability_name": "精灵守卫",
        "mechanism_name": "月之女神精灵守卫",
        "line_markers": ["$41305730", "精灵守卫"],
    },
    {
        "tower_id": "h06L",
        "ability_id": "A03W",
        "ability_name": "图腾传送",
        "mechanism_name": "图腾塔传送效果",
        "line_markers": ["$41303357", "SetUnitAbilityLevelSwapped"],
    },
]

MECHANISM_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "mechanism_type",
    "mechanism_name",
    "ability_id",
    "related_unit_id",
    "formula",
    "attack_type",
    "damage_type",
    "talent_refs",
    "source_file",
    "source_line",
    "evidence",
    "confidence",
    "needs_manual_review",
]

HIDDEN_SKILL_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "bind_reason",
    "source_file",
    "source_line",
    "evidence",
    "confidence",
    "needs_manual_review",
]

SUMMON_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "summon_unit_id",
    "related_ability_id",
    "source_file",
    "source_line",
    "evidence",
    "confidence",
    "needs_manual_review",
]

HERO_SUMMON_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "summon_unit_id",
    "summon_unit_name",
    "summon_unit_kind",
    "related_ability_id",
    "related_ability_name",
    "source_function",
    "bind_reason",
    "association_level",
    "source_file",
    "source_line",
    "evidence",
    "confidence",
    "needs_manual_review",
]

DAMAGE_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "formula_text",
    "attack_type",
    "damage_type",
    "talent_refs",
    "source_file",
    "source_line",
    "evidence",
    "confidence",
    "needs_manual_review",
]

TALENT_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "talent_ref",
    "talent_text",
    "source_file",
    "source_line",
    "evidence",
    "confidence",
    "needs_manual_review",
]

SCRIPT_REF_COLUMNS = [
    "version",
    "tower_id",
    "tower_name",
    "tower_type",
    "function",
    "source_file",
    "source_line",
    "reason",
    "evidence",
    "confidence",
    "needs_manual_review",
]


def load_script_index_module():
    global _SCRIPT_INDEX_MODULE
    if _SCRIPT_INDEX_MODULE is not None:
        return _SCRIPT_INDEX_MODULE
    spec = importlib.util.spec_from_file_location("build_script_index", SCRIPT_INDEX_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载脚本索引模块: {SCRIPT_INDEX_PATH}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    _SCRIPT_INDEX_MODULE = module
    return module


def load_analyze_module():
    global _ANALYZE_MODULE
    if _ANALYZE_MODULE is not None:
        return _ANALYZE_MODULE
    spec = importlib.util.spec_from_file_location("analyze_w3x", ANALYZE_W3X_PATH)
    if spec is None or spec.loader is None:
        return None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    _ANALYZE_MODULE = module
    return module


def compact(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value).replace("\x00", "")).strip()


def strip_war3_color(value: str) -> str:
    text = compact(value)
    text = re.sub(r"\|c[0-9a-fA-F]{8}", "", text)
    return text.replace("|r", "").replace("|R", "").replace("|n", " ").strip().strip('"')


def truthy(value: Any) -> bool:
    return compact(value).lower() in {"1", "true", "yes", "是"}


def read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def table_path(version_dir: Path, name: str) -> Path:
    nested = version_dir / "tables" / name
    if nested.exists():
        return nested
    return version_dir / name


def read_csv_rows(version_dir: Path, name: str) -> list[dict[str, str]]:
    path = table_path(version_dir, name)
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def write_csv(path: Path, rows: list[dict[str, Any]], columns: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            writer.writerow({column: row.get(column, "") for column in columns})


def parse_txt_sections(path: Path) -> dict[str, dict[str, str]]:
    sections: dict[str, dict[str, str]] = {}
    current = ""
    if not path.exists():
        return sections
    for raw_line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1]
            sections.setdefault(current, {})
            continue
        if current and "=" in line:
            key, value = line.split("=", 1)
            sections[current][key.strip()] = strip_war3_color(value)
    return sections


def load_unit_names(raw_dir: Path) -> dict[str, str]:
    names: dict[str, str] = {}
    for pattern in ("Units__*UnitStrings.txt", "Units__*UnitFunc.txt"):
        for path in raw_dir.glob(pattern):
            for unit_id, fields in parse_txt_sections(path).items():
                name = fields.get("Name") or fields.get("Propernames")
                if name:
                    names[unit_id] = strip_war3_color(name)

    analyzer = load_analyze_module()
    unit_ui_path = raw_dir / "Units__UnitUI.slk"
    if analyzer is not None and unit_ui_path.exists():
        try:
            for unit_id, fields in analyzer.parse_slk(unit_ui_path).items():
                name = fields.get("name") or fields.get("Name")
                if name and not names.get(unit_id):
                    names[unit_id] = strip_war3_color(name)
        except Exception:
            pass
    return names


def profile_path_from_row(version_dir: Path, row: dict[str, str]) -> Path | None:
    raw_path = compact(row.get("profile_path"))
    if raw_path:
        path = Path(raw_path)
        if path.exists():
            return path
    tower_type = compact(row.get("tower_type")) or "unknown"
    folder = TYPE_FOLDER.get(tower_type, "unknown_towers")
    tower_id = compact(row.get("tower_id"))
    tower_name = compact(row.get("tower_name"))
    base = version_dir / "tower_profiles" / folder
    if tower_id and base.exists():
        matches = list(base.glob(f"{tower_id}_*"))
        if matches:
            return matches[0]
    if tower_name and base.exists():
        matches = list(base.glob(f"*_{tower_name}"))
        if matches:
            return matches[0]
    return None


def load_profiles(version_dir: Path) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for row in read_csv_rows(version_dir, "tower_profiles_index.csv"):
        tower_type = compact(row.get("tower_type"))
        if tower_type not in TOWER_TYPES:
            continue
        folder = profile_path_from_row(version_dir, row)
        payload = read_json(folder / "tower_profile.json", {}) if folder else {}
        if not isinstance(payload, dict):
            payload = {}
        payload.setdefault("version", row.get("version", ""))
        payload.setdefault("tower_id", row.get("tower_id", ""))
        payload.setdefault("tower_name", row.get("tower_name", ""))
        payload.setdefault("tower_type", tower_type)
        payload.setdefault("classification_confidence", row.get("confidence", "") or "medium")
        payload.setdefault("needs_manual_review", truthy(row.get("needs_manual_review")))
        payload.setdefault("skills", [])
        payload["_profile_dir"] = str(folder) if folder else ""
        result.append(payload)
    return result


def direct_skill_ids(version_dir: Path, profile: dict[str, Any]) -> set[str]:
    tower_id = compact(profile.get("tower_id"))
    tower_name = compact(profile.get("tower_name"))
    result = {compact(skill.get("ability_id")) for skill in profile.get("skills", []) or [] if compact(skill.get("ability_id"))}
    for row in read_csv_rows(version_dir, "tower_skill_bindings.csv"):
        if compact(row.get("tower_id")) == tower_id or compact(row.get("tower_name")) == tower_name:
            ability_id = compact(row.get("ability_id"))
            if ability_id:
                result.add(ability_id)
    return result


def ability_names(version_dir: Path, profile: dict[str, Any]) -> dict[str, str]:
    tower_id = compact(profile.get("tower_id"))
    tower_name = compact(profile.get("tower_name"))
    result: dict[str, str] = {}
    for skill in profile.get("skills", []) or []:
        ability_id = compact(skill.get("ability_id"))
        ability_name = compact(skill.get("ability_name"))
        if ability_id and ability_name:
            result[ability_id] = ability_name
    for row in read_csv_rows(version_dir, "tower_skill_bindings.csv"):
        if compact(row.get("tower_id")) != tower_id and compact(row.get("tower_name")) != tower_name:
            continue
        ability_id = compact(row.get("ability_id"))
        ability_name = compact(row.get("ability_name"))
        if ability_id and ability_name and ability_id not in result:
            result[ability_id] = ability_name
    return result


def known_hidden_for_tower(profile: dict[str, Any]) -> list[dict[str, str]]:
    tower_id = compact(profile.get("tower_id"))
    return [item for item in KNOWN_HIDDEN_MECHANISMS if item["tower_id"] == tower_id]


def function_matches_known_hidden(function: dict[str, Any], mechanism: dict[str, str]) -> bool:
    if mechanism["ability_id"] in function.get("ability_ids", []):
        return True
    markers = mechanism.get("line_markers", [])
    for group_name in ("ability_lines", "tooltip_lines", "damage_lines", "state_lines"):
        for item in function.get(group_name, []):
            text = item.get("text", "")
            if all(marker in text for marker in markers):
                return True
    return False


def known_hidden_windows(profile: dict[str, Any], script_index: dict[str, Any]) -> list[tuple[int, int, dict[str, str]]]:
    windows: list[tuple[int, int, dict[str, str]]] = []
    for mechanism in known_hidden_for_tower(profile):
        for function in script_index.get("functions", []):
            if not function_matches_known_hidden(function, mechanism):
                continue
            windows.append((int(function["start_line"]) - 120, int(function["end_line"]) + 120, mechanism))
    return windows


def related_functions(profile: dict[str, Any], direct_skills: set[str], script_index: dict[str, Any]) -> list[dict[str, Any]]:
    tower_id = compact(profile.get("tower_id"))
    known_hidden = known_hidden_for_tower(profile)
    known_windows = known_hidden_windows(profile, script_index)
    result: list[dict[str, Any]] = []
    for function in script_index.get("functions", []):
        reason = ""
        if tower_id and tower_id in function.get("rawcodes", []):
            reason = f"命中塔ID: {tower_id}"
        elif direct_skills.intersection(function.get("ability_ids", [])):
            reason = "命中直接技能ID"
        else:
            for mechanism in known_hidden:
                if function_matches_known_hidden(function, mechanism):
                    reason = f"命中已知隐藏机制: {mechanism['mechanism_name']}"
                    break
        if not reason:
            for start_line, end_line, mechanism in known_windows:
                if int(function["end_line"]) < start_line or int(function["start_line"]) > end_line:
                    continue
                reason = f"命中已知隐藏机制附近函数: {mechanism['mechanism_name']}"
                break
        if reason:
            cloned = dict(function)
            cloned["_reason"] = reason
            result.append(cloned)
    return result


def row_base(profile: dict[str, Any]) -> dict[str, Any]:
    return {
        "version": compact(profile.get("version")),
        "tower_id": compact(profile.get("tower_id")),
        "tower_name": compact(profile.get("tower_name")),
        "tower_type": compact(profile.get("tower_type")),
        "confidence": compact(profile.get("classification_confidence")) or "medium",
        "needs_manual_review": str(bool(profile.get("needs_manual_review"))).lower(),
    }


def attack_type_from_text(text: str) -> str:
    match = re.search(r"\bATTACK_TYPE_[A-Z_]+\b", text)
    return match.group(0) if match else ""


def damage_type_from_text(text: str) -> str:
    match = re.search(r"\bDAMAGE_TYPE_[A-Z_]+\b", text)
    return match.group(0) if match else ""


def talent_refs_from_text(text: str) -> list[str]:
    return sorted(set(re.findall(r"\b[A-Za-z][A-Za-z0-9]?\[\d+\]", text)))


def line_ability_ids(function: dict[str, Any], text: str) -> list[str]:
    indexer = load_script_index_module()
    result = []
    for rawcode in indexer.rawcodes_in_line(text):
        if indexer.classify_rawcode(rawcode) == "ability":
            result.append(rawcode)
    if not result:
        result.extend(function.get("ability_ids", [])[:1])
    return result


def line_unit_ids(text: str) -> list[str]:
    indexer = load_script_index_module()
    return [rawcode for rawcode in indexer.rawcodes_in_line(text) if indexer.classify_rawcode(rawcode) == "unit"]


def ability_ids_in_text(text: str) -> list[str]:
    indexer = load_script_index_module()
    return [rawcode for rawcode in indexer.rawcodes_in_line(text) if indexer.classify_rawcode(rawcode) == "ability"]


def summon_unit_kind(unit_id: str, unit_name: str) -> str:
    text = f"{unit_id} {unit_name}".lower()
    system_markers = ("只能建造一个", "只能建造", "循环圈守卫者", "成就商店")
    if any(marker in unit_name for marker in system_markers):
        return "系统提示/限制单位"
    if "马甲" in unit_name or "dummy" in text or "caster" in text:
        return "马甲单位"
    if unit_name:
        return "召唤单位"
    return "隐藏/未命名单元"


def is_system_notice_unit(unit_id: str, unit_name: str) -> bool:
    return summon_unit_kind(unit_id, unit_name) == "系统提示/限制单位"


def reason_is_tower_id(reason: str) -> bool:
    return "塔ID" in reason or "濉擨D" in reason


def reason_is_direct_skill(reason: str) -> bool:
    return "直接技能ID" in reason or "鐩存帴鎶€鑳絀D" in reason


def reason_is_known_hidden(reason: str) -> bool:
    return "已知隐藏机制" in reason or "宸茬煡闅愯棌鏈哄埗" in reason


def profile_marker_lines(function: dict[str, Any], profile: dict[str, Any], direct_skills: set[str]) -> list[int]:
    targets = {compact(profile.get("tower_id"))}
    targets.update(ability_id for ability_id in direct_skills if compact(ability_id))
    targets.update(item["ability_id"] for item in known_hidden_for_tower(profile))
    targets.discard("")
    result: list[int] = []
    for item in function.get("rawcode_lines", []):
        rawcodes = set(item.get("rawcodes", []))
        if targets.intersection(rawcodes):
            result.append(int(item.get("line", 0)))
    return sorted(set(result))


def is_summon_near_profile_marker(function: dict[str, Any], profile: dict[str, Any], direct_skills: set[str], item: dict[str, Any]) -> bool:
    marker_lines = profile_marker_lines(function, profile, direct_skills)
    if not marker_lines:
        return False
    line_number = int(item.get("line", 0))
    return min(abs(line_number - marker_line) for marker_line in marker_lines) <= 12


def is_branch_marker_text(text: str) -> bool:
    return (
        "GetSpellAbilityId" in text
        or "CountUnitsInGroup" in text
        or "GetUnitTypeId" in text
    )


def is_summon_in_current_profile_branch(function: dict[str, Any], profile: dict[str, Any], direct_skills: set[str], item: dict[str, Any]) -> bool:
    targets = {compact(profile.get("tower_id"))}
    targets.update(ability_id for ability_id in direct_skills if compact(ability_id))
    targets.update(hidden["ability_id"] for hidden in known_hidden_for_tower(profile))
    targets.discard("")
    if not targets:
        return False

    line_number = int(item.get("line", 0))
    branch_markers = []
    for marker in function.get("rawcode_lines", []):
        marker_line = int(marker.get("line", 0))
        if marker_line > line_number:
            continue
        if not is_branch_marker_text(marker.get("text", "")):
            continue
        branch_markers.append(marker)

    if branch_markers:
        nearest = max(branch_markers, key=lambda marker: int(marker.get("line", 0)))
        if line_number - int(nearest.get("line", 0)) <= 16:
            return bool(targets.intersection(set(nearest.get("rawcodes", []))))

    return is_summon_near_profile_marker(function, profile, direct_skills, item)


def function_looks_like_large_branch_table(function: dict[str, Any]) -> bool:
    return len(function.get("unit_ids", [])) > 8 or len(function.get("ability_ids", [])) > 8


def summon_association(function: dict[str, Any], profile: dict[str, Any], direct_skills: set[str], item: dict[str, Any]) -> tuple[str, bool]:
    reason = compact(function.get("_reason"))
    ability_ids = [ability_id for ability_id in function.get("ability_ids", []) if compact(ability_id)]
    direct_hits = sorted(set(ability_id for ability_id in ability_ids if ability_id in direct_skills))
    if reason_is_known_hidden(reason):
        return "medium", True
    if reason_is_direct_skill(reason):
        if ability_ids and len(ability_ids) <= 3 and len(direct_hits) == len(set(ability_ids)):
            if not is_summon_in_current_profile_branch(function, profile, direct_skills, item):
                return "low", False
            return "medium", True
        return "low", False
    if reason_is_tower_id(reason):
        return "low", False
    return "low", False


def hero_summon_row(
    profile: dict[str, Any],
    base: dict[str, Any],
    function: dict[str, Any],
    item: dict[str, Any],
    unit_id: str,
    unit_names: dict[str, str],
    ability_name_map: dict[str, str],
    association_level: str,
    unit_kind_override: str = "",
) -> dict[str, Any]:
    related_ids = [ability_id for ability_id in function.get("ability_ids", []) if compact(ability_id)]
    related_names = [ability_name_map.get(ability_id, "") for ability_id in related_ids]
    related_names = [name for name in related_names if name]
    unit_name = unit_names.get(unit_id, "")
    return {
        **base,
        "summon_unit_id": unit_id,
        "summon_unit_name": unit_name,
        "summon_unit_kind": unit_kind_override or summon_unit_kind(unit_id, unit_name),
        "related_ability_id": "; ".join(related_ids),
        "related_ability_name": "; ".join(related_names),
        "source_function": function.get("name", ""),
        "bind_reason": function.get("_reason", ""),
        "association_level": association_level,
        "source_file": "war3map.j",
        "source_line": item["line"],
        "evidence": item["text"],
        "confidence": association_level,
        "needs_manual_review": str(association_level != "high").lower(),
    }


def hidden_skill_evidence(function: dict[str, Any], direct_skills: set[str], profile: dict[str, Any]) -> list[tuple[str, dict[str, str], dict[str, Any]]]:
    """返回可信的隐藏技能证据。

    公共函数里经常同时判断多个技能，不能因为命中一个直接技能，
    就把同函数里的其它技能全部挂到该塔上。只有两类进入隐藏技能：
    1. 已知机制规则命中；
    2. 塔 ID 命中的函数里明确 UnitAddAbility/SetUnitAbilityLevel 的技能。
    """
    known_by_id = {item["ability_id"]: item for item in known_hidden_for_tower(profile)}
    result: list[tuple[str, dict[str, str], dict[str, Any]]] = []

    evidence_items = function.get("ability_lines", []) + function.get("tooltip_lines", [])
    for ability_id, mechanism in known_by_id.items():
        if ability_id not in function.get("ability_ids", []) and not function_matches_known_hidden(function, mechanism):
            continue
        for item in evidence_items or [{"line": function["start_line"], "text": ""}]:
            text = item.get("text", "")
            if ability_id in ability_ids_in_text(text) or all(marker in text for marker in mechanism.get("line_markers", [])):
                result.append((ability_id, mechanism, item))

    if function.get("_reason", "").startswith("命中塔ID"):
        for item in function.get("ability_lines", []):
            text = item.get("text", "")
            if "UnitAddAbility" not in text and "SetUnitAbilityLevel" not in text:
                continue
            for ability_id in ability_ids_in_text(text):
                if ability_id in direct_skills or ability_id in known_by_id:
                    continue
                result.append((ability_id, {}, item))

    unique: list[tuple[str, dict[str, str], dict[str, Any]]] = []
    seen: set[tuple[str, int, str]] = set()
    for ability_id, mechanism, item in result:
        marker = (ability_id, int(item.get("line", 0)), compact(item.get("text", "")))
        if marker in seen:
            continue
        seen.add(marker)
        unique.append((ability_id, mechanism, item))
    return unique


def append_unique(rows: list[dict[str, Any]], seen: set[tuple[Any, ...]], row: dict[str, Any], keys: tuple[str, ...]) -> None:
    marker = tuple(row.get(key, "") for key in keys)
    if marker in seen:
        return
    seen.add(marker)
    rows.append(row)


def build_mechanism_rows(version_dir: Path, profiles: list[dict[str, Any]], script_index: dict[str, Any], unit_names: dict[str, str]) -> tuple[dict[str, list[dict[str, Any]]], dict[str, list[dict[str, Any]]]]:
    rows = {
        "tower_mechanisms": [],
        "tower_hidden_skills": [],
        "tower_summons": [],
        "hero_tower_summon_units": [],
        "hero_tower_summon_candidates": [],
        "tower_damage_formulas": [],
        "tower_talents": [],
        "tower_script_refs": [],
    }
    by_tower: dict[str, list[dict[str, Any]]] = {}
    seen: dict[str, set[tuple[Any, ...]]] = {key: set() for key in rows}

    for profile in profiles:
        direct_skills = direct_skill_ids(version_dir, profile)
        ability_name_map = ability_names(version_dir, profile)
        known_hidden = {item["ability_id"]: item for item in known_hidden_for_tower(profile)}
        functions = related_functions(profile, direct_skills, script_index)
        base = row_base(profile)
        tower_key = f"{base['tower_type']}:{base['tower_id']}:{base['tower_name']}"

        for function in functions:
            for group_name, reason in (
                ("ability_lines", "技能相关脚本"),
                ("summon_lines", "召唤物脚本"),
                ("damage_lines", "伤害公式脚本"),
                ("state_lines", "状态/攻速/数值脚本"),
                ("tooltip_lines", "技能说明脚本"),
            ):
                for item in function.get(group_name, []):
                    script_row = {
                        **base,
                        "function": function["name"],
                        "source_file": "war3map.j",
                        "source_line": item["line"],
                        "reason": function.get("_reason") or reason,
                        "evidence": item["text"],
                    }
                    append_unique(rows["tower_script_refs"], seen["tower_script_refs"], script_row, ("tower_id", "function", "source_line", "evidence"))

            for ability_id, mechanism, item in hidden_skill_evidence(function, direct_skills, profile):
                row = {
                    **base,
                    "ability_id": ability_id,
                    "ability_name": mechanism.get("ability_name", ""),
                    "bind_reason": function.get("_reason") or "明确隐藏技能脚本",
                    "source_file": "war3map.j",
                    "source_line": item["line"],
                    "evidence": item["text"],
                }
                append_unique(rows["tower_hidden_skills"], seen["tower_hidden_skills"], row, ("tower_id", "ability_id", "source_line", "evidence"))
                mech_row = {
                    **base,
                    "mechanism_type": "hidden_skill",
                    "mechanism_name": mechanism.get("mechanism_name", "隐藏技能"),
                    "ability_id": ability_id,
                    "related_unit_id": "",
                    "formula": "",
                    "attack_type": "",
                    "damage_type": "",
                    "talent_refs": "",
                    "source_file": "war3map.j",
                    "source_line": item["line"],
                    "evidence": item["text"],
                }
                append_unique(rows["tower_mechanisms"], seen["tower_mechanisms"], mech_row, ("tower_id", "mechanism_type", "ability_id", "source_line"))

            for item in function.get("summon_lines", []):
                association_level, confirmed_summon = summon_association(function, profile, direct_skills, item)
                for unit_id in line_unit_ids(item["text"]):
                    row = {
                        **base,
                        "summon_unit_id": unit_id,
                        "related_ability_id": "; ".join(function.get("ability_ids", [])),
                        "source_file": "war3map.j",
                        "source_line": item["line"],
                        "evidence": item["text"],
                    }
                    append_unique(rows["tower_summons"], seen["tower_summons"], row, ("tower_id", "summon_unit_id", "source_line", "evidence"))

                    if base["tower_type"] == "hero_tower":
                        if base["tower_id"] in EXCLUDED_HERO_SKILL_SUMMON_TOWER_IDS:
                            continue
                        unit_name = unit_names.get(unit_id, "")
                        hero_association_level = association_level
                        hero_confirmed_summon = confirmed_summon
                        unit_kind_override = ""
                        if is_system_notice_unit(unit_id, unit_name):
                            hero_association_level = "low"
                            hero_confirmed_summon = False
                        elif not hero_confirmed_summon and reason_is_tower_id(compact(function.get("_reason"))):
                            unit_kind_override = "建造/转化/形态单位"
                        hero_row = hero_summon_row(
                            profile,
                            base,
                            function,
                            item,
                            unit_id,
                            unit_names,
                            ability_name_map,
                            hero_association_level,
                            unit_kind_override,
                        )
                        target = "hero_tower_summon_units" if hero_confirmed_summon else "hero_tower_summon_candidates"
                        append_unique(
                            rows[target],
                            seen[target],
                            hero_row,
                            ("tower_id", "summon_unit_id", "source_function", "source_line", "evidence"),
                        )

                    mech_row = {
                        **base,
                        "mechanism_type": "summon",
                        "mechanism_name": "召唤物/马甲单位",
                        "ability_id": "; ".join(function.get("ability_ids", [])),
                        "related_unit_id": unit_id,
                        "formula": "",
                        "attack_type": "",
                        "damage_type": "",
                        "talent_refs": "",
                        "source_file": "war3map.j",
                        "source_line": item["line"],
                        "evidence": item["text"],
                    }
                    append_unique(rows["tower_mechanisms"], seen["tower_mechanisms"], mech_row, ("tower_id", "mechanism_type", "related_unit_id", "source_line"))

            for item in function.get("damage_lines", []) + function.get("state_lines", []):
                ability_ids = line_ability_ids(function, item["text"])
                row = {
                    **base,
                    "ability_id": "; ".join(ability_ids),
                    "formula_text": item["text"],
                    "attack_type": attack_type_from_text(item["text"]),
                    "damage_type": damage_type_from_text(item["text"]),
                    "talent_refs": "; ".join(talent_refs_from_text(item["text"])),
                    "source_file": "war3map.j",
                    "source_line": item["line"],
                    "evidence": item["text"],
                }
                append_unique(rows["tower_damage_formulas"], seen["tower_damage_formulas"], row, ("tower_id", "source_line", "formula_text"))
                mech_row = {
                    **base,
                    "mechanism_type": "damage_formula",
                    "mechanism_name": "伤害/数值公式",
                    "ability_id": row["ability_id"],
                    "related_unit_id": "",
                    "formula": row["formula_text"],
                    "attack_type": row["attack_type"],
                    "damage_type": row["damage_type"],
                    "talent_refs": row["talent_refs"],
                    "source_file": "war3map.j",
                    "source_line": item["line"],
                    "evidence": item["text"],
                }
                append_unique(rows["tower_mechanisms"], seen["tower_mechanisms"], mech_row, ("tower_id", "mechanism_type", "source_line", "formula"))

            for group_name in ("ability_lines", "summon_lines", "damage_lines", "state_lines", "tooltip_lines"):
                for item in function.get(group_name, []):
                    for talent_ref in talent_refs_from_text(item["text"]):
                        row = {
                            **base,
                            "talent_ref": talent_ref,
                            "talent_text": "",
                            "source_file": "war3map.j",
                            "source_line": item["line"],
                            "evidence": item["text"],
                        }
                        append_unique(rows["tower_talents"], seen["tower_talents"], row, ("tower_id", "talent_ref", "source_line"))

        by_tower[tower_key] = [
            row
            for table_rows in rows.values()
            for row in table_rows
            if row.get("tower_id") == base["tower_id"] and row.get("tower_type") == base["tower_type"]
        ]

    return rows, by_tower


def write_profile_mechanism_files(profiles: list[dict[str, Any]], by_tower: dict[str, list[dict[str, Any]]]) -> None:
    for profile in profiles:
        profile_dir = compact(profile.get("_profile_dir"))
        if not profile_dir:
            continue
        base = row_base(profile)
        key = f"{base['tower_type']}:{base['tower_id']}:{base['tower_name']}"
        rows = by_tower.get(key, [])
        folder = Path(profile_dir)
        write_json(folder / "mechanisms.json", rows)
        lines = [f"# 机制详情 - {base['tower_name']} ({base['tower_id']})", ""]
        if not rows:
            lines.append("暂未提取到脚本机制，需人工核对。")
        else:
            for row in rows:
                lines.append(f"## {row.get('source_file', '')}:{row.get('source_line', '')} - {row.get('mechanism_type') or row.get('reason') or row.get('talent_ref') or row.get('ability_id')}")
                lines.append("```jass")
                lines.append(compact(row.get("evidence") or row.get("formula_text") or row.get("formula")))
                lines.append("```")
                lines.append("")
        (folder / "mechanisms.md").write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def write_profile_summon_files(profiles: list[dict[str, Any]], confirmed_rows: list[dict[str, Any]], candidate_rows: list[dict[str, Any]]) -> None:
    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in confirmed_rows:
        key = f"{row.get('tower_type')}:{row.get('tower_id')}:{row.get('tower_name')}"
        grouped.setdefault(key, []).append(row)

    for profile in profiles:
        if compact(profile.get("tower_type")) != "hero_tower":
            continue
        profile_dir = compact(profile.get("_profile_dir"))
        if not profile_dir:
            continue
        base = row_base(profile)
        key = f"{base['tower_type']}:{base['tower_id']}:{base['tower_name']}"
        rows = grouped.get(key, [])
        folder = Path(profile_dir)
        write_json(folder / "summons.json", rows)
        lines = [f"# 隐藏召唤/马甲单位 - {base['tower_name']} ({base['tower_id']})", ""]
        lines.append("只记录英雄技能实际召唤/生成的战斗单位或马甲；建造、转化、皮肤和系统提示单位不放这里。")
        lines.append("")
        if not rows:
            lines.append("暂无确认的英雄技能召唤单位。")
            (folder / "summons.md").write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
            continue
        for row in rows:
            lines.append(
                f"## {row.get('summon_unit_id', '')} {row.get('summon_unit_name', '')} - {row.get('association_level', '')}"
            )
            lines.append(f"- 类型: {row.get('summon_unit_kind', '')}")
            lines.append(f"- 关联技能: {row.get('related_ability_id', '')} {row.get('related_ability_name', '')}".rstrip())
            lines.append(f"- 绑定原因: {row.get('bind_reason', '')}")
            lines.append(f"- 位置: {row.get('source_file', '')}:{row.get('source_line', '')} / {row.get('source_function', '')}")
            lines.append(f"- 需要人工核对: {row.get('needs_manual_review', '')}")
            lines.append("```jass")
            lines.append(compact(row.get("evidence")))
            lines.append("```")
            lines.append("")
        (folder / "summons.md").write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def generate_tower_mechanisms(version_dir: Path, raw_dir: Path | None = None, tables_dir: Path | None = None) -> dict[str, int]:
    raw_dir = raw_dir or version_dir / "raw"
    tables_dir = tables_dir or version_dir / "tables"
    index_dir = version_dir / "index"
    indexer = load_script_index_module()
    script_index = indexer.write_script_index(raw_dir, index_dir / "script_index.json")
    profiles = load_profiles(version_dir)
    unit_names = load_unit_names(raw_dir)
    rows, by_tower = build_mechanism_rows(version_dir, profiles, script_index, unit_names)

    write_csv(tables_dir / "tower_mechanisms.csv", rows["tower_mechanisms"], MECHANISM_COLUMNS)
    write_csv(tables_dir / "tower_hidden_skills.csv", rows["tower_hidden_skills"], HIDDEN_SKILL_COLUMNS)
    write_csv(tables_dir / "tower_summons.csv", rows["tower_summons"], SUMMON_COLUMNS)
    write_csv(tables_dir / "hero_tower_summon_units.csv", rows["hero_tower_summon_units"], HERO_SUMMON_COLUMNS)
    write_csv(tables_dir / "hero_tower_summon_candidates.csv", rows["hero_tower_summon_candidates"], HERO_SUMMON_COLUMNS)
    write_csv(tables_dir / "tower_damage_formulas.csv", rows["tower_damage_formulas"], DAMAGE_COLUMNS)
    write_csv(tables_dir / "tower_talents.csv", rows["tower_talents"], TALENT_COLUMNS)
    write_csv(tables_dir / "tower_script_refs.csv", rows["tower_script_refs"], SCRIPT_REF_COLUMNS)
    write_profile_mechanism_files(profiles, by_tower)
    write_profile_summon_files(profiles, rows["hero_tower_summon_units"], rows["hero_tower_summon_candidates"])

    return {
        "tower_count": len(profiles),
        "script_function_count": int(script_index.get("function_count", 0)),
        "mechanism_rows": len(rows["tower_mechanisms"]),
        "hidden_skill_rows": len(rows["tower_hidden_skills"]),
        "summon_rows": len(rows["tower_summons"]),
        "hero_summon_rows": len(rows["hero_tower_summon_units"]),
        "hero_summon_candidate_rows": len(rows["hero_tower_summon_candidates"]),
        "hero_summon_tower_count": len({row.get("tower_id") for row in rows["hero_tower_summon_units"]}),
        "hero_summon_candidate_tower_count": len({row.get("tower_id") for row in rows["hero_tower_summon_candidates"]}),
        "damage_formula_rows": len(rows["tower_damage_formulas"]),
        "talent_rows": len(rows["tower_talents"]),
        "script_ref_rows": len(rows["tower_script_refs"]),
    }


def main() -> int:
    import argparse

    parser = argparse.ArgumentParser(description="生成塔机制详情表")
    parser.add_argument("version_dir", type=Path)
    args = parser.parse_args()
    stats = generate_tower_mechanisms(args.version_dir)
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
