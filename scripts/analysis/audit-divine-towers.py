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


TOWERS: tuple[dict[str, Any], ...] = (
    {
        "display_name": "圣灵塔",
        "map_name": "圣灵塔",
        "tower_id": "n08X",
        "skill_name": "潜伏圣灵",
        "ability_ids": ("A0TS", "A0TR"),
        "helper_ids": ("h08S", "h08V"),
        "summary": (
            "攻击使目标减速10秒。每隔至少3秒，可在本路出怪口召唤一个敌方圣灵，"
            "同一怪物阵营场上最多同时存在2个；圣灵20秒后自然死亡或被击杀。圣灵死亡时，"
            "对250范围内敌人造成20点技能伤害，并使其3秒内无法行动。"
        ),
        "damage": "圣灵死亡时造成20点范围技能伤害",
        "damage_type": "未找到可确认的伤害类型",
        "cooldown": "召唤间隔至少3秒",
        "range": "死亡效果范围250；攻击减速与塔的普通攻击目标一致",
        "probability": "满足3秒间隔且该怪物阵营已有圣灵少于2个时触发",
        "trigger": "圣灵塔发起普通攻击；已召唤圣灵死亡",
        "restrictions": "召唤物属于被攻击怪物一方，持续20秒；不计入怪物数量",
        "status": "WARNING",
        "confidence": "中",
        "manual": True,
        "notes": (
            "地图文字写“纠缠”，实际使用的是范围震地类控制对象；可以确认3秒无法行动，"
            "但不能仅凭当前对象把控制名称确定为纠缠。减速比例也未在自定义对象中找到。"
        ),
        "script_ranges": ((24931, 24940), (27581, 27643)),
    },
    {
        "display_name": "暗牧塔",
        "map_name": "暗牧塔",
        "tower_id": "n06I",
        "skill_name": "减速",
        "ability_ids": ("A0OH",),
        "helper_ids": (),
        "summary": (
            "每次普通攻击都会尝试施放减速：目标移动速度和攻击速度均降低60%，持续6秒，"
            "技能冷却1秒、施法距离800。建造后前8次成功施放只减速；从第9次起，每次施放"
            "还会扣除目标当前生命的12%。"
        ),
        "damage": "从第9次成功施放起，扣除目标当前生命的12%",
        "damage_type": "直接改写生命比例，不按普通攻击伤害结算",
        "cooldown": "1秒",
        "range": "800",
        "probability": "冷却就绪并成功施放时必定生效",
        "trigger": "暗牧塔发起普通攻击时自动尝试施放",
        "restrictions": "前8次成功施放不扣血；出售暗牧塔后计数归零",
        "status": "WARNING",
        "confidence": "高",
        "manual": True,
        "notes": (
            "中文说明写成“当前最大生命的12%”，脚本实际把当前生命比例乘以88%，所以应理解为"
            "扣除当前生命的12%。另外，圣灵塔被移除时也会重置这项计数，疑似地图作者写错变量。"
        ),
        "script_ranges": ((6940, 6949), (20488, 20490), (26202, 26218)),
    },
    {
        "display_name": "驱魔塔",
        "map_name": "驱魔塔",
        "tower_id": "n06F",
        "skill_name": "驱魔一击",
        "ability_ids": ("A0L7",),
        "helper_ids": (),
        "summary": (
            "每次普通攻击都会尝试施放驱魔一击。第一次成功施放只使目标无法行动6秒；"
            "之后每次成功施放都会使目标无法行动6秒，并把目标送到一名仍在游戏中的玩家出怪点。"
        ),
        "damage": "技能对象未设置直接伤害",
        "damage_type": "不适用",
        "cooldown": "对象数据为3秒；中文技能说明写10秒",
        "range": "900",
        "probability": "冷却就绪并成功施放时必定生效",
        "trigger": "驱魔塔发起普通攻击时自动尝试施放",
        "restrictions": "建成后的第一次成功施放不遣返目标",
        "status": "WARNING",
        "confidence": "高",
        "manual": True,
        "notes": (
            "塔本体说明写控制3秒，技能对象和技能详细说明均为6秒；详细说明写冷却10秒，"
            "技能对象两级均为3秒。实际对象值支持6秒控制、3秒冷却，仍建议实机确认冷却。"
        ),
        "script_ranges": ((20493, 20494), (25985, 26050)),
    },
    {
        "display_name": "海妖塔",
        "map_name": "海妖塔",
        "tower_id": "n084",
        "skill_name": "精准痛击",
        "ability_ids": ("A0RE",),
        "helper_ids": (),
        "summary": (
            "攻击精英或无尽怪物时，额外造成200万伤害，触发间隔至少8秒。"
            "海妖塔击杀一个精英怪后，永久增加200点攻击力，最多累计100次。"
        ),
        "damage": "200万额外伤害",
        "damage_type": "无视护甲",
        "cooldown": "全局触发间隔至少8秒",
        "range": "随海妖塔普通攻击目标",
        "probability": "满足目标类型与8秒间隔时触发",
        "trigger": "海妖塔攻击精英或无尽怪物；海妖塔击杀精英怪",
        "restrictions": "说明标明对龙、魔王和熊猫无效",
        "status": "WARNING",
        "confidence": "中",
        "manual": True,
        "notes": (
            "中文“真实伤害”与项目统一的无视护甲分类一致。脚本的多个目标条件缺少整体括号，"
            "部分精英标记或指定怪物可能绕过"
            "海妖身份、怪物阵营和8秒间隔判断而误触发；必须实机核对。"
        ),
        "script_ranges": ((24931, 24940), (26071, 26099)),
    },
    {
        "display_name": "猎人塔",
        "map_name": "猎人塔",
        "tower_id": "h080",
        "skill_name": "捕猎",
        "ability_ids": ("A0RQ", "A0N7", "A0N4"),
        "helper_ids": (),
        "summary": (
            "捕获一个12级或以下的非英雄怪物作为随从，施法距离900、冷却180秒。"
            "新捕获会删除上一个随从；随从转为玩家所有，变为无敌且不可直接选择，600秒后死亡。"
            "带精英标记的随从额外增加4000点攻击力和40%攻击速度。"
        ),
        "damage": "技能本身不造成伤害；随从沿用该怪物自身攻击数据",
        "damage_type": "随被捕怪物及其宝宝攻击方案决定",
        "cooldown": "180秒",
        "range": "900",
        "probability": "合法目标且冷却就绪时捕获",
        "trigger": "主动选择怪物施放捕猎",
        "restrictions": "不能捕获英雄、超过12级的怪物和两种魔王；最多保留1个随从",
        "status": "WARNING",
        "confidence": "高",
        "manual": True,
        "notes": (
            "首次成功捕获还会启用一组宝宝专用研究，并在五组攻击方案中分别二选一；"
            "具体哪种怪物启用哪一套攻击栏，必须继续按怪物自身研究绑定判断，不能统一写死。"
            "脚本没有发现清除怪物原有能力的步骤，因此中文“不会获得技能”不能解释成删除原有能力。"
        ),
        "script_ranges": ((24931, 24940), (6932, 6936), (46557, 46617)),
    },
    {
        "display_name": "小鹿塔",
        "map_name": "树妖塔",
        "tower_id": "h05L",
        "skill_name": "纠缠",
        "ability_ids": ("A0L8", "A0L9"),
        "helper_ids": ("n06H",),
        "summary": (
            "本体每次攻击都会使目标0.5秒不能移动。建成时同时生成一支额外弹道，"
            "弹道攻击间隔0.5秒、范围900；命中目标时降低200点护甲1秒，并永久减少20点基础护甲。"
        ),
        "damage": "控制和减甲为主；额外弹道本体攻击为2点",
        "damage_type": "额外弹道为穿刺攻击；技能不另加伤害",
        "cooldown": "被动效果无技能冷却；额外弹道攻击间隔0.5秒",
        "range": "本体攻击范围900；额外弹道范围900",
        "probability": "本体纠缠为100%；额外弹道自行选择目标",
        "trigger": "小鹿塔或额外弹道发起普通攻击",
        "restrictions": "地图内部正式名称为树妖塔，小鹿塔作为玩家别名保存",
        "status": "WARNING",
        "confidence": "高",
        "manual": True,
        "notes": (
            "中文把减甲描述成“随机1个额外弹道”，实际实现是建塔时生成一个独立的隐藏弹道单位。"
            "该单位自己的腐蚀说明仍写降低53点护甲5秒，但对象数据实际为降低200点护甲1秒。"
        ),
        "script_ranges": ((26100, 26144),),
    },
)


EXPECTED_ABILITY_VALUES: dict[str, dict[str, str]] = {
    "A0TS": {"code": "Afra", "Dur1": "10.0", "HeroDur1": "10.0", "levels": "1"},
    "A0TR": {"code": "AOws", "Area1": "250.0", "DataA1": "20.0", "Dur1": "3.0"},
    "A0OH": {
        "code": "Aslo",
        "Cool1": "1.0",
        "DataA1": "0.6",
        "DataB1": "0.6",
        "Dur1": "6.0",
        "Rng1": "800.0",
    },
    "A0L7": {
        "code": "AHtb",
        "levels": "2",
        "Cool1": "3.0",
        "Cool2": "3.0",
        "Dur1": "6.0",
        "Dur2": "6.0",
        "Rng1": "900.0",
        "Rng2": "900.0",
    },
    "A0RE": {"code": "Arsk", "levels": "1"},
    "A0RQ": {"code": "AHtb", "Cool1": "180.0", "Rng1": "900.0", "Dur1": "0.001"},
    "A0N7": {"code": "AIat", "DataA1": "4000"},
    "A0N4": {"code": "AIas", "DataA1": "0.4"},
    "A0L8": {"code": "AHbh", "DataA1": "100.0", "Dur1": "0.5"},
    "A0L9": {"code": "AIcb", "DataB1": "200", "DataE1": "1", "Dur1": "1.0"},
}


EXPECTED_BINDINGS: dict[str, tuple[str, ...]] = {
    "n08X": ("A0TS",),
    "n06I": ("A0OH",),
    "n06F": ("A0L7",),
    "n084": ("A0RE",),
    "h080": ("A0RQ",),
    "h05L": ("A0L8",),
    "n06H": ("A0L9",),
    "h08V": ("A0TR",),
}


EXPECTED_HELPER_VALUES: dict[str, dict[str, str]] = {
    "n06H": {"cool1": "0.5", "dmgplus1": "1", "dice1": "1", "sides1": "1", "rangeN1": "900"},
    "h08S": {"HP": "5", "spd": "220"},
}


EXPECTED_UPGRADE_VALUES = {
    "R01L": {"base1": "200.0", "mod1": "200.0", "maxlevel": "100", "effect1": "ratx"},
    "R00Z": {"mod1": "700.0", "maxlevel": "20", "effect1": "ratx"},
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="审计6座神塔的实际技能特效")
    parser.add_argument("--artifacts", required=True, type=Path)
    parser.add_argument("--output-prefix", required=True, type=Path)
    return parser.parse_args()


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


def assert_fields(label: str, actual: dict[str, str] | None, expected: dict[str, str]) -> None:
    if actual is None:
        raise AssertionError(f"未找到 {label}")
    for field, value in expected.items():
        if actual.get(field) != value:
            raise AssertionError(f"{label}.{field} 已变化: {actual.get(field)!r} != {value!r}")


def build_sources(
    tower: dict[str, Any],
    unit_lines: dict[str, dict[str, int]],
    ability_text_lines: dict[str, dict[str, int]],
    ability_data_lines: dict[str, dict[str, int]],
    binding_lines: dict[str, dict[str, int]],
    weapon_lines: dict[str, dict[str, int]],
    balance_lines: dict[str, dict[str, int]],
    upgrade_lines: dict[str, dict[str, int]],
) -> list[dict[str, Any]]:
    sources: list[dict[str, Any]] = [
        {
            "source_file": "Units__CampaignUnitStrings.txt",
            "source_lines": unit_lines.get(tower["tower_id"], {}),
            "tower_id": tower["tower_id"],
            "evidence_type": "game_text",
        },
        {
            "source_file": "Units__UnitAbilities.slk",
            "source_lines": binding_lines.get(tower["tower_id"], {}),
            "tower_id": tower["tower_id"],
            "evidence_type": "binding",
        },
    ]
    for ability_id in tower["ability_ids"]:
        sources.extend(
            [
                {
                    "source_file": "Units__CampaignAbilityStrings.txt",
                    "source_lines": ability_text_lines.get(ability_id, {}),
                    "ability_id": ability_id,
                    "evidence_type": "game_text",
                },
                {
                    "source_file": "Units__AbilityData.slk",
                    "source_lines": ability_data_lines.get(ability_id, {}),
                    "ability_id": ability_id,
                    "evidence_type": "object_data",
                },
            ]
        )
    for helper_id in tower["helper_ids"]:
        sources.extend(
            [
                {
                    "source_file": "Units__CampaignUnitStrings.txt",
                    "source_lines": unit_lines.get(helper_id, {}),
                    "tower_id": helper_id,
                    "evidence_type": "helper_unit_text",
                },
                {
                    "source_file": "Units__UnitAbilities.slk",
                    "source_lines": binding_lines.get(helper_id, {}),
                    "tower_id": helper_id,
                    "evidence_type": "helper_binding",
                },
                {
                    "source_file": "Units__UnitWeapons.slk",
                    "source_lines": weapon_lines.get(helper_id, {}),
                    "tower_id": helper_id,
                    "evidence_type": "helper_weapon_data",
                },
                {
                    "source_file": "Units__UnitBalance.slk",
                    "source_lines": balance_lines.get(helper_id, {}),
                    "tower_id": helper_id,
                    "evidence_type": "helper_balance_data",
                },
            ]
        )
    if tower["tower_id"] == "n084":
        sources.append(
            {
                "source_file": "Units__UpgradeData.slk",
                "source_lines": upgrade_lines.get("R01L", {}),
                "upgrade_id": "R01L",
                "evidence_type": "upgrade_data",
            }
        )
    if tower["tower_id"] == "h080":
        for upgrade_id in ("R00Z", "R01F", "R015", "R017", "R016", "R01A", "R018", "R01E", "R019", "R01D", "R014", "R01G"):
            sources.append(
                {
                    "source_file": "Units__UpgradeData.slk",
                    "source_lines": upgrade_lines.get(upgrade_id, {}),
                    "upgrade_id": upgrade_id,
                    "evidence_type": "captured_unit_upgrade_data",
                }
            )
    for start, end in tower["script_ranges"]:
        sources.append(
            {
                "source_file": "war3map.j",
                "source_line_start": start,
                "source_line_end": end,
                "evidence_type": "script_calculation",
            }
        )
    return sources


def source_refs(sources: list[dict[str, Any]]) -> str:
    refs: list[str] = []
    for source in sources:
        filename = source["source_file"]
        if "source_line_start" in source:
            refs.append(f"{filename}:{source['source_line_start']}-{source['source_line_end']}")
            continue
        line_numbers = sorted({line for line in source.get("source_lines", {}).values() if line})
        refs.append(f"{filename}:{','.join(str(line) for line in line_numbers) or '无文本行号'}")
    return "；".join(dict.fromkeys(refs))


def write_markdown(path: Path, metadata: dict[str, Any], records: list[dict[str, Any]]) -> None:
    lines = [
        "# 神塔特效原始数据审计",
        "",
        f"- 地图：{metadata['sourceFile']}",
        f"- 地图哈希：{metadata['mapSha256']}",
        "- 分类：圣灵塔、暗牧塔、驱魔塔、海妖塔、猎人塔、小鹿塔。",
        "- 统计规则：这6座塔没有成长等级，本轮只统计技能和隐藏特效，不统计塔本体等级。",
        "- 显示规则：本页只写玩家能看懂的中文；技术编号、来源文件和行号保存在同名JSON与CSV。",
        "",
    ]
    for record in records:
        lines.extend(
            [
                f"## {record['display_name']}：{record['skill_name']}",
                "",
                record["summary"],
                "",
                f"- 伤害：{record['damage']}",
                f"- 伤害类型：{record['damage_type']}",
                f"- 冷却/间隔：{record['cooldown']}",
                f"- 范围：{record['range']}",
                f"- 触发：{record['trigger']}",
                f"- 概率：{record['probability']}",
                f"- 限制：{record['restrictions']}",
                f"- 审计：{record['audit_status']}；可信度：{record['confidence']}；需要人工核对：{'是' if record['needs_manual_review'] else '否'}",
                f"- 说明：{record['notes']}",
                "",
            ]
        )
    lines.extend(
        [
            "## 完整性统计",
            "",
            f"- 神塔：{len(records)}/6",
            f"- 技能/核心机制：{len(records)}/6",
            f"- PASS：{sum(row['audit_status'] == 'PASS' for row in records)}",
            f"- WARNING：{sum(row['audit_status'] == 'WARNING' for row in records)}",
            f"- FAIL：{sum(row['audit_status'] == 'FAIL' for row in records)}",
            "- 小鹿塔按玩家称呼展示，地图内部名称保留为树妖塔，后续比较使用同一个稳定身份。",
            "",
        ]
    )
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    args = parse_args()
    artifacts = args.artifacts.resolve()
    prefix = args.output_prefix.resolve()
    prefix.parent.mkdir(parents=True, exist_ok=True)
    metadata = json.loads((artifacts / "manifest.json").read_text(encoding="utf-8"))
    if metadata.get("status") != "ready":
        raise ValueError(f"地图解析状态不是 ready: {metadata.get('status')}")
    raw = artifacts / "raw"

    unit_strings_path = raw / "Units__CampaignUnitStrings.txt"
    ability_strings_path = raw / "Units__CampaignAbilityStrings.txt"
    ability_data_path = raw / "Units__AbilityData.slk"
    unit_abilities_path = raw / "Units__UnitAbilities.slk"
    unit_weapons_path = raw / "Units__UnitWeapons.slk"
    unit_balance_path = raw / "Units__UnitBalance.slk"
    upgrade_data_path = raw / "Units__UpgradeData.slk"
    script_path = raw / "war3map.j"

    unit_strings = analyzer.parse_txt_sections(unit_strings_path)
    ability_strings = analyzer.parse_txt_sections(ability_strings_path)
    ability_data = analyzer.parse_slk(ability_data_path)
    unit_abilities = analyzer.parse_slk(unit_abilities_path)
    unit_weapons = analyzer.parse_slk(unit_weapons_path)
    unit_balance = analyzer.parse_slk(unit_balance_path)
    upgrade_data = analyzer.parse_slk(upgrade_data_path)
    script_lines = script_path.read_text(encoding="utf-8", errors="replace").splitlines()

    for tower in TOWERS:
        actual_name = analyzer.strip_war3_color(unit_strings.get(tower["tower_id"], {}).get("Name", "")).strip()
        if actual_name != tower["map_name"]:
            raise AssertionError(f"{tower['tower_id']} 名称变化: {actual_name!r}")
        for ability_id in tower["ability_ids"]:
            assert_fields(ability_id, ability_data.get(ability_id), EXPECTED_ABILITY_VALUES[ability_id])
        for start, end in tower["script_ranges"]:
            if start < 1 or end < start or end > len(script_lines):
                raise AssertionError(f"{tower['display_name']} 脚本行号越界: {start}-{end}")

    for unit_id, expected_abilities in EXPECTED_BINDINGS.items():
        bindings = tuple(
            value.strip()
            for value in unit_abilities.get(unit_id, {}).get("abilList", "").split(",")
            if value.strip()
        )
        for ability_id in expected_abilities:
            if ability_id not in bindings:
                raise AssertionError(f"{unit_id} 未绑定 {ability_id}: {bindings}")

    assert_fields("n06H weapon", unit_weapons.get("n06H"), EXPECTED_HELPER_VALUES["n06H"])
    assert_fields("h08S balance", unit_balance.get("h08S"), EXPECTED_HELPER_VALUES["h08S"])
    for upgrade_id, expected in EXPECTED_UPGRADE_VALUES.items():
        assert_fields(upgrade_id, upgrade_data.get(upgrade_id), expected)

    required_script_fragments = (
        "set My=My+1",
        "set LQ=LQ+1",
        "SetUnitLifePercentBJ",
        "2000000.",
        "AddPlayerTechResearched",
        "UnitApplyTimedLifeBJ(600.",
        "UnitAddAbilityBJ($41304E37",
        "UnitAddAbilityBJ($41304E34",
        "ConvertUnitState(32)",
    )
    script_text = "\n".join(script_lines)
    for fragment in required_script_fragments:
        if fragment not in script_text:
            raise AssertionError(f"关键脚本证据已变化: {fragment}")

    unit_lines = parse_txt_source_lines(unit_strings_path)
    ability_text_lines = parse_txt_source_lines(ability_strings_path)
    ability_data_lines = parse_slk_source_lines(ability_data_path, "alias")
    binding_lines = parse_slk_source_lines(unit_abilities_path, "unitAbilID")
    weapon_lines = parse_slk_source_lines(unit_weapons_path, "unitWeapID")
    balance_lines = parse_slk_source_lines(unit_balance_path, "unitBalanceID")
    upgrade_lines = parse_slk_source_lines(upgrade_data_path, "upgradeid")

    records: list[dict[str, Any]] = []
    for tower in TOWERS:
        sources = build_sources(
            tower,
            unit_lines,
            ability_text_lines,
            ability_data_lines,
            binding_lines,
            weapon_lines,
            balance_lines,
            upgrade_lines,
        )
        records.append(
            {
                "classification": "神塔",
                "display_name": tower["display_name"],
                "map_name": tower["map_name"],
                "tower_id": tower["tower_id"],
                "has_levels": False,
                "skill_name": tower["skill_name"],
                "ability_ids": list(tower["ability_ids"]),
                "summary": tower["summary"],
                "damage": tower["damage"],
                "damage_type": tower["damage_type"],
                "cooldown": tower["cooldown"],
                "range": tower["range"],
                "probability": tower["probability"],
                "trigger": tower["trigger"],
                "restrictions": tower["restrictions"],
                "audit_status": tower["status"],
                "confidence": tower["confidence"],
                "needs_manual_review": tower["manual"],
                "notes": tower["notes"],
                "map_id": metadata["mapId"],
                "map_sha256": metadata["mapSha256"],
                "sources": sources,
            }
        )

    payload = {
        "schema_version": 1,
        "classification": "神塔",
        "map": {
            "map_id": metadata["mapId"],
            "source_file": metadata["sourceFile"],
            "sha256": metadata["mapSha256"],
            "parsed_at": metadata["parsedAt"],
        },
        "scope": {
            "tower_count": 6,
            "has_levels": False,
            "body_stats_included": False,
            "effects_only": True,
        },
        "summary": {
            "pass": sum(row["audit_status"] == "PASS" for row in records),
            "warning": sum(row["audit_status"] == "WARNING" for row in records),
            "fail": sum(row["audit_status"] == "FAIL" for row in records),
        },
        "towers": records,
    }
    json_path = prefix.with_suffix(".json")
    csv_path = prefix.with_suffix(".csv")
    md_path = prefix.with_suffix(".md")
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with csv_path.open("w", encoding="utf-8-sig", newline="") as handle:
        fields = (
            "classification",
            "display_name",
            "map_name",
            "tower_id",
            "skill_name",
            "ability_ids",
            "summary",
            "damage",
            "damage_type",
            "cooldown",
            "range",
            "probability",
            "trigger",
            "restrictions",
            "audit_status",
            "confidence",
            "needs_manual_review",
            "notes",
            "source_refs",
        )
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in records:
            writer.writerow(
                {
                    **{field: row.get(field, "") for field in fields},
                    "ability_ids": ",".join(row["ability_ids"]),
                    "source_refs": source_refs(row["sources"]),
                }
            )
    write_markdown(md_path, metadata, records)
    print(
        json.dumps(
            {
                "tower_count": len(records),
                "pass": payload["summary"]["pass"],
                "warning": payload["summary"]["warning"],
                "fail": payload["summary"]["fail"],
                "outputs": [str(md_path), str(json_path), str(csv_path)],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
