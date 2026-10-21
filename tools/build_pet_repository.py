#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""从每张地图的解包文件生成独立宠物数据仓库。"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Callable


TOOLS_DIR = Path(__file__).resolve().parent
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

import build_monster_repository as monster_builder


SCHEMA_VERSION = 2
FROG_INCLUDED_ABILITY_ID = "A0RF"
CANDY_LABELS = ("1级", "2级", "3级", "MAX")


@dataclass(frozen=True)
class PetSpec:
    unit_id: str
    name: str
    source_type: str
    ability_id: str | None
    skill_name: str
    ordinary_level: int | None
    candy_levels: tuple[int, int, int, int] | None
    formatter: str


@dataclass(frozen=True)
class PetTowerLinkSpec:
    tower_name: str
    tower_category: str
    text_alias: str


PET_SPECS = (
    PetSpec("n037", "浣熊", "宠物商店", "A0DJ", "重击", 2, (3, 4, 5, 6), "raccoon"),
    PetSpec("n038", "海龟", "宠物商店", "A09Y", "冰霜攻击", 2, (3, 4, 5, 6), "turtle"),
    PetSpec("n05P", "小牛", "宠物商店", "A0QT", "嗜血术", 1, (2, 3, 4, 5), "cow"),
    PetSpec("n03G", "小猪", "宠物商店", "A0DM", "战鼓光环", 2, (3, 4, 5, 6), "pig"),
    PetSpec("n03A", "小狼", "宠物商店", "A0QS", "致命一击", 1, (2, 3, 4, 5), "wolf"),
    PetSpec("n039", "小鬼", "宠物商店", "A0DK", "减速光环", 2, (3, 4, 5, 6), "imp"),
    PetSpec("n03E", "企鹅", "宠物商店", "A0DL", "战争践踏", 2, (3, 4, 5, 6), "penguin"),
    PetSpec("n03J", "鹰", "宠物商店", "A020", "腐蚀攻击", 2, (3, 4, 5, 6), "eagle"),
    PetSpec("n05A", "绵羊", "宠物商店", "A0HQ", "雷霆一击", 2, (3, 4, 5, 6), "sheep"),
    PetSpec("n05B", "小鱼人", "宠物商店", None, "攻击强化", None, None, "fish"),
    PetSpec("n06G", "马", "宠物商店", None, "金币补贴", None, None, "horse"),
    PetSpec("n085", "青蛙", "随机宠物", FROG_INCLUDED_ABILITY_ID, "腐蚀术", 2, (3, 4, 5, 6), "frog"),
    PetSpec("n086", "飞翔的绵羊", "随机宠物", "A0RM", "多重攻击", 1, (1, 1, 1, 1), "multishot"),
    PetSpec("n08F", "小火箭", "随机宠物", "A0SA", "急速炮弹", 1, (2, 3, 4, 5), "rocket"),
)
PET_SPEC_BY_ID = {spec.unit_id: spec for spec in PET_SPECS}

PET_ITEM_IDS = {
    "n037": "I01Z",
    "n038": "I020",
    "n039": "I021",
    "n03A": "I022",
    "n03E": "I023",
    "n03G": "I024",
    "n03J": "I025",
    "n05A": "I026",
    "n05B": "I027",
    "n06G": "I00O",
    "n05P": "I02B",
}

PET_TOWER_LINK_SPECS: dict[str, tuple[PetTowerLinkSpec, ...]] = {
    "n037": (
        PetTowerLinkSpec("天神塔", "成长塔", "天神"),
        PetTowerLinkSpec("图腾", "英雄塔", "图腾"),
    ),
    "n038": (PetTowerLinkSpec("风行塔", "成长塔", "风行"),),
    "n05P": (PetTowerLinkSpec("神牛", "英雄塔", "神牛"),),
    "n03A": (
        PetTowerLinkSpec("战神", "英雄塔", "战神"),
        PetTowerLinkSpec("狂狼塔", "成长塔", "狂狼"),
    ),
    "n039": (PetTowerLinkSpec("巫妖塔", "成长塔", "巫妖"),),
    "n03E": (PetTowerLinkSpec("先知", "英雄塔", "先知"),),
    "n03J": (
        PetTowerLinkSpec("炼金", "英雄塔", "炼金"),
        PetTowerLinkSpec("幻影", "英雄塔", "幻影"),
        PetTowerLinkSpec("龙鹰", "英雄塔", "龙鹰"),
    ),
    "n05A": (
        PetTowerLinkSpec("邪冰", "英雄塔", "邪冰"),
        PetTowerLinkSpec("图腾", "英雄塔", "图腾"),
    ),
    "n05B": (PetTowerLinkSpec("渔人", "英雄塔", "渔人"),),
    "n06G": (PetTowerLinkSpec("人马塔", "成长塔", "人马"),),
}


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def parse_string_sections(path: Path) -> dict[str, dict[str, str]]:
    sections: dict[str, dict[str, str]] = {}
    current: dict[str, str] | None = None
    for raw_line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        match = re.fullmatch(r"\[([^]]+)\]", line)
        if match:
            current = sections.setdefault(match.group(1), {})
            continue
        if current is None or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] == '"':
            value = value[1:-1]
        current[key.strip()] = value
    return sections


def _clean_warcraft_text(value: str) -> str:
    cleaned = re.sub(r"\|c[0-9a-fA-F]{8}", "", value)
    cleaned = cleaned.replace("|r", "").replace("|n", " ")
    cleaned = re.sub(r"\[只当局存在\].*$", "", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip(" \"，。；/")


def _linked_effect(description: str, aliases: tuple[str, ...]) -> str:
    cleaned = _clean_warcraft_text(description)
    if "技能：" in cleaned:
        cleaned = cleaned.split("技能：", 1)[1]
    candidates = re.findall(r"\[([^]]*(?:增加|提升|加强)[^]]*)\]", cleaned)
    candidates.extend(
        match.group(1)
        for match in re.finditer(
            r"(?=((?:某些时候)?(?:增加|提升|加强)[^。；\[]+))",
            cleaned,
        )
    )
    matching = [
        candidate.strip(" []，。；/）")
        for candidate in candidates
        if any(alias in candidate for alias in aliases)
    ]
    return min(matching, key=len) if matching else ""


def _plain_number(value: str | Decimal | int | float) -> str:
    try:
        number = Decimal(str(value).strip())
    except InvalidOperation:
        return str(value)
    if number == number.to_integral():
        return str(int(number))
    return format(number.normalize(), "f")


def _script_decimal(script_text: str, pattern: str) -> Decimal | None:
    match = re.search(pattern, script_text, re.MULTILINE)
    if not match:
        return None
    try:
        raw = match.group(1)
        return Decimal(f"0{raw}" if raw.startswith(".") else raw)
    except (InvalidOperation, IndexError):
        return None


def _script_nonzero_decimal(script_text: str, pattern: str) -> Decimal | None:
    for raw in re.findall(pattern, script_text, re.MULTILINE):
        try:
            value = Decimal(f"0{raw}" if raw.startswith(".") else raw)
        except InvalidOperation:
            continue
        if value != 0:
            return value
    return None


def _ability_decimal(
    ability_rows: dict[str, dict[str, str]],
    ability_id: str,
    field: str,
) -> Decimal | None:
    raw = ability_rows.get(ability_id, {}).get(field, "").strip()
    if not raw:
        return None
    try:
        return Decimal(raw)
    except InvalidOperation:
        return None


def _detail(label: str, effect: str) -> dict[str, str]:
    return {"label": label, "effect": effect}


def _pet_purchase_block(spec: PetSpec, script_text: str) -> str:
    item_id = PET_ITEM_IDS.get(spec.unit_id)
    if not item_id:
        return ""
    item_hex = f"${int.from_bytes(item_id.encode('ascii'), byteorder='big'):08X}"
    unit_hex = f"${int.from_bytes(spec.unit_id.encode('ascii'), byteorder='big'):08X}"
    for marker in re.finditer(re.escape(item_hex), script_text):
        tail = script_text[marker.start():marker.start() + 2600]
        boundary = re.search(r"\nelse\nif\s+[^\n]*GetItemTypeId", tail[1:])
        block = tail[:boundary.start() + 1] if boundary else tail
        if unit_hex in block and "CreateNUnits" in block:
            return block
    return ""


def _assigned_array_name(block: str, value_pattern: str) -> str:
    match = re.search(rf"set\s+(\w+)\[[^\n]+?\]\s*=\s*{value_pattern}(?:\s|$)", block)
    return match.group(1) if match else ""


def _guarded_script_lines(script_text: str):
    guards: list[str] = []
    for raw in script_text.splitlines():
        line = raw.strip()
        if line.startswith("function ") or line == "endfunction":
            guards.clear()
        elif line.startswith("if ") and line.endswith(" then"):
            guards.append(line[3:-5])
        elif line.startswith("elseif ") and line.endswith(" then"):
            if guards:
                guards[-1] = line[7:-5]
        elif line == "else":
            if guards:
                guards[-1] = ""
        elif line == "endif":
            if guards:
                guards.pop()
        else:
            yield line, tuple(guards)


def _constructed_tower_talent_link(script_text: str, tower_id: str, pet_id: str, ability_id: str) -> bool:
    def rawcode(value: str) -> str:
        return rf"(?:\${value.encode('ascii').hex().upper()}|'{re.escape(value)}')"

    tower_condition = re.compile(
        rf"GetUnitTypeId\(GetConstructedStructure\(\)\)\s*==\s*{rawcode(tower_id)}"
    )
    lines = list(_guarded_script_lines(script_text))
    arrays = set()
    for line, guards in lines:
        match = re.fullmatch(r"set\s+(\w+)\[(.+)\]\s*=\s*GetConstructedStructure\(\)", line)
        if match and any(tower_condition.search(guard) for guard in guards):
            arrays.add(match.group(1))
    for line, guards in lines:
        match = re.fullmatch(rf"call\s+UnitAddAbilityBJ\(\s*{rawcode(ability_id)}\s*,\s*(\w+)\[(.+)\]\s*\)", line)
        if match and match.group(1) in arrays and any(
            re.search(rf"\w+\(\s*{rawcode(pet_id)}\s*,.*\)\s*==\s*1\b", guard)
            for guard in guards
        ):
            return True
    return False


def _exact_tower_details(
    spec: PetSpec,
    tower_name: str,
    auxiliary_text: str,
    script_text: str,
    ability_rows: dict[str, dict[str, str]],
    upgrade_rows: dict[str, dict[str, str]],
) -> tuple[list[dict[str, str]], bool]:
    """只输出当前地图中能被脚本或对象数据再次验证的联动数值。"""
    details: list[dict[str, str]] = []
    purchase_block = _pet_purchase_block(spec, script_text)

    if spec.unit_id == "n037" and tower_name == "天神塔":
        pet_bonus = _script_nonzero_decimal(script_text, r"set\s+Gq\[[^]]+\]\s*=\s*([.\d]+)")
        factor = _script_decimal(script_text, r"\(([.\d]+)\s*\*\s*\([^\n]*Gq\[")
        if pet_bonus is not None and factor is not None and "$41303658" in script_text:
            details.append(_detail(
                "增加攻击上限",
                f"攻击上限额外增加：技能等级 × {_plain_number(pet_bonus * factor)}",
            ))

    elif spec.unit_id == "n037" and tower_name == "图腾":
        scalar = re.search(r"set\s+(\w+)\s*=\s*(2(?:\.0*)?)\s*$", purchase_block, re.MULTILINE)
        variable = scalar.group(1) if scalar else "LX"
        pet_bonus = Decimal(scalar.group(2)) if scalar else _script_nonzero_decimal(script_text, r"set\s+LX\s*=\s*([.\d]+)")
        formula = re.search(
            rf"(\w+)\s*\+\s*{re.escape(variable)}\s*\*\s*([.\d]+)",
            script_text,
        )
        multiplier = Decimal(formula.group(2)) if formula else None
        baseline_variable = formula.group(1) if formula else "JQ"
        baseline = _script_decimal(script_text, rf"set\s+{re.escape(baseline_variable)}\s*=\s*([.\d]+)")
        if pet_bonus is not None and multiplier is not None:
            increase = pet_bonus * multiplier
            example = (
                f"；当前{_plain_number(baseline)}%时变为{_plain_number(baseline + increase)}%"
                if baseline is not None else ""
            )
            details.append(_detail(
                "普通攻击伤害下限",
                f"随机伤害下限增加{_plain_number(increase)}个百分点{example}",
            ))

    elif spec.unit_id == "n038" and tower_name == "风行塔":
        pet_bonus = _script_nonzero_decimal(script_text, r"set\s+Gs\[[^]]+\]\s*=\s*([.\d]+)")
        baseline = _script_decimal(
            script_text,
            r"UnitApplyTimedLifeBJ\(\s*([.\d]+)\s*\+\s*(?:I2R\()?Gs\[",
        )
        if pet_bonus is not None and baseline is not None:
            details.append(_detail(
                "疯狂箭召唤物",
                f"持续时间{_plain_number(baseline)}秒 -> {_plain_number(baseline + pet_bonus)}秒",
            ))

    elif spec.unit_id == "n05P" and tower_name == "神牛":
        pet_bonus = _script_nonzero_decimal(script_text, r"set\s+G3\[[^]]+\]\s*=\s*([.\d]+)")
        ordinary_talent_bonus = _script_nonzero_decimal(
            script_text,
            r"\$6E303550[\s\S]{0,180}?set\s+G3\[[^]]+\]\s*=\s*([.\d]+)",
        )
        if pet_bonus is not None and "$41304949" in script_text and "$41304947" in script_text:
            talent_suffix = (
                f"；普通天赋后改为+{_plain_number(ordinary_talent_bonus)}"
                if ordinary_talent_bonus is not None and ordinary_talent_bonus != pet_bonus
                else ""
            )
            details.extend((
                _detail("神速升华", f"购买后每次击杀的敏捷进度：技能等级 × 0.15 + {_plain_number(pet_bonus)}{talent_suffix}"),
                _detail("神灵升华", f"购买后每次击杀的智力进度：技能等级 × 0.25 + {_plain_number(pet_bonus)}{talent_suffix}"),
            ))

    elif spec.unit_id == "n03A" and tower_name == "战神":
        trigger_pair = re.search(
            r"DisableTrigger\((\w+)\)[\s\S]{0,120}?EnableTrigger\((\w+)\)",
            purchase_block,
        )
        old_trigger = trigger_pair.group(1) if trigger_pair else "R2"
        new_trigger = trigger_pair.group(2) if trigger_pair else "R3"
        old_interval = _script_decimal(
            script_text,
            rf"TriggerRegisterTimerEventPeriodic\({re.escape(old_trigger)},\s*([.\d]+)\s*\)",
        )
        new_interval = _script_decimal(
            script_text,
            rf"TriggerRegisterTimerEventPeriodic\({re.escape(new_trigger)},\s*([.\d]+)\s*\)",
        )
        switches = trigger_pair is not None or (
            "call DisableTrigger(R2)" in script_text and "call EnableTrigger(R3)" in script_text
        )
        if old_interval is not None and new_interval is not None and switches and "$41304443" in script_text:
            details.append(_detail(
                "狙击枪",
                f"脚本触发间隔{_plain_number(old_interval)}秒 -> {_plain_number(new_interval)}秒",
            ))

    elif spec.unit_id == "n03A" and tower_name == "狂狼塔":
        upgrade = upgrade_rows.get("R00S", {})
        levels = _script_decimal(
            script_text,
            r"AddPlayerTechResearched\([^\n]*\$52303053,\s*([.\d]+)\s*\)",
        )
        per_level_raw = upgrade.get("base1", "")
        try:
            per_level = Decimal(per_level_raw)
        except InvalidOperation:
            per_level = None
        if levels is not None and per_level is not None and upgrade.get("effect1") == "rats":
            details.append(_detail(
                "攻击速度研究",
                f"立即增加{_plain_number(levels)}级；每级+{_plain_number(per_level * 100)}%，合计+{_plain_number(levels * per_level * 100)}%攻击速度",
            ))

    elif spec.unit_id == "n03A" and tower_name == "风行塔":
        attack_speed = _ability_decimal(ability_rows, "A059", "DataA1")
        talent_link = _constructed_tower_talent_link(script_text, "n041", "n03A", "A059")
        if attack_speed is not None and talent_link:
            details.append(_detail(
                "普通天赋联动",
                f"当时已存在的风行塔增加{_plain_number(attack_speed * 100)}%攻击速度",
            ))

    elif spec.unit_id == "n039" and tower_name == "巫妖塔":
        pet_bonus = _script_nonzero_decimal(script_text, r"set\s+Gr\[[^]]+\]\s*=\s*([.\d]+)")
        baseline = _script_decimal(
            script_text,
            r"GetUnitAbilityLevelSwapped\(\$41304341,[^\n]+?\)[^\n]+?\*\s*\(([.\d]+)\s*\.\s*\+\s*I2R\(Gr\[",
        )
        if pet_bonus is not None and baseline is not None:
            enhanced = baseline + pet_bonus
            percent = pet_bonus / baseline * 100 if baseline else Decimal(0)
            details.append(_detail(
                "巫术",
                f"伤害基础值：技能等级的平方 × {_plain_number(baseline)} -> 技能等级的平方 × {_plain_number(enhanced)}（提升{_plain_number(percent)}%）",
            ))

    elif spec.unit_id == "n039" and tower_name == "鬼":
        level_2 = _ability_decimal(ability_rows, "A0DK", "DataA2")
        level_3 = _ability_decimal(ability_rows, "A0DK", "DataA3")
        linked = bool(re.search(r"\$6E303339[\s\S]{0,300}\$48303734", script_text))
        if linked and level_2 is not None and level_3 is not None:
            details.append(_detail(
                "小鬼减速光环",
                f"普通天赋由2级提高到3级，减速{_plain_number(abs(level_2) * 100)}% -> {_plain_number(abs(level_3) * 100)}%",
            ))

    elif spec.unit_id == "n03E" and tower_name == "先知":
        variable = _assigned_array_name(purchase_block, r"\.06") or "KV"
        pet_bonus = _script_nonzero_decimal(purchase_block or script_text, rf"set\s+{re.escape(variable)}\[[^]]+\]\s*=\s*([.\d]+)")
        if pet_bonus is not None and "$41305051" in script_text and f"{variable}[" in script_text:
            details.append(_detail(
                "最低攻击",
                f"最低攻击系数额外增加{_plain_number(pet_bonus * 100)}个百分点；公式为（基础值 + 智力 × 5）×（1 + {_plain_number(pet_bonus * 100)}% + 强化最小攻击等级 × 5%）",
            ))

    elif spec.unit_id == "n03J" and tower_name == "炼金":
        variable = _assigned_array_name(purchase_block, r"\.5") or "Jr"
        pet_bonus = _script_nonzero_decimal(purchase_block or script_text, rf"set\s+{re.escape(variable)}\[[^]]+\]\s*=\s*([.\d]+)")
        if pet_bonus is not None and "$41304E42" in script_text and f"{variable}[" in script_text:
            details.append(_detail(
                "功勋",
                f"每次攻击额外恢复{_plain_number(pet_bonus)}点魔法；基础项1 -> {_plain_number(Decimal(1) + pet_bonus)}",
            ))

    elif spec.unit_id == "n03J" and tower_name == "幻影":
        variable = _assigned_array_name(purchase_block, r"1\.5") or "K4"
        pet_bonus = _script_nonzero_decimal(purchase_block or script_text, rf"set\s+{re.escape(variable)}\[[^]]+\]\s*=\s*([.\d]+)")
        baseline = _script_decimal(
            script_text,
            rf"GetHeroStatBJ\(bj_HEROSTAT_INT,\w+,false\)\)\s*\*\s*\(([.\d]+)\s*\+\s*{re.escape(variable)}\[",
        )
        if pet_bonus is not None and baseline is not None:
            details.append(_detail(
                "召唤影子",
                f"影子伤害系数：智力 × {_plain_number(baseline)} -> 智力 × {_plain_number(baseline + pet_bonus)}",
            ))

    elif spec.unit_id == "n03J" and tower_name == "龙鹰":
        percent = re.search(r"宠物鹰增加随机技能(\d+)%伤害", auxiliary_text)
        random_slot = re.search(
            r"set\s+(\w+)\s*=\s*GetRandomInt\(1,4\)",
            purchase_block,
        )
        level_bonus = (
            re.search(
                rf"set\s+\w+\[{re.escape(random_slot.group(1))}\]\s*=\s*([.\d]+)",
                purchase_block,
            )
            if random_slot else None
        )
        random_pool = random_slot is not None and level_bonus is not None
        if percent and random_pool:
            details.append(_detail(
                "随机技能强化",
                "天雷、轰雷、引雷、激电中随机1个，"
                f"伤害计算等级额外+{_plain_number(Decimal(level_bonus.group(1)))}；"
                f"游戏说明称伤害增加{percent.group(1)}%",
            ))

    elif spec.unit_id == "n05A" and tower_name == "邪冰":
        damage_1 = _ability_decimal(ability_rows, "A0GC", "DataA1")
        damage_2 = _ability_decimal(ability_rows, "A0GC", "DataA2")
        bounce_1 = _ability_decimal(ability_rows, "A0GC", "DataB1")
        bounce_2 = _ability_decimal(ability_rows, "A0GC", "DataB2")
        linked = "$41304744" in script_text and "$41304743" in script_text
        if None not in (damage_1, damage_2, bounce_1, bounce_2) and linked:
            details.append(_detail(
                "究极闪冰术",
                f"召唤物的闪冰术伤害{_plain_number(damage_1)} -> {_plain_number(damage_2)}，弹射数量{_plain_number(bounce_1)} -> {_plain_number(bounce_2)}",
            ))

    elif spec.unit_id == "n05A" and tower_name == "图腾":
        attack_speed = _ability_decimal(ability_rows, "A0R0", "DataA1")
        if attack_speed is not None and "$41305230" in script_text:
            details.append(_detail("攻击速度", f"额外增加{_plain_number(attack_speed * 100)}%攻击速度"))

    elif spec.unit_id == "n05A" and tower_name == "先知":
        variable = _assigned_array_name(purchase_block, r"2") or "Kx"
        pet_bonus = _script_nonzero_decimal(purchase_block or script_text, rf"set\s+{re.escape(variable)}\[[^]]+\]\s*=\s*([.\d]+)")
        baseline = _script_decimal(
            script_text,
            rf"GetUnitAbilityLevelSwapped\(\$41305050,[^\n]+?\)\s*\*\s*\(([.\d]+)\s*\.\s*\+\s*{re.escape(variable)}\[",
        )
        if baseline is None:
            baseline = Decimal(6) if "绵羊每级额外提升2%几率" in auxiliary_text else None
        if pet_bonus is not None and baseline is not None:
            details.append(_detail(
                "命运",
                f"每级触发最大攻击的概率由{_plain_number(baseline)}%提高到"
                f"{_plain_number(baseline + pet_bonus)}%",
            ))

    elif spec.unit_id == "n05B" and tower_name == "渔人":
        chance = _script_decimal(
            script_text,
            r"\w+\(\$6E303542,[^\n]+?\)\s*\*\s*([.\d]+)\s*\)\s*>=GetRandomInt\(1,100\)",
        )
        purchase_increments = [
            (name, Decimal(raw))
            for name, raw in re.findall(r"set\s+(\w+)\s*=\s*\1\s*\+\s*([.\d]+)", purchase_block)
        ]
        purchase_increment = max(purchase_increments, key=lambda entry: entry[1], default=None)
        limit_variable = purchase_increment[0] if purchase_increment else "Go"
        purchase_limit = purchase_increment[1] if purchase_increment else None
        purchase_count_limit_match = re.search(
            r"if\s+(\w+)\s*<\s*(\d+)\s+then[\s\S]{0,100}?"
            rf"set\s+{re.escape(limit_variable)}\s*=\s*{re.escape(limit_variable)}\s*\+",
            purchase_block,
        )
        purchase_count_limit = (
            Decimal(purchase_count_limit_match.group(2))
            if purchase_count_limit_match else None
        )
        talent_limit = _script_decimal(
            script_text,
            rf"\$6E303542[\s\S]{{0,160}}?set\s+{re.escape(limit_variable)}\s*=\s*{re.escape(limit_variable)}\s*\+\s*([.\d]+)",
        )
        if None not in (chance, purchase_limit, purchase_count_limit, talent_limit):
            details.extend((
                _detail("召唤大鱼概率", f"购买者的召唤概率阈值增加{_plain_number(chance)}个百分点"),
                _detail(
                    "大鱼数量上限",
                    f"全场前{_plain_number(purchase_count_limit)}次获得小鱼人时，"
                    f"每次使全局上限+{_plain_number(purchase_limit)}；"
                    f"普通天赋再使全局上限+{_plain_number(talent_limit)}",
                ),
            ))

    elif spec.unit_id == "n06G" and tower_name == "人马塔":
        variable = _assigned_array_name(purchase_block, r"1\.[1-9]\d*") or "Kw"
        multiplier = _script_nonzero_decimal(purchase_block or script_text, rf"set\s+{re.escape(variable)}\[[^]]+\]\s*=\s*(1\.[1-9]\d*)")
        if multiplier is not None and "$4130515A" in script_text and f"{variable}[" in script_text:
            details.append(_detail(
                "雷踏无视护甲伤害",
                f"伤害倍率1 -> {_plain_number(multiplier)}（提升{_plain_number((multiplier - Decimal(1)) * 100)}%）",
            ))
            if "500.+I2R(Hj)*100." in script_text and "500.+(I2R(Hj)+100.)" in script_text:
                details.append(_detail(
                    "雷踏范围",
                    "能量不超过9时增加100；能量超过9时增加1",
                ))

    if details:
        return details, any("需要人工核对" in detail["effect"] for detail in details)
    return [_detail("具体效果", "具体数值未找到，需要人工核对")], True


def _association_activation_condition(
    spec: PetSpec,
    tower_name: str,
    direction: str,
    script_text: str,
) -> str:
    if direction == "英雄强化宠物":
        return "场上有鬼英雄，并给小鬼开启普通天赋时生效"
    if spec.unit_id == "n037" and tower_name == "天神塔":
        return "购买浣熊后立即作用于购买者的天神塔；无需普通天赋或糖果升级"
    if spec.unit_id == "n037" and tower_name == "图腾":
        return "购买浣熊后立即改变全场图腾的随机伤害下限；无需普通天赋或糖果升级"
    if spec.unit_id == "n038" and tower_name == "风行塔":
        return "购买海龟后立即作用于购买者的风行塔；无需普通天赋或糖果升级"
    if spec.unit_id == "n05P" and tower_name == "神牛":
        return "购买小牛后立即获得基础加成；普通天赋会把联动加成由0.03提高到0.06"
    if spec.unit_id == "n03A" and tower_name == "战神":
        return "购买小狼后立即把全场战神的狙击触发间隔改为1秒；无需普通天赋或糖果升级"
    if spec.unit_id == "n03A" and tower_name == "狂狼塔":
        return "购买小狼后立即给购买者增加3级狂狼攻击速度研究；无需普通天赋或糖果升级"
    if spec.unit_id == "n03A" and tower_name == "风行塔":
        return "给小狼开启普通天赋时生效；当时必须已有风行塔，未找到后建补发链路"
    if spec.unit_id == "n039" and tower_name == "巫妖塔":
        return "购买小鬼后立即作用于购买者的巫妖塔；无需普通天赋或糖果升级"
    if spec.unit_id == "n03E" and tower_name == "先知":
        return "购买企鹅后立即作用于购买者的先知；无需普通天赋或糖果升级"
    if spec.unit_id == "n03J" and tower_name in {"炼金", "幻影"}:
        return f"购买鹰后立即作用于购买者的{tower_name}；无需普通天赋或糖果升级"
    if spec.unit_id == "n03J" and tower_name == "龙鹰":
        return "购买鹰时从全场龙鹰的4个候选技能中随机强化1个；无需普通天赋或糖果升级"
    if spec.unit_id == "n05A" and tower_name == "邪冰":
        return "购买绵羊后，已有的究极闪冰术召唤物立即强化；以后新召唤物也会读取该强化；无需普通天赋或糖果升级"
    if spec.unit_id == "n05A" and tower_name == "图腾":
        has_build_reapply = bool(re.search(
            r"set\s+R4\s*=\s*GetLastCreatedUnit\(\)[\s\S]{0,240}?"
            r"UnitAddAbilityBJ\(\$41305230,R4\)",
            script_text,
        ))
        if has_build_reapply:
            return "获得绵羊联动后，当前及以后建造的图腾都会获得9%攻击速度；无需普通天赋或糖果升级"
        return "获得绵羊联动时必须已有图腾；只强化当时的图腾，未找到后建图腾补发；无需普通天赋或糖果升级"
    if spec.unit_id == "n05A" and tower_name == "先知":
        return "购买绵羊后立即作用于购买者的先知；无需普通天赋或糖果升级"
    if spec.unit_id == "n05B" and tower_name == "渔人":
        return "购买者立即获得召唤概率加成；全场仅前2次获得小鱼人各增加2个全局上限；普通天赋再增加1个全局上限"
    if spec.unit_id == "n06G" and tower_name == "人马塔":
        return "购买马后立即生效；伤害倍率只作用于购买者的人马塔，雷踏范围为全场共享；无需普通天赋或糖果升级"
    return "购买该宠物后立即生效，无需普通天赋或糖果升级"


def build_tower_associations(
    spec: PetSpec,
    item_sections: dict[str, dict[str, str]],
    auxiliary_text: str,
    script_text: str,
    ability_rows: dict[str, dict[str, str]],
    upgrade_rows: dict[str, dict[str, str]],
) -> list[dict[str, Any]]:
    associations: list[dict[str, Any]] = []
    item_id = PET_ITEM_IDS.get(spec.unit_id, "")
    item = item_sections.get(item_id, {})
    description = item.get("Description", "") or item.get("Ubertip", "")
    link_specs = PET_TOWER_LINK_SPECS.get(spec.unit_id, ())
    for link in link_specs:
        if link.text_alias not in _clean_warcraft_text(description):
            continue
        details, needs_manual_review = _exact_tower_details(
            spec, link.tower_name, auxiliary_text, script_text, ability_rows, upgrade_rows,
        )
        associations.append({
            "towerName": link.tower_name,
            "towerCategory": link.tower_category,
            "direction": "宠物强化塔",
            "effect": "、".join(detail["label"] for detail in details),
            "activationCondition": _association_activation_condition(
                spec, link.tower_name, "宠物强化塔", script_text,
            ),
            "details": details,
            "needsManualReview": needs_manual_review,
            "sourceFile": "war3map.j",
            "sourceItemId": item_id,
        })

    if spec.unit_id == "n05A":
        exact = re.search(r"绵羊每级额外提升(\d+)%几率", auxiliary_text)
        if exact:
            details, needs_manual_review = _exact_tower_details(
                spec, "先知", auxiliary_text, script_text, ability_rows, upgrade_rows,
            )
            associations.append({
                "towerName": "先知",
                "towerCategory": "英雄塔",
                "direction": "宠物强化塔",
                "effect": "、".join(detail["label"] for detail in details),
                "activationCondition": _association_activation_condition(
                    spec, "先知", "宠物强化塔", script_text,
                ),
                "details": details,
                "needsManualReview": needs_manual_review,
                "sourceFile": "war3map.j",
                "sourceItemId": "",
            })

    if spec.unit_id == "n03A":
        details, needs_manual_review = _exact_tower_details(
            spec, "风行塔", auxiliary_text, script_text, ability_rows, upgrade_rows,
        )
        if not needs_manual_review:
            associations.append({
                "towerName": "风行塔",
                "towerCategory": "成长塔",
                "direction": "宠物强化塔",
                "effect": "、".join(detail["label"] for detail in details),
                "activationCondition": _association_activation_condition(
                    spec, "风行塔", "宠物强化塔", script_text,
                ),
                "details": details,
                "needsManualReview": False,
                "sourceFile": "war3map.j",
                "sourceItemId": "",
            })

    if spec.unit_id == "n039" and re.search(
        r"\$6E303339[\s\S]{0,300}\$48303734",
        script_text,
    ):
        details, needs_manual_review = _exact_tower_details(
            spec, "鬼", auxiliary_text, script_text, ability_rows, upgrade_rows,
        )
        associations.append({
            "towerName": "鬼",
            "towerCategory": "英雄塔",
            "direction": "英雄强化宠物",
            "effect": "、".join(detail["label"] for detail in details),
            "activationCondition": _association_activation_condition(
                spec, "鬼", "英雄强化宠物", script_text,
            ),
            "details": details,
            "needsManualReview": needs_manual_review,
            "sourceFile": "war3map.j",
            "sourceItemId": "",
        })
    return associations


def _number(value: Any) -> str:
    text = str("" if value is None else value).strip()
    if not text:
        return "未找到"
    try:
        number = Decimal(text)
    except InvalidOperation:
        return text
    if not number.is_finite():
        return "未找到"
    if number == number.to_integral():
        return str(int(number))
    return format(number.normalize(), "f")


def _percent(value: Any, *, fraction: bool = True, absolute: bool = False) -> str:
    try:
        number = Decimal(str(value))
        if fraction:
            number *= Decimal(100)
        if absolute:
            number = abs(number)
        return _number(number)
    except InvalidOperation:
        return "未找到"


def _level_value(row: dict[str, str], prefix: str, level: int) -> str:
    for current in range(level, 0, -1):
        value = row.get(f"{prefix}{current}", "")
        if value not in {"", "-"}:
            return value
    return ""


def _format_raccoon(row: dict[str, str], level: int) -> str:
    return f"普通攻击有{_number(_level_value(row, 'DataA', level))}%概率眩晕{_number(_level_value(row, 'Dur', level))}秒"


def _format_turtle(row: dict[str, str], level: int) -> str:
    return f"冰霜减速持续{_number(_level_value(row, 'Dur', level))}秒"


def _format_cow(row: dict[str, str], level: int) -> str:
    return (
        f"增加{_percent(_level_value(row, 'DataA', level))}%攻击速度，"
        f"持续{_number(_level_value(row, 'Dur', level))}秒，冷却{_number(_level_value(row, 'Cool', level))}秒"
    )


def _format_pig(row: dict[str, str], level: int) -> str:
    return f"周围友军增加{_percent(_level_value(row, 'DataA', level))}%攻击力，范围{_number(_level_value(row, 'Area', level))}"


def _format_wolf(row: dict[str, str], level: int) -> str:
    return (
        f"普通攻击有{_number(_level_value(row, 'DataA', level))}%概率造成"
        f"{_number(_level_value(row, 'DataB', level))}倍伤害"
    )


def _format_imp(row: dict[str, str], level: int) -> str:
    return (
        f"降低周围敌人{_percent(_level_value(row, 'DataA', level), absolute=True)}%移动速度，"
        f"范围{_number(_level_value(row, 'Area', level))}"
    )


def _format_penguin(row: dict[str, str], level: int) -> str:
    return (
        f"造成{_number(_level_value(row, 'DataA', level))}点伤害并眩晕"
        f"{_number(_level_value(row, 'Dur', level))}秒，冷却{_number(_level_value(row, 'Cool', level))}秒，"
        f"范围{_number(_level_value(row, 'Area', level))}"
    )


def _format_eagle(row: dict[str, str], level: int) -> str:
    return (
        f"降低目标{_number(_level_value(row, 'DataB', level))}点护甲，"
        f"持续{_number(_level_value(row, 'Dur', level))}秒"
    )


def _format_sheep(row: dict[str, str], level: int) -> str:
    return (
        f"造成{_number(_level_value(row, 'DataA', level))}点伤害；降低"
        f"{_percent(_level_value(row, 'DataC', level))}%移动速度和"
        f"{_percent(_level_value(row, 'DataD', level))}%攻击速度，持续"
        f"{_number(_level_value(row, 'Dur', level))}秒，冷却"
        f"{_number(_level_value(row, 'Cool', level))}秒"
    )


def _format_frog(row: dict[str, str], level: int) -> str:
    return (
        f"降低目标{_number(_level_value(row, 'DataB', level))}点护甲，"
        f"持续{_number(_level_value(row, 'Dur', level))}秒"
    )


FORMATTERS: dict[str, Callable[[dict[str, str], int], str]] = {
    "raccoon": _format_raccoon,
    "turtle": _format_turtle,
    "cow": _format_cow,
    "pig": _format_pig,
    "wolf": _format_wolf,
    "imp": _format_imp,
    "penguin": _format_penguin,
    "eagle": _format_eagle,
    "sheep": _format_sheep,
    "frog": _format_frog,
    "multishot": lambda row, level: f"对象数据：攻击范围{_number(_level_value(row, 'Area', level))}内的多个敌人",
    "rocket": lambda row, level: f"对象数据：每枚炮弹{_number(_level_value(row, 'DataA', level))}点伤害，间隔{_number(_level_value(row, 'Cool', level))}秒，范围{_number(_level_value(row, 'Area', level))}",
    "nova": lambda row, level: f"对象数据：范围伤害{_number(_level_value(row, 'DataA', level))}点，主目标伤害{_number(_level_value(row, 'DataB', level))}点，持续{_number(_level_value(row, 'Dur', level))}秒，冷却{_number(_level_value(row, 'Cool', level))}秒",
    "bloodlust": lambda row, level: f"对象数据：提高{_percent(_level_value(row, 'DataA', level))}%攻击速度，持续{_number(_level_value(row, 'Dur', level))}秒，冷却{_number(_level_value(row, 'Cool', level))}秒",
    "bash": lambda row, level: f"对象数据：{_number(_level_value(row, 'DataA', level))}%概率附加{_number(_level_value(row, 'DataC', level))}点伤害，晕眩{_number(_level_value(row, 'Dur', level))}秒",
}


RANDOM_BRANCH_SPECS = {
    "n085": (PET_SPEC_BY_ID["n085"], PetSpec("n085", "青蛙", "随机宠物", "A0RL", "爆冰术", 2, (3, 4, 5, 6), "nova")),
    "n086": (PET_SPEC_BY_ID["n086"], PetSpec("n086", "飞翔的绵羊", "随机宠物", "A0RN", "嗜血术", 2, (3, 4, 5, 6), "bloodlust")),
    "n08F": (PET_SPEC_BY_ID["n08F"], PetSpec("n08F", "小火箭", "随机宠物", "A0U6", "晕眩炮弹", 1, (1, 1, 1, 1), "bash")),
}


RANDOM_EFFECT_PARAMETERS = {
    "frog": ("DataB", "Dur"),
    "nova": ("DataA", "DataB", "Dur", "Cool"),
    "multishot": ("Area",),
    "bloodlust": ("DataA", "Dur", "Cool"),
    "rocket": ("DataA", "Cool", "Area"),
    "bash": ("DataA", "DataC", "Dur"),
}


def _missing_random_parameters(spec: PetSpec, row: dict[str, str]) -> list[str]:
    levels = sorted({spec.ordinary_level, *spec.candy_levels})
    missing = []
    for level in levels:
        for prefix in RANDOM_EFFECT_PARAMETERS[spec.formatter]:
            field = f"{prefix}{level}"
            try:
                valid = Decimal(row.get(field, "")).is_finite()
            except InvalidOperation:
                valid = False
            if not valid:
                missing.append(field)
    return missing


def _random_branches(unit_id, ability_rows, script_text):
    result = []
    candy_block = _script_pet_branch(script_text, unit_id)
    unit_hex = f"${int.from_bytes(unit_id.encode('ascii'), 'big'):08X}"
    talent_match = re.search(rf"if \w+\({re.escape(unit_hex)},GetTriggerPlayer\(\)\)==1 then\n", script_text)
    talent_block = ""
    if talent_match:
        tail = script_text[talent_match.end():]
        end = re.search(r"\nif \w+\(\$[0-9A-F]{8},GetTriggerPlayer\(\)\)==1 then", tail)
        talent_block = tail[:end.start()] if end else '\n'.join(tail.splitlines()[:20])
    for spec in RANDOM_BRANCH_SPECS[unit_id]:
        row = ability_rows.get(spec.ability_id, {})
        effect = build_ability_pet(spec, row, exact_levels=True)
        missing_parameters = _missing_random_parameters(spec, row)
        ability_hex = f"${int.from_bytes(spec.ability_id.encode('ascii'), 'big'):08X}"
        evidence = [
            {"sourceFile": "raw/war3map.j", "sourceLine": index, "text": line}
            for index, line in enumerate(script_text.splitlines(), 1)
            if ability_hex in line
        ]
        verified = bool(row and evidence and candy_block and talent_block)
        if spec.formatter in {"frog", "nova", "bloodlust", "rocket"}:
            verified = verified and f"IncUnitAbilityLevelSwapped({ability_hex}," in candy_block
        if spec.formatter in {"frog", "nova", "bloodlust"}:
            verified = verified and bool(re.search(rf"SetUnitAbilityLevelSwapped\({re.escape(ability_hex)},[^\n]+,2\)", talent_block))
        grant = "A0C8" if spec.formatter == "multishot" else "A0N0" if spec.formatter == "rocket" else None
        if grant:
            grant_hex = f"${int.from_bytes(grant.encode('ascii'), 'big'):08X}"
            verified = verified and f"UnitAddAbilityBJ({grant_hex}," in talent_block and bool(ability_rows.get(grant))
        note = "捕获时两种技能随机二选一；下列数值来自能力对象数据。"
        if spec.formatter in {"multishot", "bash"}:
            step_match = re.search(r"\w+\[[^]]+\]\s*\*\s*(\d+)", candy_block)
            verified = verified and bool(step_match)
            step = int(step_match.group(1)) if step_match else 0
            effect["candyLevels"] = [
                {"level": label, "effect": f"宠物累计增加{step * level * (level + 1) // 2}点攻击力；技能保持1级" if step_match else "未找到增攻数值，需人工核对"}
                for level, label in enumerate(CANDY_LABELS, 1)
            ]
            if spec.formatter == "multishot":
                bonus = ability_rows.get("A0C8", {}).get("DataA1", "未找到")
                effect["ordinaryTalentEffect"] += f"；普通天赋增加{_number(bonus)}点攻击力"
            else:
                note += "普通天赋脚本向触发单位递增另一技能（急速炮弹），无法据此确认晕眩炮弹升级；保留1级对象值，需人工核对。"
        elif spec.formatter == "rocket":
            bonus = ability_rows.get("A0N0", {}).get("DataA1", "")
            effect["ordinaryTalentEffect"] += f"；普通天赋提高{_percent(bonus)}%攻击速度"
        if spec.formatter in {"nova", "bloodlust", "rocket", "bash"}:
            note += "原始按钮说明与对象数值不一致，保留两类来源，不将旧说明当作实测效果。"
        # Include the entire candy branch and talent grant as evidence for progression.
        if candy_block:
            start = script_text.find(candy_block)
            first = script_text.count('\n', 0, start) + 1
            evidence += [{"sourceFile": "raw/war3map.j", "sourceLine": first + i, "text": line} for i, line in enumerate(candy_block.splitlines()) if line.strip()]
        if talent_block:
            first = script_text.count('\n', 0, script_text.find(talent_block)) + 1
            evidence += [{"sourceFile": "raw/war3map.j", "sourceLine": first + i, "text": line} for i, line in enumerate(talent_block.splitlines()) if line.strip()]
        tooltip_conflict = spec.formatter in {"nova", "bloodlust", "rocket", "bash"}
        review_reasons = []
        if missing_parameters:
            review_reasons.append("逐级显式参数尚不完整；未沿用低等级数值，默认或继承值仍待核实。")
            note += "部分等级参数未找到；默认或继承值尚未确认，不沿用低等级数值。"
        if not verified:
            review_reasons.append("未找到完整的能力或升级脚本证据。")
        if tooltip_conflict:
            review_reasons.append("原始按钮说明与对象数值不一致；配置值与说明分别保留，实际效果仍待核实。")
        if spec.formatter == "bash":
            review_reasons.append("普通天赋向触发单位递增另一技能（急速炮弹），未证明晕眩炮弹的等级变化。")
        effect.update({
            "abilityId": spec.ability_id,
            "conditionalEffect": note,
            "sourceEvidence": evidence,
            "objectData": row,
            "ordinaryAbilityLevel": spec.ordinary_level,
            "candyAbilityLevels": list(spec.candy_levels),
            "configurationStatus": "partial" if missing_parameters else "read",
            "missingParameters": missing_parameters,
            "tooltipConflict": tooltip_conflict,
            "reviewReasons": review_reasons,
            "needsManualReview": bool(review_reasons),
        })
        if not verified:
            effect["ordinaryTalentEffect"] = "未找到完整的能力或升级脚本证据，需人工核对"
            effect["candyLevels"] = [{"level": label, "effect": "未找到完整升级证据"} for label in CANDY_LABELS]
        result.append(effect)
    return result


def build_ability_pet(
    spec: PetSpec, row: dict[str, str], *, exact_levels: bool = False,
) -> dict[str, Any]:
    if spec.ordinary_level is None or spec.candy_levels is None:
        raise ValueError(f"{spec.name}缺少能力等级映射")
    format_effect = FORMATTERS[spec.formatter]

    def formatter(values, level):
        if not exact_levels:
            return format_effect(values, level)
        # The random branches use only the exact SLK/W3A level. Remapping the
        # selected level to 1 prevents the legacy formatter's lower-level scan.
        exact = {}
        for key, value in values.items():
            match = re.fullmatch(r"(.+?)(\d+)", key)
            if match and int(match.group(2)) == level:
                try:
                    valid = Decimal(value).is_finite()
                except InvalidOperation:
                    valid = False
                if valid:
                    exact[f"{match.group(1)}1"] = value
        return format_effect(exact, 1)
    conditional_effect = ""
    if spec.formatter == "imp" and _level_value(row, "DataA", 7):
        ordinary = _percent(_level_value(row, "DataA", 3), absolute=True)
        candy = [
            _percent(_level_value(row, "DataA", level), absolute=True)
            for level in (4, 5, 6, 7)
        ]
        conditional_effect = (
            f"场上有鬼时，普通天赋从{ordinary}%开始；"
            f"糖果四级依次为{'/'.join(value + '%' for value in candy)}。"
        )
    return {
        "skillName": spec.skill_name,
        "ordinaryTalentEffect": formatter(row, spec.ordinary_level),
        "candyLevels": [
            {"level": label, "effect": formatter(row, level)}
            for label, level in zip(CANDY_LABELS, spec.candy_levels)
        ],
        "conditionalEffect": conditional_effect,
    }


def _script_pet_branch(script_text: str, unit_id: str) -> str:
    unit_hex = int.from_bytes(unit_id.encode("ascii"), byteorder="big")
    marker = re.search(
        rf"if\s+\w+\(\${unit_hex:08X},GetOwningPlayer\(GetTriggerUnit\(\)\)\)\s*>=\s*1\s+then",
        script_text,
    )
    if not marker:
        return ""
    tail = script_text[marker.end():]
    end = re.search(r"\nelse\nif\s+\w+\(\$[0-9A-F]{8},GetOwningPlayer", tail)
    return tail[:end.start()] if end else tail[:3000]


def _horse_subsidy_interval(script_text: str, candy_counter: str) -> Decimal | None:
    payout_function = ""
    for match in re.finditer(
        r"function\s+(\w+)\s+takes\s+nothing\s+returns\s+nothing\n([\s\S]*?)\nendfunction",
        script_text,
    ):
        body = match.group(2)
        if not re.search(
            rf"AdjustPlayerStateBJ\(\s*{re.escape(candy_counter)}\s*,\s*LeaderboardGetIndexedPlayerBJ\(",
            body,
        ):
            continue
        player_count = re.search(r"set\s+(\w+)\s*=\s*CountPlayersInForceBJ\(", body)
        if not player_count:
            continue
        if not re.search(
            rf"AdjustPlayerStateBJ\([^,]*\*\s*{re.escape(player_count.group(1))}\s*,\s*"
            rf"LeaderboardGetIndexedPlayerBJ\(\s*{re.escape(player_count.group(1))}\s*,",
            body,
        ):
            continue
        payout_function = match.group(1)
        break

    if not payout_function:
        return None
    registration = re.search(
        rf"TriggerRegisterTimerEventPeriodic\(\w+,\s*([.\d]+)\s*\)\s*\n"
        rf"call\s+TriggerAddAction\(\w+,function\s+{re.escape(payout_function)}\)",
        script_text,
    )
    if not registration:
        return None
    try:
        return Decimal(registration.group(1))
    except InvalidOperation:
        return None


def build_script_pet(spec: PetSpec, script_text: str) -> dict[str, Any]:
    branch = _script_pet_branch(script_text, spec.unit_id)
    if spec.formatter == "fish":
        match = re.search(r"\w+\[[^]]+\]\s*\*\s*(\d+)", branch)
        if not match:
            return {
                "skillName": spec.skill_name,
                "ordinaryTalentEffect": "未找到",
                "candyLevels": [{"level": label, "effect": "未找到"} for label in CANDY_LABELS],
                "conditionalEffect": "该版本未找到小鱼人糖果增攻链路，需要人工核对。",
            }
        step = int(match.group(1))
        cumulative = tuple(step * level * (level + 1) // 2 for level in range(1, 5))
        totals = tuple(300 + value for value in cumulative)
        return {
            "skillName": spec.skill_name,
            "ordinaryTalentEffect": "宠物增加300点攻击力",
            "candyLevels": [
                {"level": label, "effect": f"宠物累计增加{value}点攻击力"}
                for label, value in zip(CANDY_LABELS, cumulative)
            ],
            "conditionalEffect": (
                "计入普通天赋后，总增攻依次为"
                + "/".join(str(value) for value in totals)
                + "点。"
            ),
        }
    if spec.formatter == "horse":
        match = re.search(r"set\s+(\w+)\s*=\s*\1\s*\+\s*(\d+)", branch)
        if not match:
            return {
                "skillName": spec.skill_name,
                "ordinaryTalentEffect": "未找到",
                "candyLevels": [{"level": label, "effect": "未找到"} for label in CANDY_LABELS],
                "conditionalEffect": "该版本未找到马的糖果补贴递增链路，需要人工核对。",
            }
        counter = match.group(1)
        step = int(match.group(2))
        interval = _horse_subsidy_interval(script_text, counter)
        if interval is None:
            return {
                "skillName": spec.skill_name,
                "ordinaryTalentEffect": "未找到",
                "candyLevels": [{"level": label, "effect": "未找到"} for label in CANDY_LABELS],
                "conditionalEffect": "找到糖果递增值，但未找到金币结算周期或补贴对象，需要人工核对。",
            }
        interval_text = _plain_number(interval)
        return {
            "skillName": spec.skill_name,
            "ordinaryTalentEffect": (
                f"开启金币补贴：每{interval_text}秒发放当前玩家数金币；重复获得不会翻倍"
            ),
            "candyLevels": [
                {
                    "level": label,
                    "effect": f"本匹小马累计使全场每次补贴+{value}金币",
                }
                for label, value in zip(CANDY_LABELS, (step, step * 2, step * 3, step * 4))
            ],
            "conditionalEffect": (
                "每次补贴 = 当前玩家数 + 全场小马糖果累计升级次数；"
                "金币发给杀敌数最后一名玩家。"
            ),
        }
    raise ValueError(f"未支持的脚本宠物：{spec.name}")


def _body_stats(
    spec: PetSpec,
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
) -> dict[str, Any]:
    balance = balance_rows.get(spec.unit_id, {})
    weapon = weapon_rows.get(spec.unit_id, {})
    forms = monster_builder.build_attack_forms(weapon)
    attack = forms[0] if forms else {}
    try:
        attack_enabled = bool(int(float(weapon.get("weapsOn", "0"))) & 1)
    except ValueError:
        attack_enabled = False
    if not attack_enabled:
        attack = {
            "damage": "不攻击",
            "attackType": "不攻击",
            "interval": "不攻击",
            "range": "不攻击",
            "targetText": "不攻击",
        }
    return {
        "attackEnabled": attack_enabled,
        "health": _number(balance.get("HP", "")),
        "armorType": monster_builder.analyzer.DEF_TYPE_ZH.get(
            balance.get("defType", ""), balance.get("defType", "") or "未找到"
        ),
        "armorValue": _number(balance.get("def", "0")),
        "moveSpeed": _number(balance.get("spd", "")),
        "attackDamage": str(attack.get("damage", "未找到")),
        "attackType": str(attack.get("attackType", "未找到")),
        "attackInterval": str(attack.get("interval", "未找到")),
        "attackRange": str(attack.get("range", "未找到")),
        "attackTargets": str(attack.get("targetText", "未找到")),
    }


def _common_rules(script_text: str) -> dict[str, Any]:
    death_marker = script_text.find("if GetRandomInt(1,30)==10 then")
    block = script_text[max(0, death_marker - 2500):death_marker + 4000] if death_marker >= 0 else ""
    checks = {
        "requiresOrdinaryTalent": bool(re.search(
            r"if\s+\w+\[GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]\s*>=\s*2\s+then",
            block,
        )),
        "maximumLevel": bool(re.search(
            r"if\s+\w+\[GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]\s*>=\s*4\s+then",
            block,
        )),
        "deathRoll": "GetRandomInt(1,30)==10" in block,
        "successRoll": bool(re.search(r"GetRandomInt\(1,1\+\(.+?\+1\)\*\(.+?\+1\)\)==2", block)),
        "pity": bool(re.search(r">=\w+\[GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]\*5\+0", block)),
        "jumpRoll": "GetRandomInt(1,100)<=15" in script_text,
    }
    complete = all(checks.values())
    unknown = "未找到，需人工核对"
    return {
        "ordinaryTalentRequired": checks["requiresOrdinaryTalent"],
        "maximumLevel": 4 if checks["maximumLevel"] else None,
        "targetDeathChanceText": (
            "每次使用有1/30概率使目标小精灵死亡，本次不升级"
            if checks["deathRoll"] else unknown
        ),
        "extraLevelChanceText": (
            "升级成功后，若未满级，另有15%概率再升1级"
            if checks["jumpRoll"] else unknown
        ),
        "stages": (
            [
                {"level": "未升级", "randomChance": "首次未触发死亡时必定成功", "pity": "首次保底"},
                {"level": "1级", "randomChance": "20%", "pity": "最多5次"},
                {"level": "2级", "randomChance": "10%", "pity": "最多10次"},
                {"level": "3级", "randomChance": "约5.88%", "pity": "最多15次"},
            ]
            if complete else
            [{"level": label, "randomChance": unknown, "pity": unknown} for label in ("未升级", "1级", "2级", "3级")]
        ),
        "scriptEvidenceComplete": complete,
        "heroEffectNote": "糖果只强化宠物本体技能，不提高宠物关联的英雄塔特效。",
        "associationActivationNote": (
            "商店宠物购买成功后会立即启用固定塔联动，不需要再开启宠物；"
            "普通天赋只在页面明确标出的少数联动中追加效果。"
        ),
        "randomCaptureAssociationNote": (
            "随机捕获成功时会从14种主塔强化中独立随机1种并立即生效，"
            "与抓到的宠物外形不固定绑定。"
        ),
    }


def build_pet_records(
    balance_rows: dict[str, dict[str, str]],
    weapon_rows: dict[str, dict[str, str]],
    ability_rows: dict[str, dict[str, str]],
    script_text: str,
    item_sections: dict[str, dict[str, str]],
    auxiliary_text: str,
    upgrade_rows: dict[str, dict[str, str]],
    *,
    random_ability_rows: dict[str, dict[str, str]] | None = None,
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for order, spec in enumerate(PET_SPECS, start=1):
        if spec.ability_id:
            ability_row = ability_rows.get(spec.ability_id, {})
            effect = build_ability_pet(spec, ability_row)
            ability_present = bool(ability_row)
        else:
            effect = build_script_pet(spec, script_text)
            ability_present = "未找到" not in effect["ordinaryTalentEffect"]
        body = _body_stats(spec, balance_rows, weapon_rows)
        branches = _random_branches(
            spec.unit_id,
            random_ability_rows if random_ability_rows is not None else ability_rows,
            script_text,
        ) if spec.unit_id in RANDOM_BRANCH_SPECS else []
        if branches:
            effect = {key: branches[0][key] for key in ("skillName", "ordinaryTalentEffect", "candyLevels", "conditionalEffect")}
        tower_associations = build_tower_associations(
            spec, item_sections, auxiliary_text, script_text, ability_rows, upgrade_rows,
        )
        expected_link_count = len(PET_TOWER_LINK_SPECS.get(spec.unit_id, ()))
        records.append({
            "order": order,
            "unitId": spec.unit_id,
            "name": spec.name,
            "sourceType": spec.source_type,
            "abilityId": spec.ability_id,
            "body": body,
            "effectStageLabel": (
                "购买后生效" if spec.unit_id == "n06G"
                else "基础技能" if spec.unit_id in {"n05P", "n03A"}
                else "普通天赋"
            ),
            **effect,
            "skillBranches": branches,
            "towerAssociations": tower_associations,
            "candyEnhancesLinkedHero": False,
            "needsManualReview": (
                not bool(balance_rows.get(spec.unit_id))
                or not bool(weapon_rows.get(spec.unit_id))
                or not ability_present
                or any(branch["needsManualReview"] for branch in branches)
                or sum(link["direction"] == "宠物强化塔" for link in tower_associations) < expected_link_count
                or any(bool(link.get("needsManualReview")) for link in tower_associations)
            ),
        })
    return records


def build_pet_repository(
    version_dir: Path,
    map_sha256: str,
    output_dir: Path | None = None,
) -> dict[str, Any]:
    version_dir = Path(version_dir)
    raw_dir = version_dir / "raw"
    output_dir = Path(output_dir) if output_dir else version_dir / "pet_database"
    required = (
        "war3map.j",
        "Units__UnitBalance.slk",
        "Units__UnitWeapons.slk",
        "Units__AbilityData.slk",
        "Units__UpgradeData.slk",
        "Units__ItemStrings.txt",
    )
    missing = [name for name in required if not (raw_dir / name).is_file()]
    if missing:
        raise FileNotFoundError(f"宠物解析缺少地图解包文件：{', '.join(missing)}")

    script_text = (raw_dir / "war3map.j").read_text(encoding="utf-8", errors="replace")
    item_sections = parse_string_sections(raw_dir / "Units__ItemStrings.txt")
    auxiliary_names = (
        "Units__CampaignAbilityStrings.txt",
        "Units__CampaignUnitStrings.txt",
    )
    auxiliary_text = "\n".join(
        (raw_dir / name).read_text(encoding="utf-8", errors="replace")
        for name in auxiliary_names
        if (raw_dir / name).is_file()
    )
    balance_rows = monster_builder.analyzer.parse_slk(raw_dir / "Units__UnitBalance.slk")
    weapon_rows = monster_builder.merge_unit_weapon_defaults(
        monster_builder.analyzer.parse_slk(raw_dir / "Units__UnitWeapons.slk")
    )
    source_ability_rows = monster_builder.analyzer.parse_slk(raw_dir / "Units__AbilityData.slk")
    ability_mods = monster_builder.parse_w3a_ability_mods(monster_builder.analyzer, raw_dir)
    ability_rows = monster_builder._merge_ability_rows(
        source_ability_rows,
        monster_builder.BASE_ABILITY_DEFAULTS,
        ability_mods,
    )
    random_ids = {spec.ability_id for specs in RANDOM_BRANCH_SPECS.values() for spec in specs}
    random_ability_rows = monster_builder._merge_ability_rows(
        {key: row for key, row in source_ability_rows.items() if key in random_ids},
        monster_builder.BASE_ABILITY_DEFAULTS,
        ability_mods,
        inherit_level_five=False,
    )
    upgrade_rows = monster_builder.analyzer.parse_slk(raw_dir / "Units__UpgradeData.slk")
    pets = build_pet_records(
        balance_rows,
        weapon_rows,
        ability_rows,
        script_text,
        item_sections,
        auxiliary_text,
        upgrade_rows,
        random_ability_rows={**ability_rows, **random_ability_rows},
    )
    for pet in pets:
        pet["sourceEvidence"] = [
            {"sourceFile": "raw/Units__UnitBalance.slk", "objectId": pet["unitId"]},
            {"sourceFile": "raw/Units__UnitWeapons.slk", "objectId": pet["unitId"]},
        ]
        for branch in pet["skillBranches"]:
            for ability_id in [branch["abilityId"], *( ["A0C8"] if branch["abilityId"] == "A0RM" else ["A0N0"] if branch["abilityId"] == "A0SA" else [])]:
                branch["sourceEvidence"].append({"sourceFile": "raw/Units__AbilityData.slk", "objectId": ability_id})
                if (raw_dir / "war3map.w3a").is_file():
                    branch["sourceEvidence"].append({"sourceFile": "raw/war3map.w3a", "objectId": ability_id})
                path = raw_dir / "Units__CampaignAbilityStrings.txt"
                if path.is_file():
                    active = False
                    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                        if line.startswith("["):
                            active = line == f"[{ability_id}]"
                        elif active and line.startswith(("Tip=", "Ubertip=")):
                            branch["sourceEvidence"].append({"sourceFile": "raw/Units__CampaignAbilityStrings.txt", "sourceLine": line_number, "objectId": ability_id, "text": line})
    common_rules = _common_rules(script_text)
    audit = {
        "petCount": len(pets),
        "merchantPetCount": sum(pet["sourceType"] == "宠物商店" for pet in pets),
        "randomPetCount": sum(pet["sourceType"] == "随机宠物" for pet in pets),
        "manualReviewCount": sum(bool(pet["needsManualReview"]) for pet in pets),
        "associationLinkCount": sum(len(pet["towerAssociations"]) for pet in pets),
        "excludedUnitIds": [],
        "excludedFrogAbilityIds": [],
        "randomSkillBranchCount": sum(len(pet["skillBranches"]) for pet in pets),
        "scriptEvidenceComplete": common_rules["scriptEvidenceComplete"],
    }
    repository = {
        "schemaVersion": SCHEMA_VERSION,
        "mapSha256": map_sha256,
        "generatedFrom": "fresh_map_unpack",
        "sourceFiles": list(required)
        + [name for name in auxiliary_names if (raw_dir / name).is_file()]
        + (["war3map.w3a"] if (raw_dir / "war3map.w3a").is_file() else []),
        "commonRules": common_rules,
        "pets": pets,
        "audit": audit,
    }
    write_json(output_dir / "pet_repository.json", repository)
    write_json(output_dir / "pet_audit.json", audit)
    return audit


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="从地图解包文件生成宠物数据仓库")
    parser.add_argument("version_dir", type=Path)
    parser.add_argument("--map-sha256", required=True)
    parser.add_argument("--output-dir", type=Path)
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    audit = build_pet_repository(args.version_dir, args.map_sha256, args.output_dir)
    print(json.dumps(audit, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
