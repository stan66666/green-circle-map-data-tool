from __future__ import annotations

import argparse
import csv
import json
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import analyze_w3x as analyzer  # noqa: E402
from tools.import_map_version import parse_w3a_ability_mods  # noqa: E402


@dataclass(frozen=True)
class TowerSpec:
    name: str
    chain: tuple[str, ...]
    skill_levelled: bool = False

    @property
    def base_id(self) -> str:
        return self.chain[0]

    @property
    def max_id(self) -> str:
        return self.chain[-1]


TOWERS = (
    TowerSpec("减速光环", ("h01W", "h01B", "h02A", "h02C", "h02D", "h01U")),
    TowerSpec("攻击光环", ("h00I", "h02E", "h012", "h02B", "h029", "h00P")),
    TowerSpec("减防光环", ("h00G", "h026", "h027", "h01A", "h028", "h01X")),
    TowerSpec("加速光环", ("h01V", "h00O", "h011", "h00Q", "h02F", "h010")),
    TowerSpec("神力塔", ("n00L",), True),
    TowerSpec("火速塔", ("n01B",), True),
    TowerSpec("冰封塔", ("n02A",), True),
    TowerSpec("恐惧塔", ("n029",), True),
)


BODY_EXPECTED: dict[str, dict[str, str | None]] = {
    unit_id: {
        "attack": "8-10",
        "attack_type": "普通",
        "attack_interval": "1",
        "range": "700",
    }
    for unit_id in (
        "h01W",
        "h01U",
        "h00I",
        "h00P",
        "h00G",
        "h01X",
        "h01V",
        "h010",
    )
}
BODY_EXPECTED.update(
    {
        unit_id: {
            "attack": "未完整找到",
            "attack_type": "穿刺",
            "attack_interval": "0.8",
            "range": "800",
        }
        for unit_id in ("n00L", "n01B", "n02A", "n029")
    }
)


ABILITY_EXPECTED: dict[str, dict[str, str]] = {
    "A00R": {"Area1": "600.0", "DataA1": "-0.1", "DataB2": "0.1", "DataB3": "0.15"},
    "A00V": {"Area1": "900.0", "DataA1": "-0.6", "DataA2": "-0.7", "DataA3": "-0.8", "DataB2": "0.1", "DataB3": "0.15"},
    "AEar": {"Area1": "1500.0", "DataA1": "0.2", "DataC1": "1"},
    "A007": {"Area1": "1500.0", "DataA1": "1.3", "DataA2": "1.42", "DataA3": "1.54"},
    "A00S": {"Area1": "800.0", "DataA1": "-10.0", "DataA2": "-17.0", "DataA3": "-24.0"},
    "A00W": {"Area1": "1200.0", "DataA1": "-85.0", "DataA2": "-105.0", "DataA3": "-125.0"},
    "A01C": {"Area1": "1500.0", "DataA1": "0.1", "DataB1": "0.1"},
    "A01F": {"Area1": "1500.0", "DataA1": "0.7", "DataA2": "0.8", "DataA3": "0.9", "DataB1": "0.7"},
    "A01I": {"levels": "12", "DataA1": "2.6", "Cool1": "5.0", "Dur1": "1.8", "Rng1": "150.0"},
    "A07Z": {"levels": "13", "Area2": "200.0", "DataD2": "1.7", "Cool2": "12.0", "Dur2": "2.0"},
    "A0K6": {"levels": "13", "Area1": "600.0", "Cool1": "3.0", "Dur1": "2.0"},
    "A091": {"levels": "13", "Area2": "600.0", "DataB2": "80", "Cool2": "12.0", "Dur2": "3.0"},
}


SKILLS: dict[str, dict[str, Any]] = {
    "减速光环": {
        "skill_name": "减速光环",
        "ability_ids": ["A00R", "A00V"],
        "level_one": "降低600范围敌人10%移动速度。",
        "maximum": "降低900范围敌人60%移动速度。",
        "talents": "满级获得基础天赋后为70%，至尊天赋后为80%。",
        "damage": "无直接伤害",
        "damage_type": "不适用",
        "cooldown": "被动光环，无冷却",
        "range": "1级600；满级900",
        "probability": "持续生效",
        "trigger": "敌人进入光环范围",
        "status": "WARNING",
        "manual": True,
        "notes": "天赋档对象数据还会给敌人增加10%或15%攻击速度，中文说明没有写出；需要游戏内确认该副作用是否确实生效。",
        "bindings": [("h01W", "A00R"), ("h01U", "A00V")],
        "script_lines": ["51601-51713"],
    },
    "攻击光环": {
        "skill_name": "攻击光环",
        "ability_ids": ["AEar", "A007"],
        "level_one": "增加1500范围内友方建筑20%攻击力。",
        "maximum": "增加1500范围内友方建筑130%攻击力。",
        "talents": "满级获得基础天赋后为142%，至尊天赋后为154%。",
        "damage": "不直接造成伤害",
        "damage_type": "随被增强塔",
        "cooldown": "被动光环，无冷却",
        "range": "1500",
        "probability": "持续生效",
        "trigger": "友方建筑进入光环范围",
        "status": "PASS",
        "manual": False,
        "notes": "1级没有天赋切换；两种天赋只由脚本施加到满级塔。",
        "bindings": [("h00I", "AEar"), ("h00P", "A007")],
        "script_lines": ["51601-51713"],
    },
    "减防光环": {
        "skill_name": "减防光环",
        "ability_ids": ["A00S", "A00W"],
        "level_one": "降低800范围敌人10点护甲。",
        "maximum": "降低1200范围敌人85点护甲。",
        "talents": "满级获得基础天赋后降低105点，至尊天赋后降低125点。",
        "damage": "无直接伤害",
        "damage_type": "不适用",
        "cooldown": "被动光环，无冷却",
        "range": "1级800；满级1200",
        "probability": "持续生效",
        "trigger": "敌人进入光环范围",
        "status": "PASS",
        "manual": False,
        "notes": "对象数据与中文说明一致；两种天赋只由脚本施加到满级塔。",
        "bindings": [("h00G", "A00S"), ("h01X", "A00W")],
        "script_lines": ["51601-51713"],
    },
    "加速光环": {
        "skill_name": "速度光环",
        "ability_ids": ["A01C", "A01F"],
        "level_one": "增加1500范围内友方建筑10%攻击速度。",
        "maximum": "增加1500范围内友方建筑70%攻击速度。",
        "talents": "满级获得基础天赋后为80%，至尊天赋后为90%。",
        "damage": "不直接造成伤害",
        "damage_type": "随被增强塔",
        "cooldown": "被动光环，无冷却",
        "range": "1500",
        "probability": "持续生效",
        "trigger": "友方建筑进入光环范围",
        "status": "WARNING",
        "manual": True,
        "notes": "对象数据同时填写了等额移动速度加成；对建筑没有移动效果，但可移动友军是否会受益需要游戏内确认。",
        "bindings": [("h01V", "A01C"), ("h010", "A01F")],
        "script_lines": ["51601-51713"],
    },
    "神力塔": {
        "skill_name": "神力",
        "ability_ids": ["A01I"],
        "level_one": "目标友军增加260%攻击力，持续1.8秒，冷却5秒。",
        "maximum": "常规满级增加480%攻击力，持续2秒，冷却3秒。",
        "talents": "技能对象预留到12级；11、12级的攻击增幅和冷却仍为480%与3秒，持续时间没有独立高等级字段。",
        "damage": "不直接造成伤害",
        "damage_type": "随被增强单位",
        "cooldown": "1级5秒；常规满级3秒",
        "range": "施法距离150",
        "probability": "选定目标后生效",
        "trigger": "主动选择目标；技能支持右键开启自动施放",
        "status": "WARNING",
        "manual": True,
        "notes": "塔说明仍写300%与3.5秒，技能对象和技能详细说明实际为常规满级480%与3秒；额外11、12级持续时间需人工核对。",
        "bindings": [("n00L", "A01I")],
        "script_lines": ["51243-51282", "51637-51738"],
        "w3a": True,
    },
    "火速塔": {
        "skill_name": "火速",
        "ability_ids": ["A07Z"],
        "level_one": "增加200范围友军170%攻击速度，持续2秒，冷却12秒。",
        "maximum": "常规满级增加300范围友军280%攻击速度，持续3秒，冷却10秒。",
        "talents": "对象等级12、13沿用常规满级的280%、3秒与10秒。",
        "damage": "无直接伤害",
        "damage_type": "不适用",
        "cooldown": "1级12秒；常规满级10秒",
        "range": "1级200；常规满级300",
        "probability": "冷却就绪时自动施放",
        "trigger": "地图每秒尝试一次自动施放，由技能冷却限制实际频率",
        "status": "PASS",
        "manual": False,
        "notes": "对象第1级是隐藏初始化档；第一次施法完成后转入玩家看到的1级，因此玩家1级对应对象第2级。",
        "bindings": [("n01B", "A07Z")],
        "script_lines": ["22634-22681", "22730-22740", "51243-51282", "51637-51738"],
        "w3a": True,
    },
    "冰封塔": {
        "skill_name": "冰封",
        "ability_ids": ["A0K6"],
        "level_one": "每3秒冰封600范围敌人2秒；冰封目标成为普通攻击目标时，在目标周围250范围造成500点无视护甲伤害。",
        "maximum": "每3秒冰封600范围敌人4秒；触发伤害提高到6500点，伤害范围仍为250。",
        "talents": "额外技能等级直接提高冰封持续时间和触发伤害，满级为对象第13级。",
        "damage": "1级500；满级6500",
        "damage_type": "无视护甲",
        "cooldown": "冰封3秒；额外伤害每名攻击方玩家共享0.2秒触发间隔",
        "range": "冰封600；额外伤害250",
        "probability": "满足冰封状态和0.2秒间隔时必定触发",
        "trigger": "地图每秒尝试施放冰封；冰封目标成为普通攻击目标时触发额外伤害",
        "status": "WARNING",
        "manual": True,
        "notes": "塔说明写每2秒、500范围，实际对象为3秒和600范围；技能文字没有写出脚本中的250伤害范围和按玩家共享触发间隔。附带的物品能力不作为塔技能。",
        "bindings": [("n02A", "A0K6")],
        "script_lines": ["22634-22681", "24791-24838", "51243-51282", "51637-51738"],
        "w3a": True,
    },
    "恐惧塔": {
        "skill_name": "恐怖",
        "ability_ids": ["A091"],
        "level_one": "降低600范围敌人80点护甲，持续3秒，冷却12秒。",
        "maximum": "常规满级降低200点护甲，普通单位持续8秒，英雄类单位持续7秒，冷却7秒。",
        "talents": "对象等级12、13沿用常规满级的200点减甲与7秒冷却。",
        "damage": "无直接伤害",
        "damage_type": "不适用",
        "cooldown": "1级12秒；常规满级7秒",
        "range": "600",
        "probability": "冷却就绪时自动施放",
        "trigger": "地图每秒尝试一次自动施放，由技能冷却限制实际频率",
        "status": "WARNING",
        "manual": True,
        "notes": "塔说明写每14秒，实际1级冷却为12秒；满级中文说明只写持续8秒，对象数据对英雄类目标为7秒。第1对象等级同样是隐藏初始化档。",
        "bindings": [("n029", "A091")],
        "script_lines": ["22634-22681", "22730-22755", "51243-51282", "51637-51738"],
        "w3a": True,
    },
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="审计8座光环塔的本体与技能实际效果")
    parser.add_argument("--artifacts", required=True, type=Path)
    parser.add_argument("--output-prefix", required=True, type=Path)
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def clean_name(value: str) -> str:
    return analyzer.strip_war3_color(value).strip()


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


def body_record(
    spec: TowerSpec,
    level: str,
    unit_id: str,
    weapons: dict[str, dict[str, str]],
    weapon_lines: dict[str, dict[str, int]],
    strings: dict[str, dict[str, str]],
    string_lines: dict[str, dict[str, int]],
    metadata: dict[str, Any],
) -> dict[str, Any]:
    weapon = weapons[unit_id]
    damage = analyzer.calc_damage_range_for_slot(weapon, 1)
    attack = damage or "未完整找到"
    left: int | None = None
    right: int | None = None
    if damage:
        pieces = damage.split("-", 1)
        left = int(pieces[0])
        right = int(pieces[-1])
    attack_type = analyzer.attack_type_text(weapon, 1) or "未找到"
    interval = analyzer.to_int_text(weapon.get("cool1", "")) or "未找到"
    attack_range = analyzer.to_int_text(weapon.get("rangeN1", "")) or "未找到"
    expected = BODY_EXPECTED[unit_id]
    actual = {
        "attack": attack,
        "attack_type": attack_type,
        "attack_interval": interval,
        "range": attack_range,
    }
    if actual != expected:
        raise AssertionError(f"{unit_id} 本体数据变化: {actual} != {expected}")
    unresolved = not damage
    lines = weapon_lines.get(unit_id, {})
    return {
        "classification": "光环塔",
        "tower_name": spec.name,
        "level": level,
        "unit_id": unit_id,
        "unit_name": clean_name(strings.get(unit_id, {}).get("Name", "")),
        "attack_min": left,
        "attack_max": right,
        "attack": attack,
        "attack_type": attack_type,
        "attack_interval": interval,
        "range": attack_range,
        "audit_status": "WARNING" if unresolved else "PASS",
        "needs_manual_review": unresolved,
        "notes": (
            "自定义单位数据保存了基础加值15、1个伤害骰、穿刺类型、0.8秒间隔和800范围，但没有显式保存骰面数，无法还原完整攻击上下限。"
            if unresolved
            else "按地图单位武器数据直接计算。"
        ),
        "raw_weapon_fields": {
            field: weapon.get(field)
            for field in ("dmgplus1", "dice1", "sides1", "atkType1", "cool1", "rangeN1", "showUI1", "weapsOn")
        },
        "map_id": metadata["mapId"],
        "map_sha256": metadata["mapSha256"],
        "sources": [
            {
                "source_file": "Units__UnitWeapons.slk",
                "source_lines": {
                    field: lines.get(field)
                    for field in ("dmgplus1", "dice1", "sides1", "atkType1", "cool1", "rangeN1", "showUI1", "weapsOn")
                    if lines.get(field)
                },
                "evidence_type": "object_data",
            },
            {
                "source_file": "Units__CampaignUnitStrings.txt",
                "source_lines": {
                    field: string_lines.get(unit_id, {}).get(field)
                    for field in ("Name", "Ubertip", "Upgrade")
                    if string_lines.get(unit_id, {}).get(field)
                },
                "evidence_type": "game_text",
            },
        ],
    }


def verify_ability_values(
    ability_data: dict[str, dict[str, str]],
    w3a: dict[str, dict[str, list[dict[str, str]]]],
) -> None:
    for ability_id, expected in ABILITY_EXPECTED.items():
        actual = ability_data.get(ability_id)
        if actual is None:
            raise AssertionError(f"缺少技能对象 {ability_id}")
        for field, expected_value in expected.items():
            if actual.get(field) != expected_value:
                raise AssertionError(
                    f"{ability_id}.{field} 变化: {actual.get(field)!r} != {expected_value!r}"
                )

    def w3a_value(ability_id: str, field: str, level: str) -> str | None:
        for item in w3a.get(ability_id, {}).get(field, []):
            if item.get("level") == level:
                return item.get("value")
        return None

    expected_w3a = {
        ("A01I", "Inf1", "10"): "4.8",
        ("A01I", "acdn", "10"): "3",
        ("A07Z", "Nsi4", "11"): "2.8",
        ("A07Z", "adur", "11"): "3",
        ("A07Z", "acdn", "11"): "10",
        ("A091", "Roa2", "11"): "200",
        ("A091", "adur", "11"): "8",
        ("A091", "ahdu", "11"): "7",
        ("A091", "acdn", "11"): "7",
        ("A0K6", "adur", "13"): "4",
    }
    for key, expected_value in expected_w3a.items():
        actual = w3a_value(*key)
        if actual != expected_value:
            raise AssertionError(f"war3map.w3a {key} 变化: {actual!r} != {expected_value!r}")


def build_skill_records(
    unit_abilities: dict[str, dict[str, str]],
    unit_ability_lines: dict[str, dict[str, int]],
    ability_strings: dict[str, dict[str, str]],
    ability_lines: dict[str, dict[str, int]],
    ability_data: dict[str, dict[str, str]],
    ability_data_lines: dict[str, dict[str, int]],
    w3a: dict[str, dict[str, list[dict[str, str]]]],
    script_line_count: int,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for spec in TOWERS:
        item = SKILLS[spec.name]
        sources: list[dict[str, Any]] = []
        for ability_id in item["ability_ids"]:
            if ability_id not in ability_strings:
                raise AssertionError(f"{spec.name} 缺少技能中文文字 {ability_id}")
            text_lines = ability_lines.get(ability_id, {})
            data_lines = ability_data_lines.get(ability_id, {})
            sources.extend(
                [
                    {
                        "source_file": "Units__CampaignAbilityStrings.txt",
                        "source_lines": {
                            field: text_lines.get(field)
                            for field in ("section", "Name", "Tip", "Ubertip", "Untip", "Unubertip")
                            if text_lines.get(field)
                        },
                        "ability_id": ability_id,
                        "evidence_type": "game_text",
                    },
                    {
                        "source_file": "Units__AbilityData.slk",
                        "source_lines": {
                            field: line
                            for field, line in data_lines.items()
                            if field in ABILITY_EXPECTED[ability_id] or field in {"alias", "code", "levels"}
                        },
                        "ability_id": ability_id,
                        "evidence_type": "object_data",
                    },
                ]
            )
            if w3a.get(ability_id):
                sources.append(
                    {
                        "source_file": "war3map.w3a",
                        "source_line": None,
                        "ability_id": ability_id,
                        "evidence_type": "binary_object_data",
                        "notes": "二进制对象文件没有文本行号",
                        "fields": w3a[ability_id],
                    }
                )
        for unit_id, ability_id in item["bindings"]:
            bindings = unit_abilities.get(unit_id, {}).get("abilList", "").split(",")
            if ability_id not in bindings:
                raise AssertionError(f"{spec.name} {unit_id} 没有绑定 {ability_id}")
            sources.append(
                {
                    "source_file": "Units__UnitAbilities.slk",
                    "source_lines": {"abilList": unit_ability_lines.get(unit_id, {}).get("abilList")},
                    "tower_id": unit_id,
                    "ability_id": ability_id,
                    "evidence_type": "binding",
                }
            )
        for line_range in item["script_lines"]:
            start_text, end_text = line_range.split("-", 1)
            start, end = int(start_text), int(end_text)
            if start < 1 or end < start or end > script_line_count:
                raise AssertionError(f"脚本行号越界 {line_range}")
            sources.append(
                {
                    "source_file": "war3map.j",
                    "source_line_start": start,
                    "source_line_end": end,
                    "evidence_type": "script_calculation",
                }
            )
        rows.append(
            {
                "classification": "光环塔",
                "tower_name": spec.name,
                "skill_name": item["skill_name"],
                "ability_ids": item["ability_ids"],
                "level_one": item["level_one"],
                "maximum": item["maximum"],
                "talents": item["talents"],
                "damage": item["damage"],
                "damage_type": item["damage_type"],
                "cooldown": item["cooldown"],
                "range": item["range"],
                "probability": item["probability"],
                "trigger": item["trigger"],
                "audit_status": item["status"],
                "confidence": "高" if item["status"] == "PASS" else "中",
                "needs_manual_review": item["manual"],
                "notes": item["notes"],
                "sources": sources,
            }
        )
    return rows


def source_refs(sources: list[dict[str, Any]]) -> str:
    refs: list[str] = []
    for source in sources:
        if source["source_file"] == "war3map.j":
            refs.append(f"war3map.j:{source['source_line_start']}-{source['source_line_end']}")
            continue
        lines = sorted({line for line in source.get("source_lines", {}).values() if line})
        refs.append(f"{source['source_file']}:{','.join(map(str, lines)) or '无文本行号'}")
    return "；".join(dict.fromkeys(refs))


def write_csv(path: Path, rows: list[dict[str, Any]], columns: tuple[str, ...]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=(*columns, "source_refs"))
        writer.writeheader()
        for row in rows:
            writer.writerow(
                {
                    **{column: row.get(column, "") for column in columns},
                    "source_refs": source_refs(row["sources"]),
                }
            )


def write_markdown(
    path: Path,
    metadata: dict[str, Any],
    body_rows: list[dict[str, Any]],
    skill_rows: list[dict[str, Any]],
) -> None:
    body_by_tower: dict[str, list[dict[str, Any]]] = {}
    skill_by_tower = {row["tower_name"]: row for row in skill_rows}
    for row in body_rows:
        body_by_tower.setdefault(row["tower_name"], []).append(row)
    lines = [
        "# 光环塔原始数据审计",
        "",
        f"- 地图：{metadata['sourceFile']}",
        f"- 地图哈希：{metadata['mapSha256']}",
        f"- 解析时间：{metadata['parsedAt']}",
        "- 范围：8座光环塔。四座基础光环塔统计1级与满级；四座唯一光环塔本体不升级，统计本体和技能1级/常规满级。",
        "- 规则：玩家正文不展示脚本代码；无法从地图对象完整还原的数值明确标为未完整找到。",
        "",
        "## 本体数据",
        "",
        "| 塔名 | 阶段 | 攻击力 | 攻击类型 | 攻击间隔 | 攻击范围 | 审计 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for spec in TOWERS:
        for row in body_by_tower[spec.name]:
            lines.append(
                f"| {spec.name} | {row['level']} | {row['attack']} | {row['attack_type']} | {row['attack_interval']}秒 | {row['range']} | {row['audit_status']} |"
            )
    lines.extend(["", "## 技能与光环效果", ""])
    for spec in TOWERS:
        row = skill_by_tower[spec.name]
        review = "是" if row["needs_manual_review"] else "否"
        lines.extend(
            [
                f"### {spec.name}",
                "",
                f"- 1级：{row['level_one']}",
                f"- 满级：{row['maximum']}",
                f"- 天赋/额外等级：{row['talents']}",
                f"- 伤害：{row['damage']}；伤害类型：{row['damage_type']}",
                f"- 冷却：{row['cooldown']}；范围：{row['range']}",
                f"- 触发：{row['trigger']}；概率：{row['probability']}",
                f"- 审计：{row['audit_status']}；可信度：{row['confidence']}；人工核对：{review}",
                f"- 说明：{row['notes']}",
                "",
            ]
        )
    all_rows = body_rows + skill_rows
    warnings = [row for row in all_rows if row["audit_status"] == "WARNING"]
    lines.extend(
        [
            "## 完整性统计",
            "",
            f"- 光环塔：{len(TOWERS)}/8",
            f"- 本体记录：{len(body_rows)}",
            f"- 技能/机制记录：{len(skill_rows)}/8",
            f"- PASS：{sum(row['audit_status'] == 'PASS' for row in all_rows)}",
            f"- WARNING：{len(warnings)}",
            f"- FAIL：{sum(row['audit_status'] == 'FAIL' for row in all_rows)}",
            "",
            "## 需要人工核对",
            "",
        ]
    )
    for row in warnings:
        label = row.get("skill_name") or row.get("level")
        lines.append(f"- {row['tower_name']} / {label}：{row['notes']}")
    lines.extend(
        [
            "",
            "## 来源说明",
            "",
            "- 塔本体：Units__UnitWeapons.slk 与 Units__CampaignUnitStrings.txt。",
            "- 中文技能说明：Units__CampaignAbilityStrings.txt。",
            "- 技能实际对象值：Units__AbilityData.slk 与 war3map.w3a。",
            "- 技能绑定：Units__UnitAbilities.slk；自动施法、天赋、触发伤害：war3map.j。",
            "- 具体技能ID、塔ID、来源行号与二进制对象字段保存在同名JSON和CSV中。",
            "",
        ]
    )
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    args = parse_args()
    artifacts = args.artifacts.resolve()
    output_prefix = args.output_prefix.resolve()
    output_prefix.parent.mkdir(parents=True, exist_ok=True)
    metadata = load_json(artifacts / "manifest.json")
    if metadata.get("status") != "ready":
        raise ValueError(f"地图解析状态不是ready: {metadata.get('status')}")
    raw = artifacts / "raw"
    strings_path = raw / "Units__CampaignUnitStrings.txt"
    weapons_path = raw / "Units__UnitWeapons.slk"
    ability_strings_path = raw / "Units__CampaignAbilityStrings.txt"
    ability_data_path = raw / "Units__AbilityData.slk"
    unit_abilities_path = raw / "Units__UnitAbilities.slk"
    script_path = raw / "war3map.j"

    strings = analyzer.parse_txt_sections(strings_path)
    weapons = analyzer.parse_slk(weapons_path)
    ability_strings = analyzer.parse_txt_sections(ability_strings_path)
    ability_data = analyzer.parse_slk(ability_data_path)
    unit_abilities = analyzer.parse_slk(unit_abilities_path)
    w3a = parse_w3a_ability_mods(analyzer, raw)

    string_lines = parse_txt_source_lines(strings_path)
    weapon_lines = parse_slk_source_lines(weapons_path, "unitWeapID")
    ability_lines = parse_txt_source_lines(ability_strings_path)
    ability_data_lines = parse_slk_source_lines(ability_data_path, "alias")
    unit_ability_lines = parse_slk_source_lines(unit_abilities_path, "unitAbilID")

    for spec in TOWERS:
        for current, following in zip(spec.chain, spec.chain[1:]):
            upgrades = [
                part.strip()
                for part in strings.get(current, {}).get("Upgrade", "").split(",")
                if part.strip()
            ]
            if following not in upgrades:
                raise AssertionError(f"{spec.name} 升级链断开 {current} -> {following}: {upgrades}")

    verify_ability_values(ability_data, w3a)

    body_rows: list[dict[str, Any]] = []
    for spec in TOWERS:
        if spec.skill_levelled:
            body_rows.append(
                body_record(
                    spec,
                    "本体（技能等级不改变本体）",
                    spec.base_id,
                    weapons,
                    weapon_lines,
                    strings,
                    string_lines,
                    metadata,
                )
            )
        else:
            for level, unit_id in (("1级", spec.base_id), ("满级", spec.max_id)):
                body_rows.append(
                    body_record(
                        spec,
                        level,
                        unit_id,
                        weapons,
                        weapon_lines,
                        strings,
                        string_lines,
                        metadata,
                    )
                )

    script_line_count = len(script_path.read_text(encoding="utf-8", errors="replace").splitlines())
    skill_rows = build_skill_records(
        unit_abilities,
        unit_ability_lines,
        ability_strings,
        ability_lines,
        ability_data,
        ability_data_lines,
        w3a,
        script_line_count,
    )
    all_rows = body_rows + skill_rows
    document = {
        "schema_version": 1,
        "audit_type": "aura_tower_body_and_skill_effects",
        "classification": "光环塔",
        "map": {
            key: metadata[key]
            for key in ("mapId", "mapSha256", "sourceFile", "parsedAt", "parserVersion")
        },
        "scope": {
            "tower_count": len(TOWERS),
            "body_record_count": len(body_rows),
            "skill_record_count": len(skill_rows),
        },
        "tower_links": [
            {
                "tower_name": spec.name,
                "base_unit_id": spec.base_id,
                "maximum_unit_id": None if spec.skill_levelled else spec.max_id,
                "upgrade_chain": list(spec.chain),
                "skill_levelled_without_body_upgrade": spec.skill_levelled,
                "upgrade_sources": [
                    {
                        "tower_id": unit_id,
                        "source_file": "Units__CampaignUnitStrings.txt",
                        "source_line": string_lines.get(unit_id, {}).get("Upgrade"),
                    }
                    for unit_id in spec.chain[:-1]
                ],
            }
            for spec in TOWERS
        ],
        "body_records": body_rows,
        "skill_records": skill_rows,
        "summary": {
            "pass": sum(row["audit_status"] == "PASS" for row in all_rows),
            "warning": sum(row["audit_status"] == "WARNING" for row in all_rows),
            "fail": sum(row["audit_status"] == "FAIL" for row in all_rows),
            "manual_review": sum(bool(row["needs_manual_review"]) for row in all_rows),
        },
    }

    md_path = output_prefix.with_suffix(".md")
    json_path = output_prefix.with_suffix(".json")
    body_csv_path = output_prefix.with_name(output_prefix.name + "-body").with_suffix(".csv")
    skill_csv_path = output_prefix.with_name(output_prefix.name + "-skills").with_suffix(".csv")
    json_path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_csv(
        body_csv_path,
        body_rows,
        (
            "classification",
            "tower_name",
            "level",
            "unit_id",
            "attack_min",
            "attack_max",
            "attack",
            "attack_type",
            "attack_interval",
            "range",
            "audit_status",
            "needs_manual_review",
            "notes",
        ),
    )
    write_csv(
        skill_csv_path,
        skill_rows,
        (
            "classification",
            "tower_name",
            "skill_name",
            "level_one",
            "maximum",
            "talents",
            "damage",
            "damage_type",
            "cooldown",
            "range",
            "probability",
            "trigger",
            "audit_status",
            "confidence",
            "needs_manual_review",
            "notes",
        ),
    )
    write_markdown(md_path, metadata, body_rows, skill_rows)
    print(
        json.dumps(
            {
                "tower_count": len(TOWERS),
                "body_record_count": len(body_rows),
                "skill_record_count": len(skill_rows),
                **document["summary"],
                "outputs": [str(md_path), str(json_path), str(body_csv_path), str(skill_csv_path)],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
