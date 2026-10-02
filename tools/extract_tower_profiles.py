#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成英雄塔/成长塔的完整技能原始数据档案。

本模块只负责写数据文件，不参与 search.html 普通检索展示。
"""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path
import sys
from pathlib import Path
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from coverage_ledger import observed, diagnostic, LedgerWriteError
from typing import Any


TECHNICAL_ABILITY_IDS = {"Aloc", "Avul", "AInv", "Ault"}
TOWER_DIRS = {
    "hero_tower": "hero_towers",
    "growth_tower": "growth_towers",
    "classified_tower": "classified_towers",
    "unknown": "unknown_towers",
}
SCRIPT_SCAN_KEYWORDS = (
    "UnitDamage",
    "Damage",
    "GetHeroStat",
    "SetHero",
    "SetPlayerTech",
    "SetUnitAbility",
    "伤害",
    "攻击力",
    "成长",
    "升级",
    "转生",
)


def compact(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def row_value(row: dict[str, Any], *keys: str) -> str:
    for key in keys:
        value = compact(row.get(key))
        if value:
            return value
    return ""


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def write_csv(path: Path, rows: list[dict[str, Any]], columns: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in columns})


def safe_segment(value: str, fallback: str = "unnamed") -> str:
    text = compact(value) or fallback
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", text)
    text = re.sub(r"\s+", "_", text)
    text = re.sub(r"_+", "_", text).strip("._ ")
    return (text or fallback)[:80]


def parse_json_dict(value: str) -> dict[str, str]:
    if not compact(value):
        return {}
    try:
        data = json.loads(value)
    except Exception:
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(key): compact(val) for key, val in data.items()}


def split_id_list(value: str) -> list[str]:
    result: list[str] = []
    for item in re.split(r"[,;\s]+", value or ""):
        item = item.strip()
        if not item or item == "_" or item in result:
            continue
        result.append(item)
    return result


def valid_rawcode(value: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9]{4}", value or ""))


def rawcode_to_int_literal(rawcode: str) -> str:
    try:
        return "$" + rawcode.encode("latin1").hex().upper()
    except UnicodeEncodeError:
        return ""


def number_text(value: Any) -> str:
    text = compact(value)
    if not text:
        return ""
    try:
        number = float(text)
    except ValueError:
        return text
    if number.is_integer():
        return str(int(number))
    return f"{number:.6f}".rstrip("0").rstrip(".")


def strip_war3_color(value: str) -> str:
    text = compact(value)
    text = re.sub(r"\|c[0-9a-fA-F]{8}", "", text)
    return text.replace("|r", "").replace("|R", "").replace("|n", " ").strip().strip('"')


def parse_slk_if_exists(analyzer: Any, path: Path) -> dict[str, dict[str, str]]:
    if analyzer is None or not path.exists():
        diagnostic("optional_input", "not_attempted", path, reason="input_missing_or_parser_unavailable")
        return {}
    try:
        return observed("parse_slk", analyzer.parse_slk, path, input_path=path)
    except LedgerWriteError:
        raise
    except Exception as exc:
        diagnostic("parse_slk", "parse_failed", path, error=exc)
        return {}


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


def load_txt_sections(raw_dir: Path, patterns: list[str]) -> dict[str, dict[str, str]]:
    merged: dict[str, dict[str, str]] = {}
    for pattern in patterns:
        for path in raw_dir.glob(pattern):
            for section, fields in parse_txt_sections(path).items():
                merged.setdefault(section, {}).update(fields)
    return merged


def parse_w3a_ability_mods(analyzer: Any, raw_dir: Path) -> dict[str, dict[str, list[dict[str, str]]]]:
    path = raw_dir / "war3map.w3a"
    if analyzer is None or not path.exists():
        diagnostic("optional_input", "not_attempted", path, reason="input_missing_or_parser_unavailable")
        return {}
    try:
        _version, original, custom = observed("parse_w3a", analyzer.parse_w3u, path.read_bytes(), input_path=path)
    except LedgerWriteError:
        raise
    except Exception as exc:
        diagnostic("parse_w3a", "parse_failed", path, error=exc)
        return {}

    result: dict[str, dict[str, list[dict[str, str]]]] = {}
    for obj in list(original) + list(custom):
        new_id = compact(getattr(obj, "new_id", ""))
        base_id = compact(getattr(obj, "base_id", ""))
        ability_id = new_id if valid_rawcode(new_id) else base_id
        if not valid_rawcode(ability_id):
            continue
        fields = result.setdefault(ability_id, {})
        for mod in getattr(obj, "modifications", []):
            field = compact(getattr(mod, "field", ""))
            if not field:
                continue
            fields.setdefault(field, []).append(
                {
                    "level": number_text(getattr(mod, "level", "")),
                    "value": number_text(getattr(mod, "value", "")),
                }
            )
    return result


def load_raw_sources(analyzer: Any, raw_dir: Path) -> dict[str, Any]:
    return {
        "unit_ui": parse_slk_if_exists(analyzer, raw_dir / "Units__UnitUI.slk"),
        "unit_balance": parse_slk_if_exists(analyzer, raw_dir / "Units__UnitBalance.slk"),
        "unit_weapons": parse_slk_if_exists(analyzer, raw_dir / "Units__UnitWeapons.slk"),
        "unit_abilities": parse_slk_if_exists(analyzer, raw_dir / "Units__UnitAbilities.slk"),
        "ability_data": parse_slk_if_exists(analyzer, raw_dir / "Units__AbilityData.slk"),
        "ability_text": load_txt_sections(raw_dir, ["Units__*AbilityStrings.txt", "Units__*AbilityFunc.txt"]),
        "unit_text": load_txt_sections(raw_dir, ["Units__*UnitStrings.txt", "Units__*UnitFunc.txt"]),
        "ability_mods": parse_w3a_ability_mods(analyzer, raw_dir),
        "script_lines": (raw_dir / "war3map.j").read_text(encoding="utf-8", errors="replace").splitlines()
        if (raw_dir / "war3map.j").exists()
        else [],
    }


def tower_name_from_raw(unit_id: str, raw: dict[str, Any]) -> str:
    unit_text = raw.get("unit_text", {}).get(unit_id, {})
    if unit_text.get("Name"):
        return strip_war3_color(unit_text["Name"])
    ui = raw.get("unit_ui", {}).get(unit_id, {})
    return strip_war3_color(ui.get("name", "")) or unit_id


def classify_from_row(row: dict[str, Any], requested_type: str) -> tuple[str, str, bool, str]:
    note = row_value(row, "备注", "note")
    name = row_value(row, "名称", "塔名", "tower_name", "name")
    mechanism = row_value(row, "技能/机制", "mechanism")
    text = f"{requested_type} {name} {mechanism} {note}"
    if requested_type == "hero_tower":
        label = "英雄塔" if "疑似" not in text else "疑似英雄塔"
        confidence = "medium" if "疑似" in text else "high"
        return "hero_tower", confidence, confidence != "high", label
    if requested_type == "growth_tower":
        label = "成长塔" if "疑似" not in text else "疑似成长塔"
        confidence = "medium" if "疑似" in text else "high"
        return "growth_tower", confidence, confidence != "high", label
    if requested_type == "classified_tower":
        return "classified_tower", "high", False, "分类塔"
    if "英雄塔" in text:
        return "hero_tower", "medium", True, "疑似英雄塔"
    if "成长塔" in text or "成长" in text:
        return "growth_tower", "medium", True, "疑似成长塔"
    return "unknown", "low", True, "其他塔/未确认塔"


def build_known_tower_candidates(tables: dict[str, list[dict[str, str]]]) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for table_key, tower_type in (
        ("hero_towers", "hero_tower"),
        ("growth_towers", "growth_tower"),
        ("classified_towers", "classified_tower"),
    ):
        for row in tables.get(table_key, []):
            tower_id = row_value(row, "单位ID", "unit_id")
            key = (tower_type, tower_id)
            if not tower_id or key in seen:
                continue
            seen.add(key)
            classified_type, confidence, review, label = classify_from_row(row, tower_type)
            candidates.append(
                {
                    "tower_id": tower_id,
                    "tower_name": row_value(row, "名称", "塔名", "name") or tower_id,
                    "tower_type": classified_type,
                    "classification_label": label,
                    "classification_confidence": confidence,
                    "needs_manual_review": review,
                    "source_row": row,
                    "classification_reasons": [
                        f"来自 {table_key}",
                        row_value(row, "技能/机制"),
                        row_value(row, "备注"),
                    ],
                }
            )
    return candidates


def monster_unit_ids(tables: dict[str, list[dict[str, str]]]) -> set[str]:
    ids: set[str] = set()
    for table_key in ("raw_monsters", "clean_monsters", "clean_capture", "clean_pets"):
        for row in tables.get(table_key, []):
            unit_id = row_value(row, "单位ID", "unit_id")
            if unit_id:
                ids.add(unit_id)
    return ids


def has_attack(raw: dict[str, Any], unit_id: str) -> bool:
    weapon = raw.get("unit_weapons", {}).get(unit_id, {})
    return any(compact(weapon.get(f"{field}{slot}")) for slot in (1, 2) for field in ("atkType", "dmgplus", "dice", "sides", "cool", "rangeN"))


def nontechnical_abilities(raw: dict[str, Any], unit_id: str) -> list[str]:
    fields = raw.get("unit_abilities", {}).get(unit_id, {})
    ids = split_id_list(fields.get("abilList", "")) + split_id_list(fields.get("heroAbilList", ""))
    return [ability_id for ability_id in ids if ability_id not in TECHNICAL_ABILITY_IDS]


def build_unknown_tower_candidates(
    raw: dict[str, Any],
    tables: dict[str, list[dict[str, str]]],
    known_ids: set[str],
) -> list[dict[str, Any]]:
    excluded = monster_unit_ids(tables) | known_ids
    candidates: list[dict[str, Any]] = []
    unit_ids = set(raw.get("unit_ui", {})) | set(raw.get("unit_balance", {})) | set(raw.get("unit_weapons", {})) | set(raw.get("unit_abilities", {}))
    for unit_id in sorted(unit_ids):
        if unit_id in excluded:
            continue
        name = tower_name_from_raw(unit_id, raw)
        raw_blob = json.dumps(
            {
                "ui": raw.get("unit_ui", {}).get(unit_id, {}),
                "balance": raw.get("unit_balance", {}).get(unit_id, {}),
                "weapon": raw.get("unit_weapons", {}).get(unit_id, {}),
                "abilities": raw.get("unit_abilities", {}).get(unit_id, {}),
                "text": raw.get("unit_text", {}).get(unit_id, {}),
            },
            ensure_ascii=False,
        )
        text = f"{unit_id} {name} {raw_blob}"
        if any(word in text.lower() for word in ("dummy", "locust", "ward")) or any(word in text for word in ("马甲", "假单位")):
            continue
        looks_like_tower = "塔" in text or "tower" in text.lower()
        if not looks_like_tower:
            continue
        if not has_attack(raw, unit_id) and not nontechnical_abilities(raw, unit_id):
            continue
        row = {"单位ID": unit_id, "名称": name, "备注": "由单位/文本关键词识别，未确认"}
        classified_type, confidence, review, label = classify_from_row(row, "unknown")
        candidates.append(
            {
                "tower_id": unit_id,
                "tower_name": name,
                "tower_type": classified_type,
                "classification_label": label,
                "classification_confidence": confidence,
                "needs_manual_review": review,
                "source_row": row,
                "classification_reasons": ["名称或原始字段包含“塔/tower”关键词", "不在怪物表中", "有攻击或技能数据"],
            }
        )
    return candidates


def unit_data_for_tower(tower: dict[str, Any], raw: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    tower_id = tower["tower_id"]
    row = tower.get("source_row", {})
    raw_fields = {
        "UnitUI.slk": raw.get("unit_ui", {}).get(tower_id, {}),
        "UnitBalance.slk": raw.get("unit_balance", {}).get(tower_id, {}),
        "UnitWeapons.slk": raw.get("unit_weapons", {}).get(tower_id, {}),
        "UnitAbilities.slk": raw.get("unit_abilities", {}).get(tower_id, {}),
        "UnitStrings": raw.get("unit_text", {}).get(tower_id, {}),
    }
    ui = raw_fields["UnitUI.slk"]
    data = {
        "life": row_value(row, "生命值", "life") or raw_fields["UnitBalance.slk"].get("HP", ""),
        "armor": row_value(row, "护甲值", "armor") or raw_fields["UnitBalance.slk"].get("def", ""),
        "attack": row_value(row, "攻击力", "attack"),
        "attack_type": row_value(row, "攻击类型", "attack_type"),
        "attack_interval": row_value(row, "攻击间隔", "attack_interval"),
        "attack_range": row_value(row, "攻击范围", "attack_range"),
        "weapon_type": row_value(row, "武器类型", "weapon_type"),
        "movement": row_value(row, "移动速度", "movement") or raw_fields["UnitBalance.slk"].get("spd", ""),
        "model": row_value(row, "模型", "model") or ui.get("file", ""),
        "icon": ui.get("Art", "") or ui.get("ScoreScreenIcon", "") or ui.get("campaignIcon", ""),
        "raw_fields": raw_fields,
    }
    return data, raw_fields


def ability_rows_by_id(tables: dict[str, list[dict[str, str]]]) -> dict[str, dict[str, str]]:
    result: dict[str, dict[str, str]] = {}
    for row in tables.get("raw_abilities", []):
        ability_id = row_value(row, "技能ID", "ability_id")
        if ability_id:
            result[ability_id] = row
    return result


def tower_skill_rows_by_unit(tables: dict[str, list[dict[str, str]]]) -> dict[str, list[dict[str, str]]]:
    result: dict[str, list[dict[str, str]]] = {}
    for row in tables.get("tower_skills", []):
        unit_id = row_value(row, "单位ID", "unit_id")
        ability_id = row_value(row, "技能ID", "ability_id")
        if not unit_id or not ability_id or ability_id == "脚本":
            continue
        result.setdefault(unit_id, []).append(row)
    return result


def ability_ids_for_tower(tower_id: str, raw: dict[str, Any], skill_rows: list[dict[str, str]]) -> list[str]:
    ids = [row_value(row, "技能ID", "ability_id") for row in skill_rows]
    ids.extend(nontechnical_abilities(raw, tower_id))
    result: list[str] = []
    for ability_id in ids:
        if ability_id and ability_id not in TECHNICAL_ABILITY_IDS and ability_id not in result:
            result.append(ability_id)
    return result


def split_script_formula(value: str) -> list[dict[str, str]]:
    refs: list[dict[str, str]] = []
    for part in re.split(r"[；;]\s*", compact(value)):
        if not part:
            continue
        match = re.match(r"(\d+):\s*(.*)", part)
        if match:
            refs.append({"source_file": "war3map.j", "line": match.group(1), "code": match.group(2), "reason": "塔技能脚本公式"})
        else:
            refs.append({"source_file": "war3map.j", "line": "", "code": part, "reason": "塔技能脚本公式"})
    return refs


def script_refs_from_scan(raw: dict[str, Any], rawcodes: list[str], reason: str, limit: int = 20) -> list[dict[str, str]]:
    lines: list[str] = raw.get("script_lines", [])
    if not lines:
        return []
    needles = [item for item in rawcodes if item] + [rawcode_to_int_literal(item) for item in rawcodes if item]
    needles = [item for item in needles if item]
    refs: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for index, line in enumerate(lines):
        if not any(needle in line for needle in needles):
            continue
        start = max(0, index - 2)
        end = min(len(lines), index + 3)
        for near in range(start, end):
            snippet = lines[near].strip()
            if not snippet:
                continue
            if near != index and not any(keyword in snippet for keyword in SCRIPT_SCAN_KEYWORDS):
                continue
            key = (str(near + 1), snippet)
            if key in seen:
                continue
            seen.add(key)
            refs.append({"source_file": "war3map.j", "line": str(near + 1), "code": strip_war3_color(snippet)[:500], "reason": reason})
            if len(refs) >= limit:
                return refs
    return refs


def raw_ability_fields(ability_id: str, raw: dict[str, Any], raw_ability_rows: dict[str, dict[str, str]]) -> dict[str, Any]:
    row = raw_ability_rows.get(ability_id, {})
    fields_from_row = parse_json_dict(row_value(row, "原始字段", "raw_fields"))
    slk_fields = raw.get("ability_data", {}).get(ability_id, {})
    text_fields = raw.get("ability_text", {}).get(ability_id, {})
    mods = raw.get("ability_mods", {}).get(ability_id, {})
    return {
        "AbilityData.slk": {**slk_fields, **fields_from_row},
        "AbilityText": text_fields,
        "war3map.w3a": mods,
        "raw_ability_row": row,
    }


def source_files_for_ability(raw_fields: dict[str, Any], binding_row: dict[str, str] | None, script_refs: list[dict[str, str]]) -> list[str]:
    files: list[str] = ["Units/UnitAbilities.slk"]
    if raw_fields.get("AbilityData.slk"):
        files.append("Units/AbilityData.slk")
    if raw_fields.get("AbilityText"):
        files.append("Units/*AbilityStrings.txt")
    if raw_fields.get("war3map.w3a"):
        files.append("war3map.w3a")
    if binding_row and row_value(binding_row, "来源", "source"):
        for item in re.split(r"[;,]\s*", row_value(binding_row, "来源", "source")):
            if item and item not in files:
                files.append(item)
    if script_refs and "war3map.j" not in files:
        files.append("war3map.j")
    return files


def max_level_from_fields(fields: dict[str, Any]) -> list[str]:
    levels: set[str] = set()
    slk = fields.get("AbilityData.slk", {})
    if compact(slk.get("levels")):
        try:
            return [str(index) for index in range(1, int(float(slk["levels"])) + 1)]
        except ValueError:
            levels.add(compact(slk["levels"]))
    for key in slk:
        match = re.search(r"(\d+)$", key)
        if match:
            levels.add(match.group(1))
    for items in fields.get("war3map.w3a", {}).values():
        for item in items:
            if compact(item.get("level")):
                levels.add(compact(item.get("level")))
    return sorted(levels, key=lambda value: int(value) if value.isdigit() else 9999)


def matching_fields(fields: dict[str, str], patterns: tuple[str, ...]) -> dict[str, str]:
    result: dict[str, str] = {}
    for key, value in fields.items():
        if any(re.search(pattern, key, re.I) for pattern in patterns):
            result[key] = compact(value)
    return result


def build_skill_profile(
    tower: dict[str, Any],
    ability_id: str,
    binding_row: dict[str, str] | None,
    raw: dict[str, Any],
    raw_ability_rows: dict[str, dict[str, str]],
) -> dict[str, Any]:
    raw_fields = raw_ability_fields(ability_id, raw, raw_ability_rows)
    slk = raw_fields.get("AbilityData.slk", {})
    text_fields = raw_fields.get("AbilityText", {})
    raw_row = raw_fields.get("raw_ability_row", {})
    script_refs = []
    if binding_row:
        script_refs.extend(split_script_formula(row_value(binding_row, "脚本公式", "script_formula")))
    script_refs.extend(script_refs_from_scan(raw, [ability_id], f"命中技能ID: {ability_id}", limit=12))
    ability_name = (
        row_value(binding_row or {}, "技能名/模板", "ability_name")
        or row_value(raw_row, "技能名", "ability_name")
        or strip_war3_color(text_fields.get("Name", ""))
        or slk.get("code", "")
        or ability_id
    )
    tooltip = row_value(raw_row, "提示", "tooltip") or strip_war3_color(text_fields.get("Tip", ""))
    description = row_value(binding_row or {}, "技能说明", "description") or row_value(raw_row, "说明", "description") or strip_war3_color(text_fields.get("Ubertip", ""))
    cooldown = row_value(binding_row or {}, "冷却", "cooldown") or "；".join(f"{key}={value}" for key, value in matching_fields(slk, (r"^Cool\d+$", r"^acdn$")).items())
    range_value = row_value(binding_row or {}, "范围", "range") or "；".join(f"{key}={value}" for key, value in matching_fields(slk, (r"^Rng\d+$", r"^aran$")).items())
    area = "；".join(f"{key}={value}" for key, value in matching_fields(slk, (r"^Area\d+$", r"^aare$")).items())
    targets = row_value(binding_row or {}, "目标", "targets") or "；".join(f"{key}={value}" for key, value in matching_fields(slk, (r"^targs\d+$", r"^atar$")).items())
    mana_cost = "；".join(f"{key}={value}" for key, value in matching_fields(slk, (r"^Cost\d+$", r"mana", r"Mana")).items())
    damage_fields = matching_fields(slk, (r"^Data[A-Z]\d+$", r"^Dur\d+$", r"^HeroDur\d+$", r"^UnitID\d+$", r"damage", r"chance", r"bonus"))
    if binding_row and row_value(binding_row, "伤害/数值", "value"):
        damage_fields.setdefault("binding_summary", row_value(binding_row, "伤害/数值", "value"))
    confidence = "high" if slk or raw_row else "low"
    needs_review = False
    if script_refs:
        confidence = "medium" if confidence == "high" else "low"
        needs_review = True
    if not slk and not raw_row:
        needs_review = True
    return {
        "ability_id": ability_id,
        "ability_name": ability_name,
        "ability_type": slk.get("code", ""),
        "levels": max_level_from_fields(raw_fields),
        "tooltip": tooltip,
        "description": description,
        "cooldown": cooldown,
        "mana_cost": mana_cost,
        "range": range_value,
        "area": area,
        "targets": targets,
        "damage_or_value_fields": damage_fields,
        "raw_fields": raw_fields,
        "source_files": source_files_for_ability(raw_fields, binding_row, script_refs),
        "script_evidence_refs": script_refs,
        "confidence": confidence,
        "needs_manual_review": needs_review,
    }


def build_upgrade_or_growth(tower: dict[str, Any], raw_fields: dict[str, Any], tower_refs: list[dict[str, str]]) -> dict[str, Any]:
    balance = raw_fields.get("UnitBalance.slk", {})
    upgrades = split_id_list(balance.get("upgrades", ""))
    growth_rules: list[str] = []
    mechanism = row_value(tower.get("source_row", {}), "技能/机制", "mechanism")
    if mechanism:
        growth_rules.append(mechanism)
    if tower.get("tower_type") == "growth_tower":
        growth_rules.append("分类来自成长塔脚本/文本线索，成长细节需人工核对脚本")
    return {
        "upgrade_path": upgrades,
        "growth_rules": growth_rules,
        "related_upgrades": upgrades,
        "script_evidence_refs": tower_refs,
    }


def build_profile(
    tower: dict[str, Any],
    version: str,
    raw: dict[str, Any],
    tables: dict[str, list[dict[str, str]]],
) -> dict[str, Any]:
    unit_data, unit_raw = unit_data_for_tower(tower, raw)
    skill_rows_by_unit = tower_skill_rows_by_unit(tables)
    raw_ability_rows = ability_rows_by_id(tables)
    binding_rows = skill_rows_by_unit.get(tower["tower_id"], [])
    binding_by_ability = {row_value(row, "技能ID", "ability_id"): row for row in binding_rows}
    ability_ids = ability_ids_for_tower(tower["tower_id"], raw, binding_rows)
    tower_script_refs = []
    script_line = row_value(tower.get("source_row", {}), "脚本行", "script_line")
    if script_line:
        tower_script_refs.append({"source_file": "war3map.j", "line": script_line, "code": "", "reason": "塔分类脚本行"})
    tower_script_refs.extend(script_refs_from_scan(raw, [tower["tower_id"]], f"命中塔ID: {tower['tower_id']}", limit=20))
    skills = [
        build_skill_profile(tower, ability_id, binding_by_ability.get(ability_id), raw, raw_ability_rows)
        for ability_id in ability_ids
    ]
    needs_review = bool(tower.get("needs_manual_review")) or any(skill["needs_manual_review"] for skill in skills)
    notes = [item for item in tower.get("classification_reasons", []) if item]
    if not skills:
        notes.append("未读取到非技术技能，需要人工确认是否为塔或是否仅依赖触发器")
        needs_review = True
    return {
        "version": version,
        "tower_id": tower["tower_id"],
        "tower_name": tower["tower_name"],
        "tower_type": tower["tower_type"],
        "classification_label": tower.get("classification_label", ""),
        "classification_confidence": tower.get("classification_confidence", "low"),
        "needs_manual_review": needs_review,
        "unit_data": unit_data,
        "skills": skills,
        "upgrade_or_growth": build_upgrade_or_growth(tower, unit_raw, tower_script_refs),
        "script_evidence": tower_script_refs + [ref for skill in skills for ref in skill["script_evidence_refs"]],
        "notes": notes,
    }


def profile_markdown(profile: dict[str, Any]) -> str:
    lines = [
        f"# {profile['tower_name']} ({profile['tower_id']})",
        "",
        f"- 版本: {profile['version']}",
        f"- 类型: {profile['tower_type']} / {profile.get('classification_label', '')}",
        f"- 可信度: {profile['classification_confidence']}",
        f"- 需要人工核对: {profile['needs_manual_review']}",
        f"- 技能数量: {len(profile.get('skills', []))}",
        "",
        "## 单位数据",
        f"- 生命: {profile['unit_data'].get('life', '')}",
        f"- 攻击: {profile['unit_data'].get('attack', '')}",
        f"- 攻击类型: {profile['unit_data'].get('attack_type', '')}",
        f"- 攻击间隔: {profile['unit_data'].get('attack_interval', '')}",
        f"- 攻击范围: {profile['unit_data'].get('attack_range', '')}",
        "",
        "## 技能",
    ]
    for skill in profile.get("skills", []):
        lines.extend(
            [
                f"### {skill.get('ability_name', '')} ({skill.get('ability_id', '')})",
                f"- 冷却: {skill.get('cooldown', '')}",
                f"- 范围: {skill.get('range', '')}",
                f"- 目标: {skill.get('targets', '')}",
                f"- 数值字段: {json.dumps(skill.get('damage_or_value_fields', {}), ensure_ascii=False)}",
                f"- 来源: {', '.join(skill.get('source_files', []))}",
                f"- 可信度: {skill.get('confidence', '')}",
                f"- 需要人工核对: {skill.get('needs_manual_review', False)}",
                "",
            ]
        )
    return "\n".join(lines).rstrip() + "\n"


def evidence_markdown(profile: dict[str, Any]) -> str:
    lines = [f"# 脚本证据 - {profile['tower_name']} ({profile['tower_id']})", ""]
    refs = profile.get("script_evidence", [])
    if not refs:
        lines.append("未收集到脚本证据。")
    for ref in refs:
        lines.append(f"## {ref.get('source_file', '')}:{ref.get('line', '')} - {ref.get('reason', '')}")
        code = compact(ref.get("code"))
        if code:
            lines.extend(["```jass", code, "```", ""])
        else:
            lines.append("仅记录脚本行号，需人工打开 war3map.j 核对。")
            lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def raw_skill_rows_for_profile(profile: dict[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for skill in profile.get("skills", []):
        slk = skill.get("raw_fields", {}).get("AbilityData.slk", {})
        for field, value in sorted(slk.items()):
            match = re.search(r"(\d+)$", field)
            rows.append(
                {
                    "version": profile["version"],
                    "tower_id": profile["tower_id"],
                    "tower_name": profile["tower_name"],
                    "ability_id": skill["ability_id"],
                    "ability_name": skill["ability_name"],
                    "level": match.group(1) if match else "",
                    "raw_field": field,
                    "raw_value": value,
                    "source_file": "Units/AbilityData.slk",
                    "source_line": "",
                    "confidence": skill["confidence"],
                }
            )
        for field, value in sorted(skill.get("raw_fields", {}).get("AbilityText", {}).items()):
            rows.append(
                {
                    "version": profile["version"],
                    "tower_id": profile["tower_id"],
                    "tower_name": profile["tower_name"],
                    "ability_id": skill["ability_id"],
                    "ability_name": skill["ability_name"],
                    "level": "",
                    "raw_field": field,
                    "raw_value": value,
                    "source_file": "Units/*AbilityStrings.txt",
                    "source_line": "",
                    "confidence": skill["confidence"],
                }
            )
        for field, values in sorted(skill.get("raw_fields", {}).get("war3map.w3a", {}).items()):
            for item in values:
                rows.append(
                    {
                        "version": profile["version"],
                        "tower_id": profile["tower_id"],
                        "tower_name": profile["tower_name"],
                        "ability_id": skill["ability_id"],
                        "ability_name": skill["ability_name"],
                        "level": compact(item.get("level")),
                        "raw_field": field,
                        "raw_value": compact(item.get("value")),
                        "source_file": "war3map.w3a",
                        "source_line": "",
                        "confidence": skill["confidence"],
                    }
                )
        for ref in skill.get("script_evidence_refs", []):
            rows.append(
                {
                    "version": profile["version"],
                    "tower_id": profile["tower_id"],
                    "tower_name": profile["tower_name"],
                    "ability_id": skill["ability_id"],
                    "ability_name": skill["ability_name"],
                    "level": "",
                    "raw_field": ref.get("reason", "script_evidence"),
                    "raw_value": ref.get("code", ""),
                    "source_file": ref.get("source_file", "war3map.j"),
                    "source_line": ref.get("line", ""),
                    "confidence": "medium",
                }
            )
    return rows


def write_profile_files(profile: dict[str, Any], profiles_dir: Path) -> Path:
    folder = profiles_dir / TOWER_DIRS.get(profile["tower_type"], "unknown_towers") / f"{safe_segment(profile['tower_id'])}_{safe_segment(profile['tower_name'])}"
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / "tower_profile.json", profile)
    write_json(folder / "unit_raw.json", profile["unit_data"].get("raw_fields", {}))
    write_json(folder / "skills_raw.json", [skill.get("raw_fields", {}) for skill in profile.get("skills", [])])
    (folder / "tower_profile.md").write_text(profile_markdown(profile), encoding="utf-8")
    (folder / "script_evidence.md").write_text(evidence_markdown(profile), encoding="utf-8")
    return folder


def generate_tower_profiles(
    analyzer: Any,
    raw_dir: Path,
    tables: dict[str, list[dict[str, str]]],
    version: str,
    profiles_dir: Path,
    tables_dir: Path,
) -> dict[str, int]:
    raw = load_raw_sources(analyzer, raw_dir)
    candidates = build_known_tower_candidates(tables)
    known_ids = {item["tower_id"] for item in candidates}
    candidates.extend(build_unknown_tower_candidates(raw, tables, known_ids))

    index_rows: list[dict[str, Any]] = []
    binding_rows: list[dict[str, Any]] = []
    raw_rows: list[dict[str, Any]] = []
    profile_count = 0
    manual_review_count = 0
    type_counts = {
        "hero_tower": 0,
        "growth_tower": 0,
        "classified_tower": 0,
        "unknown": 0,
    }

    for tower in candidates:
        profile = build_profile(tower, version, raw, tables)
        profile_folder = write_profile_files(profile, profiles_dir)
        profile_count += 1
        type_counts[profile["tower_type"]] = type_counts.get(profile["tower_type"], 0) + 1
        if profile["needs_manual_review"]:
            manual_review_count += 1
        index_rows.append(
            {
                "version": version,
                "tower_id": profile["tower_id"],
                "tower_name": profile["tower_name"],
                "tower_type": profile["tower_type"],
                "skill_count": len(profile["skills"]),
                "confidence": profile["classification_confidence"],
                "needs_manual_review": str(profile["needs_manual_review"]).lower(),
                "profile_path": str(profile_folder),
            }
        )
        for skill in profile["skills"]:
            binding_rows.append(
                {
                    "version": version,
                    "tower_id": profile["tower_id"],
                    "tower_name": profile["tower_name"],
                    "tower_type": profile["tower_type"],
                    "ability_id": skill["ability_id"],
                    "ability_name": skill["ability_name"],
                    "bind_source": "; ".join(skill["source_files"]),
                    "confidence": skill["confidence"],
                    "needs_manual_review": str(skill["needs_manual_review"]).lower(),
                }
            )
        raw_rows.extend(raw_skill_rows_for_profile(profile))

    write_csv(
        tables_dir / "tower_profiles_index.csv",
        index_rows,
        ["version", "tower_id", "tower_name", "tower_type", "skill_count", "confidence", "needs_manual_review", "profile_path"],
    )
    write_csv(
        tables_dir / "tower_skill_bindings.csv",
        binding_rows,
        ["version", "tower_id", "tower_name", "tower_type", "ability_id", "ability_name", "bind_source", "confidence", "needs_manual_review"],
    )
    write_csv(
        tables_dir / "tower_skill_raw.csv",
        raw_rows,
        ["version", "tower_id", "tower_name", "ability_id", "ability_name", "level", "raw_field", "raw_value", "source_file", "source_line", "confidence"],
    )

    return {
        "profile_count": profile_count,
        "hero_tower_count": type_counts.get("hero_tower", 0),
        "growth_tower_count": type_counts.get("growth_tower", 0),
        "classified_tower_count": type_counts.get("classified_tower", 0),
        "unknown_tower_count": type_counts.get("unknown", 0),
        "manual_review_count": manual_review_count,
        "tower_profiles_index_rows": len(index_rows),
        "tower_skill_bindings_rows": len(binding_rows),
        "tower_skill_raw_rows": len(raw_rows),
    }
