#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Build player-facing hero tower skill descriptions.

This script does not parse the map from scratch. It reads the existing hero
tower skill profiles and turns them into a cleaner database that can later be
used for version diffs.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]


LABELS = {
    "title": "\u82f1\u96c4\u5854\u73a9\u5bb6\u6280\u80fd\u8d44\u6599\u5e93",
    "source_note": "\u53e3\u5f84\uff1a\u4ee5\u73a9\u5bb6\u80fd\u770b\u61c2\u7684\u6280\u80fd\u6548\u679c\u4e3a\u4e3b\uff0c\u5e95\u5c42\u4fdd\u7559\u6280\u80fdID\u3001\u516c\u5f0f\u548c\u539f\u59cb\u6570\u636e\u7528\u4e8e\u7248\u672c\u5bf9\u6bd4\u3002",
    "not_found_prompt": "\u672a\u5728\u89e3\u5305\u6587\u672c\u4e2d\u627e\u5230\uff0c\u9700\u8981\u6e38\u620f\u622a\u56fe\u8865\u3002",
    "needs_review": "\u9700\u8981\u4eba\u5de5\u6838\u5bf9",
    "confirmed": "\u5df2\u627e\u5230",
    "none": "\u672a\u89e3\u6790\u5230",
    "yes": "\u662f",
    "no": "\u5426",
    "low": "\u4f4e",
    "medium": "\u4e2d",
    "high": "\u9ad8",
}


ATTACK_TYPE_CN = {
    "ATTACK_TYPE_PIERCE": "\u7a7f\u523a",
    "ATTACK_TYPE_MELEE": "\u7269\u7406/\u666e\u901a",
    "ATTACK_TYPE_CHAOS": "\u6df7\u4e71",
    "ATTACK_TYPE_MAGIC": "\u9b54\u6cd5",
    "ATTACK_TYPE_HERO": "\u82f1\u96c4",
    "ATTACK_TYPE_NORMAL": "\u666e\u901a",
    "ATTACK_TYPE_SIEGE": "\u653b\u57ce",
}


STAT_CN = {
    "bj_HEROSTAT_AGI": "\u654f\u6377",
    "bj_HEROSTAT_STR": "\u529b\u91cf",
    "bj_HEROSTAT_INT": "\u667a\u529b",
}


WATER_TOWER_ID = "h04N"
TOTEM_TOWER_ID = "h06L"


@dataclass
class SkillText:
    ability_id: str
    field: str
    text: str
    source_file: str
    source_line: str
    is_dynamic: str


def compact(value: Any) -> str:
    text = "" if value is None else str(value)
    text = text.replace("\x00", "")
    text = text.replace("|n", " ").replace("\\n", " ")
    text = re.sub(r"\|c[0-9a-fA-F]{8}", "", text)
    text = text.replace("|r", "").replace("|R", "")
    return re.sub(r"\s+", " ", text).strip().strip('"')


def clean_player_text(value: Any) -> str:
    text = compact(value)
    text = re.sub(r"\s*\u5929\u8d4b\uff1a\[\][*]+\{.*$", "", text)
    text = re.sub(r"\{[A-Za-z_][^{}]*\}", "", text)
    return compact(text)


def sanitize_filename(value: str) -> str:
    text = compact(value)
    text = re.sub(r'[<>:"/\\|?*\x00-\x1F]', "_", text)
    text = re.sub(r"\s+", "_", text).strip("._ ")
    return text or "unknown"


def parse_unit_string_sections(path: Path) -> dict[str, dict[str, str]]:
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
            sections[current][key.strip()] = compact(value)
    return sections


def load_skill_text_library(path: Path) -> dict[str, list[SkillText]]:
    result: dict[str, list[SkillText]] = {}
    if not path.exists():
        return result
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            ability_id = row.get("ability_id", "").strip()
            text = compact(row.get("text", ""))
            if not ability_id or not text:
                continue
            item = SkillText(
                ability_id=ability_id,
                field=row.get("field", ""),
                text=text,
                source_file=row.get("source_file", ""),
                source_line=row.get("source_line", ""),
                is_dynamic=row.get("is_dynamic", ""),
            )
            result.setdefault(ability_id, []).append(item)
    return result


def decode_map_text(path: Path) -> str:
    """地图文本可能是 UTF-8 或中文编码，逐个尝试，避免读脚本时乱码。"""
    if not path.exists():
        return ""
    raw = path.read_bytes()
    for encoding in ("utf-8", "utf-8-sig", "gb18030", "big5", "latin1"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def jass_literal_to_rawcode(literal: str) -> str:
    text = literal.strip().removeprefix("$")
    if len(text) != 8:
        return ""
    try:
        return int(text, 16).to_bytes(4, "big").decode("latin1")
    except Exception:
        return ""


def rawcodes_in_text(text: str) -> list[str]:
    result: list[str] = []
    for literal in re.findall(r"\$[0-9A-Fa-f]{8}", text):
        rawcode = jass_literal_to_rawcode(literal)
        if rawcode and rawcode not in result:
            result.append(rawcode)
    return result


def ability_ids_in_text(text: str) -> list[str]:
    return [rawcode for rawcode in rawcodes_in_text(text) if rawcode.startswith("A")]


def split_script_functions(script_text: str) -> list[dict[str, Any]]:
    functions: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for line_number, line in enumerate(script_text.splitlines(), start=1):
        match = re.match(r"\s*function\s+([A-Za-z0-9_]+)\s+takes\b", line)
        if match:
            current = {"name": match.group(1), "start_line": line_number, "end_line": line_number, "lines": []}
        if current is not None:
            current["lines"].append({"line": line_number, "text": line})
            current["end_line"] = line_number
        if current is not None and line.strip() == "endfunction":
            text = "\n".join(item["text"] for item in current["lines"])
            current["text"] = text
            current["ability_ids"] = sorted(set(ability_ids_in_text(text)))
            functions.append(current)
            current = None
    return functions


def functions_for_ability(functions: list[dict[str, Any]], ability_id: str) -> list[dict[str, Any]]:
    related: list[dict[str, Any]] = []
    indexes: set[int] = set()
    for index, function in enumerate(functions):
        if ability_id not in function.get("ability_ids", []):
            continue
        text = function.get("text", "")
        # Learning functions say which ability is gained. They are useful for
        # evidence, but not for player-facing effect text unless they also do
        # actual work such as damage, summons, or level changes.
        if "UnitAddAbility" in text and not any(token in text for token in ("UnitDamage", "CreateNUnits", "SetUnitAbilityLevel", "Issue")):
            continue
        indexes.add(index)
        if "returns boolean" in text and index + 1 < len(functions):
            indexes.add(index + 1)
    for index in sorted(indexes):
        related.append(functions[index])
    return related[:8]


def join_unique(values: list[str]) -> str:
    seen: list[str] = []
    for value in values:
        text = compact(value)
        if text and text not in seen:
            seen.append(text)
    return "\u3001".join(seen)


def ability_prompt(ability_id: str, skill_texts: dict[str, list[SkillText]], ability: dict[str, Any] | None = None) -> dict[str, Any]:
    texts = skill_texts.get(ability_id, [])
    if texts:
        primary = texts[0]
        return {
            "status": "found",
            "text": clean_player_text(primary.text),
            "source": f"{primary.source_file}:{primary.source_line}".rstrip(":"),
            "all_texts": [item.__dict__ for item in texts],
        }
    ability = ability or {}
    description = compact(ability.get("description", ""))
    if description:
        return {"status": "found", "text": clean_player_text(description), "source": "profile.description", "all_texts": []}
    dynamic = ability.get("dynamic_descriptions") or []
    dynamic_texts = [compact(item.get("text", "")) for item in dynamic if compact(item.get("text", ""))]
    if dynamic_texts:
        return {"status": "found", "text": clean_player_text(dynamic_texts[0]), "source": "profile.dynamic", "all_texts": dynamic}
    return {"status": "missing", "text": LABELS["not_found_prompt"], "source": "", "all_texts": []}


def split_top_level_args(text: str) -> list[str]:
    args: list[str] = []
    current: list[str] = []
    depth = 0
    in_string = False
    for char in text:
        if char == '"':
            in_string = not in_string
            current.append(char)
        elif not in_string and char == "(":
            depth += 1
            current.append(char)
        elif not in_string and char == ")":
            depth = max(0, depth - 1)
            current.append(char)
        elif not in_string and char == "," and depth == 0:
            args.append("".join(current).strip())
            current = []
        else:
            current.append(char)
    if current:
        args.append("".join(current).strip())
    return args


def extract_damage_amount(formula: str) -> str:
    match = re.search(r"(UnitDamage(?:TargetBJ|PointLoc))\((.*)\)", formula or "")
    if not match:
        return ""
    args = split_top_level_args(match.group(2))
    if match.group(1) == "UnitDamageTargetBJ" and len(args) >= 3:
        return args[2]
    if match.group(1) == "UnitDamagePointLoc" and len(args) >= 5:
        return args[4]
    return ""


def clean_formula_expression(expression: str) -> str:
    text = compact(expression).replace(" ", "")
    if not text:
        return ""
    if re.fullmatch(r"[0-9]+(?:\.0*)?\.?", text):
        value = text.rstrip(".")
        if value.endswith(".0"):
            value = value[:-2]
        return f"\u56fa\u5b9a {value}"
    replacements = {
        "GetHeroAgi(": "\u654f\u6377(",
        "GetHeroStr(": "\u529b\u91cf(",
        "GetHeroInt(": "\u667a\u529b(",
        "GetAttacker()": "\u653b\u51fb\u8005",
        "GetTriggerUnit()": "\u89e6\u53d1\u5355\u4f4d",
        "GetSpellAbilityUnit()": "\u65bd\u6cd5\u5355\u4f4d",
        "GetAttackedUnitBJ()": "\u88ab\u653b\u51fb\u76ee\u6807",
    }
    for source, target in replacements.items():
        text = text.replace(source, target)
    for raw, cn in STAT_CN.items():
        text = re.sub(r"I2R\(GetHeroStatBJ\(" + raw + r",[^)]*?\)\)", cn, text)
        text = re.sub(r"GetHeroStatBJ\(" + raw + r",[^)]*?\)", cn, text)
    text = re.sub(r"GetUnitAbilityLevelSwapped\([^)]*?\)", "\u6280\u80fd\u7b49\u7ea7", text)
    text = re.sub(r"GetHeroLevel\([^)]*?\)", "\u82f1\u96c4\u7b49\u7ea7", text)
    text = re.sub(r"[A-Za-z_][A-Za-z0-9_]*\[GetConvertedPlayerId\([^)]*?\)\]", "\u811a\u672c\u53d8\u91cf", text)
    text = text.replace("I2R(", "(").replace("*", " x ").replace("/", " / ")
    text = text.replace("false", "").replace("true", "")
    text = re.sub(r"\(([^()]+)\)", r"\1", text)
    text = re.sub(r"(\d+)\.(?=[^0-9]|$)", r"\1", text)
    text = text.strip(" ,")
    if "Get" in text or "$" in text:
        return "\u811a\u672c\u516c\u5f0f\uff08\u9700\u8fdb\u4e00\u6b65\u7ffb\u8bd1\uff09"
    return text[:120] + ("..." if len(text) > 120 else "")


def summarize_damage_outputs(outputs: list[dict[str, Any]]) -> list[dict[str, str]]:
    summary: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()
    for item in outputs or []:
        attack_type = item.get("attack_type_cn") or ATTACK_TYPE_CN.get(item.get("attack_type", ""), item.get("attack_type", ""))
        damage_type = str(item.get("damage_type", "")).replace("DAMAGE_TYPE_", "")
        formula = clean_formula_expression(extract_damage_amount(item.get("formula", "")))
        key = (attack_type, damage_type, formula)
        if key in seen:
            continue
        seen.add(key)
        summary.append(
            {
                "attack_type": attack_type,
                "damage_type": damage_type,
                "formula": formula,
                "range": extract_damage_range(item.get("formula", "")),
                "confidence": item.get("confidence", ""),
            }
        )
    return summary


def extract_damage_range(formula: str) -> str:
    match = re.search(r"UnitDamagePointLoc\([^,]+,[^,]+,([^,]+),", formula or "")
    if not match:
        return ""
    return compact(match.group(1)).rstrip(".")


def summarize_damage_from_text(text: str, confidence: str = "medium") -> list[dict[str, str]]:
    outputs: list[dict[str, str]] = []
    for line in text.splitlines():
        if "UnitDamage" not in line:
            continue
        attack_match = re.search(r"\bATTACK_TYPE_[A-Z_]+\b", line)
        if not attack_match:
            continue
        damage_match = re.search(r"\bDAMAGE_TYPE_[A-Z_]+\b", line)
        attack_type = ATTACK_TYPE_CN.get(attack_match.group(0), attack_match.group(0))
        outputs.append(
            {
                "attack_type": attack_type,
                "damage_type": damage_match.group(0).replace("DAMAGE_TYPE_", "") if damage_match else "",
                "formula": clean_formula_expression(extract_damage_amount(line)),
                "range": extract_damage_range(line),
                "confidence": confidence,
            }
        )
    unique: list[dict[str, str]] = []
    seen: set[tuple[str, str, str, str]] = set()
    for item in outputs:
        marker = (item["attack_type"], item["damage_type"], item["formula"], item["range"])
        if marker in seen:
            continue
        seen.add(marker)
        unique.append(item)
    return unique


def probability_phrases(text: str) -> list[str]:
    phrases: list[str] = []
    for start, end, _target in re.findall(r"GetRandomInt\((\d+),(\d+)\)==(\d+)", text):
        try:
            denominator = int(end) - int(start) + 1
            if denominator > 0:
                percent = int(round(100 / denominator))
                phrase = f"{percent}%\u51e0\u7387"
                if phrase not in phrases:
                    phrases.append(phrase)
        except ValueError:
            continue
    return phrases


def summon_phrases(text: str) -> list[str]:
    phrases: list[str] = []
    pattern = re.compile(r"CreateNUnits(?:AtLocFacingLocBJ|AtLoc)?\(([^,]+),(\$[0-9A-Fa-f]{8})")
    for count_expr, literal in pattern.findall(text):
        rawcode = jass_literal_to_rawcode(literal)
        if not rawcode or rawcode == "ovln":
            continue
        count = compact(count_expr)
        phrase = f"\u53ec\u5524 {rawcode}" if count in ("1", "1.") else f"\u53ec\u5524 {count} \u4e2a {rawcode}"
        if phrase not in phrases:
            phrases.append(phrase)
    return phrases


def summon_threshold_phrases(text: str) -> list[str]:
    phrases: list[str] = []
    lines = text.splitlines()
    stat_pattern = re.compile(
        r"if\s+GetHeroStatBJ\((bj_HEROSTAT_(?:AGI|STR|INT)),[^,]+,false\)\s*([<>]=?)\s*(\d+)\s+then"
    )
    summon_pattern = re.compile(r"CreateNUnits(?:AtLocFacingLocBJ|AtLoc)?\(([^,]+),(\$[0-9A-Fa-f]{8})")
    for index, line in enumerate(lines):
        summon_match = summon_pattern.search(line)
        if not summon_match:
            continue
        rawcode = jass_literal_to_rawcode(summon_match.group(2))
        if not rawcode or rawcode == "ovln":
            continue
        condition = ""
        for previous in reversed(lines[max(0, index - 4) : index]):
            stat_match = stat_pattern.search(previous)
            if stat_match:
                stat_name = STAT_CN.get(stat_match.group(1), stat_match.group(1))
                operator = stat_match.group(2).replace(">=", "\u2265").replace("<=", "\u2264")
                condition = f"{stat_name}{operator}{stat_match.group(3)}"
                break
        if condition:
            phrase = f"{condition}\uff1a\u53ec\u5524 {rawcode}"
            if phrase not in phrases:
                phrases.append(phrase)
    return phrases


def clean_duration_expression(expression: str) -> str:
    text = compact(expression).replace(" ", "")
    if re.fullmatch(r"\d+(?:\.\d+)?\.?", text):
        return text.rstrip(".")
    text = text.replace("I2R(", "(")
    text = re.sub(r"[A-Za-z_][A-Za-z0-9_]*\[GetConvertedPlayerId\([^)]*?\)\]", "\u811a\u672c\u53d8\u91cf", text)
    text = re.sub(r"\b[A-Za-z_][A-Za-z0-9_]*\[[^\]]+\]", "\u811a\u672c\u53d8\u91cf", text)
    text = re.sub(r"(\d+)\.(?=[^0-9]|$)", r"\1", text)
    text = re.sub(r"\(([^()]+)\)", r"\1", text)
    if "Get" in text or "$" in text:
        return "\u811a\u672c\u516c\u5f0f"
    return text


def duration_phrases(text: str) -> list[str]:
    phrases: list[str] = []
    for value in re.findall(r"UnitApplyTimedLifeBJ\(([^,]+)", text):
        clean = clean_duration_expression(value)
        phrase = f"\u6301\u7eed {clean} \u79d2"
        if phrase not in phrases:
            phrases.append(phrase)
    return phrases


def level_phrases(text: str) -> list[str]:
    phrases: list[str] = []
    for literal, expression in re.findall(r"SetUnitAbilityLevelSwapped\((\$[0-9A-Fa-f]{8}),[^,]+,([^)]+)\)", text):
        ability_id = jass_literal_to_rawcode(literal)
        translated = clean_formula_expression(expression)
        phrase = f"\u8bbe\u7f6e {ability_id} \u7b49\u7ea7 = {translated}"
        if ability_id and phrase not in phrases:
            phrases.append(phrase)
    return phrases[:6]


def buff_condition_phrases(text: str) -> list[str]:
    phrases: list[str] = []
    for literal in re.findall(r"UnitHasBuffBJ\([^,]+,(\$[0-9A-Fa-f]{8})\)", text):
        buff_id = jass_literal_to_rawcode(literal)
        if buff_id:
            phrases.append(f"\u76ee\u6807\u5e26\u6709 {buff_id} \u72b6\u6001\u65f6")
    return phrases


def trigger_phrase(text: str) -> str:
    if "EVENT_PLAYER_UNIT_ATTACKED" in text or "GetAttacker()" in text:
        return "\u653b\u51fb\u65f6\u89e6\u53d1"
    if "EVENT_PLAYER_UNIT_SPELL_EFFECT" in text or "EVENT_PLAYER_UNIT_SPELL_CAST" in text or "GetSpellAbilityId()" in text:
        return "\u65bd\u653e\u6280\u80fd\u65f6\u89e6\u53d1"
    if "EVENT_PLAYER_UNIT_SPELL_FINISH" in text:
        return "\u6280\u80fd\u7ed3\u675f\u65f6\u89e6\u53d1"
    return "\u811a\u672c\u89e6\u53d1"


def summarize_script_functions_for_player(functions: list[dict[str, Any]]) -> dict[str, Any]:
    text = "\n".join(function.get("text", "") for function in functions)
    parts: list[str] = [trigger_phrase(text)]
    threshold_summons = summon_threshold_phrases(text)
    collectors = [probability_phrases, buff_condition_phrases]
    if threshold_summons:
        for phrase in threshold_summons:
            if phrase not in parts:
                parts.append(phrase)
    else:
        collectors.append(summon_phrases)
    collectors.extend([duration_phrases, level_phrases])
    for collector in collectors:
        for phrase in collector(text):
            if phrase not in parts:
                parts.append(phrase)
    damage_summary = summarize_damage_from_text(text)
    if damage_summary:
        first = damage_summary[0]
        damage_text = first["formula"]
        attack = first["attack_type"]
        damage_type = first["damage_type"]
        range_text = f"\uff0c\u8303\u56f4 {first['range']}" if first.get("range") else ""
        parts.append(f"\u9020\u6210 {damage_text} {attack}/{damage_type} \u4f24\u5bb3{range_text}")
    return {
        "effect_text": "\uff1b".join([part for part in parts if part]),
        "damage_summary": damage_summary,
        "key_values": {
            "\u89e6\u53d1": parts[0] if parts else "",
            "\u811a\u672c\u51fd\u6570": "\u3001".join(function.get("name", "") for function in functions if function.get("name")),
        },
    }


def ability_lookup(profile: dict[str, Any]) -> dict[str, dict[str, Any]]:
    lookup: dict[str, dict[str, Any]] = {}
    for key in ("child_abilities", "learned_abilities"):
        for ability in profile.get(key) or []:
            ability_id = ability.get("ability_id", "")
            if ability_id:
                lookup[ability_id] = ability
    return lookup


def learn_pairs(profile: dict[str, Any]) -> list[dict[str, str]]:
    actions = profile.get("learn_actions") or []
    if actions:
        return [
            {
                "trigger_ability_id": action.get("trigger_ability_id", ""),
                "learned_ability_id": action.get("learned_ability_id", ""),
            }
            for action in actions
        ]
    child_ids = profile.get("child_ability_ids") or []
    learned_ids = profile.get("learned_ability_ids") or profile.get("learned_output_skills") or []
    pairs: list[dict[str, str]] = []
    for index, child_id in enumerate(child_ids):
        learned_id = learned_ids[index] if index < len(learned_ids) else ""
        pairs.append({"trigger_ability_id": child_id, "learned_ability_id": learned_id})
    return pairs


def tower_unit_text(profile: dict[str, Any], unit_texts: dict[str, dict[str, str]]) -> dict[str, str]:
    tower_id = profile.get("tower_id", "")
    fields = unit_texts.get(tower_id, {})
    return {
        "name": compact(fields.get("Name", "")) or profile.get("tower_name", ""),
        "tip": compact(fields.get("Tip", "")),
        "ubertip": compact(fields.get("Ubertip", "")),
    }


def build_generic_skill_record(
    index: int,
    pair: dict[str, str],
    profile: dict[str, Any],
    skill_texts: dict[str, list[SkillText]],
    script_summary: dict[str, Any] | None = None,
) -> dict[str, Any]:
    lookup = ability_lookup(profile)
    trigger_id = pair.get("trigger_ability_id", "")
    learned_id = pair.get("learned_ability_id", "")
    trigger_prompt = ability_prompt(trigger_id, skill_texts, lookup.get(trigger_id))
    learned_prompt = ability_prompt(learned_id, skill_texts, lookup.get(learned_id)) if learned_id else {"status": "missing", "text": "", "source": "", "all_texts": []}
    prompt_text = learned_prompt["text"] if learned_prompt.get("status") == "found" else trigger_prompt["text"]
    prompt_status = "found" if learned_prompt.get("status") == "found" or trigger_prompt.get("status") == "found" else "missing"
    raw_fields = (lookup.get(learned_id) or lookup.get(trigger_id) or {}).get("raw_fields", {})
    key_values = {
        key: raw_fields.get(key)
        for key in ("levels", "Cool1", "DataA1", "DataB1", "DataC1", "DataD1", "Area1", "Rng1", "Dur1", "targs1")
        if raw_fields.get(key) not in (None, "", "_")
    }
    merged_key_values: dict[str, Any] = {}
    if script_summary:
        merged_key_values.update(script_summary.get("key_values") or {})
    merged_key_values.update(key_values)
    script_effect = compact((script_summary or {}).get("effect_text", ""))
    damage_summary = (script_summary or {}).get("damage_summary") or []
    if prompt_status == "found" and prompt_text and prompt_text != LABELS["not_found_prompt"]:
        effect_summary = prompt_text
    else:
        effect_summary = script_effect or generic_effect_summary(prompt_status, key_values)
    confidence = "medium" if script_effect or damage_summary else profile.get("confidence", "medium")
    return {
        "skill_index": index,
        "skill_display_name": f"{trigger_id} -> {learned_id}" if learned_id else trigger_id,
        "trigger_ability_id": trigger_id,
        "learned_ability_id": learned_id,
        "game_prompt_status": prompt_status,
        "game_prompt": prompt_text,
        "actual_effect_summary": effect_summary,
        "damage_summary": damage_summary,
        "key_values": merged_key_values,
        "script_effect_status": "found" if script_effect or damage_summary else "missing",
        "confidence": confidence,
        "needs_manual_review": True,
        "review_notes": [
            "\u6280\u80fd\u6309\u94ae\u540d\u79f0\u548c\u6e38\u620f\u5185\u63d0\u793a\u9700\u8981\u7528\u622a\u56fe\u6838\u5bf9\u3002",
            "\u811a\u672c\u6548\u679c\u5df2\u5c3d\u91cf\u7ffb\u8bd1\u4e3a\u73a9\u5bb6\u6587\u5b57\uff1b\u542b\u201c\u9700\u8fdb\u4e00\u6b65\u7ffb\u8bd1\u201d\u7684\u516c\u5f0f\u9700\u4eba\u5de5\u6838\u5bf9\u3002",
        ],
    }


def generic_effect_summary(prompt_status: str, key_values: dict[str, str]) -> str:
    if prompt_status == "found":
        return "\u4ee5\u6e38\u620f\u5185\u63d0\u793a\u4e3a\u4e3b\uff0c\u5b9e\u9645\u6570\u503c\u89c1\u4e0b\u65b9\u5173\u952e\u6570\u503c\u548c\u4f24\u5bb3\u6458\u8981\u3002"
    if key_values:
        return "\u672a\u627e\u5230\u6280\u80fd\u63d0\u793a\u539f\u6587\uff0c\u6682\u6309\u6280\u80fd\u539f\u59cb\u6570\u503c\u548c\u811a\u672c\u4f24\u5bb3\u6458\u8981\u6574\u7406\u3002"
    return "\u672a\u627e\u5230\u6280\u80fd\u63d0\u793a\u539f\u6587\uff0c\u9700\u8981\u6e38\u620f\u622a\u56fe\u8865\u5145\u3002"


def water_tower_override(profile: dict[str, Any], unit_text: dict[str, str]) -> dict[str, Any]:
    base = base_tower_record(profile, unit_text)
    base["learning_rule"] = {
        "summary": "\u6700\u591a\u5b66\u4e60 4 \u4e2a\u6280\u80fd\uff1b\u6728\u6750=\u5df2\u5b66\u6570\u91cf x 18\uff0c\u529b\u91cf=\u5df2\u5b66\u6570\u91cf x 80\u3002",
        "costs": ["\u7b2c1\u4e2a 0\u6728/0\u529b\u91cf", "\u7b2c2\u4e2a 18\u6728/80\u529b\u91cf", "\u7b2c3\u4e2a 36\u6728/160\u529b\u91cf", "\u7b2c4\u4e2a 54\u6728/240\u529b\u91cf"],
    }
    base["skills"] = [
        {
            "skill_index": 1,
            "skill_display_name": "\u6c34\u9b42\u66b4\u96ea / \u8303\u56f4\u7206\u53d1\uff08\u4e34\u65f6\u6574\u7406\u540d\uff09",
            "trigger_ability_id": "A0CU",
            "learned_ability_id": "A0CV",
            "game_prompt_status": "missing",
            "game_prompt": LABELS["not_found_prompt"],
            "actual_effect_summary": "\u6c34\u9b54\u653b\u51fb\u65f6\u89e6\u53d1\uff0c\u7ea65\u79d2\u4e00\u6b21\u5185\u7f6e\u8282\u594f\uff1b\u53ec\u5524 n02U \u91ca\u653e\u66b4\u98ce\u96ea\u7c7b\u6548\u679c\uff0c\u7b49\u7ea7=\u667a\u529b/60\uff0c\u6700\u9ad86\u7ea7\u3002",
            "damage_summary": [{"formula": "\u654f\u6377 x \u654f\u6377 / 3", "attack_type": "\u666e\u901a", "damage_type": "ENHANCED", "range": "1000", "confidence": "medium"}],
            "key_values": {"trigger": "\u653b\u51fb\u89e6\u53d1", "summon": "n02U", "range": "1000"},
            "confidence": "medium",
            "needs_manual_review": True,
            "review_notes": ["\u9700\u8865\u6280\u80fd\u6309\u94ae\u540d\u548c\u6e38\u620f\u63d0\u793a\u539f\u6587\u3002"],
        },
        {
            "skill_index": 2,
            "skill_display_name": "\u53ec\u5524\u6c34\u5143\u7d20\uff08\u4e34\u65f6\u6574\u7406\u540d\uff09",
            "trigger_ability_id": "A0CW",
            "learned_ability_id": "A0CX",
            "game_prompt_status": "missing",
            "game_prompt": LABELS["not_found_prompt"],
            "actual_effect_summary": "\u653b\u51fb\u65f610%\u51e0\u7387\u5728\u654c\u4eba\u4f4d\u7f6e\u53ec\u5524\u6c34\u5143\u7d20\uff0c\u573a\u4e0a\u6c34\u5143\u7d20\u5c0f\u4e8e5\u4e2a\u65f6\u624d\u4f1a\u53ec\u5524\uff0c\u6301\u7eed8\u79d2\u3002",
            "damage_summary": [
                {"formula": "\u654f\u6377<=100\uff1a180", "attack_type": "\u7a7f\u523a", "damage_type": "\u53ec\u5524\u7269\u653b\u51fb", "range": "600", "confidence": "high"},
                {"formula": "\u654f\u6377>100\uff1a1200", "attack_type": "\u7a7f\u523a", "damage_type": "\u53ec\u5524\u7269\u653b\u51fb", "range": "600", "confidence": "high"},
                {"formula": "\u654f\u6377>200\uff1a5000", "attack_type": "\u7a7f\u523a", "damage_type": "\u53ec\u5524\u7269\u653b\u51fb", "range": "600", "confidence": "high"},
                {"formula": "\u654f\u6377>300\uff1a20000", "attack_type": "\u7a7f\u523a", "damage_type": "\u53ec\u5524\u7269\u653b\u51fb", "range": "600", "confidence": "high"},
                {"formula": "\u654f\u6377>=400\uff1a40000", "attack_type": "\u7a7f\u523a", "damage_type": "\u53ec\u5524\u7269\u653b\u51fb", "range": "600", "confidence": "high"},
            ],
            "key_values": {"chance": "10%", "duration": "8\u79d2", "summons": "h04U/h04V/h04W/h04T/h04Y"},
            "confidence": "high",
            "needs_manual_review": True,
            "review_notes": ["\u9700\u8865\u6280\u80fd\u6309\u94ae\u540d\u548c\u6e38\u620f\u63d0\u793a\u539f\u6587\u3002"],
        },
        {
            "skill_index": 3,
            "skill_display_name": "\u55dc\u8840\u5f3a\u5316\uff08\u4e34\u65f6\u6574\u7406\u540d\uff09",
            "trigger_ability_id": "A0CZ",
            "learned_ability_id": "A0CY",
            "game_prompt_status": "missing",
            "game_prompt": LABELS["not_found_prompt"],
            "actual_effect_summary": "\u653b\u51fb\u65f6\u89e6\u53d1\u4e00\u6b21\u5f3a\u5316\uff1b\u53ec\u5524 n02X \u5bf9\u6c34\u9b54\u91ca\u653e A0D0 \u55dc\u8840\u7c7b\u5f3a\u5316\uff0c\u7b49\u7ea7=\u529b\u91cf/25\uff0c\u6700\u9ad810\u7ea7\u3002",
            "damage_summary": [],
            "key_values": {"summon": "n02X", "buff": "A0D0", "max_level": "10"},
            "confidence": "medium",
            "needs_manual_review": True,
            "review_notes": ["DataA \u5b57\u6bb5\u662f\u5426\u5bf9\u5e94\u653b\u901f\u9700\u6838\u5bf9\u3002"],
        },
        {
            "skill_index": 4,
            "skill_display_name": "\u6c34\u9b54\u5149\u73af / \u6807\u8bb0\u589e\u4f24\uff08\u4e34\u65f6\u6574\u7406\u540d\uff09",
            "trigger_ability_id": "A0D2",
            "learned_ability_id": "A0D1",
            "game_prompt_status": "missing",
            "game_prompt": LABELS["not_found_prompt"],
            "actual_effect_summary": "\u7ed9\u654c\u4eba\u65bd\u52a0 B00Z \u72b6\u6001\uff1b\u6c34\u9b54\u653b\u51fb\u5e26\u6709\u8be5\u72b6\u6001\u7684\u654c\u4eba\u65f6\u89e6\u53d1\u989d\u5916\u8303\u56f4\u4f24\u5bb3\u3002\u7b49\u7ea7=\u654f\u6377/25\uff0c\u6700\u9ad810\u7ea7\u3002",
            "damage_summary": [{"formula": "\u667a\u529b x 50", "attack_type": "\u7269\u7406/\u666e\u901a", "damage_type": "NORMAL", "range": "200", "confidence": "medium"}],
            "key_values": {"buff": "B00Z", "range": "200", "max_level": "10"},
            "confidence": "medium",
            "needs_manual_review": True,
            "review_notes": ["B00Z \u72b6\u6001\u540d\u548c DataA \u662f\u5426\u4e3a\u51cf\u901f\u9700\u6838\u5bf9\u3002"],
        },
        {
            "skill_index": 5,
            "skill_display_name": "\u5e7b\u5f71\u6c34\u5203 / \u53ec\u5524\u653b\u51fb\u4f53\uff08\u4e34\u65f6\u6574\u7406\u540d\uff09",
            "trigger_ability_id": "A0FR",
            "learned_ability_id": "A0FT",
            "game_prompt_status": "missing",
            "game_prompt": LABELS["not_found_prompt"],
            "actual_effect_summary": "\u653b\u51fb\u65f610%\u51e0\u7387\u53ec\u5524 n04T \u9690\u85cf\u653b\u51fb\u5355\u4f4d\uff0c\u6301\u7eed2.1\u79d2\uff1bn04T \u81ea\u8eab\u4e3a\u7a7f\u523a\u653b\u51fb\uff0c\u95f4\u96940.2\uff0c\u5c04\u7a0b1000\u3002",
            "damage_summary": [{"formula": "\u529b\u91cf x 35", "attack_type": "\u82f1\u96c4", "damage_type": "NORMAL", "range": "150", "confidence": "medium"}],
            "key_values": {"chance": "10%", "summon": "n04T", "duration": "2.1\u79d2"},
            "confidence": "medium",
            "needs_manual_review": True,
            "review_notes": ["\u9700\u8865\u6280\u80fd\u6309\u94ae\u540d\u548c\u6e38\u620f\u63d0\u793a\u539f\u6587\u3002"],
        },
    ]
    return base


def humanize_totem_formula(formula: str) -> str:
    if "GetHeroStr" in formula and "GetHeroAgi" in formula and "GetHeroInt" in formula:
        return "\u57fa\u7840\u4f24\u5bb3 = JN[1]\u00d7JN[2]\u00d7JN[3]\u00d7JN[4]\u00d7(\u529b\u91cf+\u654f\u6377+\u667a\u529b)\uff1b\u5b9e\u9645\u4f24\u5bb3 = \u5728\u57fa\u7840\u4f24\u5bb3\u00d7(JQ+\u6280\u80fd\u7b49\u7ea7\u00d73)% \u5230 \u57fa\u7840\u4f24\u5bb3\u4e4b\u95f4\u968f\u673a"
    return compact(formula)


def totem_damage_summary(profile: dict[str, Any]) -> list[dict[str, str]]:
    formula = humanize_totem_formula(profile.get("damage_formula", ""))
    summary: list[dict[str, str]] = []
    for item in profile.get("damage_outputs") or []:
        summary.append(
            {
                "formula": formula or "\u56fe\u817e\u811a\u672c\u516c\u5f0f",
                "attack_type": item.get("attack_type_cn") or ATTACK_TYPE_CN.get(item.get("attack_type", ""), item.get("attack_type", "")),
                "damage_type": str(item.get("damage_type", "")).replace("DAMAGE_TYPE_", ""),
                "range": str(item.get("range", "")),
                "confidence": profile.get("confidence", "medium"),
            }
        )
    return summary


def totem_tower_override(profile: dict[str, Any], unit_text: dict[str, str]) -> dict[str, Any]:
    base = base_tower_record(profile, unit_text)
    cooldown = profile.get("cooldown_rule") or {}
    panels = profile.get("skill_panels") or []
    learned_outputs = profile.get("learned_output_skills") or []
    base["learning_rule"] = {
        "summary": "\u56fe\u817e\u4e3a\u7279\u4f8b\uff1a\u5148\u968f\u673a\u5b66\u4e60\u8f93\u51fa\u5207\u6362\u6280\u80fd\uff0c\u518d\u968f\u673a\u5347\u7ea7\u5df2\u5b66\u6280\u80fd\u3002",
        "costs": [],
    }
    base["learned_ability_ids"] = learned_outputs
    damage_summary = totem_damage_summary(profile)
    for index, panel in enumerate(panels, start=1):
        rules = [compact(item) for item in panel.get("actual_rules") or [] if compact(item)]
        effect_parts = [compact(panel.get("summary", ""))]
        effect_parts.extend(rules)
        key_values: dict[str, Any] = {}
        if index == 1:
            key_values["\u5b66\u5230\u8f93\u51fa\u6280\u80fd"] = join_unique(learned_outputs)
        if index == 2:
            if profile.get("damage_formula"):
                effect_parts.append(f"\u4f24\u5bb3\u516c\u5f0f\uff1a{humanize_totem_formula(profile['damage_formula'])}")
            if cooldown.get("summary"):
                effect_parts.append(cooldown["summary"])
            if cooldown.get("script_table"):
                key_values["\u51b7\u5374\u6210\u957f"] = "\uff1b".join(cooldown.get("script_table") or [])
        base["skills"].append(
            {
                "skill_index": index,
                "skill_display_name": f"{panel.get('name', '')}\uff08{panel.get('ability_id', '')}\uff09",
                "trigger_ability_id": panel.get("ability_id", ""),
                "learned_ability_id": "",
                "game_prompt_status": "found",
                "game_prompt": compact(panel.get("summary", "")),
                "actual_effect_summary": "\uff1b".join(part for part in effect_parts if part),
                "damage_summary": damage_summary if index == 2 else [],
                "key_values": key_values,
                "script_effect_status": "found",
                "confidence": panel.get("confidence") or profile.get("confidence", "medium"),
                "needs_manual_review": bool(panel.get("needs_manual_review", True)),
                "review_notes": profile.get("manual_review_notes") or [],
            }
        )
    return base


def base_tower_record(profile: dict[str, Any], unit_text: dict[str, str]) -> dict[str, Any]:
    operator_ids = []
    if profile.get("operator_unit_id"):
        operator_ids.append(profile["operator_unit_id"])
    operator_ids.extend(profile.get("operator_unit_ids") or [])
    buttons = profile.get("learning_buttons") or []
    child_ids = profile.get("child_ability_ids") or [child for button in buttons for child in button.get("child_ability_ids", [])]
    learned_ids = profile.get("learned_ability_ids") or profile.get("learned_output_skills") or []
    return {
        "version": profile.get("version", ""),
        "tower_id": profile.get("tower_id", ""),
        "tower_name": profile.get("tower_name", ""),
        "tower_type": "hero_tower",
        "operator_unit_ids": operator_ids,
        "tower_game_tip": unit_text.get("tip", ""),
        "tower_game_description": unit_text.get("ubertip", ""),
        "learning_button_ids": [button.get("button_id", "") for button in buttons if button.get("button_id")],
        "learnable_ability_ids": child_ids,
        "learned_ability_ids": learned_ids,
        "learning_rule": {"summary": "\u5b66\u4e60\u89c4\u5219\u9700\u8981\u7ed3\u5408\u6e38\u620f\u6280\u80fd\u9762\u677f\u6838\u5bf9\u3002", "costs": []},
        "skills": [],
        "confidence": profile.get("confidence", "medium"),
        "needs_manual_review": bool(profile.get("needs_manual_review", True)),
    }


def build_tower_record(
    profile: dict[str, Any],
    unit_texts: dict[str, dict[str, str]],
    skill_texts: dict[str, list[SkillText]],
    script_functions: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    unit_text = tower_unit_text(profile, unit_texts)
    if profile.get("tower_id") == WATER_TOWER_ID:
        return water_tower_override(profile, unit_text)
    if profile.get("tower_id") == TOTEM_TOWER_ID and profile.get("skill_panels"):
        return totem_tower_override(profile, unit_text)
    record = base_tower_record(profile, unit_text)
    damage_summary = summarize_damage_outputs(profile.get("damage_outputs") or [])
    record["auto_damage_candidates"] = damage_summary
    pairs = learn_pairs(profile)
    for index, pair in enumerate(pairs, start=1):
        related_functions: list[dict[str, Any]] = []
        for ability_id in (pair.get("learned_ability_id", ""), pair.get("trigger_ability_id", "")):
            if not ability_id:
                continue
            for function in functions_for_ability(script_functions or [], ability_id):
                if function not in related_functions:
                    related_functions.append(function)
        script_summary = summarize_script_functions_for_player(related_functions) if related_functions else None
        record["skills"].append(build_generic_skill_record(index, pair, profile, skill_texts, script_summary))
    return record


def render_damage_lines(skill: dict[str, Any]) -> list[str]:
    outputs = skill.get("damage_summary") or []
    if not outputs:
        return ["  - \u76f4\u63a5\u4f24\u5bb3\uff1a\u672a\u89e3\u6790\u5230\u6216\u9700\u8981\u622a\u56fe\u6838\u5bf9"]
    lines = []
    for item in outputs[:8]:
        detail = item.get("formula") or LABELS["none"]
        attack = item.get("attack_type") or LABELS["none"]
        damage_type = item.get("damage_type") or ""
        range_text = item.get("range") or ""
        suffix = f"\uff0c\u8303\u56f4 {range_text}" if range_text else ""
        lines.append(f"  - {detail}\uff1b\u4f24\u5bb3\u7c7b\u578b\uff1a{attack}/{damage_type}{suffix}")
    if len(outputs) > 8:
        lines.append(f"  - \u5176\u4f59 {len(outputs) - 8} \u6761\u4f24\u5bb3\u6458\u8981\u5df2\u7559\u5728 JSON \u6570\u636e\u5e93\u91cc")
    return lines


def render_tower_markdown(record: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append(f"# {record['tower_name']} - \u73a9\u5bb6\u6280\u80fd\u8d44\u6599")
    lines.append("")
    lines.append(f"> {LABELS['source_note']}")
    lines.append("")
    lines.append("## \u5854\u672c\u4f53")
    lines.append("")
    lines.append(f"- \u5854\u540d\uff1a{record['tower_name']}")
    lines.append(f"- \u5efa\u7b51ID\uff1a{record['tower_id']}")
    lines.append(f"- \u5b9e\u9645\u5355\u4f4d\uff1a{join_unique(record.get('operator_unit_ids', [])) or LABELS['none']}")
    if record.get("tower_game_tip"):
        lines.append(f"- \u6e38\u620f\u5185\u63d0\u793a\uff1a{record['tower_game_tip']}")
    if record.get("tower_game_description"):
        lines.append(f"- \u6e38\u620f\u5185\u8bf4\u660e\uff1a{record['tower_game_description']}")
    lines.append("")
    lines.append("## \u5b66\u4e60\u89c4\u5219")
    lines.append("")
    lines.append(f"- \u5b66\u4e60\u6309\u94ae\uff1a{join_unique(record.get('learning_button_ids', [])) or LABELS['none']}")
    lines.append(f"- \u53ef\u9009\u5b66\u4e60\u6280\u80fd\uff1a{join_unique(record.get('learnable_ability_ids', [])) or LABELS['none']}")
    lines.append(f"- \u5b66\u5230\u540e\u6280\u80fd\uff1a{join_unique(record.get('learned_ability_ids', [])) or LABELS['none']}")
    learning_rule = record.get("learning_rule") or {}
    lines.append(f"- \u89c4\u5219\u6458\u8981\uff1a{learning_rule.get('summary', LABELS['none'])}")
    for cost in learning_rule.get("costs") or []:
        lines.append(f"  - {cost}")
    lines.append("")
    for skill in record.get("skills") or []:
        lines.append(f"## \u6280\u80fd {skill.get('skill_index')}\uff1a{skill.get('skill_display_name')}")
        lines.append("")
        lines.append(f"- \u6280\u80fdID\uff1a{skill.get('trigger_ability_id') or LABELS['none']} -> {skill.get('learned_ability_id') or LABELS['none']}")
        lines.append(f"- \u6e38\u620f\u5185\u6280\u80fd\u63d0\u793a\uff1a{skill.get('game_prompt') or LABELS['not_found_prompt']}")
        lines.append(f"- \u5b9e\u9645\u6548\u679c\uff1a{skill.get('actual_effect_summary') or LABELS['none']}")
        if skill.get("key_values"):
            lines.append("- \u5173\u952e\u6570\u503c\uff1a")
            for key, value in skill["key_values"].items():
                lines.append(f"  - {key}\uff1a{value}")
        lines.append("- \u4f24\u5bb3\u548c\u7c7b\u578b\uff1a")
        lines.extend(render_damage_lines(skill))
        lines.append(f"- \u53ef\u4fe1\u5ea6\uff1a{skill.get('confidence') or LABELS['medium']}")
        lines.append(f"- \u9700\u8981\u6838\u5bf9\uff1a{LABELS['yes'] if skill.get('needs_manual_review') else LABELS['no']}")
        if skill.get("review_notes"):
            lines.append("- \u5907\u6ce8\uff1a")
            for note in skill["review_notes"]:
                lines.append(f"  - {note}")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def write_csv(records: list[dict[str, Any]], path: Path) -> None:
    headers = [
        "version",
        "tower_id",
        "tower_name",
        "skill_index",
        "skill_display_name",
        "trigger_ability_id",
        "learned_ability_id",
        "game_prompt_status",
        "game_prompt",
        "actual_effect_summary",
        "damage_summary",
        "confidence",
        "needs_manual_review",
    ]
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=headers)
        writer.writeheader()
        for record in records:
            for skill in record.get("skills") or []:
                writer.writerow(
                    {
                        "version": record.get("version", ""),
                        "tower_id": record.get("tower_id", ""),
                        "tower_name": record.get("tower_name", ""),
                        "skill_index": skill.get("skill_index", ""),
                        "skill_display_name": skill.get("skill_display_name", ""),
                        "trigger_ability_id": skill.get("trigger_ability_id", ""),
                        "learned_ability_id": skill.get("learned_ability_id", ""),
                        "game_prompt_status": skill.get("game_prompt_status", ""),
                        "game_prompt": skill.get("game_prompt", ""),
                        "actual_effect_summary": skill.get("actual_effect_summary", ""),
                        "damage_summary": json.dumps(skill.get("damage_summary", []), ensure_ascii=False),
                        "confidence": skill.get("confidence", ""),
                        "needs_manual_review": str(bool(skill.get("needs_manual_review", True))).lower(),
                    }
                )


def build_database(current_dir: Path, output_dir: Path) -> dict[str, Any]:
    profile_root = current_dir / "hero_skill_text" / "tower_skill_profiles"
    raw_dir = current_dir / "raw"
    skill_text_path = current_dir / "skill_text_descriptions" / "\u5730\u56fe\u6280\u80fd\u6587\u5b57\u63cf\u8ff0\u5e93.csv"
    unit_texts = parse_unit_string_sections(raw_dir / "Units__CampaignUnitStrings.txt")
    skill_texts = load_skill_text_library(skill_text_path)
    script_functions = split_script_functions(decode_map_text(raw_dir / "war3map.j"))
    records: list[dict[str, Any]] = []
    for profile_path in sorted(profile_root.glob("*/skill_profile.json"), key=lambda item: item.parent.name.lower()):
        profile = json.loads(profile_path.read_text(encoding="utf-8"))
        records.append(build_tower_record(profile, unit_texts, skill_texts, script_functions))

    output_dir.mkdir(parents=True, exist_ok=True)
    tower_dir = output_dir / "hero_towers"
    tower_dir.mkdir(parents=True, exist_ok=True)
    for record in records:
        filename = f"{sanitize_filename(record['tower_id'])}_{sanitize_filename(record['tower_name'])}.md"
        (tower_dir / filename).write_text(render_tower_markdown(record), encoding="utf-8")

    database = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "source": str(profile_root),
        "tower_count": len(records),
        "skill_count": sum(len(record.get("skills") or []) for record in records),
        "towers": records,
    }
    (output_dir / "hero_tower_player_skill_db.json").write_text(json.dumps(database, ensure_ascii=False, indent=2), encoding="utf-8")
    write_csv(records, output_dir / "hero_tower_player_skill_db.csv")
    write_index_markdown(records, output_dir / "hero_tower_player_skill_descriptions.md")
    write_report(database, output_dir / "generation_report.json")
    return database


def write_index_markdown(records: list[dict[str, Any]], path: Path) -> None:
    lines = [f"# {LABELS['title']}", "", f"> {LABELS['source_note']}", ""]
    lines.append(f"- \u82f1\u96c4\u5854\u6570\uff1a{len(records)}")
    lines.append(f"- \u6280\u80fd\u6761\u76ee\u6570\uff1a{sum(len(record.get('skills') or []) for record in records)}")
    lines.append("")
    for record in records:
        lines.append(f"## {record['tower_name']}\uff08{record['tower_id']}\uff09")
        description = record.get("tower_game_description", "")
        if description:
            lines.append(f"- \u5854\u8bf4\u660e\uff1a{description}")
        lines.append(f"- \u5b66\u4e60\u89c4\u5219\uff1a{(record.get('learning_rule') or {}).get('summary', LABELS['none'])}")
        for skill in record.get("skills") or []:
            lines.append(f"- \u6280\u80fd {skill.get('skill_index')}\uff1a{skill.get('skill_display_name')}")
            lines.append(f"  - \u63d0\u793a\uff1a{skill.get('game_prompt')}")
            lines.append(f"  - \u6548\u679c\uff1a{skill.get('actual_effect_summary')}")
            damage_lines = render_damage_lines(skill)
            if damage_lines:
                lines.append(f"  - \u4f24\u5bb3\uff1a{damage_lines[0].strip().removeprefix('- ')}")
        lines.append("")
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def write_report(database: dict[str, Any], path: Path) -> None:
    missing_prompts = 0
    review_count = 0
    script_effect_count = 0
    damage_summary_count = 0
    for tower in database["towers"]:
        for skill in tower.get("skills") or []:
            if skill.get("game_prompt_status") == "missing":
                missing_prompts += 1
            if skill.get("needs_manual_review"):
                review_count += 1
            if skill.get("script_effect_status") == "found":
                script_effect_count += 1
            if skill.get("damage_summary"):
                damage_summary_count += 1
    report = {
        "tower_count": database["tower_count"],
        "skill_count": database["skill_count"],
        "missing_prompt_count": missing_prompts,
        "needs_manual_review_skill_count": review_count,
        "script_effect_skill_count": script_effect_count,
        "damage_summary_skill_count": damage_summary_count,
    }
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate player-facing hero tower skill database.")
    parser.add_argument("--current-dir", default=str(ROOT / "data" / "current"))
    parser.add_argument("--output-dir", default=str(ROOT / "data" / "current" / "player_skill_db"))
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    database = build_database(Path(args.current_dir), Path(args.output_dir))
    print(f"tower_count={database['tower_count']}")
    print(f"skill_count={database['skill_count']}")
    print(f"output_dir={Path(args.output_dir)}")


if __name__ == "__main__":
    main()
