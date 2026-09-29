#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""按游戏技能面板口径整理英雄塔技能。

这个模块先解决一个核心问题：不要只看建筑壳单位的基础技能，
而是从脚本里找到玩家实际点开的英雄塔操作单位、技能按钮、升级条件和伤害类型。
当前先把“图腾塔”作为样板做准，后续再按同一套证据规则扩展到其他英雄塔。
"""

from __future__ import annotations

import json
import csv
import importlib.util
import re
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
ANALYZE_W3X_PATH = ROOT / "tools" / "analyze_w3x.py"
_ANALYZE_MODULE = None

ATTACK_TYPE_CN = {
    "ATTACK_TYPE_PIERCE": "穿刺",
    "ATTACK_TYPE_MELEE": "物理/普通",
    "ATTACK_TYPE_CHAOS": "混乱",
    "ATTACK_TYPE_MAGIC": "魔法",
    "ATTACK_TYPE_HERO": "英雄",
    "ATTACK_TYPE_NORMAL": "普通",
    "ATTACK_TYPE_SIEGE": "攻城",
}

TOTEM_TOWER_ID = "h06L"
TOTEM_OPERATOR_ID = "H06K"
TOTEM_LEARN_ABILITY = "A0AJ"
TOTEM_UPGRADE_ABILITY = "A0AK"
NOTICE_UNIT_IDS = {"ovln"}
EXCLUDED_HERO_TOWER_IDS = {"h02S"}
BUILDER_CONTROL_ABILITY_IDS = {"A03C", "A04B", "A04C", "A04D", "A072"}
GENERIC_HERO_ABILITY_IDS = {
    "A0B6",
    "A0CD",
    "A05Y",
    "A060",
    "A05Z",
    "A0FL",
}
TECHNICAL_OPERATOR_ABILITY_IDS = {
    "Aloc",
    "Avul",
    "AInv",
    "Ault",
    *BUILDER_CONTROL_ABILITY_IDS,
    *GENERIC_HERO_ABILITY_IDS,
}


def compact(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value).replace("\x00", "")).strip()


def strip_war3_color(value: str) -> str:
    text = compact(value)
    text = re.sub(r"\|c[0-9a-fA-F]{8}", "", text)
    return text.replace("|r", "").replace("|R", "").replace("|n", " ").strip().strip('"')


def load_analyze_module():
    global _ANALYZE_MODULE
    if _ANALYZE_MODULE is not None:
        return _ANALYZE_MODULE
    spec = importlib.util.spec_from_file_location("analyze_w3x", ANALYZE_W3X_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"无法加载解析模块: {ANALYZE_W3X_PATH}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    _ANALYZE_MODULE = module
    return module


def parse_slk(path: Path) -> dict[str, dict[str, str]]:
    if not path.exists():
        return {}
    return load_analyze_module().parse_slk(path)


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
            sections[current][key.lower()] = strip_war3_color(value)
    return sections


def load_ability_texts(raw_dir: Path) -> dict[str, dict[str, str]]:
    texts: dict[str, dict[str, str]] = {}
    for path in raw_dir.glob("Units__*AbilityStrings.txt"):
        for ability_id, fields in parse_txt_sections(path).items():
            bucket = texts.setdefault(ability_id, {})
            for key, value in fields.items():
                if value and key not in bucket:
                    bucket[key] = value
    return texts


def jass_literal_to_rawcode(literal: str) -> str:
    """把 JASS 里的 $6830364C 转成 h06L。"""
    hex_text = literal.strip().removeprefix("$")
    if len(hex_text) != 8:
        return ""
    try:
        return int(hex_text, 16).to_bytes(4, "big").decode("latin1")
    except Exception:
        return ""


def rawcode_to_jass_literal(rawcode: str) -> str:
    return "$" + rawcode.encode("latin1").hex().upper()


def line_rows(script_text: str) -> list[dict[str, Any]]:
    return [
        {"line": index, "text": text}
        for index, text in enumerate(script_text.splitlines(), start=1)
    ]


def function_rows(script_text: str, function_name: str) -> list[dict[str, Any]]:
    rows = line_rows(script_text)
    start_marker = f"function {function_name} "
    collecting = False
    result: list[dict[str, Any]] = []
    for row in rows:
        if row["text"].startswith(start_marker):
            collecting = True
        if collecting:
            result.append(row)
            if row["text"].strip() == "endfunction":
                break
    return result


def is_operator_candidate(rawcode: str, tower_id: str) -> bool:
    if not rawcode or rawcode == tower_id or rawcode in NOTICE_UNIT_IDS:
        return False
    return rawcode[:1].isupper()


def _split_jass_arguments(text: str, opening_parenthesis: int) -> list[str]:
    arguments: list[str] = []
    current: list[str] = []
    depth = 0
    quoted = False
    escaped = False
    for character in text[opening_parenthesis + 1 :]:
        if quoted:
            current.append(character)
            if escaped:
                escaped = False
            elif character == "\\":
                escaped = True
            elif character == '"':
                quoted = False
            continue
        if character == '"':
            quoted = True
            current.append(character)
        elif character == "(":
            depth += 1
            current.append(character)
        elif character == ")":
            if depth == 0:
                arguments.append("".join(current).strip())
                return arguments
            depth -= 1
            current.append(character)
        elif character == "," and depth == 0:
            arguments.append("".join(current).strip())
            current = []
        else:
            current.append(character)
    return []


def _unit_creation_call_specs(script_text: str) -> dict[str, int]:
    """返回建单位函数名及其 unit id 参数位置，包括一层包装函数。"""
    specs = {"CreateNUnitsAtLoc": 1, "CreateNUnitsAtLocFacingLocBJ": 1}
    function_pattern = re.compile(
        r"(?ms)^function\s+([A-Za-z0-9_]+)\s+takes\s+(.*?)\s+returns\s+[^\n]+\n(.*?)^endfunction\s*$"
    )
    for match in function_pattern.finditer(script_text):
        function_name, takes_text, body = match.groups()
        parameters = [] if takes_text.strip() == "nothing" else takes_text.split(",")
        parameter_names = []
        for parameter in parameters:
            parts = parameter.strip().split()
            parameter_names.append(parts[-1] if parts else "")
        native_match = re.search(
            r"CreateNUnitsAtLoc(?:FacingLocBJ)?\(\s*[^,]+,\s*([A-Za-z][A-Za-z0-9_]*)\s*,",
            body,
        )
        if not native_match or native_match.group(1) not in parameter_names:
            continue
        specs[function_name] = parameter_names.index(native_match.group(1))
    return specs


def _created_unit_rawcodes(line: str, call_specs: dict[str, int]) -> list[str]:
    result: list[str] = []
    for function_name, unit_id_index in call_specs.items():
        for match in re.finditer(rf"\b{re.escape(function_name)}\s*\(", line):
            arguments = _split_jass_arguments(line, match.end() - 1)
            if len(arguments) <= unit_id_index:
                continue
            literal = arguments[unit_id_index]
            if not re.fullmatch(r"\$[0-9A-Fa-f]{8}", literal):
                continue
            rawcode = jass_literal_to_rawcode(literal)
            if rawcode and rawcode not in result:
                result.append(rawcode)
    return result


def infer_constructed_operator_candidates(script_text: str, tower_id: str) -> list[dict[str, Any]]:
    """找一个英雄塔建造后真正创建出来的英雄单位。

    有些脚本会先创建 ovln 这种“只能建造一个”的提示单位，不能算实际英雄。
    也有些塔会按条件创建两个可替代英雄单位，这里都保留下来给玩家核对。
    """
    rows = line_rows(script_text)
    tower_literal = rawcode_to_jass_literal(tower_id)
    unit_creation_call_specs = _unit_creation_call_specs(script_text)
    found: list[dict[str, Any]] = []
    seen: set[str] = set()

    for index, row in enumerate(rows):
        text = row["text"]
        if tower_literal not in text:
            continue
        if "GetConstructedStructure" not in text and "GetConstructingStructure" not in text:
            continue
        for next_row in rows[index + 1 : index + 100]:
            for rawcode in _created_unit_rawcodes(
                next_row["text"], unit_creation_call_specs
            ):
                if not is_operator_candidate(rawcode, tower_id) or rawcode in seen:
                    continue
                seen.add(rawcode)
                found.append(
                    {
                        "unit_id": rawcode,
                        "source_line": next_row["line"],
                        "evidence": compact(next_row["text"]),
                    }
                )
        if found:
            return found
    return []


def infer_constructed_operator(script_text: str, tower_id: str = TOTEM_TOWER_ID) -> dict[str, Any]:
    """从“建造 h06L 后创建 H06K”这种脚本关系里找实际操作单位。"""
    candidates = infer_constructed_operator_candidates(script_text, tower_id)
    if candidates:
        return candidates[0]
    if tower_id == TOTEM_TOWER_ID:
        return {"unit_id": TOTEM_OPERATOR_ID, "source_line": "", "evidence": "未从脚本自动识别，使用已知图腾操作单位"}
    return {"unit_id": "", "source_line": "", "evidence": "未从脚本自动识别实际操作单位"}


def find_learning_buttons(
    operator_ids: list[str],
    unit_abilities: dict[str, dict[str, str]],
    ability_data: dict[str, dict[str, str]],
) -> list[dict[str, Any]]:
    """从实际英雄单位技能列表里找 spellbook 学习入口。"""
    result: list[dict[str, Any]] = []
    seen: set[str] = set()
    for operator_id in operator_ids:
        abil_list = compact(unit_abilities.get(operator_id, {}).get("abilList"))
        for ability_id in [item.strip() for item in abil_list.split(",") if item.strip() and item.strip() != "_"]:
            fields = ability_data.get(ability_id, {})
            if fields.get("code") != "Aspb":
                continue
            children = [
                item.strip()
                for item in compact(fields.get("DataA1")).split(",")
                if item.strip() and item.strip() != "_"
            ]
            marker = f"{ability_id}:{','.join(children)}"
            if marker in seen:
                continue
            seen.add(marker)
            result.append({"button_id": ability_id, "child_ability_ids": children})
    return result


def visible_operator_ability_ids(
    operator_ids: list[str], unit_abilities: dict[str, dict[str, str]]
) -> list[str]:
    result: list[str] = []
    for operator_id in operator_ids:
        fields = unit_abilities.get(operator_id, {})
        for field_name in ("abilList", "heroAbilList"):
            values = [
                item.strip()
                for item in compact(fields.get(field_name)).split(",")
                if item.strip() and item.strip() != "_"
            ]
            for ability_id in values:
                if not ability_id.startswith("A") or ability_id in TECHNICAL_OPERATOR_ABILITY_IDS:
                    continue
                if ability_id not in result:
                    result.append(ability_id)
    return result


def operator_supplemental_ability_ids(
    operator_ids: list[str],
    learning_buttons: list[dict[str, Any]],
    unit_abilities: dict[str, dict[str, str]],
    ability_texts: dict[str, dict[str, str]],
) -> list[str]:
    excluded = {
        str(button.get("button_id", ""))
        for button in learning_buttons
        if button.get("button_id")
    }
    excluded.update(
        str(ability_id)
        for button in learning_buttons
        for ability_id in button.get("child_ability_ids", [])
    )
    result: list[str] = []
    for ability_id in visible_operator_ability_ids(operator_ids, unit_abilities):
        if ability_id in excluded:
            continue
        fields = ability_texts.get(ability_id, {})
        tip = strip_war3_color(fields.get("tip", ""))
        description = strip_war3_color(
            fields.get("ubertip", "") or fields.get("description", "")
        )
        if not tip and (not description or description == "."):
            continue
        result.append(ability_id)
    return result


def read_hero_tower_rows(version_dir: Path) -> list[dict[str, str]]:
    english_path = version_dir / "hero_towers" / "hero_towers.csv"
    chinese_path = version_dir / "tables" / "hero_towers.csv"
    rows: list[dict[str, str]] = []
    if english_path.exists():
        with english_path.open(encoding="utf-8-sig", newline="") as file:
            for row in csv.DictReader(file):
                rows.append(
                    {
                        "tower_id": compact(row.get("tower_id")),
                        "tower_name": compact(row.get("tower_name")),
                        "version": compact(row.get("version")),
                    }
                )
        return [row for row in rows if row["tower_id"] and row["tower_id"] not in EXCLUDED_HERO_TOWER_IDS]
    if chinese_path.exists():
        with chinese_path.open(encoding="utf-8-sig", newline="") as file:
            for row in csv.DictReader(file):
                rows.append(
                    {
                        "tower_id": compact(row.get("单位ID")),
                        "tower_name": compact(row.get("名称")),
                        "version": "",
                    }
                )
    return [row for row in rows if row["tower_id"] and row["tower_id"] not in EXCLUDED_HERO_TOWER_IDS]


def unique_in_order(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        if value in seen:
            continue
        seen.add(value)
        result.append(value)
    return result


def rawcodes_in_line(text: str) -> list[str]:
    result: list[str] = []
    for literal in re.findall(r"\$[0-9A-Fa-f]{8}", text):
        rawcode = jass_literal_to_rawcode(literal)
        if rawcode and rawcode not in result:
            result.append(rawcode)
    return result


def ability_ids_in_line(text: str) -> list[str]:
    return [rawcode for rawcode in rawcodes_in_line(text) if rawcode.startswith("A")]


def split_script_functions(script_text: str) -> list[dict[str, Any]]:
    functions: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for row in line_rows(script_text):
        match = re.match(r"\s*function\s+([A-Za-z0-9_]+)\s+takes\b", row["text"])
        if match:
            current = {"name": match.group(1), "start_line": row["line"], "end_line": row["line"], "lines": []}
        if current is not None:
            current["lines"].append(row)
            current["end_line"] = row["line"]
        if current is not None and row["text"].strip() == "endfunction":
            text = "\n".join(item["text"] for item in current["lines"])
            current["ability_ids"] = unique_in_order(
                [ability_id for item in current["lines"] for ability_id in ability_ids_in_line(item["text"])]
            )
            current["damage_lines"] = [
                item for item in current["lines"] if "UnitDamage" in item["text"] or "DamagePoint" in item["text"]
            ]
            current["ability_lines"] = [
                item
                for item in current["lines"]
                if "GetSpellAbilityId" in item["text"]
                or "UnitAddAbility" in item["text"]
                or "GetUnitAbilityLevel" in item["text"]
                or "SetUnitAbilityLevel" in item["text"]
                or "jp(" in item["text"]
            ]
            current["text"] = text
            functions.append(current)
            current = None
    return functions


def ability_name(ability_id: str, ability_texts: dict[str, dict[str, str]]) -> str:
    fields = ability_texts.get(ability_id, {})
    return fields.get("name") or fields.get("tip") or ability_id


def ability_description(ability_id: str, ability_texts: dict[str, dict[str, str]]) -> str:
    fields = ability_texts.get(ability_id, {})
    return fields.get("ubertip") or fields.get("researchubertip") or fields.get("tip") or ""


def extract_quoted_text(line: str) -> str:
    parts = re.findall(r'"([^"]*)"', line)
    if not parts:
        return ""
    return strip_war3_color(" ".join(parts))


def indexed_string_arrays(script_text: str) -> dict[str, list[str]]:
    arrays: dict[str, list[tuple[int, str]]] = {}
    pattern = re.compile(r'^\s*set\s+([A-Za-z0-9_]+)\[(\d+)\]\s*=\s*"([^"]*)"')
    for line in script_text.splitlines():
        match = pattern.match(line)
        if not match:
            continue
        text = strip_war3_color(match.group(3))
        if not text:
            continue
        arrays.setdefault(match.group(1), []).append((int(match.group(2)), text))
    return {
        name: [text for _index, text in sorted(values)]
        for name, values in arrays.items()
    }


def collect_dynamic_descriptions(script_text: str, ability_ids: list[str]) -> dict[str, list[dict[str, str]]]:
    wanted = {rawcode_to_jass_literal(ability_id): ability_id for ability_id in ability_ids}
    result: dict[str, list[dict[str, str]]] = {ability_id: [] for ability_id in ability_ids}
    arrays = indexed_string_arrays(script_text)
    scalar_values_by_line: dict[int, dict[str, list[str]]] = {}
    for function in split_script_functions(script_text):
        scalar_values: dict[str, list[str]] = {}
        for function_row in function["lines"]:
            match = re.match(
                r'^\s*set\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"([^"]*)"',
                function_row["text"],
            )
            if not match:
                continue
            value = strip_war3_color(match.group(2))
            if value and value not in scalar_values.setdefault(match.group(1), []):
                scalar_values[match.group(1)].append(value)
        for function_row in function["lines"]:
            scalar_values_by_line[int(function_row["line"])] = scalar_values

    for row in line_rows(script_text):
        text = row["text"]
        if not re.search(r",\s*1\s*,\s*21[58]\s*,", text):
            continue
        for literal, ability_id in wanted.items():
            if literal not in text:
                continue
            description = extract_quoted_text(text)
            if description:
                result.setdefault(ability_id, []).append(
                    {"source_line": str(row["line"]), "text": description}
                )
            referenced_names = unique_in_order(
                re.findall(r"\b([A-Za-z_][A-Za-z0-9_]*)\b", text)
            )
            referenced_values = [
                value
                for name in referenced_names
                for value in scalar_values_by_line.get(int(row["line"]), {}).get(name, [])
            ]
            formulas = unique_in_order(
                value
                for value in referenced_values
                if re.fullmatch(r"\[[^\[\]]+\]", value.strip())
            )
            damage_types = unique_in_order(
                value.strip()
                for value in referenced_values
                if value.strip() in {"普通", "穿刺", "魔法", "混乱", "英雄", "攻城", "通用"}
            )
            if formulas:
                result.setdefault(ability_id, []).append(
                    {
                        "source_line": str(row["line"]),
                        "text": f"实际伤害候选：{'、'.join(formulas)}",
                    }
                )
            if damage_types:
                result.setdefault(ability_id, []).append(
                    {
                        "source_line": str(row["line"]),
                        "text": f"实际伤害类型候选：{'、'.join(damage_types)}",
                    }
                )
            if description or formulas or damage_types:
                continue
            array_names = re.findall(r"\b([A-Za-z0-9_]+)\[[^\]]+\]", text)
            for array_name in array_names:
                for array_text in arrays.get(array_name, []):
                    result.setdefault(ability_id, []).append(
                        {"source_line": str(row["line"]), "text": array_text}
                    )
    for ability_id, rows in result.items():
        result[ability_id] = unique_records(rows, ["text"])
    return result


def attach_operator_supplemental_abilities(
    profile: dict[str, Any],
    operator_ids: list[str],
    learning_buttons: list[dict[str, Any]],
    unit_abilities: dict[str, dict[str, str]],
    script_text: str,
    ability_texts: dict[str, dict[str, str]],
    ability_data: dict[str, dict[str, str]],
) -> None:
    ability_ids = operator_supplemental_ability_ids(
        operator_ids,
        learning_buttons,
        unit_abilities,
        ability_texts,
    )
    dynamic = collect_dynamic_descriptions(script_text, ability_ids)
    profile["supplemental_ability_ids"] = ability_ids
    profile["supplemental_abilities"] = [
        {
            "ability_id": ability_id,
            "ability_name": ability_name(ability_id, ability_texts),
            "description": ability_description(ability_id, ability_texts),
            "dynamic_descriptions": dynamic.get(ability_id, []),
            "raw_fields": ability_data.get(ability_id, {}),
        }
        for ability_id in ability_ids
    ]


def extract_learn_actions(script_text: str, child_ability_ids: list[str]) -> list[dict[str, Any]]:
    child_set = set(child_ability_ids)
    actions: list[dict[str, Any]] = []
    for function in split_script_functions(script_text):
        if not child_set.intersection(function.get("ability_ids", [])):
            continue
        current_child = ""
        for row in function["lines"]:
            text = row["text"]
            line_child_ids = [ability_id for ability_id in ability_ids_in_line(text) if ability_id in child_set]
            if "GetSpellAbilityId" in text and line_child_ids:
                current_child = line_child_ids[0]
            if "UnitAddAbility" not in text or not current_child:
                continue
            learned_ids = [
                ability_id
                for ability_id in ability_ids_in_line(text)
                if ability_id not in child_set
            ]
            for learned_id in learned_ids:
                actions.append(
                    {
                        "trigger_ability_id": current_child,
                        "learned_ability_id": learned_id,
                        "source_line": str(row["line"]),
                        "evidence": compact(text),
                    }
                )
    unique: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for action in actions:
        marker = (action["trigger_ability_id"], action["learned_ability_id"], action["source_line"])
        if marker in seen:
            continue
        seen.add(marker)
        unique.append(action)
    return unique


def ability_is_added_to_caster(text: str) -> bool:
    normalized = re.sub(r"\s+", "", text)
    return bool(
        re.search(
            r"UnitAddAbilityBJ\(\$[0-9A-Fa-f]{8},Get(?:TriggerUnit|SpellAbilityUnit)\(\)\)",
            normalized,
        )
        or re.search(
            r"UnitAddAbility\(Get(?:TriggerUnit|SpellAbilityUnit)\(\),\$[0-9A-Fa-f]{8}\)",
            normalized,
        )
    )


def extract_self_learn_actions(
    script_text: str, trigger_ability_ids: list[str]
) -> list[dict[str, Any]]:
    trigger_set = set(trigger_ability_ids)
    actions: list[dict[str, Any]] = []
    functions = split_script_functions(script_text)
    function_by_name = {function["name"]: function for function in functions}
    scan_targets: list[tuple[dict[str, Any], str]] = []

    for function in functions:
        matched_triggers = [
            ability_id
            for ability_id in function.get("ability_ids", [])
            if ability_id in trigger_set
        ]
        if matched_triggers:
            scan_targets.append((function, ""))

        if len(matched_triggers) != 1 or "GetSpellAbilityId" not in function["text"]:
            continue
        condition_name = function["name"]
        for registration in functions:
            if not re.search(
                rf"TriggerAddCondition\([^\n]*function\s+{re.escape(condition_name)}\)",
                registration["text"],
            ):
                continue
            for action_name in re.findall(
                r"TriggerAddAction\([^\n]*function\s+([A-Za-z0-9_]+)\)",
                registration["text"],
            ):
                action_function = function_by_name.get(action_name)
                if action_function is not None:
                    scan_targets.append((action_function, matched_triggers[0]))

    seen_targets: set[tuple[str, str]] = set()
    for function, forced_trigger in scan_targets:
        target_marker = (function["name"], forced_trigger)
        if target_marker in seen_targets:
            continue
        seen_targets.add(target_marker)
        current_trigger = forced_trigger
        for row in function["lines"]:
            text = row["text"]
            line_trigger_ids = [
                ability_id
                for ability_id in ability_ids_in_line(text)
                if ability_id in trigger_set
            ]
            if not forced_trigger and "GetSpellAbilityId" in text and line_trigger_ids:
                current_trigger = line_trigger_ids[0]
            if not current_trigger or "UnitAddAbility" not in text:
                continue
            if not ability_is_added_to_caster(text):
                continue
            for learned_id in ability_ids_in_line(text):
                if learned_id in trigger_set or learned_id in TECHNICAL_OPERATOR_ABILITY_IDS:
                    continue
                actions.append(
                    {
                        "trigger_ability_id": current_trigger,
                        "learned_ability_id": learned_id,
                        "source_line": str(row["line"]),
                        "evidence": compact(text),
                    }
                )
    return unique_records(
        actions,
        ["trigger_ability_id", "learned_ability_id", "source_line"],
    )


def attack_type_from_text(text: str) -> str:
    match = re.search(r"\bATTACK_TYPE_[A-Z_]+\b", text)
    return match.group(0) if match else ""


def damage_type_from_text(text: str) -> str:
    match = re.search(r"\bDAMAGE_TYPE_[A-Z_]+\b", text)
    return match.group(0) if match else ""


def related_line_window(script_text: str, ability_ids: list[str]) -> tuple[int, int] | None:
    if not ability_ids:
        return None
    ability_set = set(ability_ids)
    starts: list[int] = []
    ends: list[int] = []
    for function in split_script_functions(script_text):
        if ability_set.intersection(function.get("ability_ids", [])):
            starts.append(int(function["start_line"]))
            ends.append(int(function["end_line"]))
    if not starts:
        return None
    return max(1, min(starts) - 80), max(ends) + 900


def collect_damage_outputs(script_text: str, ability_ids: list[str]) -> list[dict[str, str]]:
    if not ability_ids:
        return []
    ability_set = set(ability_ids)
    window = related_line_window(script_text, ability_ids)
    outputs: list[dict[str, str]] = []
    for function in split_script_functions(script_text):
        in_ability_function = bool(ability_set.intersection(function.get("ability_ids", [])))
        in_nearby_window = False
        if window is not None:
            in_nearby_window = int(function["start_line"]) >= window[0] and int(function["end_line"]) <= window[1]
        if not in_ability_function and not in_nearby_window:
            continue
        for item in function.get("damage_lines", []):
            attack_type = attack_type_from_text(item["text"])
            if not attack_type:
                continue
            outputs.append(
                {
                    "attack_type": attack_type,
                    "attack_type_cn": ATTACK_TYPE_CN.get(attack_type, attack_type),
                    "damage_type": damage_type_from_text(item["text"]),
                    "source_line": str(item["line"]),
                    "formula": compact(item["text"]),
                    "confidence": "medium" if in_ability_function else "low",
                }
            )
    unique: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()
    for output in outputs:
        marker = (output["attack_type"], output["damage_type"], output["formula"])
        if marker in seen:
            continue
        seen.add(marker)
        unique.append(output)
    return unique[:30]


def build_single_learning_tower_profile(
    tower: dict[str, str],
    operator_ids: list[str],
    learning_buttons: list[dict[str, Any]],
    script_text: str,
    ability_texts: dict[str, dict[str, str]],
    ability_data: dict[str, dict[str, str]],
) -> dict[str, Any]:
    child_ability_ids = unique_in_order(
        [child for button in learning_buttons for child in button.get("child_ability_ids", [])]
    )
    learn_actions = extract_learn_actions(script_text, child_ability_ids)
    learned_ability_ids = unique_in_order([action["learned_ability_id"] for action in learn_actions])
    dynamic_descriptions = collect_dynamic_descriptions(script_text, child_ability_ids + learned_ability_ids)
    damage_outputs = collect_damage_outputs(script_text, learned_ability_ids + child_ability_ids)

    child_profiles = []
    for child_id in child_ability_ids:
        child_profiles.append(
            {
                "ability_id": child_id,
                "ability_name": ability_name(child_id, ability_texts),
                "description": ability_description(child_id, ability_texts),
                "dynamic_descriptions": dynamic_descriptions.get(child_id, []),
                "raw_fields": ability_data.get(child_id, {}),
            }
        )

    learned_profiles = []
    for learned_id in learned_ability_ids:
        learned_profiles.append(
            {
                "ability_id": learned_id,
                "ability_name": ability_name(learned_id, ability_texts),
                "description": ability_description(learned_id, ability_texts),
                "dynamic_descriptions": dynamic_descriptions.get(learned_id, []),
                "raw_fields": ability_data.get(learned_id, {}),
            }
        )

    return {
        "version": tower.get("version", ""),
        "tower_id": tower["tower_id"],
        "tower_name": tower["tower_name"],
        "operator_unit_ids": operator_ids,
        "learning_buttons": learning_buttons,
        "child_ability_ids": child_ability_ids,
        "child_abilities": child_profiles,
        "learn_actions": learn_actions,
        "learned_ability_ids": learned_ability_ids,
        "learned_abilities": learned_profiles,
        "damage_outputs": damage_outputs,
        "confidence": "medium" if damage_outputs or learn_actions else "low",
        "needs_manual_review": True,
        "status": "自动初步档案，需要按游戏截图核对技能名称、伤害公式和触发条件。",
    }


def build_direct_operator_profile(
    tower: dict[str, str],
    operator_ids: list[str],
    unit_abilities: dict[str, dict[str, str]],
    script_text: str,
    ability_texts: dict[str, dict[str, str]],
    ability_data: dict[str, dict[str, str]],
) -> dict[str, Any]:
    direct_ids = visible_operator_ability_ids(operator_ids, unit_abilities)
    learn_actions = extract_self_learn_actions(script_text, direct_ids)
    learned_ids = unique_in_order(
        [action["learned_ability_id"] for action in learn_actions]
    )

    def ability_profile(ability_id: str) -> dict[str, Any]:
        return {
            "ability_id": ability_id,
            "ability_name": ability_name(ability_id, ability_texts),
            "description": ability_description(ability_id, ability_texts),
            "dynamic_descriptions": [],
            "raw_fields": ability_data.get(ability_id, {}),
        }

    child_profiles = [ability_profile(ability_id) for ability_id in direct_ids]
    learned_profiles = [ability_profile(ability_id) for ability_id in learned_ids]
    damage_outputs = collect_damage_outputs(
        script_text, [*direct_ids, *learned_ids]
    )
    complete_descriptions = all(
        item["description"] for item in [*child_profiles, *learned_profiles]
    )

    return {
        "version": tower.get("version", ""),
        "tower_id": tower["tower_id"],
        "tower_name": tower["tower_name"],
        "profile_kind": "direct_operator_profile",
        "operator_unit_ids": operator_ids,
        "learning_buttons": [],
        "child_ability_ids": direct_ids,
        "child_abilities": child_profiles,
        "learn_actions": learn_actions,
        "learned_ability_ids": learned_ids,
        "learned_abilities": learned_profiles,
        "direct_ability_bindings": child_profiles,
        "damage_outputs": damage_outputs,
        "skill_panels": [
            {
                "ability_id": item["ability_id"],
                "name": item["ability_name"],
                "summary": item["description"],
                "actual_rules": [],
            }
            for item in child_profiles
        ],
        "confidence": "high" if complete_descriptions else "medium",
        "needs_manual_review": not complete_descriptions,
        "status": "direct operator abilities matched to in-game text",
    }


def safe_filename(value: str) -> str:
    text = re.sub(r'[\\/:*?"<>|]+', "_", compact(value))
    return text or "unknown"


def render_dynamic_descriptions(items: list[dict[str, str]]) -> list[str]:
    lines: list[str] = []
    for item in items[:5]:
        text = compact(item.get("text"))
        if text:
            lines.append(f"  - 动态说明：{text}（脚本第 {item.get('source_line', '')} 行）")
    return lines


def render_single_learning_profile_markdown(profile: dict[str, Any]) -> str:
    lines = [
        f"## {profile['tower_name']}",
        "",
        f"- 建筑ID：{profile['tower_id']}",
        f"- 实际单位ID：{', '.join(profile.get('operator_unit_ids', [])) or '未识别'}",
        f"- 可信度：{profile.get('confidence', 'low')}，需要人工核对：{'是' if profile.get('needs_manual_review') else '否'}",
        f"- 状态：{profile.get('status', '')}",
        "",
        "### 学习按钮",
        "",
    ]
    for button in profile.get("learning_buttons", []):
        lines.append(f"- {button.get('button_id', '')}：按钮内技能 {', '.join(button.get('child_ability_ids', []))}")
    if not profile.get("learning_buttons"):
        lines.append("- 未识别")
    lines.append("")

    lines.append("### 按钮内技能")
    lines.append("")
    for ability in profile.get("child_abilities", []):
        lines.append(f"- {ability.get('ability_name') or ability.get('ability_id')}（{ability.get('ability_id')}）")
        if ability.get("description"):
            lines.append(f"  - 说明：{ability['description']}")
        lines.extend(render_dynamic_descriptions(ability.get("dynamic_descriptions", [])))
    if not profile.get("child_abilities"):
        lines.append("- 暂未识别")
    lines.append("")

    lines.append("### 学习后获得的实际技能")
    lines.append("")
    learned_name_by_id = {item.get("ability_id"): item.get("ability_name") for item in profile.get("learned_abilities", [])}
    for action in profile.get("learn_actions", []):
        learned_id = action.get("learned_ability_id", "")
        learned_name = learned_name_by_id.get(learned_id) or learned_id
        lines.append(
            f"- {action.get('trigger_ability_id', '')} -> {learned_name}（{learned_id}），脚本第 {action.get('source_line', '')} 行"
        )
    if not profile.get("learn_actions"):
        lines.append("- 暂未从脚本找到 UnitAddAbility 学习结果，需要继续核对")
    lines.append("")

    lines.append("### 伤害/攻击类型")
    lines.append("")
    if profile.get("damage_outputs"):
        for output in profile["damage_outputs"]:
            lines.append(
                f"- {output.get('attack_type_cn', '')}：{output.get('attack_type', '')}，{output.get('damage_type', '')}，脚本第 {output.get('source_line', '')} 行"
            )
            formula = compact(output.get("formula"))
            if formula:
                lines.append(f"  - 公式证据：{formula}")
    else:
        lines.append("- 暂未自动识别到伤害公式，需要继续追脚本或用游戏截图核对")
    lines.append("")

    lines.append("### 需要人工核对")
    lines.append("")
    lines.append("- 技能中文说明可能来自脚本动态拼接，自动提取不一定完整。")
    lines.append("- 伤害公式只收录命中技能ID的脚本行，部分由全局变量触发的伤害可能需要继续追踪。")
    lines.append("- 以游戏内截图为最终核对依据。")
    lines.append("")
    return "\n".join(lines)


def read_csv_dicts(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def find_tower_profile_dir(version_dir: Path, tower_id: str) -> Path | None:
    root = version_dir / "tower_profiles" / "hero_towers"
    if not root.exists():
        return None
    matches = sorted(path for path in root.iterdir() if path.is_dir() and path.name.startswith(f"{tower_id}_"))
    return matches[0] if matches else None


def direct_profile_evidence_rows(version_dir: Path, tower_id: str) -> list[dict[str, str]]:
    evidence_path = version_dir / "tower_database" / "evidence" / "all_evidence.csv"
    return [row for row in read_csv_dicts(evidence_path) if compact(row.get("tower_id")) == tower_id]


def unique_records(rows: list[dict[str, Any]], keys: list[str]) -> list[dict[str, Any]]:
    seen: set[tuple[str, ...]] = set()
    result: list[dict[str, Any]] = []
    for row in rows:
        marker = tuple(compact(row.get(key)) for key in keys)
        if marker in seen:
            continue
        seen.add(marker)
        result.append(row)
    return result


def tower_description_rows(
    tower: dict[str, str],
    tower_profile: dict[str, Any],
    evidence_rows: list[dict[str, str]],
) -> list[dict[str, str]]:
    rows = [
        {
            "text_type": compact(row.get("evidence_group")),
            "text": compact(row.get("raw_value")),
            "source_file": compact(row.get("source_file")),
            "source_line": compact(row.get("source_line")) or "未找到",
            "evidence_id": compact(row.get("evidence_id")),
            "is_game_tooltip": compact(row.get("is_game_tooltip")),
            "notes": "塔本体说明，不当作技能中文描述",
        }
        for row in evidence_rows
        if compact(row.get("evidence_group")) in {"tower_description", "tower_name"} and compact(row.get("raw_value"))
    ]
    if rows:
        return rows

    unit_strings = (
        tower_profile.get("unit_data", {})
        .get("raw_fields", {})
        .get("UnitStrings", {})
    )
    result: list[dict[str, str]] = []
    for field in ["Name", "Tip", "Ubertip"]:
        value = compact(unit_strings.get(field))
        if value:
            result.append(
                {
                    "text_type": "tower_description" if field != "Name" else "tower_name",
                    "text": value,
                    "source_file": "UnitStrings",
                    "source_line": "未找到",
                    "evidence_id": "",
                    "is_game_tooltip": "true" if field != "Name" else "false",
                    "notes": "塔本体说明，不当作技能中文描述；未在证据层找到行号",
                }
            )
    return result


def direct_ability_binding_rows(tower_profile: dict[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for skill in tower_profile.get("skills", []):
        refs = skill.get("script_evidence_refs") or []
        rows.append(
            {
                "ability_id": compact(skill.get("ability_id")),
                "ability_name": compact(skill.get("ability_name")),
                "ability_type": compact(skill.get("ability_type")),
                "cooldown": compact(skill.get("cooldown")) or "未找到",
                "range": compact(skill.get("range")) or "未找到",
                "description": compact(skill.get("description")) or "未找到",
                "source_file": "; ".join(skill.get("source_files") or []) or "未找到",
                "source_line": "; ".join(compact(item.get("line")) for item in refs[:8] if compact(item.get("line"))) or "未找到",
                "script_evidence_refs": refs,
                "confidence": compact(skill.get("confidence")) or "medium",
                "needs_manual_review": bool(skill.get("needs_manual_review", True)),
                "notes": "直接绑定在塔壳/单位技能列表上的技能；未找到游戏内中文技能说明",
            }
        )
    return rows


def mechanism_candidate_rows(mechanisms: list[dict[str, Any]], mechanism_type: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for item in mechanisms:
        if compact(item.get("mechanism_type")) != mechanism_type:
            continue
        rows.append(
            {
                "mechanism_type": mechanism_type,
                "ability_id": compact(item.get("ability_id")),
                "related_unit_id": compact(item.get("related_unit_id")),
                "formula": compact(item.get("formula")) or "未找到",
                "attack_type": compact(item.get("attack_type")) or "未找到",
                "damage_type": compact(item.get("damage_type")) or "未找到",
                "source_file": compact(item.get("source_file")) or "war3map.j",
                "source_line": compact(item.get("source_line")) or "未找到",
                "evidence": compact(item.get("evidence")),
                "confidence": compact(item.get("confidence")) or "medium",
                "needs_manual_review": compact(item.get("needs_manual_review")) or "true",
                "notes": "脚本候选证据，未确认可直接作为玩家技能描述",
            }
        )
    return unique_records(rows, ["mechanism_type", "ability_id", "related_unit_id", "source_line", "evidence"])


def script_reference_rows(tower_profile: dict[str, Any]) -> list[dict[str, str]]:
    return [
        {
            "source_file": compact(item.get("source_file")) or "war3map.j",
            "source_line": compact(item.get("line")) or compact(item.get("source_line")) or "未找到",
            "reason": compact(item.get("reason")),
            "code": compact(item.get("code")),
        }
        for item in tower_profile.get("script_evidence", [])
    ]


def build_direct_hero_evidence_profile(version_dir: Path, tower: dict[str, str]) -> dict[str, Any] | None:
    tower_id = compact(tower.get("tower_id"))
    profile_dir = find_tower_profile_dir(version_dir, tower_id)
    if not profile_dir:
        return None
    profile_path = profile_dir / "tower_profile.json"
    if not profile_path.exists():
        return None
    tower_profile = json.loads(profile_path.read_text(encoding="utf-8"))
    mechanisms_path = profile_dir / "mechanisms.json"
    mechanisms = json.loads(mechanisms_path.read_text(encoding="utf-8")) if mechanisms_path.exists() else []
    evidence_rows = direct_profile_evidence_rows(version_dir, tower_id)
    direct_bindings = direct_ability_binding_rows(tower_profile)
    hidden_candidates = mechanism_candidate_rows(mechanisms, "hidden_skill")
    summon_candidates = mechanism_candidate_rows(mechanisms, "summon")
    script_refs = script_reference_rows(tower_profile)

    skill_panels: list[dict[str, Any]] = []
    for binding in direct_bindings:
        skill_panels.append(
            {
                "ability_id": binding["ability_id"],
                "name": binding["ability_name"],
                "summary": "未找到游戏内中文技能说明；只确认该技能直接绑定在塔壳/单位技能列表上。",
                "actual_rules": [
                    f"冷却: {binding['cooldown']}",
                    f"范围: {binding['range']}",
                    "塔本体说明不能当作技能说明。",
                ],
                "source_lines": [line for line in binding["source_line"].split("; ") if line and line != "未找到"],
                "confidence": binding["confidence"],
                "needs_manual_review": True,
            }
        )
    for candidate in hidden_candidates:
        if not candidate["ability_id"]:
            continue
        skill_panels.append(
            {
                "ability_id": candidate["ability_id"],
                "name": "隐藏技能候选",
                "summary": "脚本中命中隐藏技能候选；尚未确认是否为玩家可见技能。",
                "actual_rules": [
                    f"脚本证据: {candidate['evidence']}",
                    "需要人工核对触发条件、伤害公式和是否属于该塔专属技能。",
                ],
                "source_lines": [candidate["source_line"]] if candidate["source_line"] != "未找到" else [],
                "confidence": candidate["confidence"],
                "needs_manual_review": True,
            }
        )

    return {
        "version": compact(tower.get("version")) or compact(tower_profile.get("version")),
        "tower_id": tower_id,
        "tower_name": compact(tower.get("tower_name")) or compact(tower_profile.get("tower_name")),
        "classification": "hero_tower",
        "profile_kind": "direct_hero_evidence_profile",
        "learning_button_status": "not_found",
        "game_skill_tooltip_status": "not_found",
        "confidence": "medium" if hidden_candidates or summon_candidates else "low",
        "needs_manual_review": True,
        "status": "未发现学习按钮；已补充直接证据档案，不能当作最终玩家技能说明",
        "reason": "没有 spellbook 学习按钮，按塔壳技能、塔本体说明、脚本候选机制补证据。",
        "operator_unit_ids": [],
        "learning_buttons": [],
        "child_ability_ids": [],
        "learned_ability_ids": [],
        "learn_actions": [],
        "tower_description_texts": tower_description_rows(tower, tower_profile, evidence_rows),
        "direct_ability_bindings": direct_bindings,
        "hidden_skill_candidates": hidden_candidates,
        "summon_candidates": summon_candidates,
        "script_references": script_refs,
        "skill_panels": skill_panels,
        "unresolved": {
            "skill_chinese_description": "未找到",
            "learn_button_id": "未找到",
            "learned_skill_ids": "未找到",
            "damage_formula": "未找到",
            "damage_type": "未找到",
            "cooldown": "仅通用绑定字段可见；专属技能冷却未找到",
            "range": "仅塔本体攻击范围可见；专属技能范围未找到",
            "probability": "未找到",
            "trigger_condition": "需要人工核对",
        },
    }


def render_direct_hero_evidence_markdown(profile: dict[str, Any]) -> str:
    lines = [
        f"## {profile['tower_name']}",
        "",
        f"- 塔ID: {profile['tower_id']}",
        "- 档案类型: 无学习按钮英雄塔补充证据档案",
        f"- 学习按钮ID: {profile['unresolved']['learn_button_id']}",
        f"- 游戏内中文技能描述: {profile['unresolved']['skill_chinese_description']}",
        f"- 可信度: {profile.get('confidence', 'low')}",
        "- 是否需要人工核对: 是",
        "",
        "### 塔本体说明",
        "",
    ]
    for row in profile.get("tower_description_texts", []):
        lines.append(f"- {row.get('text_type', '')}: {row.get('text', '')}（{row.get('source_file', '')}:{row.get('source_line', '')}）")
    if not profile.get("tower_description_texts"):
        lines.append("- 未找到")

    lines.extend(["", "### 直接绑定技能", ""])
    for row in profile.get("direct_ability_bindings", []):
        lines.append(
            f"- {row.get('ability_id', '')} / {row.get('ability_name', '')}: 冷却 {row.get('cooldown', '')}，范围 {row.get('range', '')}，来源 {row.get('source_file', '')}:{row.get('source_line', '')}"
        )
    if not profile.get("direct_ability_bindings"):
        lines.append("- 未找到")

    lines.extend(["", "### 隐藏技能候选", ""])
    for row in profile.get("hidden_skill_candidates", []):
        lines.append(
            f"- {row.get('ability_id', '')}: {row.get('source_file', '')}:{row.get('source_line', '')}，证据 {row.get('evidence', '')}"
        )
    if not profile.get("hidden_skill_candidates"):
        lines.append("- 未找到")

    lines.extend(["", "### 召唤/马甲候选", ""])
    for row in profile.get("summon_candidates", []):
        lines.append(
            f"- 单位 {row.get('related_unit_id', '')}，技能 {row.get('ability_id', '') or '未找到'}，来源 {row.get('source_file', '')}:{row.get('source_line', '')}"
        )
    if not profile.get("summon_candidates"):
        lines.append("- 未找到")

    lines.extend(["", "### 未解决项", ""])
    for key, value in profile.get("unresolved", {}).items():
        lines.append(f"- {key}: {value}")
    lines.append("")
    return "\n".join(lines)


PROFILE_INDEX_COLUMNS = [
    "英雄塔",
    "建筑ID",
    "实际单位ID",
    "学习按钮ID",
    "按钮内技能ID",
    "学到的技能ID",
    "伤害类型",
    "档案路径",
    "可信度",
    "是否需要人工核对",
]


def build_all_learning_tower_profiles(version_dir: Path) -> list[dict[str, Any]]:
    raw_dir = version_dir / "raw"
    script_path = raw_dir / "war3map.j"
    script_text = script_path.read_text(encoding="utf-8", errors="replace") if script_path.exists() else ""
    unit_abilities = parse_slk(raw_dir / "Units__UnitAbilities.slk")
    ability_data = parse_slk(raw_dir / "Units__AbilityData.slk")
    ability_texts = load_ability_texts(raw_dir)
    profiles: list[dict[str, Any]] = []

    for tower in read_hero_tower_rows(version_dir):
        candidates = infer_constructed_operator_candidates(script_text, tower["tower_id"])
        operator_ids = [item["unit_id"] for item in candidates]
        buttons = find_learning_buttons(operator_ids, unit_abilities, ability_data)
        if not buttons:
            if operator_ids:
                profiles.append(
                    build_direct_operator_profile(
                        tower=tower,
                        operator_ids=operator_ids,
                        unit_abilities=unit_abilities,
                        script_text=script_text,
                        ability_texts=ability_texts,
                        ability_data=ability_data,
                    )
                )
                continue
            direct_profile = build_direct_hero_evidence_profile(version_dir, tower)
            if direct_profile:
                profiles.append(direct_profile)
            continue
        profile = build_single_learning_tower_profile(
            tower=tower,
            operator_ids=operator_ids,
            learning_buttons=buttons,
            script_text=script_text,
            ability_texts=ability_texts,
            ability_data=ability_data,
        )
        attach_operator_supplemental_abilities(
            profile,
            operator_ids,
            buttons,
            unit_abilities,
            script_text,
            ability_texts,
            ability_data,
        )
        profiles.append(profile)
    return profiles


def write_individual_learning_profiles(version_dir: Path) -> dict[str, int]:
    output_root = version_dir / "hero_skill_text" / "tower_skill_profiles"
    output_root.mkdir(parents=True, exist_ok=True)
    profiles = build_all_learning_tower_profiles(version_dir)
    index_rows: list[dict[str, str]] = []

    for profile in profiles:
        folder = output_root / f"{safe_filename(profile['tower_id'])}_{safe_filename(profile['tower_name'])}"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "skill_profile.json").write_text(json.dumps(profile, ensure_ascii=False, indent=2), encoding="utf-8")
        if profile["tower_id"] == TOTEM_TOWER_ID and "damage_formula" in profile:
            markdown = render_totem_markdown(profile)
        elif profile.get("profile_kind") == "direct_hero_evidence_profile":
            markdown = render_direct_hero_evidence_markdown(profile)
        else:
            markdown = render_single_learning_profile_markdown(profile)
        (folder / "skill_profile.md").write_text(markdown, encoding="utf-8")
        learned_ids = profile.get("learned_output_skills") or profile.get("learned_ability_ids", [])
        attack_types = unique_in_order(
            [item.get("attack_type_cn", "") for item in profile.get("damage_outputs", []) if item.get("attack_type_cn")]
        )
        index_rows.append(
            {
                "英雄塔": profile["tower_name"],
                "建筑ID": profile["tower_id"],
                "实际单位ID": ", ".join(profile.get("operator_unit_ids", [])),
                "学习按钮ID": " / ".join(button.get("button_id", "") for button in profile.get("learning_buttons", [])),
                "按钮内技能ID": " / ".join(",".join(button.get("child_ability_ids", [])) for button in profile.get("learning_buttons", [])),
                "学到的技能ID": ", ".join(learned_ids),
                "伤害类型": " / ".join(attack_types),
                "档案路径": str(folder / "skill_profile.md"),
                "可信度": profile.get("confidence", ""),
                "是否需要人工核对": "是" if profile.get("needs_manual_review") else "否",
            }
        )

    index_path = version_dir / "hero_skill_text" / "英雄塔学习技能详细档案索引.csv"
    with index_path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=PROFILE_INDEX_COLUMNS)
        writer.writeheader()
        writer.writerows(index_rows)

    overview_lines = [
        "# 英雄塔学习技能详细档案索引",
        "",
        f"- 已建档英雄塔：{len(profiles)}",
        f"- 档案目录：{output_root}",
        "",
        "| 英雄塔 | 建筑ID | 实际单位ID | 学习按钮ID | 学到的技能ID | 伤害类型 | 可信度 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in index_rows:
        overview_lines.append(
            f"| {row['英雄塔']} | {row['建筑ID']} | {row['实际单位ID']} | {row['学习按钮ID']} | {row['学到的技能ID']} | {row['伤害类型']} | {row['可信度']} |"
        )
    overview_lines.append("")
    (version_dir / "hero_skill_text" / "英雄塔学习技能详细档案索引.md").write_text(
        "\n".join(overview_lines),
        encoding="utf-8",
    )

    return {
        "individual_profile_count": len(profiles),
        "profile_index_count": len(index_rows),
        "direct_evidence_profile_count": sum(
            1 for profile in profiles if profile.get("profile_kind") == "direct_hero_evidence_profile"
        ),
    }


def ability_ids_added_by_totem_learning(script_text: str) -> list[str]:
    """读取随机学习技能实际添加的四个切换技能。"""
    in_learn_branch = False
    found: list[str] = []
    learn_literal = rawcode_to_jass_literal(TOTEM_LEARN_ABILITY)
    for row in line_rows(script_text):
        text = row["text"]
        if "if GetSpellAbilityId()" in text and learn_literal in text:
            in_learn_branch = True
        if not in_learn_branch:
            continue
        if "UnitAddAbility" in text:
            for literal in re.findall(r"\$[0-9A-Fa-f]{8}", text):
                rawcode = jass_literal_to_rawcode(literal)
                if rawcode.startswith("A"):
                    found.append(rawcode)
        if in_learn_branch and "endfunction" in text:
            break
    expected_order = ["A0AA", "A0AB", "A0AH", "A0AI"]
    ordered = [ability_id for ability_id in expected_order if ability_id in found]
    remaining = [ability_id for ability_id in unique_in_order(found) if ability_id not in ordered]
    return ordered + remaining


def collect_totem_damage_outputs(script_text: str) -> list[dict[str, str]]:
    outputs: list[dict[str, str]] = []
    rows = function_rows(script_text, "BUw") or line_rows(script_text)
    for row in rows:
        text = row["text"]
        if "UnitDamagePointLoc" not in text or "R2" not in text:
            continue
        attack_match = re.search(r"\bATTACK_TYPE_[A-Z_]+\b", text)
        damage_match = re.search(r"\bDAMAGE_TYPE_[A-Z_]+\b", text)
        if not attack_match:
            continue
        attack_type = attack_match.group(0)
        outputs.append(
            {
                "attack_type": attack_type,
                "attack_type_cn": ATTACK_TYPE_CN.get(attack_type, attack_type),
                "damage_type": damage_match.group(0) if damage_match else "",
                "range": "1000",
                "source_line": str(row["line"]),
            }
        )
    dedup: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in outputs:
        if item["attack_type"] in seen:
            continue
        seen.add(item["attack_type"])
        dedup.append(item)
    order = ["ATTACK_TYPE_PIERCE", "ATTACK_TYPE_MELEE", "ATTACK_TYPE_CHAOS", "ATTACK_TYPE_MAGIC"]
    return sorted(dedup, key=lambda item: order.index(item["attack_type"]) if item["attack_type"] in order else 99)


def collect_totem_damage_formula(script_text: str) -> str:
    formula_lines: list[str] = []
    rows = function_rows(script_text, "BUw") or line_rows(script_text)
    for row in rows:
        text = compact(row["text"])
        if text.startswith("set JL=") or text.startswith("set JR="):
            formula_lines.append(text.removeprefix("set "))
    return "；".join(formula_lines)


def find_source_lines(script_text: str, markers: list[str]) -> list[int]:
    result: list[int] = []
    for row in line_rows(script_text):
        if all(marker in row["text"] for marker in markers):
            result.append(int(row["line"]))
    return result


def build_totem_skill_panel(script_text: str, version: str = "") -> dict[str, Any]:
    operator = infer_constructed_operator(script_text, TOTEM_TOWER_ID)
    learned_skills = ability_ids_added_by_totem_learning(script_text)
    damage_outputs = collect_totem_damage_outputs(script_text)
    damage_formula = collect_totem_damage_formula(script_text)

    learn_lines = find_source_lines(script_text, [rawcode_to_jass_literal(TOTEM_LEARN_ABILITY)])
    upgrade_lines = find_source_lines(script_text, [rawcode_to_jass_literal(TOTEM_UPGRADE_ABILITY)])

    return {
        "version": version,
        "tower_id": TOTEM_TOWER_ID,
        "tower_name": "图腾",
        "operator_unit_id": operator["unit_id"],
        "operator_source_line": operator.get("source_line", ""),
        "classification": "hero_tower",
        "confidence": "medium",
        "needs_manual_review": True,
        "reason": "图腾的玩家技能不在建筑壳 h06L 上，脚本建造后会创建 H06K 作为实际操作单位。",
        "skill_panels": [
            {
                "ability_id": TOTEM_LEARN_ABILITY,
                "name": "随机学习技能",
                "summary": "随机学会穿刺、物理/普通、混乱、魔法四种输出切换中的一个；已学技能初始等级为 2。",
                "actual_rules": [
                    "最多学习 4 个输出切换技能。",
                    "学习消耗按已学数量计算：木材 = 已学数量 * 18，所以第 1 个免费，第 2/3/4 个分别是 18/36/54 木。",
                    "力量要求按已学数量计算：力量 = 已学数量 * 80，所以第 1 个无要求，第 2/3/4 个分别是 80/160/240 力量。",
                    "脚本添加的四个切换技能为 A0AA、A0AB、A0AH、A0AI。",
                ],
                "source_lines": learn_lines,
                "confidence": "high",
                "needs_manual_review": False,
            },
            {
                "ability_id": TOTEM_UPGRADE_ABILITY,
                "name": "随机升级技能",
                "summary": "消耗木材和魔法，随机把已学习的一个输出切换技能提升 1 级，脚本最大提升到 4 级。",
                "actual_rules": [
                    "木材消耗：12。",
                    "魔法消耗：脚本大部分升级分支扣 300；魔法分支发现一处扣 350，需要进游戏核对。",
                    "技能等级：已学后从 2 级开始，升级逻辑允许 2/3 级继续提升，最高到 4 级。",
                    "每 40 智力提高最小伤害比例，脚本阈值为 40/80/120/160/200/240/280，对应 10% 到 70%。",
                ],
                "source_lines": upgrade_lines,
                "confidence": "medium",
                "needs_manual_review": True,
            },
        ],
        "learned_output_skills": learned_skills,
        "damage_outputs": damage_outputs,
        "damage_formula": damage_formula,
        "cooldown_rule": {
            "summary": "四个输出切换技能共享冷却。",
            "script_table": [
                "敏捷 >= 300：6 秒",
                "敏捷 >= 240：8 秒",
                "敏捷 >= 200：10 秒",
                "敏捷 >= 160：12 秒",
                "敏捷 >= 120：14 秒",
                "敏捷 >= 80：16 秒",
                "敏捷 >= 40：18 秒",
                "敏捷 < 40：20 秒",
            ],
            "manual_review_note": "用户截图显示 280 敏捷为 6 秒，但当前脚本判断是 300 敏捷为 6 秒，需要人工进图核对显示文本和实际脚本是否不一致。",
        },
        "manual_review_notes": [
            "技能按钮中文名来自用户截图；当前解包文本里没有直接找到这两段完整中文 tooltip。",
            "图腾魔法输出升级有一处脚本扣蓝 350，其余升级扣蓝 300，需要人工确认是否作者笔误或特殊分支。",
            "建筑壳 h06L 的 8-10 普通攻击不是图腾实际技能输出依据，实际技能伤害由 H06K/R2 的脚本公式结算。",
        ],
    }


def read_version_name(version_dir: Path) -> str:
    info_path = version_dir / "version_info.json"
    if not info_path.exists():
        return version_dir.name
    try:
        info = json.loads(info_path.read_text(encoding="utf-8"))
    except Exception:
        return version_dir.name
    return compact(info.get("version_name") or info.get("version") or info.get("map_file_name")) or version_dir.name


def render_totem_markdown(panel: dict[str, Any]) -> str:
    outputs_text = " / ".join(item["attack_type_cn"] for item in panel["damage_outputs"]) or "未识别"
    lines = [
        "# 英雄塔技能排查版",
        "",
        "说明：这里按玩家点开技能面板后的口径整理，不把建筑壳的通用字段当成最终技能数据。",
        "",
        f"## {panel['tower_name']}",
        "",
        f"- 塔ID：{panel['tower_id']}",
        f"- 实际操作单位：{panel['operator_unit_id']}",
        f"- 数据可信度：{panel['confidence']}，需要人工核对：{'是' if panel['needs_manual_review'] else '否'}",
        f"- 关键判断：{panel['reason']}",
        "",
        "### 技能",
        "",
    ]

    for skill in panel["skill_panels"]:
        lines.append(f"#### {skill['name']}（{skill['ability_id']}）")
        lines.append(f"- 作用：{skill['summary']}")
        for rule in skill["actual_rules"]:
            lines.append(f"- {rule}")
        if skill["source_lines"]:
            lines.append(f"- 脚本位置：war3map.j 第 {', '.join(map(str, skill['source_lines'][:8]))} 行附近")
        lines.append(f"- 可信度：{skill['confidence']}，需要人工核对：{'是' if skill['needs_manual_review'] else '否'}")
        lines.append("")

    lines.extend(
        [
            "### 输出切换与伤害类型",
            "",
            f"- 已识别输出类型：{outputs_text}",
            f"- 切换技能ID：{', '.join(panel['learned_output_skills']) or '未识别'}",
        ]
    )
    for item in panel["damage_outputs"]:
        lines.append(
            f"- {item['attack_type_cn']}：{item['attack_type']}，{item['damage_type']}，范围 {item['range']}，脚本第 {item['source_line']} 行"
        )
    lines.append("")

    lines.extend(
        [
            "### 伤害公式",
            "",
            "- 公式口径：先算最大伤害 JL，再从最小比例到 JL 之间随机取 JR，最后按当前切换类型造成范围伤害。",
            f"- 脚本公式：{panel['damage_formula'] or '未识别'}",
            "- 伤害范围：1000。",
            "",
            "### 冷却与成长",
            "",
            f"- {panel['cooldown_rule']['summary']}",
        ]
    )
    for item in panel["cooldown_rule"]["script_table"]:
        lines.append(f"- {item}")
    lines.append(f"- 注意：{panel['cooldown_rule']['manual_review_note']}")
    lines.append("")

    lines.append("### 需要人工核对")
    for note in panel["manual_review_notes"]:
        lines.append(f"- {note}")
    lines.append("")
    return "\n".join(lines)


LEARNING_TABLE_COLUMNS = [
    "序号",
    "英雄塔",
    "建筑ID",
    "实际单位ID",
    "是否发现学习按钮",
    "学习按钮ID",
    "按钮内技能ID",
    "完整拆解状态",
    "未完整统计原因",
    "证据行",
]


def learning_buttons_text(buttons: list[dict[str, Any]]) -> tuple[str, str]:
    button_ids = []
    child_groups = []
    for button in buttons:
        button_ids.append(button["button_id"])
        child_groups.append(",".join(button.get("child_ability_ids", [])))
    return " / ".join(button_ids), " / ".join(child_groups)


def build_hero_learning_button_rows(version_dir: Path) -> list[dict[str, str]]:
    raw_dir = version_dir / "raw"
    script_path = raw_dir / "war3map.j"
    script_text = script_path.read_text(encoding="utf-8", errors="replace") if script_path.exists() else ""
    unit_abilities = parse_slk(raw_dir / "Units__UnitAbilities.slk")
    ability_data = parse_slk(raw_dir / "Units__AbilityData.slk")

    rows: list[dict[str, str]] = []
    for index, tower in enumerate(read_hero_tower_rows(version_dir), start=1):
        tower_id = tower["tower_id"]
        candidates = infer_constructed_operator_candidates(script_text, tower_id)
        operator_ids = [item["unit_id"] for item in candidates]
        buttons = find_learning_buttons(operator_ids, unit_abilities, ability_data)
        button_id_text, child_id_text = learning_buttons_text(buttons)

        if buttons:
            has_button = "是"
        elif operator_ids:
            has_button = "否"
        else:
            has_button = "未确认"

        if tower_id == TOTEM_TOWER_ID and buttons:
            status = "已按图腾格式拆解"
            reason = ""
        elif buttons:
            status = "未完整拆解"
            reason = "已找到学习按钮和按钮内技能ID；还没有逐个追技能说明、伤害公式、伤害类型"
        elif operator_ids:
            status = "未发现同款学习按钮"
            reason = "实际英雄单位没有 spellbook 学习入口；可能是直接技能型英雄塔，需要人工截图核对"
        else:
            status = "未统计"
            reason = "没有从建造脚本追到实际英雄单位；疑似旧分类误入或需要重新确认"

        rows.append(
            {
                "序号": str(index),
                "英雄塔": tower["tower_name"],
                "建筑ID": tower_id,
                "实际单位ID": " / ".join(operator_ids),
                "是否发现学习按钮": has_button,
                "学习按钮ID": button_id_text,
                "按钮内技能ID": child_id_text,
                "完整拆解状态": status,
                "未完整统计原因": reason,
                "证据行": " / ".join(str(item.get("source_line", "")) for item in candidates if item.get("source_line")),
            }
        )
    return rows


def write_learning_button_csv(path: Path, rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=LEARNING_TABLE_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)


def render_learning_button_markdown(rows: list[dict[str, str]]) -> str:
    total = len(rows)
    with_button = [row for row in rows if row["是否发现学习按钮"] == "是"]
    completed = [row for row in rows if row["完整拆解状态"] == "已按图腾格式拆解"]
    incomplete = [row for row in with_button if row["完整拆解状态"] != "已按图腾格式拆解"]
    no_button = [row for row in rows if row["是否发现学习按钮"] == "否"]
    unknown = [row for row in rows if row["是否发现学习按钮"] == "未确认"]

    lines = [
        "# 英雄塔学习技能排查表",
        "",
        f"- 英雄塔总数：{total}",
        f"- 发现学习按钮：{len(with_button)}",
        f"- 已按图腾格式完整拆解：{len(completed)}",
        f"- 有学习按钮但未完整拆解：{len(incomplete)}",
        f"- 未发现同款学习按钮：{len(no_button)}",
        f"- 未确认：{len(unknown)}",
        "",
        "## 总表",
        "",
        "| 英雄塔 | 建筑ID | 实际单位ID | 是否发现学习按钮 | 学习按钮ID | 按钮内技能ID | 完整拆解状态 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        lines.append(
            "| {英雄塔} | {建筑ID} | {实际单位ID} | {是否发现学习按钮} | {学习按钮ID} | {按钮内技能ID} | {完整拆解状态} |".format(
                **{key: row.get(key, "") for key in LEARNING_TABLE_COLUMNS}
            )
        )

    lines.extend(["", "## 还没有按图腾格式完整统计的英雄塔", ""])
    if incomplete:
        for row in incomplete:
            lines.append(f"- {row['英雄塔']}（{row['建筑ID']}）：{row['未完整统计原因']}")
    else:
        lines.append("- 暂无")

    lines.extend(["", "## 未发现同款学习按钮，需要人工确认", ""])
    if no_button or unknown:
        for row in no_button + unknown:
            lines.append(f"- {row['英雄塔']}（{row['建筑ID']}）：{row['未完整统计原因']}")
    else:
        lines.append("- 暂无")

    lines.append("")
    return "\n".join(lines)


def write_learning_button_report(version_dir: Path) -> dict[str, int]:
    output_dir = version_dir / "hero_skill_text"
    output_dir.mkdir(parents=True, exist_ok=True)
    rows = build_hero_learning_button_rows(version_dir)
    write_learning_button_csv(output_dir / "英雄塔学习技能排查表.csv", rows)
    (output_dir / "英雄塔学习技能排查表.md").write_text(
        render_learning_button_markdown(rows),
        encoding="utf-8",
    )
    return {
        "hero_tower_count": len(rows),
        "learning_button_count": sum(1 for row in rows if row["是否发现学习按钮"] == "是"),
        "completed_learning_panel_count": sum(1 for row in rows if row["完整拆解状态"] == "已按图腾格式拆解"),
        "incomplete_learning_panel_count": sum(
            1
            for row in rows
            if row["是否发现学习按钮"] == "是" and row["完整拆解状态"] != "已按图腾格式拆解"
        ),
        "no_learning_button_count": sum(1 for row in rows if row["是否发现学习按钮"] == "否"),
        "unknown_learning_button_count": sum(1 for row in rows if row["是否发现学习按钮"] == "未确认"),
    }


def generate_hero_skill_panels(version_dir: Path) -> dict[str, int]:
    version_dir = Path(version_dir)
    script_path = version_dir / "raw" / "war3map.j"
    output_dir = version_dir / "hero_skill_text"
    output_dir.mkdir(parents=True, exist_ok=True)

    if not script_path.exists():
        (output_dir / "英雄塔技能排查版.md").write_text(
            "# 英雄塔技能排查版\n\n未找到 raw/war3map.j，无法提取脚本技能数据。\n",
            encoding="utf-8",
        )
        return {"totem_panel_count": 0, "report_count": 1}

    script_text = script_path.read_text(encoding="utf-8", errors="replace")
    version_name = read_version_name(version_dir)
    panels: list[dict[str, Any]] = []

    if rawcode_to_jass_literal(TOTEM_TOWER_ID) in script_text:
        panels.append(build_totem_skill_panel(script_text, version_name))

    if panels:
        markdown = render_totem_markdown(panels[0])
    else:
        markdown = "# 英雄塔技能排查版\n\n当前脚本未识别到图腾塔技能链，需人工核对。\n"

    (output_dir / "英雄塔技能排查版.md").write_text(markdown, encoding="utf-8")
    (output_dir / "hero_skill_panels.json").write_text(
        json.dumps(panels, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    learning_stats = write_learning_button_report(version_dir)
    individual_stats = write_individual_learning_profiles(version_dir)

    stats = {
        "totem_panel_count": len(panels),
        "report_count": 1,
        "json_count": len(panels),
    }
    stats.update(learning_stats)
    stats.update(individual_stats)
    return stats


def main() -> int:
    import argparse

    parser = argparse.ArgumentParser(description="生成英雄塔技能文字排查档案")
    parser.add_argument("version_dir", nargs="?", type=Path, default=ROOT / "data" / "current")
    args = parser.parse_args()

    stats = generate_hero_skill_panels(args.version_dir)
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    print(args.version_dir / "hero_skill_text" / "英雄塔技能排查版.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
