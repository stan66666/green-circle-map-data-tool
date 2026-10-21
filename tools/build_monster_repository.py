from __future__ import annotations

from random_integer_expression import integer_random_expression, integer_random_condition, outcome_probability

import argparse
import json
import re
import sys
from copy import deepcopy
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from pathlib import Path
from typing import Any


TOOLS_DIR = Path(__file__).resolve().parent
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

import analyze_w3x as analyzer
from import_map_version import parse_w3a_ability_mods


SCHEMA_VERSION = 10
CAPTURE_ABILITY_IDS = {
    "beastmaster": "A0MN",
    "fumo": "A0NF",
}
CAPTURE_EXCLUDED_UNIT_IDS = {"Udea", "Udre"}
MANUAL_CAPTURE_CONFIRMATIONS = {"nder", "e004", "enec", "nalb"}
MANUAL_BASIC_ATTACK_CONFIRMATIONS = {
    "even": "wandering",
    "u00K": "chance_wandering",
    "ufro": "chance_wandering",
    "nder": "wandering",
    "e004": "wandering",
    "enec": "wandering",
    "nalb": "attacks",
}
SPECIAL_MONSTER_IDS = {
    "n090",  # 大蜘蛛
    "h09H",  # 金色的骑士
    "o005",  # 强壮的巨魔
    "n094",  # 邪恶的堕落树人
    "nenp",  # 毒性树人
    "nalb",  # 灵魂飞龙
    "n091",  # 巨大的蛇女
    "n09H",  # 致命的掘地者
    "earc",  # 弓箭手
    "n09J",  # 约24000攻击的强盗领主
    "n07Y",  # 极速闪避精灵龙
    "n083",  # 敏捷的狂暴守卫
    "n07J",  # 黄色幼龙
    "n08P",  # 邪恶的胖子
}
RAW_LITERAL_RE = re.compile(r"\$[0-9A-Fa-f]{8}")
SET_RAWCODE_RE = re.compile(r"set\s+([A-Za-z][A-Za-z0-9_]*)=(\$[0-9A-Fa-f]{8})")
DIRECT_CREATE_RE = re.compile(
    r"CreateNUnitsAtLoc(?:FacingLocBJ)?\([^,]+,(\$[0-9A-Fa-f]{8}),Player\(11\)"
)
WAVE_START_RE = re.compile(
    r"第[一二三四五六七八九十]+波开始|(?:BOSS|Boss|boss)波开始|熊猫Boss波开始"
)
TARGET_TYPE_ZH = {
    "air": "空中",
    "debris": "残骸",
    "enemy": "敌人",
    "enemies": "敌人",
    "friend": "友军",
    "ground": "地面",
    "invulnerable": "无敌单位",
    "item": "物品",
    "neutral": "中立单位",
    "nonhero": "非英雄",
    "organic": "有机单位",
    "self": "自身",
    "structure": "建筑",
    "ward": "守卫",
}
WEAPON_TYPE_ZH = {
    "aline": "直线溅射",
    "artillery": "炮火",
    "instant": "瞬发",
    "mbounce": "弹射",
    "missile": "投射物",
    "msplash": "范围投射物",
    "normal": "近战",
}
SCRIPT_ATTACK_TYPE_ZH = {
    "ATTACK_TYPE_CHAOS": "混乱",
    "ATTACK_TYPE_HERO": "英雄",
    "ATTACK_TYPE_MELEE": "普通",
    "ATTACK_TYPE_PIERCE": "穿刺",
    "ATTACK_TYPE_SIEGE": "攻城",
}
SCRIPT_DAMAGE_TYPE_ZH = {
    "DAMAGE_TYPE_ENHANCED": "无视护甲",
    "DAMAGE_TYPE_NORMAL": "不无视护甲",
}
HERO_STAT_ZH = {"Int": "智力", "Agi": "敏捷", "Str": "力量"}
COMMON_TRAIT_TEXT = {
    "Aloc": "无法被玩家直接选中",
    "Avul": "无敌",
}
PET_TALENT_NAMES = {
    "A0N0": "一级加速天赋",
    "A0MZ": "二级加速天赋",
    "A0MX": "一级加攻天赋",
    "A0MY": "二级加攻天赋",
}

# Warcraft III base values that the map's custom abilities inherit when a field is
# not overridden. These rows were checked against Units\AbilityData.slk from the
# local War3Patch.mpq used by this map. Keep only fields needed by the pet pool.
BASE_ABILITY_DEFAULTS: dict[str, dict[str, str]] = {
    "AHbh": {"DataC1": "25", "DataC2": "25", "DataC3": "25", "DataC4": "25"},
    "ANrf": {
        "DataE1": "5",
        "DataE2": "10",
        "DataE3": "15",
        "DataE4": "15",
    },
    "AOws": {
        "DataA1": "25",
        "DataA2": "50",
        "DataA3": "75",
        "DataA4": "75",
    },
    "AHtc": {
        "DataA1": "60",
        "DataA2": "100",
        "DataA3": "140",
        "DataA4": "150",
        "DataB1": "0",
        "DataB2": "0",
        "DataB3": "0",
        "DataB4": "0",
    },
    "AUdd": {"DataB1": "1"},
    "AUfn": {
        "DataA1": "50",
        "DataA2": "100",
        "DataA3": "150",
        "DataA4": "150",
        "DataB1": "100",
        "DataB2": "100",
        "DataB3": "100",
        "DataB4": "100",
    },
    "AIcb": {"DataA1": "5"},
    "AHtb": {
        "DataA1": "100",
        "DataA2": "225",
        "DataA3": "350",
        "Cool1": "9",
        "Cool2": "9",
        "Cool3": "9",
    },
    "ANtm": {"DataB1": "0"},
    "Aroc": {"DataA1": "25"},
    "ANdh": {
        "DataA1": "0",
        "DataA2": "0",
        "DataA3": "0",
        "DataA4": "0",
        "DataD1": "0",
        "DataD2": "0",
        "DataD3": "0",
        "DataD4": "0",
    },
}

# Native aliases can differ from their base code (Aihn cannot use items, AInv can).
# Verified in the same archive; AbilityMetaData inv1-5 maps to DataA-E.
NATIVE_ALIAS_DEFAULTS = {"Aihn": {"code": "AInv", "DataC1": "0"}}

# Native ability damage classifications are hard-coded by Warcraft and cannot be
# changed through object-data fields. The base-code bindings below were checked
# against the local Warcraft III 1.26 War3Patch.mpq used by this project:
#   War3Patch.mpq SHA-256 873825F51EA7213E6A62A40F52967036D6F980411D1F7D76172FEBE12723B53F
#   Units\AbilityData.slk SHA-256 DDC360800784F808219BBC2518B16B0F12413082AADA2755CC00944ADCC31CEC
# The native event types were cross-checked with the published damage-event test
# map whose extracted script records GetEventDamageType/GetEventAttackType:
#   https://www.hiveworkshop.com/threads/316271/
#   tmp.w3x SHA-256 75A9196623D23B976D409C6199AE3F61E139E33005D2D53DC5D1918260C61BCA
NATIVE_DAMAGE_PROFILES: dict[str, dict[str, str]] = {
    "AUcs": {
        "typeText": "音波（Sonic）",
        "behaviorText": "按魔法伤害规则结算：不能伤害魔法免疫单位，并绕过护甲值。",
    },
    "AOcl": {
        "typeText": "闪电（Lightning）",
        "behaviorText": "按魔法伤害规则结算：不能伤害魔法免疫单位，并绕过护甲值。",
    },
    "ANbf": {
        "typeText": "初始伤害为音波（Sonic）；醉酒云雾引燃的持续伤害为火焰（Fire）",
        "behaviorText": "两段均按魔法伤害规则结算：不能伤害魔法免疫单位，并绕过护甲值。",
    },
}
NATIVE_DAMAGE_SOURCE_TEXT = (
    "Warcraft III 1.26 War3Patch.mpq/Units\\AbilityData.slk 基础能力绑定；"
    "Warcraft 原生伤害事件测试图 tmp.w3x（SHA-256 75A9196623D23B976D409C6199AE3F61E139E33005D2D53DC5D1918260C61BCA）"
)

# Numeric unit-weapon defaults inherited by standard Warcraft units when the
# optimized map SLK omits an unchanged cell. They were read from the local
# War3Patch.mpq (SHA-256 873825F51EA7213E6A62A40F52967036D6F980411D1F7D76172FEBE12723B53F),
# Units\UnitWeapons.slk (SHA-256 03C9CBC02D703CF5F8B5B1ED4DA789FFCF733AFF44F8E2F70B7937E4DE613B33).
# A dash in the base table is intentionally not copied because it is not a
# numeric value. Custom map unit IDs are never matched by name or appearance.
BASE_UNIT_WEAPON_DEFAULTS: dict[str, dict[str, str]] = {
    "ncpn": {"dmgplus1": "6", "dmgplus2": "0", "castbsw": "0.51"},
    "nbdm": {"dmgplus1": "11", "castpt": "0.5", "castbsw": "0.51"},
    "ugho": {
        "dmgplus1": "10",
        "dmgplus2": "0",
        "castpt": "0",
        "castbsw": "0.51",
    },
    "Ntin": {
        "dmgplus1": "0",
        "dmgplus2": "0",
        "castpt": "0.53",
        "castbsw": "0.5",
    },
    "Npbm": {
        "dmgplus1": "0",
        "dmgplus2": "0",
        "castpt": "0.4",
        "castbsw": "0.5",
    },
    "Nalc": {
        "dmgplus1": "0",
        "dmgplus2": "0",
        "castpt": "0.4",
        "castbsw": "0.5",
    },
    "Nfir": {
        "dmgplus1": "0",
        "dmgplus2": "0",
        "castpt": "0.67",
        "castbsw": "0.4",
    },
    "Udre": {
        "dmgplus1": "0",
        "dmgplus2": "0",
        "castpt": "0.3",
        "castbsw": "1.53",
    },
    "ndmu": {"dmgplus1": "10", "castpt": "0", "castbsw": "0.51"},
    "otbr": {"dmgplus1": "12", "castpt": "0", "castbsw": "0"},
    "nane": {"dmgplus1": "23", "castpt": "0", "castbsw": "0.51"},
    "ucry": {"dmgplus1": "25", "castpt": "0", "castbsw": "0.51"},
    "ugar": {
        "dmgplus1": "60",
        "dmgplus2": "17",
        "castpt": "0",
        "castbsw": "0.51",
    },
    "emtg": {
        "dmgplus1": "26",
        "dmgplus2": "32",
        "castpt": "0",
        "castbsw": "3",
    },
    "nanw": {"dmgplus1": "13", "castpt": "0", "castbsw": "0.51"},
}

W3A_FIELD_PREFIX = {
    "acdn": "Cool",
    "aran": "Rng",
    "aare": "Area",
    "adur": "Dur",
    "ahdu": "HeroDur",
    "Roa1": "DataA",
    "Hbz1": "DataA",
    "Hbz2": "DataB",
    "Hbz3": "DataC",
    "Hbz4": "DataD",
    "Hbz5": "DataE",
    "Hbz6": "DataF",
    "Wrs1": "DataA",
    "Htc1": "DataA",
    "Htc2": "DataB",
    "Htc3": "DataC",
    "Htc4": "DataD",
    "Udd1": "DataA",
    "Udd2": "DataB",
    "Ucs1": "DataA",
    "Ucs2": "DataB",
    "Ucs3": "DataC",
    "Ucs4": "DataD",
    "Ocl1": "DataA",
    "Ocl2": "DataB",
    "Ocl3": "DataC",
    "Ufn1": "DataA",
    "Ufn2": "DataB",
    "Sta1": "DataA",
    "Sta2": "DataB",
    "Sta3": "DataC",
    "Sta4": "DataD",
    "Idic": "DataA",
    "Iarp": "DataB",
    "Iob5": "DataE",
    "Hbh1": "DataA",
    "Hbh2": "DataB",
    "Hbh3": "DataC",
    "Hbh4": "DataD",
    "inv1": "DataA",
    "inv2": "DataB",
    "inv3": "DataC",
    "inv4": "DataD",
    "inv5": "DataE",
    "Ocr1": "DataA",
    "Ocr2": "DataB",
    "Ocr3": "DataC",
    "Ocr4": "DataD",
    "Htb1": "DataA",
    "Ntm1": "DataA",
    "Ntm2": "DataB",
    "Ntm3": "DataC",
    "Ntm4": "DataD",
    "Nsi1": "DataA",
    "Nsi2": "DataB",
    "Nsi3": "DataC",
    "Nsi4": "DataD",
    "Nbf5": "DataE",
    "Uau1": "DataA",
    "Akb1": "DataA",
    "Eev1": "DataA",
    "Oae1": "DataA",
    "Oae2": "DataB",
    "Had1": "DataA",
    "Inf1": "DataA",
    "Inf2": "DataB",
    "Crs1": "DataA",
    "Rej1": "DataA",
    "Rej2": "DataB",
    "Blo1": "DataA",
    "Blo2": "DataB",
    "Ohw1": "DataA",
    "Ohw2": "DataB",
    "Ohw3": "DataC",
}


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def rawcode_literal(rawcode: str) -> str:
    return f"${int.from_bytes(rawcode.encode('latin1'), 'big'):08X}"


def _function_blocks(script_text: str) -> list[dict[str, Any]]:
    blocks: list[dict[str, Any]] = []
    for start_line, end_line, lines in analyzer.find_function_blocks(script_text):
        name_match = re.match(r"function\s+(\w+)\s+", lines[0])
        if not name_match:
            continue
        blocks.append(
            {
                "name": name_match.group(1),
                "startLine": start_line,
                "endLine": end_line,
                "lines": lines,
            }
        )
    return blocks


def _trigger_actions(blocks: list[dict[str, Any]]) -> dict[str, str]:
    actions: dict[str, str] = {}
    for block in blocks:
        joined = "\n".join(block["lines"])
        for trigger in re.findall(r"set\s+(\w+)=CreateTrigger\(\)", joined):
            match = re.search(
                rf"TriggerAddAction\({re.escape(trigger)},function\s+(\w+)\)",
                joined,
            )
            if match:
                actions[trigger] = match.group(1)
    return actions


def _line_candidates(
    block: dict[str, Any], pattern: re.Pattern[str]
) -> list[tuple[str, int]]:
    result: list[tuple[str, int]] = []
    for offset, line in enumerate(block["lines"]):
        for match in pattern.finditer(line):
            literal = match.group(2) if pattern is SET_RAWCODE_RE else match.group(1)
            result.append(
                (analyzer.rawcode_from_int_literal(literal), block["startLine"] + offset)
            )
    return result


def _parse_probability_nodes(
    lines: list[str], start_line: int, index: int = 0, stops: tuple[str, ...] = ()
) -> tuple[list[dict[str, Any]], int, str]:
    nodes: list[dict[str, Any]] = []
    while index < len(lines):
        stripped = lines[index].strip()
        if stripped in stops:
            return nodes, index, stripped
        if stripped.startswith("if ") and stripped.endswith(" then"):
            condition = stripped[3:-5].strip()
            then_nodes, index, marker = _parse_probability_nodes(
                lines, start_line, index + 1, ("else", "endif")
            )
            else_nodes: list[dict[str, Any]] = []
            if marker == "else":
                else_nodes, index, marker = _parse_probability_nodes(
                    lines, start_line, index + 1, ("endif",)
                )
            if marker == "endif":
                index += 1
            nodes.append(
                {
                    "kind": "if",
                    "condition": condition,
                    "then": then_nodes,
                    "else": else_nodes,
                }
            )
            continue
        nodes.append(
            {
                "kind": "line",
                "text": stripped,
                "sourceLine": start_line + index,
            }
        )
        index += 1
    return nodes, index, ""


def _probability_tracked_variables(blocks: list[dict[str, Any]]) -> set[str]:
    tracked: set[str] = set()
    for block in blocks:
        for line in block["lines"]:
            match = re.match(
                r"\s*if\s+([A-Za-z][A-Za-z0-9_]*)\s*(?:==|!=|<=|>=|<|>)\s*-?\d+\s+then\s*$",
                line,
            )
            if match:
                tracked.add(match.group(1))
    return tracked


def _node_changes_probability_data(
    node: dict[str, Any], tracked_variables: set[str]
) -> bool:
    if node["kind"] == "if":
        return any(
            _node_changes_probability_data(child, tracked_variables)
            for child in node["then"] + node["else"]
        )
    line = node["text"]
    raw_match = SET_RAWCODE_RE.fullmatch(line)
    if raw_match:
        return True
    set_match = re.match(r"set\s+([A-Za-z][A-Za-z0-9_]*)=", line)
    return bool(set_match and set_match.group(1) in tracked_variables)


def _node_changes_tracked_state(
    node: dict[str, Any], tracked_variables: set[str]
) -> bool:
    if node["kind"] == "if":
        return any(
            _node_changes_tracked_state(child, tracked_variables)
            for child in node["then"] + node["else"]
        )
    set_match = re.match(r"set\s+([A-Za-z][A-Za-z0-9_]*)=", node["text"])
    return bool(set_match and set_match.group(1) in tracked_variables)


def _compare_integer(left: int, operator: str, right: int) -> bool:
    return {
        "==": left == right,
        "!=": left != right,
        "<": left < right,
        "<=": left <= right,
        ">": left > right,
        ">=": left >= right,
    }[operator]


def _condition_probability(
    condition: str, environment: dict[str, int]
) -> Fraction | bool | None:
    random_match = re.fullmatch(
        r"GetRandomInt\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)\s*(==|!=|<=|>=|<|>)\s*(-?\d+)",
        condition,
    )
    if random_match:
        lower, upper, operator, target = random_match.groups()
        first, last, expected = int(lower), int(upper), int(target)
        if first > last:
            return None
        outcomes = range(first, last + 1)
        matches = sum(_compare_integer(value, operator, expected) for value in outcomes)
        return Fraction(matches, last - first + 1)

    variable_match = re.fullmatch(
        r"([A-Za-z][A-Za-z0-9_]*)\s*(==|!=|<=|>=|<|>)\s*(-?\d+)",
        condition,
    )
    if variable_match:
        variable, operator, target = variable_match.groups()
        if variable not in environment:
            return None
        return _compare_integer(environment[variable], operator, int(target))
    return None


def _merge_probability_states(
    states: list[tuple[Fraction, dict[str, int], bool]]
) -> list[tuple[Fraction, dict[str, int], bool]]:
    merged: dict[tuple[tuple[tuple[str, int], ...], bool], Fraction] = {}
    environments: dict[tuple[tuple[tuple[str, int], ...], bool], dict[str, int]] = {}
    for probability, environment, exact in states:
        if probability == 0:
            continue
        key = (tuple(sorted(environment.items())), exact)
        merged[key] = merged.get(key, Fraction(0, 1)) + probability
        environments[key] = environment
    return [
        (probability, dict(environments[key]), key[1])
        for key, probability in merged.items()
    ]


def _evaluate_probability_nodes(
    nodes: list[dict[str, Any]],
    states: list[tuple[Fraction, dict[str, int], bool]],
    tracked_variables: set[str],
    events: dict[tuple[str, int], dict[str, Any]],
) -> list[tuple[Fraction, dict[str, int], bool]]:
    current = states
    for node in nodes:
        if node["kind"] == "if":
            relevant = _node_changes_probability_data(node, tracked_variables)
            if not relevant:
                continue
            branches: list[tuple[Fraction, dict[str, int], bool]] = []
            for probability, environment, exact in current:
                condition = _condition_probability(node["condition"], environment)
                if condition is True:
                    branches.extend(
                        _evaluate_probability_nodes(
                            node["then"],
                            [(probability, dict(environment), exact)],
                            tracked_variables,
                            events,
                        )
                    )
                elif condition is False:
                    branches.extend(
                        _evaluate_probability_nodes(
                            node["else"],
                            [(probability, dict(environment), exact)],
                            tracked_variables,
                            events,
                        )
                    )
                elif isinstance(condition, Fraction):
                    branches.extend(
                        _evaluate_probability_nodes(
                            node["then"],
                            [(probability * condition, dict(environment), exact)],
                            tracked_variables,
                            events,
                        )
                    )
                    branches.extend(
                        _evaluate_probability_nodes(
                            node["else"],
                            [(probability * (1 - condition), dict(environment), exact)],
                            tracked_variables,
                            events,
                        )
                    )
                else:
                    # 未识别条件不能拿 50% 代替；分支只用于继续发现候选，结果标为不精确。
                    uncertain_branches: list[tuple[Fraction, dict[str, int], bool]] = []
                    uncertain_branches.extend(
                        _evaluate_probability_nodes(
                            node["then"],
                            [(probability / 2, dict(environment), False)],
                            tracked_variables,
                            events,
                        )
                    )
                    uncertain_branches.extend(
                        _evaluate_probability_nodes(
                            node["else"],
                            [(probability / 2, dict(environment), False)],
                            tracked_variables,
                            events,
                        )
                    )
                    if _node_changes_tracked_state(node, tracked_variables):
                        branches.extend(uncertain_branches)
                    else:
                        # 分支只决定怪物、不改后续阵容变量；不能让一次未知概率污染后面所有波次。
                        branches.append((probability, dict(environment), exact))
            current = _merge_probability_states(branches)
            continue

        line = node["text"]
        raw_match = SET_RAWCODE_RE.fullmatch(line)
        if raw_match:
            unit_id = analyzer.rawcode_from_int_literal(raw_match.group(2))
            key = (unit_id, node["sourceLine"])
            event = events.setdefault(key, {"probability": Fraction(0, 1), "exact": True})
            for probability, _environment, exact in current:
                event["probability"] += probability
                event["exact"] = event["exact"] and exact
            continue

        random_set = re.fullmatch(
            r"set\s+([A-Za-z][A-Za-z0-9_]*)=GetRandomInt\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)",
            line,
        )
        if random_set and random_set.group(1) in tracked_variables:
            variable, lower, upper = random_set.groups()
            first, last = int(lower), int(upper)
            if first <= last:
                expanded: list[tuple[Fraction, dict[str, int], bool]] = []
                divisor = last - first + 1
                for probability, environment, exact in current:
                    for value in range(first, last + 1):
                        updated = dict(environment)
                        updated[variable] = value
                        expanded.append((probability / divisor, updated, exact))
                current = _merge_probability_states(expanded)
            continue

        integer_set = re.fullmatch(
            r"set\s+([A-Za-z][A-Za-z0-9_]*)=(-?\d+)", line
        )
        if integer_set and integer_set.group(1) in tracked_variables:
            variable, raw_value = integer_set.groups()
            current = [
                (probability, {**environment, variable: int(raw_value)}, exact)
                for probability, environment, exact in current
            ]
    return _merge_probability_states(current)


def _format_appearance_chance(event: dict[str, Any] | None) -> dict[str, Any]:
    if not event or not event.get("exact"):
        return {
            "status": "unknown",
            "numerator": None,
            "denominator": None,
            "percentText": "",
            "displayText": "出现概率需要确认",
            "source": "map_random_branch_unresolved",
        }
    probability: Fraction = event["probability"]
    percent = float(probability * 100)
    percent_text = f"{percent:.2f}".rstrip("0").rstrip(".") + "%"
    fraction_text = (
        "" if probability.denominator == 1 else f"（{probability.numerator}/{probability.denominator}）"
    )
    return {
        "status": "exact",
                "scope": "static_uniform_independent_draw_model",
                "runtimeCertified": False,
        "numerator": probability.numerator,
        "denominator": probability.denominator,
        "percentText": percent_text,
        "displayText": f"出现概率 {percent_text}{fraction_text}",
        "source": "map_random_branch",
    }


def _wave_assignment_chances(
    wave_blocks: list[dict[str, Any]],
    by_name: dict[str, dict[str, Any]],
    trigger_actions: dict[str, str],
) -> dict[str, dict[tuple[str, int], dict[str, Any]]]:
    enabled_triggers = {
        trigger
        for block in wave_blocks
        for trigger in re.findall(
            r"EnableTrigger\((\w+)\)", "\n".join(block["lines"])
        )
    }
    action_blocks = [
        by_name[action_name]
        for trigger in enabled_triggers
        for action_name in [trigger_actions.get(trigger, "")]
        if action_name in by_name
    ]
    tracked_variables = _probability_tracked_variables(wave_blocks + action_blocks)
    states: list[tuple[Fraction, dict[str, int], bool]] = [(Fraction(1, 1), {}, True)]
    result: dict[str, dict[tuple[str, int], dict[str, Any]]] = {}
    for block in wave_blocks:
        events: dict[tuple[str, int], dict[str, Any]] = {}
        nodes, _index, _marker = _parse_probability_nodes(
            block["lines"], block["startLine"]
        )
        states = _evaluate_probability_nodes(
            nodes, states, tracked_variables, events
        )
        joined = "\n".join(block["lines"])
        for trigger in re.findall(r"EnableTrigger\((\w+)\)", joined):
            action_block = by_name.get(trigger_actions.get(trigger, ""))
            if not action_block:
                continue
            action_nodes, _index, _marker = _parse_probability_nodes(
                action_block["lines"], action_block["startLine"]
            )
            states = _evaluate_probability_nodes(
                action_nodes, states, tracked_variables, events
            )
        result[block["name"]] = events
    return result


def extract_wave_candidates(script_text: str) -> list[dict[str, Any]]:
    """从当前地图脚本直接提取每波所有可能主怪和同波额外怪。"""

    blocks = _function_blocks(script_text)
    by_name = {block["name"]: block for block in blocks}
    trigger_actions = _trigger_actions(blocks)
    wave_blocks = [
        block
        for block in blocks
        if any(WAVE_START_RE.search(line) for line in block["lines"])
    ]
    chance_events = _wave_assignment_chances(
        wave_blocks, by_name, trigger_actions
    )
    scenarios_by_wave: dict[int, int] = {}
    waves: list[dict[str, Any]] = []

    for block in blocks:
        display_lines = [line for line in block["lines"] if WAVE_START_RE.search(line)]
        if not display_lines:
            continue
        joined = "\n".join(block["lines"])
        explicit_wave = next(
            (
                analyzer.parse_chinese_wave_number(line)
                for line in display_lines
                if analyzer.parse_chinese_wave_number(line) is not None
            ),
            None,
        )
        boss_line = next(
            (
                line
                for line in display_lines
                if "BOSS波开始" in line
                or "Boss波开始" in line
                or "boss波开始" in line
            ),
            "",
        )
        db_match = re.search(r"set\s+DB=(\d+)", joined)
        wave_number = explicit_wave or (int(db_match.group(1)) if db_match else None)
        if wave_number is None:
            continue

        scenario = scenarios_by_wave.get(wave_number, 0) + 1
        scenarios_by_wave[wave_number] = scenario
        is_boss = bool(boss_line)
        is_final_boss = any("熊猫" in line for line in display_lines)

        main_candidates = _line_candidates(block, SET_RAWCODE_RE)
        # 第30波一类特殊波次通过启用的定时触发器动态选择主怪，需追到其动作函数。
        for trigger in re.findall(r"EnableTrigger\((\w+)\)", joined):
            action_name = trigger_actions.get(trigger)
            action_block = by_name.get(action_name or "")
            if action_block:
                main_candidates.extend(_line_candidates(action_block, SET_RAWCODE_RE))

        extra_candidates = _line_candidates(block, DIRECT_CREATE_RE)
        unique_main: list[tuple[str, int]] = []
        seen_main: set[str] = set()
        for unit_id, line in main_candidates:
            if unit_id not in seen_main:
                seen_main.add(unit_id)
                unique_main.append((unit_id, line))
        unique_extra: list[tuple[str, int]] = []
        seen_extra: set[str] = set()
        for unit_id, line in extra_candidates:
            if unit_id not in seen_extra:
                seen_extra.add(unit_id)
                unique_extra.append((unit_id, line))

        main_kind = "random_main" if len(unique_main) > 1 else "main"
        block_chances = chance_events.get(block["name"], {})
        candidates = [
            {
                "unitId": unit_id,
                "appearance": main_kind,
                "sourceLine": line,
                "appearanceChance": _format_appearance_chance(
                    block_chances.get((unit_id, line))
                ),
            }
            for unit_id, line in unique_main
        ]
        extra_kind = "boss_unit" if is_boss and not unique_main else "extra"
        candidates.extend(
            {
                "unitId": unit_id,
                "appearance": extra_kind,
                "sourceLine": line,
            }
            for unit_id, line in unique_extra
        )
        waves.append(
            {
                "waveNumber": wave_number,
                "label": (
                    f"第{wave_number}波熊猫Boss"
                    if is_final_boss
                    else f"第{wave_number}波Boss"
                    if is_boss
                    else f"第{wave_number}波"
                ),
                "isBoss": is_boss,
                "scenario": scenario,
                "sourceLine": block["startLine"],
                "candidates": candidates,
            }
        )

    return sorted(waves, key=lambda row: (row["waveNumber"], row["scenario"]))


def _has_attack_data(weapon: dict[str, str], slot: int) -> bool:
    # SLK 会给未启用的第二攻击栏留下默认攻击类型，不能仅凭 atkType 判为真实攻击。
    return any(
        weapon.get(f"{field}{slot}", "") != ""
        for field in (
            "dmgplus",
            "dice",
            "sides",
            "cool",
            "rangeN",
            "weapTp",
            "targs",
        )
    )


def _is_displayed_attack(weapon: dict[str, str], slot: int) -> bool:
    value = weapon.get(f"showUI{slot}", "")
    if value == "":
        return True
    try:
        return float(value) > 0
    except ValueError:
        return value.strip().lower() not in {"false", "no"}


def _target_text(value: str) -> str:
    targets = [item.strip() for item in value.split(",") if item.strip() and item != "_"]
    return "、".join(TARGET_TYPE_ZH.get(item, item) for item in targets)


def _attack_enabled_state(weapon: dict[str, str], slot: int) -> str:
    value = weapon.get("weapsOn", "")
    if value == "":
        return "地图未直接标明"
    try:
        enabled = int(float(value)) & (1 if slot == 1 else 2)
    except ValueError:
        return "地图未直接标明"
    return "原始状态已启用" if enabled else "原始状态未启用"


def build_attack_forms(weapon: dict[str, str]) -> list[dict[str, Any]]:
    forms: list[dict[str, Any]] = []
    for slot in (1, 2):
        if not _has_attack_data(weapon, slot):
            continue
        displayed = _is_displayed_attack(weapon, slot)
        forms.append(
            {
                "slot": slot,
                "label": f"攻击方式{'一' if slot == 1 else '二'}",
                "damage": analyzer.calc_damage_range_for_slot(weapon, slot),
                "attackType": analyzer.attack_type_text(weapon, slot),
                "interval": analyzer.to_int_text(weapon.get(f"cool{slot}", "")),
                "range": analyzer.to_int_text(weapon.get(f"rangeN{slot}", "")),
                "targets": weapon.get(f"targs{slot}", ""),
                "targetText": _target_text(weapon.get(f"targs{slot}", "")),
                "weaponType": WEAPON_TYPE_ZH.get(
                    weapon.get(f"weapTp{slot}", ""),
                    weapon.get(f"weapTp{slot}", ""),
                ),
                "enabledState": _attack_enabled_state(weapon, slot),
                "isDisplayed": displayed,
                "needsManualReview": not displayed,
                "notes": (
                    "地图单位数据中存在该攻击配置，但界面显示标记为关闭，是否实际启用需要人工核对。"
                    if not displayed
                    else ""
                ),
            }
        )
    return forms


def merge_unit_weapon_defaults(
    weapon_rows: dict[str, dict[str, str]],
) -> dict[str, dict[str, str]]:
    merged_rows = deepcopy(weapon_rows)
    for unit_id, defaults in BASE_UNIT_WEAPON_DEFAULTS.items():
        if unit_id not in merged_rows:
            continue
        merged = dict(defaults)
        merged.update(merged_rows[unit_id])
        merged_rows[unit_id] = merged
    return merged_rows


def _clean_ability_name(value: str) -> str:
    cleaned = analyzer.strip_war3_color(value)
    cleaned = cleaned.split(",", 1)[0].strip()
    cleaned = re.sub(
        r"\s*\([^)]\)\s*-\s*\[等级\s*\d+\]\s*$", "", cleaned
    ).strip()
    return re.sub(r"^[\W\d_]+", "", cleaned, flags=re.UNICODE).strip()


def _level_series(row: dict[str, str], prefix: str, suffix: str = "") -> str:
    try:
        level_count = max(1, int(float(row.get("levels", "1"))))
    except ValueError:
        level_count = 1
    values = [
        (level, analyzer.to_int_text(row.get(f"{prefix}{level}", "")))
        for level in range(1, level_count + 1)
        if row.get(f"{prefix}{level}", "") != ""
    ]
    if not values:
        return ""
    unique = {value for _, value in values}
    if len(unique) == 1:
        return f"{values[0][1]}{suffix}"
    return "；".join(f"{level}级 {value}{suffix}" for level, value in values)


def _passive_value_description(row: dict[str, str]) -> str:
    code = row.get("code", "")
    value = row.get("DataA1", "")
    try:
        number = float(value)
    except ValueError:
        return ""
    if code == "AIas":
        return f"攻击速度提高{analyzer.to_int_text(str(number * 100))}%"
    if code == "AIat":
        return f"攻击力增加{analyzer.to_int_text(value)}"
    return ""


def _merge_ability_rows(
    ability_data: dict[str, dict[str, str]],
    base_defaults: dict[str, dict[str, str]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
    *,
    inherit_level_five: bool = True,
) -> dict[str, dict[str, str]]:
    native_document = json.loads((TOOLS_DIR / "data" / "native-ability-defaults.json").read_text(encoding="utf-8"))
    native = native_document["abilities"]
    merged_rows: dict[str, dict[str, str]] = {}
    for ability_id, custom_row in ability_data.items():
        base_code = custom_row.get("code", "")
        # Only the exact native object is safe to fill from the native table.
        # Optimized custom objects can omit zero-valued overrides.
        row = {key: value for key, value in native.get(ability_id, {}).items() if value not in {"", "-", "_"}}
        row.update(base_defaults.get(base_code, {}))
        if ability_id in native:
            row.update({key: value for key, value in native[ability_id].items() if value not in {"", "-", "_"}})
        alias_defaults = NATIVE_ALIAS_DEFAULTS.get(ability_id, {})
        if alias_defaults.get("code") == base_code:
            row.update(alias_defaults)
        row.update(custom_row)
        for field, values in w3a_mods.get(ability_id, {}).items():
            prefix = W3A_FIELD_PREFIX.get(field) or native_document["fieldPrefixes"].get(field)
            if not prefix:
                continue
            for item in values:
                level = item.get("level", "")
                value = item.get("value", "")
                if level and value != "":
                    row[f"{prefix}{level}"] = value

        try:
            level_count = int(float(row.get("levels", "1")))
        except ValueError:
            level_count = 1
        # The optimized SLK stores levels 1-4, while level 5 changes live in W3A.
        # Unchanged level-5 fields keep level 4. Do not fill holes in levels 1-4.
        if inherit_level_five and level_count >= 5:
            prefixes = {
                match.group(1)
                for key in row
                for match in [re.fullmatch(r"(.+?)([1-4])", key)]
                if match
            }
            for prefix in prefixes:
                if f"{prefix}5" not in row and row.get(f"{prefix}4", "") not in {"", "-"}:
                    row[f"{prefix}5"] = row[f"{prefix}4"]
        merged_rows[ability_id] = row
    return merged_rows


def _ability_level_count(row: dict[str, str]) -> int:
    try:
        return max(1, int(float(row.get("levels", "1"))))
    except ValueError:
        return 1


def _field_values(
    row: dict[str, str],
    prefix: str,
    *,
    missing_as_zero: bool = False,
) -> list[str]:
    values: list[str] = []
    for level in range(1, _ability_level_count(row) + 1):
        value = row.get(f"{prefix}{level}", "")
        if value in {"", "-"}:
            if not missing_as_zero:
                continue
            value = "0"
        values.append(analyzer.to_int_text(value))
    return values


def _fraction_percent_values(row: dict[str, str], prefix: str) -> list[str]:
    result: list[str] = []
    for value in _field_values(row, prefix):
        try:
            result.append(analyzer.to_int_text(str(Decimal(value) * Decimal(100))))
        except InvalidOperation:
            result.append(value)
    return result


def _joined(values: list[str], suffix: str = "") -> str:
    if values and len(set(values)) == 1:
        return f"{values[0]}{suffix}"
    return "/".join(f"{value}{suffix}" for value in values)


def _actual_ability_effect_text(row: dict[str, str]) -> str:
    code = row.get("code", "")
    levels = _ability_level_count(row)
    level_label = f"1至{levels}级" if levels > 1 else ""
    data_a = _field_values(row, "DataA")
    data_b = _field_values(row, "DataB")
    data_c = _field_values(row, "DataC")
    data_d = _field_values(row, "DataD")
    data_e = _field_values(row, "DataE")
    data_f = _field_values(row, "DataF")
    durations = _field_values(row, "Dur")

    # Native field meanings: Warcraft III common.j ability-level field constants
    # Eev1, Oae1/Oae2, Had1, Inf1/Inf2, Crs1, Rej1/Rej2, Blo1/Blo2, Ohw1.
    # Read only this map's values. A missing inherited value is NOT zero, and
    # retaining each level prevents a level-2 override being shown as level 1.
    stat_fields = {
        "AEev": [("DataA", "闪避概率", True)],
        "AOae": [("DataA", "移动速度加成", True), ("DataB", "攻击速度加成", True)],
        "AHad": [("DataA", "护甲加成", False)],
        "Ainf": [("DataA", "攻击力加成", True), ("DataB", "护甲加成", False)],
        "Acrs": [("DataA", "攻击落空概率", True)],
        "Acri": [("DataA", "移动速度降低", True), ("DataB", "攻击速度降低", True), ("DataC", "伤害降低系数", False)],
        "AUfu": [("DataA", "护甲效果持续秒数", False), ("DataB", "护甲加成", False)],
        "AUfa": [("DataA", "护甲效果持续秒数", False), ("DataB", "护甲加成", False)],
        "AHbn": [("DataA", "移动速度降低", True), ("DataB", "攻击速度降低", True)],
        "Arej": [("DataA", "总生命恢复", False), ("DataB", "总魔法恢复", False)],
        "Ablo": [("DataA", "攻击速度加成", True), ("DataB", "移动速度加成", True)],
        "AOhw": [("DataA", "首个目标治疗量", False), ("DataB", "目标数量上限", False),
                 ("DataC", "每次跳跃治疗衰减", True)],
    }
    if code in stat_fields:
        lines = []
        for level in range(1, levels + 1):
            values = []
            for prefix, label, percent in stat_fields[code]:
                raw = row.get(f"{prefix}{level}", "")
                try:
                    number = Decimal(raw)
                    value = analyzer.to_int_text(str(number * (100 if percent else 1)))
                    suffix = '%' if percent else ('个' if label == '目标数量上限' else '' if label.endswith(('系数', '秒数')) else '点')
                    values.append(f"{label}{value}{suffix}")
                except InvalidOperation:
                    values.append(f"{label}未解析（继承参数尚未确认）")
            lines.append(f"{level}级：{'，'.join(values)}")
        return "；".join(lines) + "。"

    if code in {"AUau", "ANht", "AEbl"}:
        specs = {
            "AUau": [("DataA", "移动速度变化", True, "%"), ("DataB", "生命恢复变化", row.get("DataC1") == "1", "%/秒" if row.get("DataC1") == "1" else "点/秒")],
            "ANht": [("DataA", "攻击力降低", True, "%"), ("DataB", "护甲降低", False, "点")],
            "AEbl": [("DataA", "最大闪烁距离", False, ""), ("DataB", "最小闪烁距离", False, "")],
        }[code]
        lines = []
        for level in range(1, levels + 1):
            parts = []
            for prefix, label, percent, unit in specs:
                raw = row.get(f"{prefix}{level}", "")
                if code == "AUau" and prefix == "DataB" and row.get(f"DataC{level}") not in {"0", "1"}:
                    parts.append(f"{label}未解析（恢复方式尚未确认）")
                    continue
                if code == "AUau" and prefix == "DataB":
                    percent = row.get(f"DataC{level}") == "1"
                    unit = "%/秒" if percent else "点/秒"
                try:
                    value = analyzer.to_int_text(str(Decimal(raw) * (100 if percent else 1)))
                    parts.append(f"{label}{value}{unit}")
                except InvalidOperation:
                    parts.append(f"{label}未解析（继承参数尚未确认）")
            lines.append(f"{level}级：{'，'.join(parts)}")
        return "；".join(lines) + "。"

    if code == "Assk" and data_a and data_b and data_c:
        return f"受到攻击时有{_joined(data_a, '%')}概率抵挡{_joined(data_c)}点伤害，抵挡后至少受到{_joined(data_b)}点伤害；远程攻击{'适用' if row.get('DataD1') == '1' else '不适用'}，近战攻击{'适用' if row.get('DataE1') == '1' else '不适用'}。"
    if code in {"AUsl", "ACsl"} and data_a:
        return f"使目标睡眠{_joined(durations, '秒')}，其中最初{_joined(data_a, '秒')}为不可被攻击唤醒的阶段。"
    if code == "AHwe" and data_a:
        return f"召唤{_joined(data_a, '个单位')}，持续{_joined(durations, '秒')}；召唤物属性按对应单位配置结算。"
    if code in {"Aeye", "Ahwd"} and durations:
        return f"放置{'岗哨守卫' if code == 'Aeye' else '治疗守卫'}，持续{_joined(durations, '秒')}；守卫效果由对应召唤单位的能力决定。"
    if code == "Afla":
        return f"照亮目标区域，范围{_joined(_field_values(row, 'Area'))}，持续{_joined(durations, '秒')}。"
    if code == "Agyv":
        return f"侦测隐形单位，侦测范围{_joined(_field_values(row, 'Rng'))}。"
    if code == "Amim":
        return "具有原生魔法免疫能力；具体技能是否生效按其目标和伤害类型判定。"
    if code == "Avul":
        return "单位处于无敌状态。"
    if code == "Awan":
        return "单位使用游荡行为；是否能够普通攻击另按攻击启用配置判断。"
    if code == "Agyb":
        return "启用飞行机器的对地攻击能力；攻击力、攻击类型和范围使用单位对应的攻击栏配置。"
    if code == "Arsk":
        return "具有抗性皮肤；负面技能按英雄持续时间处理，并受各技能的目标限制影响。"
    if code == "Ashm" and data_a and data_b and data_c:
        return f"夜间停止行动后可进入隐形；隐形过渡{_joined(data_a, '秒')}，昼夜转换过渡{_joined(data_b, '秒')}，行动过渡{_joined(data_c, '秒')}。"

    if code == "Aroa" and data_a:
        return f"提高周围友军攻击力，{level_label}分别为{_joined(_fraction_percent_values(row, 'DataA'), '%')}，持续{_joined(durations, '秒')}。"
    if code == "ANrf" and data_b:
        return (
            f"每次施放{_joined(data_a, '波')}；"
            f"{level_label}每波伤害为{_joined(data_b)}，每秒持续伤害为{_joined(data_e)}，"
            f"单波伤害上限为{_joined(data_f)}；建筑承受{_joined(_fraction_percent_values(row, 'DataD'), '%')}伤害。"
        )
    if code == "AOws" and data_a:
        return (
            f"{level_label}技能本体伤害为{_joined(data_a)}，眩晕普通单位{_joined(durations, '秒')}。"
        )
    if code == "AHtc" and data_a:
        return (
            f"{level_label}技能本体伤害为{_joined(data_a)}，降低移动速度"
            f"{_joined(_fraction_percent_values(row, 'DataC'), '%')}，降低攻击速度"
            f"{_joined(_fraction_percent_values(row, 'DataD'), '%')}，持续{_joined(durations, '秒')}。"
        )
    if code == "AUdd" and data_a:
        return (
            f"{level_label}每秒对范围内敌人造成其最大生命值的"
            f"{_joined(_fraction_percent_values(row, 'DataA'), '%')}魔法伤害，"
            f"持续{_joined(durations, '秒')}。"
        )
    if code == "AUcs" and data_a:
        return (
            f"{level_label}冲击波伤害为{_joined(data_a)}，单次施放总伤害上限为{_joined(data_b)}；"
            f"最远距离{_joined(data_c)}，末端宽度{_joined(data_d)}。"
        )
    if code == "AHbz" and data_b:
        return (
            f"每次施放{_joined(data_a, '波')}，{level_label}每波伤害{_joined(data_b)}，"
            f"每波包含{_joined(data_c, '块冰片')}；"
            f"单波伤害上限{_joined(data_f)}。"
        )
    if code == "AOcl" and data_a:
        return (
            f"{level_label}首个目标伤害为{_joined(data_a)}，最多命中{_joined(data_b, '个目标')}，"
            f"每次跳跃衰减{_joined(_fraction_percent_values(row, 'DataC'), '%')}。"
        )
    if code == "AUfn" and data_a and data_b:
        return (
            f"{level_label}范围伤害为{_joined(data_a)}，主目标在范围伤害之外额外受到{_joined(data_b)}伤害，"
            f"冰冻效果持续{_joined(durations, '秒')}。"
        )
    if code == "Asta" and data_b and data_c and data_d:
        activation = _field_values(row, "DataA", missing_as_zero=True)
        return (
            f"{level_label}放置后{_joined(activation, '秒')}激活，检测范围{_joined(data_b)}，"
            f"引爆范围{_joined(data_c)}，眩晕{_joined(data_d, '秒')}，陷阱存在{_joined(durations, '秒')}。"
        )
    if code == "AIcb" and data_b:
        bonus = data_a[0] if data_a else "0"
        return f"普通攻击额外增加{bonus}点伤害，并使目标护甲降低{data_b[0]}点，持续{durations[0] if durations else '未找到'}秒。"
    if code == "AHbh" and data_a and data_c:
        return f"{data_a[0]}%概率触发，额外造成{data_c[0]}点伤害并眩晕{durations[0] if durations else '未找到'}秒。"
    if code == "AInv" and data_a:
        parts = [f"物品栏容量{data_a[0]}格"]
        for field, label in (("DataB1", "死亡掉落物品"), ("DataC1", "使用物品"), ("DataD1", "拾取物品"), ("DataE1", "丢弃物品")):
            value = row.get(field, "")
            parts.append(("允许" if value == "1" else "不允许" if value == "0" else "未找到是否允许") + label)
        return "；".join(parts) + "。"
    if code == "AOcr" and data_a and data_b:
        return f"{data_a[0]}%概率造成{data_b[0]}倍普通攻击伤害。"
    if code == "AHtb" and data_a:
        return (
            f"{level_label}技能本体伤害为{_joined(data_a)}，眩晕{_joined(durations, '秒')}。"
        )
    if code == "ANtm" and data_a and data_c:
        lumber_factor = data_b[0] if data_b else "0"
        return f"立即消灭目标，获得目标赏金的{data_a[0]}倍金币和{lumber_factor}倍木材，最高作用于{data_c[0]}级单位。"
    if code == "ANdh" and data_b and data_c and data_d:
        attack_speed_values = _fraction_percent_values(row, "DataD")
        attack_speed_text = (
            f"，降低攻击速度{_joined(attack_speed_values, '%')}"
            if any(value != "0" for value in attack_speed_values)
            else ""
        )
        return (
            f"{level_label}使目标有{_joined(_fraction_percent_values(row, 'DataB'), '%')}概率攻击落空，"
            f"降低移动速度{_joined(_fraction_percent_values(row, 'DataC'), '%')}"
            f"{attack_speed_text}，持续{_joined(durations, '秒')}。"
        )
    if code == "ANbf" and data_a and data_e:
        return (
            f"{level_label}初始伤害为{_joined(data_a)}；目标带有醉酒云雾时，"
            f"每秒再受到{_joined(data_e)}伤害，持续{_joined(durations, '秒')}。"
        )
    if code == "Aflk" and data_a and data_b and data_c and data_d and data_e:
        return (
            f"溅射分为三档：完整/中等/小型伤害分别为"
            f"{_joined(data_c)}/{_joined(data_d)}/{_joined(data_e)}；"
            f"中等伤害半径{_joined(data_a)}，小型伤害半径{_joined(data_b)}。"
        )
    if code == "Afsh" and data_a and data_b and data_c and data_d and data_e:
        return (
            f"碎片分为三档：完整/中等/小型伤害分别为"
            f"{_joined(data_c)}/{_joined(data_d)}/{_joined(data_e)}；"
            f"中等伤害半径{_joined(data_a)}，小型伤害半径{_joined(data_b)}。"
        )
    if code == "Aroc" and data_a and data_b and data_c:
        return (
            f"每个目标造成{_joined(data_a)}点伤害，最多攻击{_joined(data_c)}个目标，"
            f"单次总伤害上限{_joined(data_b)}。"
        )
    if code == "Aadm" and data_b:
        return f"驱散召唤单位时，对召唤单位造成{_joined(data_b)}点伤害。"
    if code == "Aliq" and data_a:
        duration_text = _joined(durations, "秒") if durations else "未找到"
        return f"命中后每秒{_joined(data_a)}点伤害，持续{duration_text}。"
    if code == "Auco" and data_b and data_c and data_d:
        return (
            f"对主目标造成{_joined(data_b)}点伤害；半径{_joined(data_c)}内的单位"
            f"受到{_joined(data_d)}点范围伤害。"
        )
    passive = _passive_value_description(row)
    return passive


def _damage_formula_level_detail(formula: str, level_count: int) -> str:
    if not formula or level_count <= 0:
        return ""
    random_match = re.fullmatch(
        r"随从等级 × ([-\d.]+)至([-\d.]+)随机值 × (.+)", formula
    )
    if random_match:
        minimum = float(random_match.group(1))
        maximum = float(random_match.group(2))
        variable = random_match.group(3)
        ranges = [
            f"{analyzer.to_int_text(str(minimum * level))}至"
            f"{analyzer.to_int_text(str(maximum * level))}"
            for level in range(1, level_count + 1)
        ]
        return (
            f"1至{level_count}级追加伤害范围：{variable} × "
            f"{'/'.join(ranges)}。"
        )
    squared_match = re.fullmatch(
        r"随从等级 × 随从等级 × ([-\d.]+)", formula
    )
    if squared_match:
        multiplier = float(squared_match.group(1))
        values = [
            analyzer.to_int_text(str(level * level * multiplier))
            for level in range(1, level_count + 1)
        ]
        return f"1至{level_count}级追加伤害：{'/'.join(values)}。"
    fixed_match = re.fullmatch(r"随从等级 × ([-\d.]+) × (.+)", formula)
    if fixed_match:
        multiplier = float(fixed_match.group(1))
        variable = fixed_match.group(2)
        values = [
            analyzer.to_int_text(str(level * multiplier))
            for level in range(1, level_count + 1)
        ]
        return (
            f"1至{level_count}级追加伤害：{variable} × "
            f"{'/'.join(values)}。"
        )
    return ""


def _native_damage_profile(data: dict[str, str]) -> dict[str, str]:
    base_code = data.get("code", "")
    if base_code == "AHbh":
        chances = _field_values(data, "DataA")
        always_triggers = bool(chances)
        for value in chances:
            try:
                always_triggers = always_triggers and Decimal(value) == Decimal(100)
            except InvalidOperation:
                always_triggers = False
        if always_triggers:
            return {
                "typeText": "并入普通攻击（随当前启用的攻击栏）",
                "behaviorText": (
                    "地图将触发率设为100%；此时重击附加伤害并入本次普通攻击，"
                    "不产生独立的固定伤害类型，按宝宝当前攻击栏结算。"
                ),
                "sourceText": NATIVE_DAMAGE_SOURCE_TEXT,
            }
        return {
            "typeText": "冲击（Force）",
            "behaviorText": "按魔法伤害规则结算：不能伤害魔法免疫单位，并绕过护甲值。",
            "sourceText": NATIVE_DAMAGE_SOURCE_TEXT,
        }

    profile = NATIVE_DAMAGE_PROFILES.get(base_code)
    if not profile:
        return {"typeText": "", "behaviorText": "", "sourceText": ""}
    return {**profile, "sourceText": NATIVE_DAMAGE_SOURCE_TEXT}


def _ability_detail(
    ability_id: str,
    ability_data: dict[str, dict[str, str]],
    ability_txt: dict[str, dict[str, str]],
    *,
    preferred_name: str = "",
    script_damage_effects: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    data = ability_data.get(ability_id, {})
    strings = ability_txt.get(ability_id, {})
    name = preferred_name or _clean_ability_name(strings.get("Tip", ""))
    if not name:
        name = _clean_ability_name(strings.get("Name", ""))
    description = analyzer.strip_war3_color(strings.get("Ubertip", ""))
    if not description:
        description = _passive_value_description(data)
    actual_effect = _actual_ability_effect_text(data)
    native_damage = _native_damage_profile(data)
    try:
        level_count = int(float(data.get("levels", "1")))
    except ValueError:
        level_count = 1
    damage_effects = []
    for effect in script_damage_effects or []:
        normalized = dict(effect)
        normalized.setdefault("areaText", "")
        normalized.setdefault("delayText", "")
        normalized["levelDamageText"] = _damage_formula_level_detail(
            str(normalized.get("formula", "")), level_count
        )
        damage_effects.append(normalized)
    target_values = []
    for level in range(1, max(level_count, 1) + 1):
        value = _target_text(data.get(f"targs{level}", ""))
        if value and value not in target_values:
            target_values.append(value)
    upgrade_link = data.get("code") == "Acha" and bool(data.get("UnitID1"))
    review_reasons = []
    if not name:
        review_reasons.append("该对象缺少游戏内中文名称。")
    if not description:
        review_reasons.append("该对象缺少游戏内中文效果说明。")
    if not actual_effect:
        review_reasons.append("尚未建立可证明的效果字段解释。")
    if any(marker in actual_effect for marker in ("未找到", "未解析")):
        review_reasons.append("部分效果参数缺少本图显式值；默认或继承后的有效值尚未确认。")
    if any('未确认' in item.get('centerText', '') or '核对' in item.get('formula', '') for item in damage_effects):
        review_reasons.append("追加伤害调用仍有目标中心或公式绑定待核实。")
    if upgrade_link:
        review_reasons.append("该对象包含原生升级关联单位配置；研究触发、实际转换及作战用途仍未核实。")
    return {
        "abilityId": ability_id,
        "name": name or "中文名称未找到",
        "rawParameters": {key: value for key, value in data.items()
                          if key in ('code', 'levels') or re.match(r'^(Data[A-I]|Cool|Dur|HeroDur|Rng|Area|targs|UnitID)\d+$', key)},
        "configurationKind": "native_upgrade_link" if upgrade_link else "ability_object_parameters",
        "sourceRequirements": strings.get("Requires", ""),
        "reviewReasons": review_reasons,
        "description": description or "游戏内中文说明未找到",
        "actualEffectText": actual_effect,
        "tooltipNote": (
            "游戏内原说明可能保留旧数值，已与地图实际参数分开显示。"
            if actual_effect and description
            else ""
        ),
        "relationText": _ability_relation_text(data, damage_effects),
        "nativeDamageTypeText": native_damage["typeText"],
        "nativeDamageBehaviorText": native_damage["behaviorText"],
        "nativeDamageSourceText": native_damage["sourceText"],
        "levelCount": level_count,
        "cooldownText": _level_series(data, "Cool", "秒"),
        "rangeText": _level_series(data, "Rng"),
        "areaText": _level_series(data, "Area"),
        "durationText": _level_series(data, "Dur", "秒"),
        "targetText": "；".join(target_values),
        "scriptDamageEffects": damage_effects,
        "needsManualReview": bool(review_reasons),
        "sourceFile": (
            "Warcraft base ability defaults / Units__AbilityData.slk / "
            "war3map.w3a / war3map.j / Units__*AbilityStrings.txt"
        ),
    }


def _ability_relation_text(
    data: dict[str, str], script_damage_effects: list[dict[str, str]]
) -> str:
    base_code = data.get("code", "")
    if base_code == "ANdh":
        return (
            "给目标施加醉酒云雾状态；风暴之锤、火焰吐息和霜冻新星"
            "命中该状态时会触发额外伤害。"
        )
    if base_code == "ANbf":
        return "命中带有醉酒云雾状态的目标时，会额外引燃目标并造成持续伤害。"
    if any("醉酒云雾" in effect.get("condition", "") for effect in script_damage_effects):
        return "命中带有醉酒云雾状态的目标时，会额外触发一段伤害。"
    return ""


def _split_jass_arguments(line: str, function_name: str) -> list[str]:
    marker = f"{function_name}("
    start = line.find(marker)
    if start < 0:
        return []
    content = line[start + len(marker) :]
    depth = 0
    current: list[str] = []
    result: list[str] = []
    for character in content:
        if character == "(" :
            depth += 1
        elif character == ")":
            if depth == 0:
                if current:
                    result.append("".join(current).strip())
                break
            depth -= 1
        if character == "," and depth == 0:
            result.append("".join(current).strip())
            current = []
        else:
            current.append(character)
    return result


def _translate_damage_formula(
    expression: str,
    source_variable: str,
    pet_variables: list[str],
    role: str,
) -> str:
    value = re.sub(r"\+0\.(?:0+)?(?=$|[+),*/-])", "", expression)
    pet_pattern = "|".join(re.escape(item) for item in pet_variables)
    value = re.sub(
        rf"I2R\(R2I\(GetUnitStateSwap\(UNIT_STATE_MANA,{re.escape(source_variable)}\)\)\*GetHero(Int|Agi|Str)\({re.escape(source_variable)},false\)\)",
        lambda match: f"主塔当前魔法取整*主塔{HERO_STAT_ZH[match.group(1)]}",
        value,
    )
    value = re.sub(
        rf"I2R\(GetUnitUserData\(({pet_pattern})\)\*GetHero(Int|Agi|Str)\({re.escape(source_variable)},false\)\)",
        lambda match: (
            f"第一只伏魔宝宝的成长值*主塔{HERO_STAT_ZH[match.group(2)]}"
            if role == "fumo"
            else f"第一只宝宝的记录值*主塔{HERO_STAT_ZH[match.group(2)]}"
        ),
        value,
    )
    value = value.replace(
        "I2R(GetUnitUserData(GetTriggerUnit()))",
        "随从等级" if role == "beastmaster" else "随从成长值",
    )
    for index, variable in enumerate(pet_variables):
        pet_value_text = (
            "第一只伏魔宝宝的成长值"
            if role == "fumo" and index == 0
            else "第一只宝宝的记录值"
            if index == 0
            else "宝宝记录值"
        )
        value = value.replace(
            f"I2R(GetUnitUserData({variable}))",
            pet_value_text,
        )
        value = value.replace(
            f"GetUnitUserData({variable})",
            pet_value_text,
        )
    value = value.replace(
        f"GetUnitStateSwap(UNIT_STATE_MANA,{source_variable})", "主塔当前魔法"
    )
    value = re.sub(
        rf"GetHero(Int|Agi|Str)\({re.escape(source_variable)},false\)",
        lambda match: f"主塔{HERO_STAT_ZH[match.group(1)]}",
        value,
    )
    value = re.sub(
        r"GetRandomReal\(([-\d.]+),([-\d.]+)\)",
        lambda match: f"{analyzer.to_int_text(match.group(1))}至{analyzer.to_int_text(match.group(2))}随机值",
        value,
    )
    value = re.sub(r"R2I\(([^()]*)\)", r"取整(\1)", value)
    value = re.sub(r"I2R\(([^()]*)\)", r"\1", value)
    if re.search(r"[A-Za-z_]\w*\(", value):
        return "脚本存在额外伤害计算，公式需要人工核对"
    value = value.replace("*", " × ").replace("/", " ÷ ")
    value = re.sub(r"(?<=\d)\.0+(?=\D|$)", "", value)
    value = re.sub(r"(?<=\d)\.(?=\s|$)", "", value)
    return re.sub(r"\s+", " ", value).strip()


def _branch_lines(lines: list[str], start_index: int) -> list[str]:
    depth = 1
    result: list[str] = []
    for line in lines[start_index + 1 :]:
        stripped = line.strip()
        if stripped.startswith("if ") and stripped.endswith(" then"):
            depth += 1
        if stripped == "endif":
            depth -= 1
            if depth == 0:
                break
        result.append(line)
    return result


def _pet_spell_damage_effects(
    role: str,
    blocks: list[dict[str, Any]],
    capture_action: dict[str, Any] | None,
) -> dict[str, list[dict[str, str]]]:
    if not capture_action:
        return {}
    pet_variables: list[str] = []
    for line in capture_action["lines"]:
        match = re.search(r"set\s+(\w+)=GetSpellTargetUnit\(\)", line)
        if match and match.group(1) not in pet_variables:
            pet_variables.append(match.group(1))
    pet_variables = pet_variables[:3]
    if not pet_variables:
        return {}
    condition = next(
        (
            block
            for block in blocks
            if "GetTriggerUnit()" in "\n".join(block["lines"])
            and all(variable in "\n".join(block["lines"]) for variable in pet_variables)
            and len(block["lines"]) <= 6
        ),
        None,
    )
    action = None
    if condition:
        for block in blocks:
            joined = "\n".join(block["lines"])
            if f"Condition(function {condition['name']})" not in joined:
                continue
            match = re.search(r"TriggerAddAction\(\w+,function\s+(\w+)\)", joined)
            action = next(
                (candidate for candidate in blocks if candidate["name"] == (match.group(1) if match else "")),
                None,
            )
            if action:
                break
    if not action:
        return {}
    capture_locations: dict[str, str] = {}
    for line in capture_action['lines']:
        match = re.fullmatch(r'set (\w+)=GetUnitLoc\(GetTriggerUnit\(\)\)', line.strip())
        if match:
            variable = match.group(1)
            assignments = sum(bool(re.match(rf'set {re.escape(variable)}=', item.strip()))
                              for block in blocks for item in block['lines'])
            if assignments == 1:
                capture_locations[variable] = '以最近一次抓取时记录的主塔位置为中心'
    source_variable = ""
    for line in action["lines"]:
        args = _split_jass_arguments(line, "UnitDamagePointLoc")
        if len(args) >= 7:
            source_variable = args[0]
            break
    result: dict[str, list[dict[str, str]]] = {}
    for index, line in enumerate(action["lines"]):
        match = re.search(r"if GetSpellAbilityId\(\)==(\$[0-9A-Fa-f]{8}) then", line)
        if not match:
            continue
        ability_id = analyzer.rawcode_from_int_literal(match.group(1))
        nested_conditions: list[str] = []
        effects: list[dict[str, str]] = []
        locations: dict[str, str] = {}
        for source_index, branch_line in enumerate(_branch_lines(action["lines"], index), index + 1):
            stripped = branch_line.strip()
            location = re.fullmatch(r"set (\w+)=(GetUnitLoc\(GetTriggerUnit\(\)\)|GetUnitLoc\(GetSpellTargetUnit\(\)\)|GetSpellTargetLoc\(\))", stripped)
            if location:
                locations[location.group(1)] = {
                    'GetUnitLoc(GetTriggerUnit())': '以施法宝宝的位置为中心',
                    'GetUnitLoc(GetSpellTargetUnit())': '以技能目标的位置为中心',
                    'GetSpellTargetLoc()': '以技能目标点为中心',
                }[location.group(2)]
            if stripped.startswith("if ") and stripped.endswith(" then"):
                nested_conditions.append(stripped)
            args = _split_jass_arguments(stripped, "UnitDamagePointLoc")
            if len(args) >= 7:
                effects.append(
                    {
                        "formula": _translate_damage_formula(
                            args[4], source_variable, pet_variables, role
                        ),
                        "attackType": SCRIPT_ATTACK_TYPE_ZH.get(args[5], args[5]),
                        "damageType": SCRIPT_DAMAGE_TYPE_ZH.get(args[6], args[6]),
                        "condition": _damage_condition_text(nested_conditions),
                        "areaText": analyzer.to_int_text(args[2]),
                        "delayText": f"{analyzer.to_int_text(args[1])}秒",
                        "centerText": locations.get(args[3], capture_locations.get(args[3], '伤害中心未确认')),
                        "scalingText": (
                            '随从等级指宝宝的成长记录值，不是怪物原始等级；当前魔法取施法时主塔的剩余魔法。'
                            if role == 'beastmaster' else
                            '主塔属性读取基础属性（不含额外加成）；公式写第一只宝宝时，实际读取第一只伏魔宝宝的成长值。'
                        ),
                        "sourceFile": "war3map.j",
                        "sourceLine": int(action.get('startLine', 1)) + source_index,
                        "sourceFunction": action['name'],
                        "rawFormula": args[4],
                        "rawCenter": args[3],
                    }
                )
            if stripped == "endif" and nested_conditions:
                nested_conditions.pop()
        if effects:
            result[ability_id] = effects
    return result


def _damage_condition_text(nested_conditions: list[str]) -> str:
    for condition in nested_conditions:
        if "UnitHasBuffBJ" not in condition:
            continue
        if rawcode_literal("BNdh") in condition:
            return "目标带有醉酒云雾时再追加"
        return "目标带有地图指定状态时追加"
    return "技能释放时追加"


def capture_eligibility(unit_id: str, balance: dict[str, str]) -> dict[str, Any]:
    if unit_id in CAPTURE_EXCLUDED_UNIT_IDS:
        return {"eligible": False, "reason": "地图脚本明确排除", "source": "map_data"}
    primary = balance.get("Primary", "")
    if primary not in {"", "_"}:
        return {"eligible": False, "reason": "英雄单位不能驯化", "source": "map_data"}
    try:
        level = int(float(balance.get("level", "")))
    except (TypeError, ValueError):
        return {
            "eligible": None,
            "reason": "未找到有效等级，需要人工核对",
            "source": "needs_review",
            "knowledgeStatus": "unresolved",
            "manualDecisionStatus": "pending_scope_verification" if unit_id in MANUAL_CAPTURE_CONFIRMATIONS else "none",
        }
    if level > 12:
        return {"eligible": False, "reason": "等级超过12级", "source": "map_data"}
    return {
        "eligible": True,
        "reason": "满足地图脚本的等级和单位类型限制",
        "source": "map_data",
    }


def _unit_ability_ids(unit_ability: dict[str, str]) -> list[str]:
    return [
        value.strip()
        for value in unit_ability.get("abilList", "").split(",")
        if value.strip() and value.strip() != "_"
    ]


def _upgrade_choice_pairs(action: dict[str, Any] | None) -> list[tuple[str, str]]:
    if not action:
        return []
    result: list[tuple[str, str]] = []
    lines = action["lines"]
    for index, line in enumerate(lines):
        choice = integer_random_condition(line)
        if not choice or choice[0]["lower"] != 1 or choice[0]["upper"] != 2 or choice[1] != 1:
            continue
        literals = []
        for branch_line in lines[index + 1 : index + 5]:
            match = re.search(
                r"SetPlayerTechResearchedSwap\((\$[0-9A-Fa-f]{8}),1,",
                branch_line,
            )
            if match:
                literals.append(match.group(1))
        if len(literals) != 2:
            continue
        pair = tuple(analyzer.rawcode_from_int_literal(value) for value in literals)
        if pair not in result:
            result.append(pair)
    return result


def _fixed_weapon_upgrades(
    action: dict[str, Any] | None,
    upgrade_rows: dict[str, dict[str, str]],
    choice_pairs: list[tuple[str, str]],
) -> list[str]:
    if not action:
        return []
    excluded = {item for pair in choice_pairs for item in pair}
    result: list[str] = []
    for literal in RAW_LITERAL_RE.findall("\n".join(action["lines"])):
        upgrade_id = analyzer.rawcode_from_int_literal(literal)
        row = upgrade_rows.get(upgrade_id, {})
        if (
            upgrade_id not in excluded
            and row.get("effect1") == "renw"
            and upgrade_id not in result
        ):
            result.append(upgrade_id)
    return result


def _weapon_upgrade_slot(
    upgrade_id: str, upgrade_rows: dict[str, dict[str, str]]
) -> int | None:
    row = upgrade_rows.get(upgrade_id, {})
    if row.get("effect1") != "renw":
        return None
    try:
        value = int(float(row.get("base1", "")))
    except ValueError:
        return None
    return value if value in {1, 2} else None


def _original_enabled_slots(attack_forms: list[dict[str, Any]]) -> list[int]:
    return [
        int(form["slot"])
        for form in attack_forms
        if form.get("enabledState") == "原始状态已启用"
    ]


def _pet_weapon_branches(
    balance: dict[str, str],
    attack_forms: list[dict[str, Any]],
    upgrade_rows: dict[str, dict[str, str]],
    choice_pairs: list[tuple[str, str]],
    fixed_upgrades: list[str],
) -> list[list[dict[str, Any]]]:
    linked = {
        value.strip()
        for value in balance.get("upgrades", "").split(",")
        if value.strip()
    }
    by_slot = {int(form["slot"]): form for form in attack_forms}
    original_slots = _original_enabled_slots(attack_forms)
    fixed_slots = [
        slot
        for upgrade_id in fixed_upgrades
        if upgrade_id in linked
        for slot in [_weapon_upgrade_slot(upgrade_id, upgrade_rows)]
        if slot is not None
    ]
    relevant_pair = next(
        (pair for pair in choice_pairs if pair[0] in linked or pair[1] in linked),
        None,
    )
    selected_upgrades: list[str | None] = (
        list(relevant_pair) if relevant_pair else [None]
    )
    branches: list[list[dict[str, Any]]] = []
    for selected_upgrade in selected_upgrades:
        selected_slot = (
            _weapon_upgrade_slot(selected_upgrade, upgrade_rows)
            if selected_upgrade and selected_upgrade in linked
            else None
        )
        slots = list(
            dict.fromkeys(
                original_slots
                + fixed_slots
                + ([selected_slot] if selected_slot is not None else [])
            )
        )
        branches.append([deepcopy(by_slot[slot]) for slot in slots if slot in by_slot])
    return branches


def _attack_interval_is_positive(form: dict[str, Any]) -> bool:
    try:
        return Decimal(str(form.get("interval", ""))) > 0
    except InvalidOperation:
        return False


def _activated_attack_form(form: dict[str, Any]) -> dict[str, Any]:
    activated = deepcopy(form)
    if _attack_interval_is_positive(activated):
        activated["operationalStatus"] = "ready"
        activated["operationalStatusText"] = "该攻击栏可正常攻击。"
        return activated

    activated["operationalStatus"] = "invalid"
    activated["operationalStatusText"] = "该攻击栏缺少有效攻击间隔，启用后不会进行普通攻击。"
    activated["needsManualReview"] = False
    activated["notes"] = "地图把该攻击栏纳入启用分支，但攻击间隔为空（按0处理），属于无效攻击方案。"
    return activated


def _branch_can_attack_ground(attack_forms: list[dict[str, Any]]) -> bool:
    return any(
        _attack_interval_is_positive(form)
        and "ground"
        in {
            target.strip().lower()
            for target in str(form.get("targets", "")).split(",")
            if target.strip()
        }
        for form in attack_forms
    )


def build_pet_basic_attack_audit(
    balance: dict[str, str],
    attack_forms: list[dict[str, Any]],
    upgrade_rows: dict[str, dict[str, str]],
    choice_pairs: list[tuple[str, str]],
    fixed_upgrades: list[str],
    unit_id: str,
) -> dict[str, Any]:
    branches = _pet_weapon_branches(
        balance,
        attack_forms,
        upgrade_rows,
        choice_pairs,
        fixed_upgrades,
    )
    ground_results = [_branch_can_attack_ground(branch) for branch in branches]
    wandering_count = sum(not result for result in ground_results)
    if wandering_count == 0:
        calculated_status = "attacks"
    elif wandering_count == len(ground_results):
        calculated_status = "wandering"
    else:
        calculated_status = "chance_wandering"

    # Historical rawcode-only adjudications are not portable source evidence.
    # Use the current attack-enable chain; keep old assertions as pending overlay.
    confirmed_status = None
    status = calculated_status
    if status == "attacks":
        wandering_chance = 0
        label = ""
    elif status == "wandering":
        wandering_chance = 100
        label = "逛街"
    else:
        wandering_chance = round(100 * wandering_count / max(1, len(ground_results)))
        if confirmed_status and calculated_status != "chance_wandering":
            wandering_chance = 50
        label = "概率逛街"

    return {
        "status": status,
        "label": label,
        "wanderingChance": wandering_chance,
        "manualConfirmed": confirmed_status is not None,
        "source": (
            "manual_confirmation"
            if confirmed_status is not None
            else "map_attack_enable_chain"
        ),
        "branchCount": len(branches),
        "groundAttackBranchCount": sum(ground_results),
        "manualDecisionStatus": "pending_scope_verification" if unit_id in MANUAL_BASIC_ATTACK_CONFIRMATIONS else "none",
        "historicalManualStatus": MANUAL_BASIC_ATTACK_CONFIRMATIONS.get(unit_id),
    }


def build_pet_attack_variants(
    balance: dict[str, str],
    attack_forms: list[dict[str, Any]],
    upgrade_rows: dict[str, dict[str, str]],
    choice_pairs: list[tuple[str, str]],
    fixed_upgrades: list[str],
) -> list[dict[str, Any]]:
    linked = {
        value.strip()
        for value in balance.get("upgrades", "").split(",")
        if value.strip()
    }
    by_slot = {int(form["slot"]): form for form in attack_forms}
    fixed_slots = [
        slot
        for upgrade_id in fixed_upgrades
        if upgrade_id in linked
        for slot in [_weapon_upgrade_slot(upgrade_id, upgrade_rows)]
        if slot is not None
    ]
    variants: list[dict[str, Any]] = []
    relevant_pair = next(
        (pair for pair in choice_pairs if pair[0] in linked or pair[1] in linked),
        None,
    )
    if relevant_pair:
        for index, selected_upgrade in enumerate(relevant_pair, start=1):
            selected_slot = (
                _weapon_upgrade_slot(selected_upgrade, upgrade_rows)
                if selected_upgrade in linked
                else None
            )
            slots = list(dict.fromkeys(fixed_slots + ([selected_slot] if selected_slot else [])))
            forms = [_activated_attack_form(by_slot[slot]) for slot in slots if slot in by_slot]
            variants.append(
                {
                    "label": f"首次驯化攻击方案{index}",
                    "chanceText": "二选一，概率各50%",
                    "attackForms": forms,
                    "notes": (
                        "该方案会启用对应的宝宝攻击方式。"
                        if selected_slot is not None
                        else "该方案没有为这只怪物额外启用攻击栏，保留原攻击状态。"
                    ),
                }
            )
    elif fixed_slots:
        variants.append(
            {
                "label": "固定宝宝攻击方案",
                "chanceText": "每局固定获得",
                "attackForms": [
                    _activated_attack_form(by_slot[slot])
                    for slot in fixed_slots
                    if slot in by_slot
                ],
                "notes": "首次成功驯化后启用。",
            }
        )
    else:
        variants.append(
            {
                "label": "保留怪物原攻击配置",
                "chanceText": "不经过宝宝攻击方案切换",
                "attackForms": [_activated_attack_form(form) for form in attack_forms],
                "notes": "地图没有为这只怪物绑定宝宝专用攻击启用升级。",
            }
        )
    return variants


def _pet_record(
    row: dict[str, Any],
    role: str,
    weapon_rows: dict[str, dict[str, str]],
    damage_effects: dict[str, list[dict[str, str]]] | None = None,
) -> dict[str, Any]:
    weapon = weapon_rows.get(row["monsterId"], {})
    result = {
        **deepcopy(row),
        "role": role,
        "skillCastTiming": {
            "castPoint": analyzer.to_int_text(weapon.get("castpt", "")),
            "castBackswing": analyzer.to_int_text(weapon.get("castbsw", "")),
        },
    }
    for ability in result.get('retainedAbilities', []):
        effects = (damage_effects or {}).get(ability['abilityId'], [])
        if not effects:
            continue
        ability['scriptDamageEffects'] = [
            {**effect, 'levelDamageText': _damage_formula_level_detail(effect['formula'], ability.get('levelCount', 1))}
            for effect in effects
        ]
        ability['needsManualReview'] = ability.get('needsManualReview', False) or any(
            '未确认' in effect.get('centerText', '') or '核对' in effect['formula'] for effect in effects
        )
    return result


def _unit_record(
    unit_id: str,
    ui_rows: dict[str, dict[str, str]],
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    unit_abilities: dict[str, dict[str, str]],
    ability_data: dict[str, dict[str, str]],
    ability_txt: dict[str, dict[str, str]],
    upgrade_rows: dict[str, dict[str, str]],
    choice_pairs: list[tuple[str, str]],
    fixed_upgrades: list[str],
    txt_rows: dict[str, dict[str, str]],
) -> dict[str, Any]:
    ui = ui_rows.get(unit_id, {})
    balance = balance_rows.get(unit_id, {})
    weapon = weapon_rows.get(unit_id, {})
    attack_forms = build_attack_forms(weapon)
    display_rules = json.loads((TOOLS_DIR / 'data/monster-display-rules.json').read_text(encoding='utf-8'))
    retained_abilities = [
        _ability_detail(ability_id, ability_data, ability_txt)
        for ability_id in _unit_ability_ids(unit_abilities.get(unit_id, {}))
        if ability_id not in display_rules['excludedAbilityIds']
        and ability_data.get(ability_id, {}).get('code') not in display_rules['excludedAbilityCodes']
    ]
    name = analyzer.unit_display_name(unit_id, ui, txt_rows)
    eligibility = capture_eligibility(unit_id, balance)
    basic_attack_audit = build_pet_basic_attack_audit(
        balance,
        attack_forms,
        upgrade_rows,
        choice_pairs,
        fixed_upgrades,
        unit_id,
    )
    return {
        "monsterId": unit_id,
        "name": name,
        "modelPath": ui.get("file", ""),
        "isSpecialMonster": unit_id in SPECIAL_MONSTER_IDS,
        "level": analyzer.to_int_text(balance.get("level", "")),
        "health": analyzer.to_int_text(balance.get("HP", "")),
        "armorValue": analyzer.to_int_text(balance.get("def", "0")),
        "armorType": analyzer.DEF_TYPE_ZH.get(
            balance.get("defType", ""), balance.get("defType", "")
        ),
        "moveSpeed": analyzer.to_int_text(balance.get("spd", "")),
        "attackForms": attack_forms,
        "basicAttackAudit": basic_attack_audit,
        "petAttackVariants": build_pet_attack_variants(
            balance,
            attack_forms,
            upgrade_rows,
            choice_pairs,
            fixed_upgrades,
        ),
        "retainedAbilities": retained_abilities,
        "captureEligibility": eligibility,
        "needsManualReview": name == unit_id or not balance,
        "notes": (
            "未找到完整中文名称或单位属性。"
            if name == unit_id or not balance
            else ""
        ),
    }


def _capture_action(
    script_text: str, ability_id: str
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    blocks = _function_blocks(script_text)
    by_name = {block["name"]: block for block in blocks}
    literal = rawcode_literal(ability_id)
    conditions = [
        block
        for block in blocks
        if literal in "\n".join(block["lines"])
        and "GetSpellAbilityId()" in "\n".join(block["lines"])
    ]
    for condition in conditions:
        for block in blocks:
            joined = "\n".join(block["lines"])
            if f"Condition(function {condition['name']})" not in joined:
                continue
            match = re.search(
                r"TriggerAddAction\(\w+,function\s+(\w+)\)", joined
            )
            action = by_name.get(match.group(1)) if match else None
            action_text = "\n".join(action["lines"]) if action else ""
            if action and "SetUnitOwner" in action_text:
                return condition, action
    return None, None


def _skill_pool_from_segment(
    role: str,
    lines: list[str],
    roll_variable: str,
    declared_pool_size: int,
    ability_data: dict[str, dict[str, str]],
    ability_txt: dict[str, dict[str, str]],
    damage_effects: dict[str, list[dict[str, str]]],
    random_model: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    index_pattern = _roll_branch_pattern(roll_variable)
    entries: list[tuple[int, str, list[str]]] = []
    current_index: int | None = None
    granted: list[str] = []
    for line in lines:
        index_match = index_pattern.fullmatch(line.split("//", 1)[0])
        if index_match:
            current_index = int(index_match.group(1))
            granted = []
        ability_match = re.search(
            r"UnitAddAbilityBJ\((\$[0-9A-Fa-f]{8}),GetSpellTargetUnit\(\)\)",
            line,
        )
        if current_index is not None and ability_match:
            ability_id = analyzer.rawcode_from_int_literal(ability_match.group(1))
            if ability_id not in granted:
                granted.append(ability_id)
        name_match = re.search(r"该随从拥有技能：([^|\"\r\n]+)", line)
        if current_index is not None and name_match:
            entries.append((current_index, name_match.group(1).strip(), list(granted)))
            current_index = None
            granted = []
    pool_size = declared_pool_size
    result: list[dict[str, Any]] = []
    for index, name, ability_ids in entries:
        abilities = [
            _ability_detail(
                ability_id,
                ability_data,
                ability_txt,
                preferred_name=name if len(ability_ids) == 1 else "",
                script_damage_effects=damage_effects.get(ability_id, []),
            )
            for ability_id in ability_ids
        ]
        descriptions = [
            item["description"]
            for item in abilities
            if item["description"] != "游戏内中文说明未找到"
        ]
        result.append(
            {
                "roll": index,
                "name": name,
                "chanceText": (f"声明随机池共{pool_size}种；静态均匀独立抽样模型下本项权重{outcome_probability(random_model, index)}" if random_model else "随机表达式未读取，概率待核对"),
                "description": "；".join(descriptions) or "游戏内中文说明未找到",
                "abilities": abilities,
                "needsManualReview": not abilities or any(
                    item["needsManualReview"] for item in abilities
                ),
            }
        )
    return result


def _roll_branch_pattern(variable: str) -> re.Pattern:
    return re.compile(rf"\s*(?:if|elseif)\s+{re.escape(variable)}\s*==\s*([0-9]{{1,10}})\s+then\s*")


def _integer_assignment(line: str) -> tuple[str, str] | None:
    """Read one whole scalar integer assignment, including local initializers.

    Unknown RHS values still delimit the preceding roll. A local declaration
    without an initializer also delimits it; it never creates a random model.
    Arrays, other local types and multiline/statements after the RHS are outside
    this bounded entry point.
    """
    if "\n" in line or "\r" in line:
        return None
    text = line.split("//", 1)[0].strip()
    identifier = r"([A-Za-z_][A-Za-z0-9_]*)"
    assignment = re.fullmatch(rf"set\s+{identifier}\s*=\s*(.+)", text)
    local = re.fullmatch(rf"local\s+integer\s+{identifier}(?:\s*=\s*(.+))?", text)
    match = assignment or local
    return (match.group(1), match.group(2) or "") if match else None


def _random_roll_segments(action: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not action:
        return []
    lines = action["lines"]
    assignments = []
    for index, line in enumerate(lines):
        assignment = _integer_assignment(line)
        if assignment:
            variable, expression = assignment
            assignments.append((index, variable, integer_random_expression(expression)))
    result: list[dict[str, Any]] = []
    for assignment_index, (start, variable, model) in enumerate(assignments):
        if not model or model["lower"] != 1:
            continue
        upper = model["upper"]
        function_end = next(
            (index for index in range(start + 1, len(lines))
             if re.match(r"\s*(?:endfunction\b|function\s)", lines[index])),
            len(lines),
        )
        end = next(
            (
                next_start
                for next_start, next_variable, _next_upper in assignments[assignment_index + 1 :]
                if next_variable == variable
            ),
            function_end,
        )
        end = min(end, function_end)
        segment = lines[start:end]
        branch_pattern = _roll_branch_pattern(variable)
        branch_count = sum(bool(branch_pattern.fullmatch(line.split("//", 1)[0]))
                           for line in segment)
        if branch_count:
            result.append({
                "start": start,
                "end": end,
                "variable": variable,
                "upper": upper,
                "branchCount": branch_count,
                "randomModel": model,
                "lines": segment,
            })
    return result


def _random_skill_pool(
    role: str,
    action: dict[str, Any] | None,
    ability_data: dict[str, dict[str, str]],
    ability_txt: dict[str, dict[str, str]],
    damage_effects: dict[str, list[dict[str, str]]],
) -> list[dict[str, Any]]:
    segments = _random_roll_segments(action)
    if not segments:
        return []
    complete = [item for item in segments if item["branchCount"] == item["upper"]]
    base = min(complete or segments, key=lambda item: item["start"])
    return _skill_pool_from_segment(
        role,
        base["lines"],
        base["variable"],
        base["upper"],
        ability_data,
        ability_txt,
        damage_effects,
        base["randomModel"],
    )


def _additional_random_skill_rolls(
    role: str,
    action: dict[str, Any] | None,
    ability_data: dict[str, dict[str, str]],
    ability_txt: dict[str, dict[str, str]],
    damage_effects: dict[str, list[dict[str, str]]],
) -> list[dict[str, Any]]:
    if not action:
        return []
    lines = action["lines"]
    segments = _random_roll_segments(action)
    result: list[dict[str, Any]] = []
    for index, line in enumerate(lines):
        chance = integer_random_condition(line)
        if not chance or "GetUnitTypeId(GetSpellTargetUnit())" in line:
            continue
        model, expected = chance
        candidates = [item for item in segments if item["start"] > index]
        if not candidates:
            continue
        segment = min(candidates, key=lambda item: item["start"])
        # The bonus roll must be inside this conditional block.  Stop at the
        # matching endif instead of accepting an unrelated later random pool.
        depth = 0
        block_end = len(lines)
        for nested_index in range(index, len(lines)):
            stripped = lines[nested_index].strip()
            if re.match(r"if\b", stripped):
                depth += 1
            elif re.match(r"endif\b", stripped):
                depth -= 1
                if depth == 0:
                    block_end = nested_index
                    break
        if segment["start"] >= block_end:
            continue
        probability = outcome_probability(model, expected)
        pool = _skill_pool_from_segment(
            role,
            lines[segment["start"] : min(segment["end"], block_end)],
            segment["variable"],
            segment["upper"],
            ability_data,
            ability_txt,
            damage_effects,
            segment["randomModel"],
        )
        if not pool:
            continue
        percent = float(probability * 100)
        percent_text = f"{percent:.2f}".rstrip("0").rstrip(".") + "%"
        result.append({
            "chance": {
                "status": "exact",
                "scope": "static_uniform_independent_draw_model",
                "runtimeCertified": False,
                "numerator": probability.numerator,
                "denominator": probability.denominator,
                "percentText": percent_text,
                "displayText": (
                    f"额外随机技能判定 {percent_text}（"
                    f"{probability.numerator}/{probability.denominator}）"
                ),
            },
            "effectText": "驯化成功并获得常规随机技能后，再独立随机获得一个技能。",
            "randomSkillPool": pool,
            "sourceLine": action["startLine"] + index,
            "randomDeclaration": model,
        })
    return result


def _targeted_random_condition(line):
    # This consumer has one explicit compound contract: a random equality AND
    # a literal spell-target unit type. Its probability is conditional on that
    # target type. Validate the entire wrapper before isolating the RNG term.
    match = re.fullmatch(
        r"\s*if\s+(.+?)\s+and\s+GetUnitTypeId\(GetSpellTargetUnit\(\)\)\s*==\s*(\$[0-9A-Fa-f]{8})\s+then\s*",
        line,
    )
    condition = integer_random_condition(match.group(1)) if match else None
    if not condition:
        return None
    model, expected = condition
    return ({**model, "conditionExpression": line.strip(),
             "conditionScope": "given_literal_spell_target_unit_type",
             "targetUnitLiteral": match.group(2)}, expected)


def _conditional_bonus_skills(
    role: str,
    action: dict[str, Any] | None,
    random_skill_pool: list[dict[str, Any]],
    ability_data: dict[str, dict[str, str]],
    ability_txt: dict[str, dict[str, str]],
    damage_effects: dict[str, list[dict[str, str]]],
    ui_rows: dict[str, dict[str, str]],
    unit_txt: dict[str, dict[str, str]],
) -> list[dict[str, Any]]:
    """Extract target-unit bonus skills granted after the normal random roll."""

    if not action:
        return []
    pool_ability_ids = {
        str(ability.get("abilityId") or "")
        for item in random_skill_pool
        for ability in item.get("abilities") or []
        if isinstance(ability, dict)
    }
    pool_names = {
        str(ability.get("abilityId") or ""): str(item.get("name") or "")
        for item in random_skill_pool
        for ability in item.get("abilities") or []
        if isinstance(ability, dict)
    }
    pool_size = len(random_skill_pool)
    result: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for index, line in enumerate(action["lines"]):
        if "GetRandomInt" not in line or "GetUnitTypeId(GetSpellTargetUnit())" not in line:
            continue
        chance_match = _targeted_random_condition(line)
        unit_match = re.search(
            r"GetUnitTypeId\(GetSpellTargetUnit\(\)\)\s*==\s*(\$[0-9A-Fa-f]{8})",
            line,
        )
        if not chance_match or not unit_match:
            continue
        model, expected = chance_match
        ability_match = None
        ability_line = None
        for next_index in range(index + 1, min(index + 5, len(action["lines"]))):
            candidate = re.search(
                r"UnitAddAbilityBJ\((\$[0-9A-Fa-f]{8}),GetSpellTargetUnit\(\)\)",
                action["lines"][next_index],
            )
            if candidate:
                ability_match = candidate
                ability_line = action["startLine"] + next_index
                break
            if action["lines"][next_index].strip().startswith(("if ", "else", "endif")):
                break
        if not ability_match:
            continue

        target_unit_id = analyzer.rawcode_from_int_literal(unit_match.group(1))
        ability_id = analyzer.rawcode_from_int_literal(ability_match.group(1))
        identity = (target_unit_id, ability_id)
        if identity in seen:
            continue
        seen.add(identity)
        probability = outcome_probability(model, expected)
        percent = float(probability * 100)
        percent_text = f"{percent:.2f}".rstrip("0").rstrip(".") + "%"
        fraction_text = f"{probability.numerator}/{probability.denominator}"
        ability = _ability_detail(
            ability_id,
            ability_data,
            ability_txt,
            preferred_name=pool_names.get(ability_id, ""),
            script_damage_effects=damage_effects.get(ability_id, []),
        )
        target_name = analyzer.unit_display_name(
            target_unit_id, ui_rows.get(target_unit_id, {}), unit_txt
        )
        may_duplicate = ability_id in pool_ability_ids
        distinct_probability = (
            probability * Fraction(pool_size - 1, pool_size)
            if may_duplicate and pool_size > 0
            else probability
        )
        distinct_percent = float(distinct_probability * 100)
        distinct_percent_text = (
            f"{distinct_percent:.2f}".rstrip("0").rstrip(".") + "%"
        )
        distinct_fraction_text = (
            f"{distinct_probability.numerator}/{distinct_probability.denominator}"
        )
        result.append(
            {
                "role": role,
                "targetUnitId": target_unit_id,
                "targetName": target_name,
                "abilityId": ability_id,
                "abilityName": ability["name"],
                "chance": {
                    "status": "exact",
                "scope": "static_uniform_independent_draw_model",
                "runtimeCertified": False,
                    "numerator": probability.numerator,
                    "denominator": probability.denominator,
                    "percentText": percent_text,
                    "displayText": f"额外技能判定 {percent_text}（{fraction_text}）",
                },
                "effectText": (
                    f"驯化成功并获得常规随机技能后，再独立判定；命中时额外获得“{ability['name']}”。"
                ),
                "mayDuplicateRandomSkill": may_duplicate,
                "distinctSkillChanceText": (
                    f"获得两个不同技能的静态独立抽样模型下概率为{distinct_percent_text}（{distinct_fraction_text}）；"
                    f"若常规随机技能已经是“{ability['name']}”，重复添加不会形成第二个不同技能。"
                    if may_duplicate and pool_size > 0
                    else f"获得两个不同技能的概率为{percent_text}（{fraction_text}）。"
                ),
                "ability": ability,
                "sourceFile": "war3map.j",
                "sourceLine": action["startLine"] + index,
            "randomDeclaration": model,
                "abilitySourceLine": ability_line,
                "needsManualReview": ability["needsManualReview"],
            }
        )
    return result


def _talent_chance_text(role: str, condition: str, nested: bool) -> str:
    if role == "beastmaster" and "GetPlayerTechCountSimple" in condition:
        return "概率随训兽等级变化"
    match = integer_random_condition(condition)
    if not match:
        return "随机条件需要人工核对"
    model, expected = match
    probability = outcome_probability(model, expected)
    base = f"{probability.numerator}/{probability.denominator}（静态抽样模型）"
    return f"前一条天赋未获得时再判定：{base}" if nested else base


def _random_talents(
    role: str,
    action: dict[str, Any] | None,
    ability_data: dict[str, dict[str, str]],
) -> list[dict[str, Any]]:
    if not action:
        return []
    result: list[dict[str, Any]] = []
    lines = action["lines"]
    seen: set[str] = set()
    for index, line in enumerate(lines):
        name_match = re.search(r"该随从拥有([12]级(?:加速|加攻)天赋)", line)
        if not name_match:
            continue
        ability_id = ""
        condition = ""
        condition_line = None
        search_indexes: list[int] = []
        for distance in range(1, 11):
            if index - distance >= 0:
                search_indexes.append(index - distance)
            if distance <= 3 and index + distance < len(lines):
                search_indexes.append(index + distance)
        for nearby_index in search_indexes:
            ability_match = re.search(
                r"UnitAddAbilityBJ\((\$[0-9A-Fa-f]{8}),GetSpellTargetUnit\(\)\)",
                lines[nearby_index],
            )
            if ability_match:
                ability_id = analyzer.rawcode_from_int_literal(ability_match.group(1))
                break
        for previous_index in reversed(range(max(0, index - 10), index)):
            previous = lines[previous_index]
            if "GetRandomInt(" in previous and previous.strip().startswith("if "):
                condition = previous
                condition_line = action["startLine"] + previous_index
                break
        nested = (
            (role == "beastmaster" and name_match.group(1).startswith("1级"))
            or (role == "fumo" and name_match.group(1).startswith("2级"))
        )
        if not ability_id or ability_id in seen:
            continue
        seen.add(ability_id)
        data = ability_data.get(ability_id, {})
        random_condition = integer_random_condition(condition)
        result.append(
            {
                "name": name_match.group(1),
                "effect": _passive_value_description(data) or "效果数值需要人工核对",
                "chanceText": _talent_chance_text(role, condition, nested),
                "conditionExpression": condition,
                "randomDeclaration": random_condition[0] if random_condition else None,
                "sourceFile": "war3map.j",
                "sourceLine": condition_line,
                "needsManualReview": not bool(_passive_value_description(data)) or random_condition is None,
            }
        )
    return result


def _capture_extraction_coverage(action, pool, choices):
    declarations = []
    unread = []
    for index, line in enumerate(action["lines"] if action else []):
        if "GetRandomInt" not in line:
            continue
        assignment = _integer_assignment(line)
        condition = integer_random_condition(line) or _targeted_random_condition(line)
        model = integer_random_expression(assignment[1]) if assignment else condition[0] if condition else None
        if model:
            provenance = ({"variable": assignment[0], "assignmentExpression": line.strip()}
                          if assignment else {})
            declarations.append({**model, **provenance, "sourceFile": "war3map.j", "sourceLine": action["startLine"]+index})
        elif "GetRandomInt(GetPlayerTechCountSimple(" in line:
            declarations.append({"expression":line.strip(), "kind":"dynamic_bound", "drawCount":1,
                                 "sourceLine":action["startLine"]+index, "runtimeCertified":False})
        else:
            unread.append(action["startLine"]+index)
    segments = _random_roll_segments(action)
    complete = any(s["branchCount"] == s["upper"] and len(pool) == s["upper"] and
                   sorted(p["roll"] for p in pool) == list(range(1,s["upper"]+1)) for s in segments)
    state = "unread" if not action else "partial" if unread else "read"
    coverage = {key:{"status":state, "reason":"未识别随机表达式" if unread else "已读取绑定动作及随机声明；仅静态提取" if action else "未读取绑定动作"}
                for key in ("randomSkillPool","additionalRandomSkillRolls","conditionalBonusSkills","randomTalents","attackChoicePairs")}
    if not complete:
        coverage["randomSkillPool"]={"status":"partial" if action else "unread", "reason":"随机池分支未完整配对"}
    return coverage, declarations, unread


def _capture_rule(
    role: str,
    ability_id: str,
    script_text: str,
    ability_data: dict[str, dict[str, str]],
    ability_txt: dict[str, dict[str, str]],
    upgrade_rows: dict[str, dict[str, str]],
    unit_abilities: dict[str, dict[str, str]],
    ui_rows: dict[str, dict[str, str]],
    unit_txt: dict[str, dict[str, str]],
) -> dict[str, Any]:
    condition, action = _capture_action(script_text, ability_id)
    action_text = "\n".join(action["lines"]) if action else ""
    blocks = _function_blocks(script_text)
    damage_effects = _pet_spell_damage_effects(role, blocks, action)
    random_skill_pool = _random_skill_pool(
        role, action, ability_data, ability_txt, damage_effects
    )
    additional_random_skill_rolls = _additional_random_skill_rolls(
        role, action, ability_data, ability_txt, damage_effects
    )
    conditional_bonus_skills = _conditional_bonus_skills(
        role,
        action,
        random_skill_pool,
        ability_data,
        ability_txt,
        damage_effects,
        ui_rows,
        unit_txt,
    )
    random_talents = _random_talents(role, action, ability_data)
    choice_pairs = _upgrade_choice_pairs(action)
    fixed_upgrades = _fixed_weapon_upgrades(action, upgrade_rows, choice_pairs)
    extraction_coverage, random_declarations, unread_random_lines = _capture_extraction_coverage(action, random_skill_pool, choice_pairs)
    bound_unit_ids = [
        unit_id
        for unit_id, row in unit_abilities.items()
        if ability_id in [value.strip() for value in row.get("abilList", "").split(",")]
    ]
    bound_names = [
        analyzer.unit_display_name(unit_id, ui_rows.get(unit_id, {}), unit_txt)
        for unit_id in bound_unit_ids
    ]
    tooltip_row = ability_txt.get(ability_id, {})
    tooltip = analyzer.strip_war3_color(tooltip_row.get("Ubertip", ""))
    ownership_only = bool(
        action
        and "SetUnitOwner" in action_text
        and "ReplaceUnit" not in action_text
        and "CreateUnit" not in action_text
    )
    return {
        "role": role,
        "abilityId": ability_id,
        "extractionCoverage": extraction_coverage,
        "randomDeclarations": random_declarations,
        "unreadRandomSourceLines": unread_random_lines,
        "actionBinding": {"conditionFunction": condition["name"] if condition else None, "actionFunction": action["name"] if action else None, "actionSourceLine": action["startLine"] if action else None},
        "scriptDamageByAbility": damage_effects,
        "name": analyzer.strip_war3_color(tooltip_row.get("Tip", "")),
        "tooltip": tooltip,
        "boundTowerNames": bound_names,
        "maximumTargetLevel": 12,
        "maximumPets": 3,
        "excludedMonsterIds": sorted(CAPTURE_EXCLUDED_UNIT_IDS),
        "randomSkills": [item["name"] for item in random_skill_pool],
        "randomSkillPool": random_skill_pool,
        "additionalRandomSkillRolls": additional_random_skill_rolls,
        "conditionalBonusSkills": conditional_bonus_skills,
        "randomTalents": random_talents,
        "commonTraits": [COMMON_TRAIT_TEXT[ability] for ability in ("Aloc", "Avul")],
        "captureCostText": (
            "首次驯化按游戏说明消耗10点魔法；之后成功消耗80点魔法、失败消耗10点魔法。"
            if role == "beastmaster"
            else "成功感化消耗8点木材；失败按游戏说明消耗10点魔法。"
        ),
        "upkeepText": (
            "每个随从每2秒消耗0.1点主塔魔法；魔法不足时三个随从都会收到停止命令。"
            if role == "beastmaster"
            else "未找到持续资源消耗；每2秒重新下达一次攻击命令。"
        ),
        "growthText": (
            "随从初始为1级，可消耗14木材逐级训练，脚本最高训练到5级。"
            if role == "beastmaster"
            else "随从击杀敌人后成长值增加；每累计100点，随机技能尝试提升1级。"
        ),
        "statScalingText": (
            "训兽等级同时参与驯化成功率与宝宝攻击升级。"
            if role == "beastmaster"
            else "每30点力量对应1级宝宝攻击升级；每20点敏捷对应1级宝宝攻速升级；部分技能伤害读取主塔智力、敏捷或魔法。"
        ),
        "controlText": "随从距离主塔超过2000时会被拉回；地图每2秒向随从下达攻击命令。",
        "attackChoiceText": (
            f"首次成功驯化时会初始化{len(choice_pairs)}组二选一攻击方案；同一玩家本局后续宝宝沿用该结果。"
            if choice_pairs
            else "未找到宝宝攻击方案初始化。"
        ),
        "attackChoicePairs": [list(pair) for pair in choice_pairs],
        "fixedWeaponUpgrades": fixed_upgrades,
        "ownershipOnly": ownership_only,
        "baseAttackNote": (
            "抓取后仍是原怪物单位，基础攻击方式按怪物单位数据列出；随机获得技能的伤害类型另行计算。"
            if ownership_only
            else "未能确认抓取后是否仍使用原怪物单位，需要人工核对。"
        ),
        "sourceLine": condition["startLine"] if condition else None,
        "needsManualReview": not (
            condition
            and action
            and tooltip
            and bound_names
            and random_skill_pool
            and all(item["status"] == "read" for item in extraction_coverage.values())
            and upgrade_rows
        ),
    }


def _load_txt(raw_dir: Path, pattern: str) -> dict[str, dict[str, str]]:
    return analyzer.merge_txt_sections(sorted(raw_dir.glob(pattern)))


def build_monster_repository(
    version_dir: Path,
    map_sha256: str,
    output_dir: Path | None = None,
) -> dict[str, Any]:
    version_dir = Path(version_dir)
    raw_dir = version_dir / "raw"
    output_dir = Path(output_dir) if output_dir else version_dir / "monster_database"
    required = (
        "war3map.j",
        "Units__UnitUI.slk",
        "Units__UnitBalance.slk",
        "Units__UnitWeapons.slk",
        "Units__UnitAbilities.slk",
        "Units__AbilityData.slk",
        "Units__UpgradeData.slk",
    )
    missing = [name for name in required if not (raw_dir / name).is_file()]
    if missing:
        raise FileNotFoundError(f"怪物解析缺少地图解包文件：{', '.join(missing)}")

    script_text = (raw_dir / "war3map.j").read_text(
        encoding="utf-8", errors="replace"
    )
    ui_rows = analyzer.parse_slk(raw_dir / "Units__UnitUI.slk")
    balance_rows = analyzer.parse_slk(raw_dir / "Units__UnitBalance.slk")
    weapon_rows = merge_unit_weapon_defaults(
        analyzer.parse_slk(raw_dir / "Units__UnitWeapons.slk")
    )
    unit_abilities = analyzer.parse_slk(raw_dir / "Units__UnitAbilities.slk")
    ability_data = _merge_ability_rows(
        analyzer.parse_slk(raw_dir / "Units__AbilityData.slk"),
        BASE_ABILITY_DEFAULTS,
        parse_w3a_ability_mods(analyzer, raw_dir),
    )
    upgrade_rows = analyzer.parse_slk(raw_dir / "Units__UpgradeData.slk")
    unit_txt = _load_txt(raw_dir, "Units__*UnitStrings.txt")
    ability_txt = _load_txt(raw_dir, "Units__*AbilityStrings.txt")

    capture_rules = {
        role: _capture_rule(
            role,
            ability_id,
            script_text,
            ability_data,
            ability_txt,
            upgrade_rows,
            unit_abilities,
            ui_rows,
            unit_txt,
        )
        for role, ability_id in CAPTURE_ABILITY_IDS.items()
    }
    attack_choice_pairs = [
        tuple(pair) for pair in capture_rules["beastmaster"]["attackChoicePairs"]
    ]
    fixed_weapon_upgrades = list(
        capture_rules["beastmaster"]["fixedWeaponUpgrades"]
    )

    wave_scenarios = extract_wave_candidates(script_text)
    unit_cache: dict[str, dict[str, Any]] = {}
    wave_rows: list[dict[str, Any]] = []
    wave_numbers: set[int] = set()
    for scenario in wave_scenarios:
        wave_numbers.add(scenario["waveNumber"])
        monsters: list[dict[str, Any]] = []
        for candidate in scenario["candidates"]:
            unit_id = candidate["unitId"]
            unit_cache.setdefault(
                unit_id,
                _unit_record(
                    unit_id,
                    ui_rows,
                    balance_rows,
                    weapon_rows,
                    unit_abilities,
                    ability_data,
                    ability_txt,
                    upgrade_rows,
                    attack_choice_pairs,
                    fixed_weapon_upgrades,
                    unit_txt,
                ),
            )
            monster = deepcopy(unit_cache[unit_id])
            monster.update(candidate)
            monsters.append(monster)
        wave_rows.append({**scenario, "candidates": monsters})

    appearances: dict[str, set[int]] = {}
    appearance_order: dict[str, int] = {}
    for scenario in wave_rows:
        for monster in scenario["candidates"]:
            appearances.setdefault(monster["monsterId"], set()).add(
                scenario["waveNumber"]
            )
            appearance_order.setdefault(monster["monsterId"], len(appearance_order))
    capturable = [
        {
            **deepcopy(unit_cache[unit_id]),
            "appearsInWaves": sorted(waves),
        }
        for unit_id, waves in appearances.items()
        if unit_cache[unit_id]["captureEligibility"]["eligible"]
    ]
    capturable.sort(
        key=lambda row: (
            row["appearsInWaves"][0],
            appearance_order[row["monsterId"]],
            row["name"],
            row["monsterId"],
        )
    )
    beastmaster_pets = [
        _pet_record(row, "beastmaster", weapon_rows, capture_rules['beastmaster']['scriptDamageByAbility']) for row in capturable
    ]
    fumo_pets = [_pet_record(row, "fumo", weapon_rows, capture_rules['fumo']['scriptDamageByAbility']) for row in capturable]

    max_wave = max(wave_numbers, default=0)
    missing_waves = sorted(set(range(1, max_wave + 1)) - wave_numbers)
    unknown_names = [
        row["monsterId"] for row in unit_cache.values() if row["name"] == row["monsterId"]
    ]
    missing_balance = [
        unit_id for unit_id in unit_cache if not balance_rows.get(unit_id)
    ]
    multi_attack = [
        row["monsterId"]
        for row in unit_cache.values()
        if len(row["attackForms"]) > 1
    ]
    hidden_attack = [
        row["monsterId"]
        for row in unit_cache.values()
        if any(not form["isDisplayed"] for form in row["attackForms"])
    ]
    retained_ability_links = sum(
        len(row["retainedAbilities"]) for row in capturable
    )
    retained_ability_ids = {
        ability["abilityId"]
        for row in capturable
        for ability in row["retainedAbilities"]
    }
    randomized_attack_variants = [
        row["monsterId"]
        for row in capturable
        if len(row["petAttackVariants"]) > 1
    ]
    unresolved_abilities = [
        ability["abilityId"]
        for row in capturable
        for ability in row["retainedAbilities"]
        if ability["needsManualReview"]
    ]
    pet_cast_point_count = sum(
        bool(row["skillCastTiming"]["castPoint"]) for row in beastmaster_pets
    )
    pet_cast_backswing_count = sum(
        bool(row["skillCastTiming"]["castBackswing"]) for row in beastmaster_pets
    )
    pet_basic_attack_counts = {
        status: sum(
            row["basicAttackAudit"]["status"] == status for row in capturable
        )
        for status in ("attacks", "wandering", "chance_wandering")
    }
    audit = {
        "waveNumbers": sorted(wave_numbers),
        "missingWaveNumbers": missing_waves,
        "waveScenarioCount": len(wave_rows),
        "waveMonsterRecordCount": sum(
            len(row["candidates"]) for row in wave_rows
        ),
        "uniqueMonsterCount": len(unit_cache),
        "unknownNameMonsterIds": unknown_names,
        "missingBalanceMonsterIds": missing_balance,
        "multiAttackMonsterCount": len(multi_attack),
        "hiddenAttackConfigurationCount": len(hidden_attack),
        "petWithRetainedAbilityCount": sum(
            bool(row["retainedAbilities"]) for row in capturable
        ),
        "retainedAbilityBindingCount": retained_ability_links,
        "uniqueRetainedAbilityCount": len(retained_ability_ids),
        "retainedAbilityNeedsReviewCount": len(set(unresolved_abilities)),
        "petCastPointCount": pet_cast_point_count,
        "petCastBackswingCount": pet_cast_backswing_count,
        "petBasicAttackStatusCounts": pet_basic_attack_counts,
        "petCastTimingCompleteCount": sum(
            bool(row["skillCastTiming"]["castPoint"])
            and bool(row["skillCastTiming"]["castBackswing"])
            for row in beastmaster_pets
        ),
        "randomizedPetAttackVariantCount": len(randomized_attack_variants),
        "randomizedPetAttackVariantMonsterIds": randomized_attack_variants,
        "petListsSortedByFirstWave": all(
            capturable[index]["appearsInWaves"][0]
            <= capturable[index + 1]["appearsInWaves"][0]
            for index in range(max(0, len(capturable) - 1))
        ),
        "beastmasterPetCount": len(beastmaster_pets),
        "fumoPetCount": len(fumo_pets),
        "beastmasterRandomSkillCount": len(
            capture_rules["beastmaster"]["randomSkillPool"]
        ),
        "fumoRandomSkillCount": len(capture_rules["fumo"]["randomSkills"]),
        "beastmasterRandomTalentCount": len(
            capture_rules["beastmaster"]["randomTalents"]
        ),
        "fumoRandomTalentCount": len(capture_rules["fumo"]["randomTalents"]),
        "beastmasterConditionalBonusSkillCount": len(
            capture_rules["beastmaster"]["conditionalBonusSkills"]
        ),
        "fumoConditionalBonusSkillCount": len(
            capture_rules["fumo"]["conditionalBonusSkills"]
        ),
        "upgradeDataLoaded": bool(upgrade_rows),
        "allWaveNumbersPresent": not missing_waves and max_wave > 0,
        "captureRulesLocated": all(
            not rule["needsManualReview"] for rule in capture_rules.values()
        ),
        "generatedFromFreshUnpack": True,
    }
    repository = {
        "schemaVersion": SCHEMA_VERSION,
        "mapSha256": map_sha256,
        "generatedFrom": "fresh_map_unpack",
        "sourceFiles": list(required)
        + (["war3map.w3a"] if (raw_dir / "war3map.w3a").is_file() else [])
        + [path.name for path in sorted(raw_dir.glob("Units__*UnitStrings.txt"))]
        + [path.name for path in sorted(raw_dir.glob("Units__*AbilityStrings.txt"))]
        + [path.name for path in sorted(raw_dir.glob("Units__*UpgradeStrings.txt"))],
        "waves": wave_rows,
        "captureRules": capture_rules,
        "beastmasterPets": beastmaster_pets,
        "fumoPets": fumo_pets,
        "audit": audit,
    }
    write_json(output_dir / "monster_repository.json", repository)
    write_json(output_dir / "wave_monsters.json", wave_rows)
    write_json(output_dir / "beastmaster_pets.json", beastmaster_pets)
    write_json(output_dir / "fumo_pets.json", fumo_pets)
    write_json(output_dir / "monster_audit.json", audit)
    return audit


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="从地图解包文件重建怪物数据仓库")
    parser.add_argument("version_dir", type=Path)
    parser.add_argument("--map-sha256", required=True)
    parser.add_argument("--output-dir", type=Path)
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    audit = build_monster_repository(
        args.version_dir,
        args.map_sha256,
        args.output_dir,
    )
    print(json.dumps(audit, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
