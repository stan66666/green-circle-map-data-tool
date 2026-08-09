from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import analyze_w3x as analyzer  # noqa: E402
from tools.import_map_version import parse_w3a_ability_mods  # noqa: E402


DEFAULT_ARTIFACTS = (
    ROOT
    / "app_data"
    / "maps"
    / "fa24c4f3-aa5a-4225-bf0b-c194995732cf"
    / "artifacts"
)
DEFAULT_OUTPUT = ROOT / "docs" / "reports" / "support-towers-audit-2026-07-22"

EXPECTED_MAP_SHA256 = "1d860d71751dd45d0d84b38c09368c963a7e7cf3c3dfb0d18f4242f7ac73e1c1"

SUPPORT_TOWERS = {
    "萨满塔": "h00E",
    "缓速塔": "h00L",
    "兽人塔": "h00J",
    "驱逐塔": "h014",
    "巫医塔": "h042",
    "巫法塔": "h00V",
    "巫术塔": "h04S",
    "巫魔塔": "h03Y",
}

LINKED_TOWERS = {
    "冰霜塔": ("h032", "h034", "h030", "h003"),
    "重击塔": ("h03O", "h03N", "h03P", "h002"),
    "腐蚀塔": ("h037", "h03A", "h03B", "h000"),
    "暴击塔": ("h03J", "h03G", "h03E", "h03H"),
}

EVOLUTION_TOWERS = {
    "萨满塔 + 冰霜塔MAX": ("小熊猫塔（风）", "h039"),
    "缓速塔 + 重击塔MAX": ("巫师塔（暗黑）", "h05H"),
    "兽人塔 + 腐蚀塔MAX": ("小熊猫塔（火）", "h03D"),
    "驱逐塔 + 暴击塔MAX": ("巫师塔（光明）", "h05G"),
}

DEEP_TOWERS = ("n015", "n014", "n016", "n002")

NAME_EXPECTATIONS = {
    **{unit_id: name for name, unit_id in SUPPORT_TOWERS.items()},
    **{
        unit_id: f"{name}{'MAX' if index == 3 else str(index + 1) + '级'}"
        for name, chain in LINKED_TOWERS.items()
        for index, unit_id in enumerate(chain)
    },
    **{unit_id: name for name, unit_id in EVOLUTION_TOWERS.values()},
}

ABILITY_EXPECTATIONS: dict[str, dict[str, str]] = {
    "A053": {"Area1": "500.0", "Cool1": "1.0", "Rng1": "750.0"},
    "A009": {"DataA1": "25.0", "DataB1": "3.0"},
    "A074": {
        "DataA1": "0.4",
        "DataA2": "0.6",
        "Dur1": "10.0",
        "Dur2": "13.0",
        "Cool1": "4.0",
        "Cool2": "3.0",
        "Rng1": "400.0",
        "Rng2": "600.0",
    },
    "A07G": {"DataA2": "100.0", "DataC2": "2000.0", "levels": "2"},
    "A025": {"DataA1": "10.0", "DataC1": "1000.0", "Dur1": "1.0"},
    "A079": {
        "Area1": "100.0",
        "Area2": "150.0",
        "DataA1": "0.55",
        "DataA2": "0.85",
        "Dur1": "10.0",
        "Dur2": "12.0",
        "Cool1": "12.0",
        "Cool2": "12.0",
    },
    "A07E": {
        "Area1": "200.0",
        "Area2": "200.0",
        "DataC1": "0.5",
        "DataC2": "2.0",
        "Dur1": "5.0",
        "Dur2": "10.0",
        "Cool1": "2.0",
        "Cool2": "0.5",
        "Rng1": "500.0",
        "Rng2": "500.0",
    },
    "A0C1": {
        "Cool1": "12.0",
        "Cool2": "9.0",
        "Cool3": "4.5",
        "Dur1": "12.0",
        "Dur2": "9.0",
        "Dur3": "6.0",
        "UnitID1": "ohwd",
        "UnitID2": "o001",
        "UnitID3": "o001",
    },
    "A0C4": {"Area1": "200.0", "DataA1": "150.0", "Dur1": "0.5"},
    "A0C7": {"Area1": "300.0", "DataA1": "1000.0", "Dur1": "0.33"},
    "A01K": {
        "DataA1": "1.0",
        "DataA2": "0.5",
        "DataB1": "150.0",
        "DataB2": "250.0",
        "DataB3": "300.0",
        "DataC1": "200.0",
        "DataC2": "300.0",
        "DataC3": "300.0",
        "DataD1": "2.0",
        "DataD2": "3.0",
        "DataD3": "4.0",
    },
    "A0CH": {
        "Area1": "250.0",
        "Area3": "300.0",
        "Area4": "350.0",
        "DataA1": "0.04",
        "DataA3": "0.07",
        "DataA4": "0.1",
        "Cool1": "10.0",
        "Cool3": "10.0",
        "Cool4": "8.0",
    },
    "A0C3": {
        "Cool1": "4.0",
        "Cool2": "3.0",
        "Cool3": "2.0",
        "Dur1": "4.0",
        "Dur2": "3.0",
        "Dur3": "3.0",
        "UnitID1": "n00O",
        "UnitID2": "n02H",
        "UnitID3": "n02H",
    },
    "A0C2": {"Area1": "120.0", "DataB1": "60", "Dur1": "4.0"},
    "A08U": {"Area1": "120.0", "DataB1": "100", "Dur1": "10.0"},
    "A003": {"DataB1": "0.2", "DataC1": "0.2", "Dur1": "5.0"},
    "A005": {"DataB1": "0.26", "DataC1": "0.26", "Dur1": "6.0"},
    "A008": {"DataB1": "0.32", "DataC1": "0.32", "Dur1": "7.0"},
    "A046": {"DataB1": "0.65", "DataC1": "0.65", "Dur1": "10.0"},
    "A026": {"DataA1": "15.0", "DataC1": "2000.0", "Dur1": "1.0"},
    "A027": {"DataA1": "20.0", "DataC1": "3000.0", "Dur1": "1.0"},
    "A02B": {"DataA1": "25.0", "DataC1": "5000.0", "Dur1": "1.0"},
    "A020": {"DataB1": "10", "Dur1": "5.0"},
    "A01Y": {"DataB1": "20", "Dur1": "5.0"},
    "A01Z": {"DataB1": "50", "Dur1": "5.0"},
    "A023": {"DataB1": "100", "Dur1": "5.0"},
    "A02C": {"DataA1": "25.0", "DataB1": "5.0"},
    "A02D": {"DataA1": "25.0", "DataB1": "7.0"},
    "A05Q": {"DataA1": "25.0", "DataB1": "10.0"},
    "A0GM": {
        "DataA1": "1.2",
        "DataA4": "1.2",
        "Dur1": "2.5",
        "Dur4": "4.0",
        "Cool1": "6.0",
        "Cool4": "4.5",
    },
    "A0GR": {"Cool1": "2.0", "DataA1": "1"},
    "A0GU": {"Cool1": "2.0", "Dur1": "0.1", "Rng1": "200.0"},
    "A0GT": {"Cool1": "2.0", "Dur1": "0.1", "Rng1": "200.0"},
    "A0K7": {"Cool1": "2.0", "Dur1": "0.1", "Rng1": "200.0"},
    "A0K8": {"Cool1": "2.0", "Dur1": "0.1", "Rng1": "200.0"},
    "A0OX": {"DataB1": "180", "Dur1": "5.0"},
    "A0GN": {
        "DataA1": "1.0",
        "DataA4": "1.3",
        "Cool1": "9.0",
        "Cool4": "7.5",
        "levels": "8",
    },
    "A0KB": {
        "Area1": "200.0",
        "DataC1": "0.2",
        "Dur1": "15.0",
        "Cool1": "1.0",
    },
    "A0KA": {
        "Area1": "220.0",
        "DataA1": "100.0",
        "DataC1": "5000.0",
        "Dur1": "0.5",
    },
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="审计辅助塔、四座联动塔与深渊联动")
    parser.add_argument("--artifacts", type=Path, default=DEFAULT_ARTIFACTS)
    parser.add_argument("--output-prefix", type=Path, default=DEFAULT_OUTPUT)
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def parse_slk_source_lines(path: Path, id_field: str) -> dict[str, dict[str, int]]:
    headers: dict[int, str] = {}
    values: dict[int, dict[str, str]] = {}
    lines: dict[int, dict[str, int]] = {}
    last_x: int | None = None
    last_y: int | None = None
    for line_number, raw_line in enumerate(
        path.read_text(encoding="utf-8", errors="replace").splitlines(), start=1
    ):
        if not raw_line.startswith("C;"):
            continue
        x: int | None = None
        y: int | None = None
        value: str | None = None
        for part in raw_line.split(";")[1:]:
            if part.startswith("X"):
                x = int(part[1:])
                last_x = x
            elif part.startswith("Y"):
                y = int(part[1:])
            elif part.startswith("K"):
                value = analyzer.parse_slk_value(part[1:])
        if x is None:
            x = last_x
        if y is None:
            y = last_y
        else:
            last_y = y
        if x is None or y is None or value is None:
            continue
        if y == 1:
            headers[x] = value
            continue
        field = headers.get(x, str(x))
        values.setdefault(y, {})[field] = value
        lines.setdefault(y, {})[field] = line_number
    return {
        row[id_field]: lines[row_number]
        for row_number, row in values.items()
        if row.get(id_field)
    }


def parse_txt_source_lines(path: Path) -> dict[str, dict[str, int]]:
    result: dict[str, dict[str, int]] = {}
    current = ""
    for line_number, raw_line in enumerate(
        path.read_text(encoding="utf-8", errors="replace").splitlines(), start=1
    ):
        line = raw_line.strip()
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1]
            result.setdefault(current, {})["section"] = line_number
        elif current and "=" in line:
            result.setdefault(current, {})[line.split("=", 1)[0]] = line_number
    return result


def script_line(script_lines: list[str], fragment: str) -> int:
    matches = [index for index, line in enumerate(script_lines, start=1) if fragment in line]
    if not matches:
        raise AssertionError(f"脚本证据未找到: {fragment}")
    return matches[0]


def clean_name(value: str) -> str:
    return analyzer.strip_war3_color(value).strip()


def attack_type_label(value: str) -> str:
    return {
        "normal": "普通",
        "pierce": "穿刺",
        "siege": "攻城",
        "magic": "魔法",
        "chaos": "混乱",
        "hero": "英雄",
    }.get(value, "未找到" if not value else value)


def make_body_record(
    group: str,
    tower_name: str,
    level: str,
    unit_id: str,
    weapons: dict[str, dict[str, str]],
    balances: dict[str, dict[str, str]],
    strings: dict[str, dict[str, str]],
    weapon_lines: dict[str, dict[str, int]],
    balance_lines: dict[str, dict[str, int]],
    string_lines: dict[str, dict[str, int]],
) -> dict[str, Any]:
    weapon = weapons.get(unit_id, {})
    balance = balances.get(unit_id, {})
    actual_name = clean_name(strings.get(unit_id, {}).get("Name", ""))
    expected_name = NAME_EXPECTATIONS[unit_id]
    if actual_name != expected_name:
        raise AssertionError(f"{unit_id} 名称不一致: {actual_name!r} != {expected_name!r}")
    damage = analyzer.calc_damage_range_for_slot(weapon, 1)
    attack_enabled = weapon.get("weapsOn") == "1" and weapon.get("showUI1") == "1"
    if not attack_enabled:
        damage = "无普通攻击"
    return {
        "group": group,
        "tower_name": tower_name,
        "level": level,
        "tower_id": unit_id,
        "attack": damage,
        "attack_type": attack_type_label(weapon.get("atkType1", "")) if attack_enabled else "不适用",
        "attack_interval": analyzer.to_int_text(weapon.get("cool1", "")) if attack_enabled else "不适用",
        "attack_range": analyzer.to_int_text(weapon.get("rangeN1", "")) if attack_enabled else "不适用",
        "cost": analyzer.to_int_text(balance.get("goldcost", "")),
        "status": "PASS",
        "needs_manual_review": False,
        "sources": [
            {
                "source_file": "Units__CampaignUnitStrings.txt",
                "source_lines": {
                    field: string_lines.get(unit_id, {}).get(field)
                    for field in ("section", "Name", "Ubertip")
                    if string_lines.get(unit_id, {}).get(field)
                },
                "tower_id": unit_id,
                "evidence_type": "game_text",
            },
            {
                "source_file": "Units__UnitWeapons.slk",
                "source_lines": {
                    field: weapon_lines.get(unit_id, {}).get(field)
                    for field in (
                        "unitWeapID",
                        "weapsOn",
                        "showUI1",
                        "atkType1",
                        "cool1",
                        "dice1",
                        "sides1",
                        "dmgplus1",
                        "rangeN1",
                    )
                    if weapon_lines.get(unit_id, {}).get(field)
                },
                "tower_id": unit_id,
                "evidence_type": "object_data",
            },
            {
                "source_file": "Units__UnitBalance.slk",
                "source_lines": {
                    "goldcost": balance_lines.get(unit_id, {}).get("goldcost")
                },
                "tower_id": unit_id,
                "evidence_type": "object_data",
            },
        ],
    }


def ability_sources(
    ability_ids: list[str],
    ability_lines: dict[str, dict[str, int]],
    ability_data_lines: dict[str, dict[str, int]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
) -> list[dict[str, Any]]:
    sources: list[dict[str, Any]] = []
    for ability_id in ability_ids:
        sources.append(
            {
                "source_file": "Units__CampaignAbilityStrings.txt",
                "source_lines": ability_lines.get(ability_id, {}),
                "ability_id": ability_id,
                "evidence_type": "game_text",
            }
        )
        sources.append(
            {
                "source_file": "Units__AbilityData.slk",
                "source_lines": ability_data_lines.get(ability_id, {}),
                "ability_id": ability_id,
                "evidence_type": "object_data",
            }
        )
        if w3a_mods.get(ability_id):
            sources.append(
                {
                    "source_file": "war3map.w3a",
                    "source_line": None,
                    "ability_id": ability_id,
                    "evidence_type": "binary_object_data",
                    "fields": w3a_mods[ability_id],
                    "notes": "二进制对象文件没有文本行号",
                }
            )
    return sources


def unit_binding_source(
    unit_id: str,
    ability_id: str,
    unit_abilities: dict[str, dict[str, str]],
    unit_ability_lines: dict[str, dict[str, int]],
) -> dict[str, Any]:
    abilities = [part for part in unit_abilities.get(unit_id, {}).get("abilList", "").split(",") if part]
    if ability_id not in abilities:
        raise AssertionError(f"{unit_id} 未绑定 {ability_id}: {abilities}")
    return {
        "source_file": "Units__UnitAbilities.slk",
        "source_lines": {"abilList": unit_ability_lines.get(unit_id, {}).get("abilList")},
        "tower_id": unit_id,
        "ability_id": ability_id,
        "evidence_type": "binding",
    }


def build_skill_records(
    ability_lines: dict[str, dict[str, int]],
    ability_data_lines: dict[str, dict[str, int]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
    unit_abilities: dict[str, dict[str, str]],
    unit_ability_lines: dict[str, dict[str, int]],
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []

    def add(
        tower: str,
        skill: str,
        scope: str,
        actual_effect: str,
        ability_ids: list[str],
        bindings: list[tuple[str, str]],
        status: str = "PASS",
        manual: bool = False,
        notes: str = "",
        script_ranges: list[str] | None = None,
    ) -> None:
        sources = ability_sources(ability_ids, ability_lines, ability_data_lines, w3a_mods)
        sources.extend(
            unit_binding_source(unit_id, ability_id, unit_abilities, unit_ability_lines)
            for unit_id, ability_id in bindings
        )
        for source_range in script_ranges or []:
            sources.append(
                {
                    "source_file": "war3map.j",
                    "source_lines": source_range,
                    "evidence_type": "script_logic",
                }
            )
        records.append(
            {
                "tower_name": tower,
                "skill_name": skill,
                "scope": scope,
                "actual_effect": actual_effect,
                "ability_ids": ability_ids,
                "status": status,
                "needs_manual_review": manual,
                "notes": notes,
                "sources": sources,
            }
        )

    add(
        "萨满塔",
        "致命一击",
        "基础",
        "每次普通攻击有25%概率造成3倍伤害。",
        ["A009"],
        [("h00E", "A009")],
        "WARNING",
        True,
        "游戏说明写30%，对象实际值为25%。",
    )
    add(
        "萨满塔",
        "嗜血术",
        "基础 / MAX",
        "基础：友军攻击速度+40%，持续10秒，冷却4秒，施法距离400。MAX：+60%，持续13秒，冷却3秒，施法距离600。对象中两级还各有10%移动速度加成。",
        ["A074"],
        [("h00E", "A074")],
        script_ranges=["51021-51024"],
    )
    add(
        "缓速塔",
        "缓速",
        "基础 / MAX",
        "说明文本：基础减速30%持续2.2秒；MAX减速48%持续3.8秒，并在攻击时附加2000点魔法伤害。MAX的2000伤害和100%触发值能在对象中确认。",
        ["A07G"],
        [("h00L", "A07G")],
        "WARNING",
        True,
        "减速比例和持续时间只在中文说明中找到；脚本确认会生成缓速区域，但没有找到可直接对应30%/48%的自定义数值。",
        ["19442-19456", "51015-51018"],
    )
    add(
        "兽人塔",
        "重击",
        "基础",
        "每次普通攻击有10%概率附加1000点伤害并眩晕1秒。",
        ["A025"],
        [("h00J", "A025")],
    )
    add(
        "兽人塔",
        "咆哮",
        "基础 / MAX",
        "基础：100范围友军攻击力+55%，持续10秒，冷却12秒。MAX：对象实际范围150，攻击力+85%，持续12秒，冷却12秒。",
        ["A079"],
        [("h00J", "A079")],
        "WARNING",
        True,
        "MAX中文说明仍写范围100，对象实际值为150。",
        ["19426-19429", "51008-51011"],
    )
    add(
        "驱逐塔",
        "驱逐",
        "基础 / MAX",
        "基础：200范围敌人移动速度+50%，持续5秒，冷却2秒，说明称80%概率遣返。MAX：移动速度+200%，持续10秒，冷却0.5秒；每次攻击另对200范围造成300点混乱攻击类型伤害，说明称95%概率遣返。",
        ["A07E"],
        [("h014", "A07E")],
        "WARNING",
        True,
        "80%/95%遣返概率目前来自游戏中文说明；300点范围伤害由脚本确认。",
        ["19431-19436", "51028-51031"],
    )
    add(
        "巫医塔",
        "治疗守卫",
        "基础 / MAX / 巫妖MAX",
        "基础：守卫存在12秒，冷却12秒，施法距离600；守卫每0.5秒造成150点伤害，范围200。MAX：守卫存在9秒，冷却9秒；每0.33秒造成1000点伤害，范围300。巫妖MAX：同一MAX守卫存在6秒，冷却4.5秒，施法距离800。",
        ["A0C1", "A0C4", "A0C7"],
        [("h042", "A0C1"), ("ohwd", "A0C4"), ("o001", "A0C7")],
        "WARNING",
        True,
        "中文说明把守卫伤害写成每秒300/3000；对象实际保存为150/0.5秒和1000/0.33秒。伤害类型未在对象中找到，不能只按说明写成魔法。",
        ["19941-19942", "51035-51038", "23718-23749"],
    )
    add(
        "巫法塔",
        "静止陷阱",
        "基础 / MAX / 巫妖MAX",
        "基础：激活延迟1秒，作用范围200，眩晕2秒，冷却4.5秒。MAX：延迟0.5秒，作用范围300，眩晕3秒，冷却3.5秒。巫妖MAX：对象作用范围300、眩晕4秒、冷却3.5秒；激活延迟字段未保存。",
        ["A01K"],
        [("h00V", "A01K")],
        "WARNING",
        True,
        "巫妖MAX中文说明写范围350和0秒激活，对象范围为300且激活延迟字段缺失。",
        ["19946-19947", "51041-51044", "23684-23715"],
    )
    add(
        "巫术塔",
        "死亡凋零",
        "基础 / MAX / 巫妖MAX",
        "基础对象：250范围，每秒消耗4%生命，持续字段0.01秒，冷却10秒。MAX：300范围，每秒7%，持续1秒，冷却10秒。巫妖MAX：350范围，每秒10%，持续1秒，冷却8秒。",
        ["A0CH"],
        [("h04S", "A0CH")],
        "WARNING",
        True,
        "中文说明写基础800点初始伤害、5%和冷却12秒，MAX/巫妖MAX写10000点初始伤害；未找到巫术塔本体执行这些固定初始伤害的脚本，不能当作已确认实际伤害。",
        ["20550-20553", "51054-51057", "23785-23817"],
    )
    add(
        "巫魔塔",
        "恐惧之眼",
        "基础 / MAX / 巫妖MAX",
        "基础召唤眼存在4秒；眼的实际减甲为60、范围120、减甲持续4秒。MAX召唤眼存在3秒；眼的对象实际减甲为100、范围120、减甲持续10秒。巫妖MAX仍使用MAX眼，召唤冷却缩短到2秒。",
        ["A0C3", "A0C2", "A08U"],
        [("h03Y", "A0C3"), ("n00O", "A0C2"), ("n02H", "A08U")],
        "WARNING",
        True,
        "中文说明写MAX减甲持续3秒，但被召唤眼的实际减甲能力保存为10秒；需要游戏内人工确认实际持续。",
        ["19951-19952", "51047-51050", "23752-23782"],
    )

    add(
        "冰霜塔",
        "减速之冰",
        "1 / 2 / 3 / MAX",
        "四级实际同时降低移动速度和攻击速度：20%/26%/32%/65%；持续5/6/7/10秒。",
        ["A003", "A005", "A008", "A046"],
        [("h032", "A003"), ("h034", "A005"), ("h030", "A008"), ("h003", "A046")],
        "WARNING",
        True,
        "中文说明只写移动减速且四级都写5秒；对象中还降低攻击速度，持续时间为5/6/7/10秒。",
    )
    add(
        "重击塔",
        "重击",
        "1 / 2 / 3 / MAX",
        "四级实际概率10%/15%/20%/25%，附加伤害1000/2000/3000/5000，均眩晕1秒。",
        ["A025", "A026", "A027", "A02B"],
        [("h03O", "A025"), ("h03N", "A026"), ("h03P", "A027"), ("h002", "A02B")],
    )
    add(
        "腐蚀塔",
        "腐蚀攻击",
        "1 / 2 / 3 / MAX",
        "四级每次攻击降低目标护甲10/20/50/100点，均持续5秒。",
        ["A020", "A01Y", "A01Z", "A023"],
        [("h037", "A020"), ("h03A", "A01Y"), ("h03B", "A01Z"), ("h000", "A023")],
        "WARNING",
        True,
        "塔本体说明写3至80点，与四个当前能力对象的10/20/50/100不一致；一级能力还有额外强化等级，未混入普通四级链。",
    )
    add(
        "暴击塔",
        "致命一击",
        "1 / 2 / 3 / MAX",
        "四级实际均为25%概率，分别造成3/5/7/10倍伤害。",
        ["A009", "A02C", "A02D", "A05Q"],
        [("h03J", "A009"), ("h03G", "A02C"), ("h03E", "A02D"), ("h03H", "A05Q")],
        "WARNING",
        True,
        "四级中文说明均写30%，对象实际均为25%。",
    )
    add(
        "小熊猫塔（风）",
        "进化后技能组",
        "进化",
        "减速之冰同时降低目标65%移动速度和攻击速度，持续10秒；致命一击为25%概率5倍伤害；嗜血术四级均增加120%攻击速度，持续2.5/3/3.5/4秒，冷却6/5.5/5/4.5秒，施法距离150。嗜血术可消耗5木材逐级强化。",
        ["A046", "A02C", "A0GM", "A0GR"],
        [("h039", "A046"), ("h039", "A02C"), ("h039", "A0GM"), ("h039", "A0GR")],
        script_ranges=["25212-25240", "25253-25291"],
    )
    add(
        "小熊猫塔（火）",
        "进化后技能组",
        "进化",
        "攻击降低目标180点护甲，持续5秒；咆哮共八级，100范围友军攻击力依次增加100%/110%/120%/130%/140%/150%/160%/170%，持续6秒，冷却依次为9/8.5/8/7.5/7/6.5/6/5.5秒。",
        ["A0OX", "A0GN"],
        [("h03D", "A0OX"), ("h03D", "A0GN")],
        script_ranges=["25253-25291"],
    )
    add(
        "巫师塔（暗黑）",
        "进化后技能组",
        "进化",
        "每次攻击附加5000点伤害并眩晕0.5秒，作用范围220。中文说明另写降低40%移动速度持续3秒。",
        ["A0KA"],
        [("h05H", "A0KA")],
        "WARNING",
        True,
        "5000点伤害、100%触发、0.5秒眩晕和220范围能在对象中确认；40%减速和3秒持续只在中文说明中找到。",
        ["19442-19456", "25313-25357"],
    )
    add(
        "巫师塔（光明）",
        "进化后技能组",
        "进化",
        "高级驱逐使200范围敌人移动速度增加20%，持续15秒，冷却1秒；中文说明称95%概率遣返。",
        ["A0KB"],
        [("h05G", "A0KB")],
        "WARNING",
        True,
        "进化塔本体说明写“技能暴击伤害”，但单位没有绑定暴击能力，也未找到对应暴击脚本，不能写成已确认暴击。95%遣返概率目前也只在中文说明中找到。",
        ["19431-19436", "25313-25357"],
    )
    return records


def build_link_records(
    ability_lines: dict[str, dict[str, int]],
    ability_data_lines: dict[str, dict[str, int]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
) -> list[dict[str, Any]]:
    records = [
        {
            "link_name": "辅助塔MAX天赋",
            "inputs": ["任一辅助塔", "25木材"],
            "result": "对应技能进入MAX档",
            "actual_effect": "同一个天赋入口作用于8座辅助塔，每座只能激活一次。萨满、缓速、兽人、驱逐分别把嗜血、缓速、咆哮、驱逐升到第2级；巫医、巫法、巫魔分别把守卫、陷阱、恐惧之眼升到第2级；巫术直接把死亡凋零设为第3级。",
            "status": "PASS",
            "needs_manual_review": False,
            "sources": [
                {"source_file": "Units__CampaignAbilityStrings.txt", "ability_ids": ["A053"], "evidence_type": "game_text"},
                {"source_file": "war3map.j", "source_lines": "50941-51057", "evidence_type": "script_logic"},
            ],
        },
        {
            "link_name": "萨满塔 + 冰霜塔MAX",
            "inputs": ["萨满塔", "冰霜塔MAX", "8000金币"],
            "result": "小熊猫塔（风）",
            "actual_effect": "消耗冰霜塔MAX并把萨满塔替换为小熊猫塔（风）。新塔攻击900、魔法类型、间隔0.5秒、射程800；保留65%冰霜减速和25%五倍暴击，并获得四级嗜血术：友军攻速+120%，持续2.5至4秒，冷却6至4.5秒。",
            "status": "PASS",
            "needs_manual_review": False,
            "sources": [
                {"source_file": "war3map.j", "source_lines": "25253-25291", "evidence_type": "script_logic"},
                {"source_file": "Units__CampaignAbilityStrings.txt", "ability_ids": ["A0GU", "A0GM", "A0GR"], "evidence_type": "game_text"},
            ],
        },
        {
            "link_name": "缓速塔 + 重击塔MAX",
            "inputs": ["缓速塔", "重击塔MAX", "8000金币"],
            "result": "巫师塔（暗黑）",
            "actual_effect": "消耗重击塔MAX并把缓速塔替换为巫师塔（暗黑）。新塔攻击5200、混乱类型、间隔1.5秒、射程800、溅射范围220；每次攻击附加5000点伤害并眩晕0.5秒。中文说明另写40%范围减速持续3秒，但减速值未在自定义对象中找到。",
            "status": "WARNING",
            "needs_manual_review": True,
            "notes": "5000点伤害、100%触发、0.5秒眩晕和220范围能在对象中确认；40%减速和3秒持续只在中文说明中找到。",
            "sources": [
                {"source_file": "war3map.j", "source_lines": "25313-25357", "evidence_type": "script_logic"},
                {"source_file": "Units__CampaignAbilityStrings.txt", "ability_ids": ["A0K7", "A0KA"], "evidence_type": "game_text"},
            ],
        },
        {
            "link_name": "兽人塔 + 腐蚀塔MAX",
            "inputs": ["兽人塔", "腐蚀塔MAX", "8000金币"],
            "result": "小熊猫塔（火）",
            "actual_effect": "消耗腐蚀塔MAX并把兽人塔替换为小熊猫塔（火）。新塔攻击900、穿刺类型、间隔0.5秒、射程700；攻击降低180点护甲持续5秒，并获得八级咆哮：100范围友军攻击力+100%至+170%，持续6秒，冷却9至5.5秒。",
            "status": "PASS",
            "needs_manual_review": False,
            "sources": [
                {"source_file": "war3map.j", "source_lines": "25253-25291", "evidence_type": "script_logic"},
                {"source_file": "Units__CampaignAbilityStrings.txt", "ability_ids": ["A0GT", "A0OX", "A0GN"], "evidence_type": "game_text"},
                {"source_file": "war3map.w3a", "ability_id": "A0GN", "evidence_type": "binary_object_data"},
            ],
        },
        {
            "link_name": "驱逐塔 + 暴击塔MAX",
            "inputs": ["驱逐塔", "暴击塔MAX", "8000金币"],
            "result": "巫师塔（光明）",
            "actual_effect": "消耗暴击塔MAX并把驱逐塔替换为巫师塔（光明）。新塔攻击2500、普通类型、间隔0.5秒、射程800、溅射范围200；高级驱逐使200范围敌人移动速度+20%持续15秒，冷却1秒，中文说明称95%概率遣返。",
            "status": "WARNING",
            "needs_manual_review": True,
            "sources": [
                {"source_file": "war3map.j", "source_lines": "25313-25357", "evidence_type": "script_logic"},
                {"source_file": "Units__CampaignAbilityStrings.txt", "ability_ids": ["A0K8", "A0KB"], "evidence_type": "game_text"},
            ],
            "notes": "进化塔本体说明写“技能暴击伤害”，但新单位未绑定暴击能力，也未找到对应暴击脚本，不能写成已确认暴击。",
        },
        {
            "link_name": "冰霜/重击/腐蚀/暴击 + 深渊塔",
            "inputs": ["四座联动塔任意等级", "深渊塔"],
            "result": "深渊咆哮范围伤害",
            "actual_effect": "四座塔发起普通攻击时，只要玩家拥有深渊塔，脚本就对目标周围100范围造成“90 × 联动塔阶段值 × 深渊系数”伤害。联动塔1/2/3/MAX阶段值为1/2/3/4；深渊刚建成系数1，升级为2/3/MAX后系数4/6/8。腐蚀为穿刺、重击为混乱、冰霜为魔法、暴击为普通攻击类型。",
            "status": "WARNING",
            "needs_manual_review": True,
            "sources": [
                {"source_file": "war3map.j", "source_lines": "18692-18768", "evidence_type": "script_damage"},
                {"source_file": "war3map.j", "source_lines": "19398-19401", "evidence_type": "trigger_registration"},
                {"source_file": "war3map.j", "source_lines": "21573-21694", "evidence_type": "stage_assignment"},
                {"source_file": "war3map.j", "source_lines": "22028-22049", "evidence_type": "construction_assignment"},
            ],
            "notes": "塔本体旧说明写10%至18%概率、250至450范围；当前实际脚本没有这个随机门槛，范围固定100。暴击塔的Bingo条件组合还存在优先级风险，不能按说明直接写成30%秒杀，需游戏内核对。",
        },
        {
            "link_name": "四座联动塔MAX天赋 + 深渊塔",
            "inputs": ["任一联动塔MAX", "10木材", "深渊塔"],
            "result": "强化深渊联动",
            "actual_effect": "激活后联动塔阶段值改为5；腐蚀、冰霜、重击额外获得50%攻击速度，暴击额外获得15%攻击速度。深渊联动伤害有20%概率改为无视护甲。深渊MAX时单次联动伤害为3600。",
            "status": "PASS",
            "needs_manual_review": False,
            "sources": [
                {"source_file": "war3map.j", "source_lines": "51499-51533", "evidence_type": "talent_logic"},
                {"source_file": "war3map.j", "source_lines": "18692-18740", "evidence_type": "script_damage"},
            ],
        },
    ]
    for record in records:
        expanded_sources: list[dict[str, Any]] = []
        for source in record["sources"]:
            ability_ids = source.get("ability_ids")
            if ability_ids:
                expanded_sources.extend(
                    ability_sources(
                        list(ability_ids),
                        ability_lines,
                        ability_data_lines,
                        w3a_mods,
                    )
                )
            else:
                expanded_sources.append(source)
        record["sources"] = expanded_sources
    return records


def validate_sources(
    metadata: dict[str, Any],
    ability_data: dict[str, dict[str, str]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
    script_lines: list[str],
) -> None:
    if metadata.get("status") != "ready":
        raise AssertionError(f"地图解析状态不是 ready: {metadata.get('status')}")
    if metadata.get("mapSha256") != EXPECTED_MAP_SHA256:
        raise AssertionError(f"地图哈希不一致: {metadata.get('mapSha256')}")
    for ability_id, expected in ABILITY_EXPECTATIONS.items():
        actual = ability_data.get(ability_id)
        if actual is None:
            raise AssertionError(f"能力对象不存在: {ability_id}")
        for field, expected_value in expected.items():
            if actual.get(field) != expected_value:
                raise AssertionError(
                    f"{ability_id}.{field} 不一致: {actual.get(field)!r} != {expected_value!r}"
                )
    if w3a_mods.get("A020", {}).get("Iarp") != [
        {"level": "5", "value": "140"},
        {"level": "6", "value": "160"},
    ]:
        raise AssertionError("A020 的二进制强化等级数据不一致")
    if w3a_mods.get("A0GN", {}).get("Roa1", [])[-1:] != [{"level": "8", "value": "1.7"}]:
        raise AssertionError("A0GN 第8级咆哮数据不一致")

    required_script_fragments = [
        "90.*(I2R(GetUnitUserData(GetAttacker()))*DE",
        "SetUnitUserData(GetSpellTargetUnit(),5)",
        "PLAYER_STATE_RESOURCE_LUMBER)>=25",
        "SetUnitAbilityLevelSwapped($41304348,GetSpellTargetUnit(),3)",
        "GetSpellAbilityId()==$41304754 or GetSpellAbilityId()==$41304755",
        "GetSpellAbilityId()==$41304B37 or GetSpellAbilityId()==$41304B38",
        "IssuePointOrderLoc(GetAttacker(),\"deathanddecay\"",
    ]
    for fragment in required_script_fragments:
        script_line(script_lines, fragment)


def sources_text(sources: list[dict[str, Any]]) -> str:
    values: list[str] = []
    for source in sources:
        line_value = source.get("source_lines") or source.get("source_line")
        values.append(f"{source['source_file']}:{line_value if line_value else '无文本行号'}")
    return " | ".join(values)


def write_csv(path: Path, rows: list[dict[str, Any]], fields: list[str]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({field: row.get(field, "") for field in fields})


def write_outputs(
    output_prefix: Path,
    metadata: dict[str, Any],
    body_rows: list[dict[str, Any]],
    skill_rows: list[dict[str, Any]],
    link_rows: list[dict[str, Any]],
) -> None:
    output_prefix.parent.mkdir(parents=True, exist_ok=True)
    json_path = output_prefix.with_suffix(".json")
    md_path = output_prefix.with_suffix(".md")
    body_path = output_prefix.parent / f"{output_prefix.name}-body.csv"
    skill_path = output_prefix.parent / f"{output_prefix.name}-skills.csv"
    link_path = output_prefix.parent / f"{output_prefix.name}-links.csv"

    document = {
        "schema_version": 1,
        "audit_type": "support_towers_linked_towers_and_abyss_synergy",
        "classification": "辅助塔",
        "map": {
            key: metadata[key]
            for key in ("mapId", "mapSha256", "sourceFile", "parsedAt", "parserVersion")
        },
        "scope": {
            "support_towers": list(SUPPORT_TOWERS),
            "linked_towers": list(LINKED_TOWERS),
            "support_tower_count": len(SUPPORT_TOWERS),
            "linked_tower_count": len(LINKED_TOWERS),
            "body_record_count": len(body_rows),
            "skill_record_count": len(skill_rows),
            "link_record_count": len(link_rows),
        },
        "body_records": body_rows,
        "skill_records": skill_rows,
        "link_records": link_rows,
        "summary": {
            "pass": sum(row["status"] == "PASS" for row in body_rows + skill_rows + link_rows),
            "warning": sum(row["status"] == "WARNING" for row in body_rows + skill_rows + link_rows),
            "fail": sum(row["status"] == "FAIL" for row in body_rows + skill_rows + link_rows),
            "manual_review": sum(bool(row["needs_manual_review"]) for row in body_rows + skill_rows + link_rows),
        },
    }
    json_path.write_text(json.dumps(document, ensure_ascii=False, indent=2), encoding="utf-8")

    body_csv_rows = [
        {**row, "sources": sources_text(row["sources"])} for row in body_rows
    ]
    write_csv(
        body_path,
        body_csv_rows,
        [
            "group",
            "tower_name",
            "level",
            "tower_id",
            "attack",
            "attack_type",
            "attack_interval",
            "attack_range",
            "cost",
            "status",
            "needs_manual_review",
            "sources",
        ],
    )
    skill_csv_rows = [
        {
            **row,
            "ability_ids": ",".join(row["ability_ids"]),
            "sources": sources_text(row["sources"]),
        }
        for row in skill_rows
    ]
    write_csv(
        skill_path,
        skill_csv_rows,
        [
            "tower_name",
            "skill_name",
            "scope",
            "actual_effect",
            "ability_ids",
            "status",
            "needs_manual_review",
            "notes",
            "sources",
        ],
    )
    link_csv_rows = [
        {
            **row,
            "inputs": " + ".join(row["inputs"]),
            "sources": sources_text(row["sources"]),
        }
        for row in link_rows
    ]
    write_csv(
        link_path,
        link_csv_rows,
        [
            "link_name",
            "inputs",
            "result",
            "actual_effect",
            "status",
            "needs_manual_review",
            "notes",
            "sources",
        ],
    )

    lines = [
        "# 辅助塔、联动塔与深渊联动审计",
        "",
        f"地图：{metadata['sourceFile']}",
        "",
        "本报告只记录当前地图中能核对到的实际对象数据和脚本效果。中文说明与实际不一致的项目标为 WARNING；没有证据的数值没有补写。技术 ID、来源文件和行号保存在同名 JSON 与 CSV 中。",
        "",
        "## 一、辅助塔本体",
        "",
        "| 塔名 | 攻击 | 类型 | 间隔 | 射程 | 费用 |",
        "|---|---:|---|---:|---:|---:|",
    ]
    for row in body_rows:
        if row["group"] != "辅助塔":
            continue
        lines.append(
            f"| {row['tower_name']} | {row['attack']} | {row['attack_type']} | {row['attack_interval']}秒 | {row['attack_range']} | {row['cost']}金币 |"
        )

    lines.extend(
        [
            "",
            "## 二、辅助塔技能",
            "",
            "8座辅助塔共用同一个MAX天赋入口：每座消耗25木材且只能激活一次。萨满、缓速、兽人、驱逐、巫医、巫法、巫魔把对应技能升到第2级；巫术把死亡凋零直接设为第3级。",
            "",
        ]
    )
    for tower_name in SUPPORT_TOWERS:
        lines.append(f"### {tower_name}")
        for row in skill_rows:
            if row["tower_name"] != tower_name:
                continue
            marker = "（需核对）" if row["needs_manual_review"] else ""
            lines.append(f"- **{row['skill_name']} {row['scope']}**{marker}：{row['actual_effect']}")
            if row["notes"]:
                lines.append(f"- 说明：{row['notes']}")
        related = [row for row in link_rows if row["link_name"].startswith(tower_name + " +")]
        for row in related:
            marker = "（需核对）" if row["needs_manual_review"] else ""
            lines.append(f"- **联动进化{marker}**：{row['actual_effect']}")
        lines.append("")

    lines.extend(
        [
            "## 三、四座联动塔单独数据",
            "",
            "| 塔名 | 等级 | 攻击 | 类型 | 间隔 | 射程 | 费用 |",
            "|---|---|---:|---|---:|---:|---:|",
        ]
    )
    for row in body_rows:
        if row["group"] != "联动塔":
            continue
        lines.append(
            f"| {row['tower_name']} | {row['level']} | {row['attack']} | {row['attack_type']} | {row['attack_interval']}秒 | {row['attack_range']} | {row['cost']}金币 |"
        )
    lines.append("")
    for row in skill_rows:
        if row["tower_name"] not in LINKED_TOWERS:
            continue
        marker = "（需核对）" if row["needs_manual_review"] else ""
        lines.append(f"- **{row['tower_name']} - {row['skill_name']}**{marker}：{row['actual_effect']}")
        if row["notes"]:
            lines.append(f"- 说明：{row['notes']}")

    lines.extend(
        [
            "",
            "## 四、四组进化结果",
            "",
            "| 进化结果 | 攻击 | 类型 | 间隔 | 射程 |",
            "|---|---:|---|---:|---:|",
        ]
    )
    for row in body_rows:
        if row["group"] != "联动进化结果":
            continue
        lines.append(
            f"| {row['tower_name']} | {row['attack']} | {row['attack_type']} | {row['attack_interval']}秒 | {row['attack_range']} |"
        )

    lines.extend(["", "### 进化后技能", ""])
    for row in skill_rows:
        if row["tower_name"] not in {name for name, _ in EVOLUTION_TOWERS.values()}:
            continue
        marker = "（需核对）" if row["needs_manual_review"] else ""
        lines.append(f"- **{row['tower_name']}**{marker}：{row['actual_effect']}")
        if row["notes"]:
            lines.append(f"- 说明：{row['notes']}")

    lines.extend(["", "## 五、与深渊塔的实际联动", ""])
    for row in link_rows:
        if "深渊塔" not in row["link_name"]:
            continue
        marker = "（需核对）" if row["needs_manual_review"] else ""
        lines.append(f"- **{row['link_name']}**{marker}：{row['actual_effect']}")
        if row.get("notes"):
            lines.append(f"- 说明：{row['notes']}")

    lines.extend(
        [
            "",
            "### 深渊范围伤害表",
            "",
            "下表是未激活10木材MAX天赋时，每次联动触发的实际伤害。",
            "",
            "| 联动塔等级 | 深渊1级 | 深渊2级 | 深渊3级 | 深渊MAX |",
            "|---|---:|---:|---:|---:|",
            "| 1级 | 90 | 360 | 540 | 720 |",
            "| 2级 | 180 | 720 | 1080 | 1440 |",
            "| 3级 | 270 | 1080 | 1620 | 2160 |",
            "| MAX | 360 | 1440 | 2160 | 2880 |",
            "| MAX且激活10木材天赋 | 450 | 1800 | 2700 | 3600 |",
            "",
            "## 六、审计结论",
            "",
            f"- 辅助塔：{len(SUPPORT_TOWERS)}座，全部找到本体、技能绑定和实际对象数据。",
            f"- 单独联动塔：{len(LINKED_TOWERS)}座，共16个等级单位，全部找到升级链和本体数据。",
            "- 四组进化：全部找到消耗条件、替换结果和进化后单位数据。",
            "- 深渊联动：找到实际伤害公式、范围、伤害类型、阶段值和MAX天赋。",
            f"- PASS：{document['summary']['pass']}；WARNING：{document['summary']['warning']}；FAIL：{document['summary']['fail']}。",
            f"- 需要人工核对：{document['summary']['manual_review']}项，原因均是中文说明与对象或脚本不一致，不是数据缺失后硬猜。",
            "",
            "## 七、输出文件",
            "",
            f"- `{md_path.name}`：中文审计报告",
            f"- `{json_path.name}`：完整证据数据",
            f"- `{body_path.name}`：塔本体数据",
            f"- `{skill_path.name}`：技能数据",
            f"- `{link_path.name}`：联动关系数据",
            "",
            "本轮没有接入页面、没有修改数据库，也没有改动原始地图。",
        ]
    )
    md_path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    args = parse_args()
    artifacts = args.artifacts.resolve()
    raw = artifacts / "raw"
    metadata = load_json(artifacts / "manifest.json")

    strings_path = raw / "Units__CampaignUnitStrings.txt"
    ability_strings_path = raw / "Units__CampaignAbilityStrings.txt"
    weapons_path = raw / "Units__UnitWeapons.slk"
    balances_path = raw / "Units__UnitBalance.slk"
    unit_abilities_path = raw / "Units__UnitAbilities.slk"
    ability_data_path = raw / "Units__AbilityData.slk"
    script_path = raw / "war3map.j"

    strings = analyzer.parse_txt_sections(strings_path)
    weapons = analyzer.parse_slk(weapons_path)
    balances = analyzer.parse_slk(balances_path)
    unit_abilities = analyzer.parse_slk(unit_abilities_path)
    ability_data = analyzer.parse_slk(ability_data_path)
    w3a_mods = parse_w3a_ability_mods(analyzer, raw)
    script_lines = script_path.read_text(encoding="utf-8", errors="replace").splitlines()

    validate_sources(metadata, ability_data, w3a_mods, script_lines)

    string_lines = parse_txt_source_lines(strings_path)
    weapon_lines = parse_slk_source_lines(weapons_path, "unitWeapID")
    balance_lines = parse_slk_source_lines(balances_path, "unitBalanceID")
    unit_ability_lines = parse_slk_source_lines(unit_abilities_path, "unitAbilID")
    ability_lines = parse_txt_source_lines(ability_strings_path)
    ability_data_lines = parse_slk_source_lines(ability_data_path, "alias")

    body_rows: list[dict[str, Any]] = []
    for name, unit_id in SUPPORT_TOWERS.items():
        body_rows.append(
            make_body_record(
                "辅助塔",
                name,
                "单级",
                unit_id,
                weapons,
                balances,
                strings,
                weapon_lines,
                balance_lines,
                string_lines,
            )
        )
    for name, chain in LINKED_TOWERS.items():
        for index, unit_id in enumerate(chain):
            body_rows.append(
                make_body_record(
                    "联动塔",
                    name,
                    "MAX" if index == 3 else str(index + 1),
                    unit_id,
                    weapons,
                    balances,
                    strings,
                    weapon_lines,
                    balance_lines,
                    string_lines,
                )
            )
    for _, (name, unit_id) in EVOLUTION_TOWERS.items():
        body_rows.append(
            make_body_record(
                "联动进化结果",
                name,
                "进化",
                unit_id,
                weapons,
                balances,
                strings,
                weapon_lines,
                balance_lines,
                string_lines,
            )
        )

    skill_rows = build_skill_records(
        ability_lines,
        ability_data_lines,
        w3a_mods,
        unit_abilities,
        unit_ability_lines,
    )
    link_rows = build_link_records(ability_lines, ability_data_lines, w3a_mods)

    if len(body_rows) != 28:
        raise AssertionError(f"本体记录数错误: {len(body_rows)}")
    if len(skill_rows) != 18:
        raise AssertionError(f"技能记录数错误: {len(skill_rows)}")
    if len(link_rows) != 7:
        raise AssertionError(f"联动记录数错误: {len(link_rows)}")

    write_outputs(args.output_prefix.resolve(), metadata, body_rows, skill_rows, link_rows)
    print(
        json.dumps(
            {
                "support_towers": len(SUPPORT_TOWERS),
                "linked_towers": len(LINKED_TOWERS),
                "body_records": len(body_rows),
                "skill_records": len(skill_rows),
                "link_records": len(link_rows),
                "output_prefix": str(args.output_prefix.resolve()),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
