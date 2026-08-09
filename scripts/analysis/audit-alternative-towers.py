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

    @property
    def base_id(self) -> str:
        return self.chain[0]

    @property
    def max_id(self) -> str:
        return self.chain[-1]


TOWERS = (
    TowerSpec("死亡塔", ("h013", "h025", "h01D", "h009", "h024")),
    TowerSpec("科技塔", ("h02P", "h02M", "h02N", "h02O")),
    TowerSpec("燃烧塔", ("h03T", "h03S", "h03Z", "h041", "h040")),
    TowerSpec("炎魔塔", ("n00J", "n00Q", "n00R", "n00S")),
    TowerSpec("灵魂塔", ("n003", "n00E", "n004", "n00X")),
    TowerSpec("魔石塔", ("n00Z", "n010", "n011", "n00Y")),
    TowerSpec("巨箭塔", ("n05I", "n05G", "n05H")),
    TowerSpec("地精塔", ("n05M", "n05L", "n05O", "n05J")),
    TowerSpec("深渊塔", ("n015", "n014", "n016", "n002")),
)


BODY_EXPECTED = {
    "h013": ("未找到", "普通", "1", "650"),
    "h024": ("未找到", "普通", "1", "650"),
    "h02P": ("无普通攻击", "不适用", "不适用", "不适用"),
    "h02O": ("无普通攻击", "不适用", "不适用", "不适用"),
    "h03T": ("80", "普通", "3.5", "600"),
    "h040": ("3200", "普通", "4", "600"),
    "n00J": ("未找到", "魔法", "0.45", "1100"),
    "n00S": ("100", "魔法", "0.2", "1100"),
    "n003": ("100", "混乱", "0.6", "700"),
    "n00X": ("5000", "混乱", "0.3", "700"),
    "n00Z": ("无普通攻击", "不适用", "不适用", "不适用"),
    "n00Y": ("无普通攻击", "不适用", "不适用", "不适用"),
    "n05I": ("200", "通用", "1.4", "800"),
    "n05H": ("5000", "通用", "0.8", "800"),
    "n05M": ("100", "混乱", "0.6", "1000"),
    "n05J": ("2000", "混乱", "0.9", "1000"),
    "n015": ("无普通攻击", "不适用", "不适用", "不适用"),
    "n002": ("无普通攻击", "不适用", "不适用", "不适用"),
}


ABILITY_FIELDS = {
    "A0AP": ("Area1", "Cool1", "DataB1", "Dur1"),
    "A0V7": ("Area1", "Area2", "Cool1", "Cool2", "DataB1", "DataB2", "Dur1", "Dur2"),
    "A00F": ("Area1", "Cool1", "DataC1", "DataD1", "Dur1"),
    "A04Q": ("Area1", "Area2", "Cool1", "Cool2", "DataC1", "DataC2", "DataD1", "DataD2", "Dur1", "Dur2"),
    "A00Q": ("Area1", "DataA1", "DataB1", "Dur1", "Rng1"),
    "A02V": ("Area1", "DataA1", "DataA2", "DataA3", "DataA4", "DataB1", "Dur1", "Dur2", "Dur3", "Dur4"),
    "A0E9": ("DataA1",),
    "A04G": ("Cool1", "Cool2", "Cool3", "Cool4"),
    "A03H": ("Cool1", "Cool2", "Cool3", "Cool4"),
    "A04H": ("Cool1", "Cool2", "Cool3", "Cool4"),
    "A04E": ("Cool1", "Cool2", "Cool3", "Cool4"),
    "A06Q": ("levels",),
    "A06S": ("Cool1",),
    "A06T": ("Cool1",),
    "A07U": ("Cool1", "Cool2"),
    "A07T": ("Area1", "Area2", "DataA2"),
    "A07V": ("Area1", "DataB1", "DataB2", "DataB3", "DataB4", "DataE1", "DataE2", "DataE3", "DataE4", "Dur1"),
    "A059": ("DataA1",),
    "A0S4": ("Cool1", "Dur1", "Rng1"),
    "A0S3": ("Cool1", "Cool2", "Dur1", "Dur2", "Rng1", "Rng2"),
    "A0NL": ("Area1", "DataB1", "Dur1"),
    "A0NM": ("Area1", "DataB1", "Dur1"),
    "A078": ("Area1", "DataA1", "Dur1"),
    "A077": ("Area1", "DataA1", "Dur1"),
    "A0FU": ("Area1", "DataA1", "Dur1"),
    "A070": ("Cool1", "Cool2", "Cool3", "Cool4"),
    "A0IA": ("Cool1",),
    "A0IB": ("levels", "Cool1"),
    "A0I8": ("DataA1", "Dur1", "Dur2"),
    "A0IC": ("Area2", "DataB1", "DataB2", "DataC1", "DataC2"),
    "A0ID": ("DataA1",),
    "A0IE": ("DataA1",),
    "A03U": ("levels",),
    "A03T": ("levels",),
    "A0EQ": ("Cool1",),
}


SKILLS: dict[str, list[dict[str, Any]]] = {
    "死亡塔": [
        {
            "name": "死亡尖啸",
            "scope": "1级与满级",
            "ability_ids": ["A0AP", "A0V7"],
            "effect": "1级降低650范围敌人10点护甲，持续4秒，冷却2秒。满级默认降低50点；25木材强化后降低70点。与恐惧、巫魔的减甲不叠加。",
            "damage": "无直接伤害",
            "damage_type": "不适用",
            "cooldown": "2秒",
            "range": "650",
            "probability": "必定生效",
            "trigger": "普通攻击时自动尝试施放",
            "status": "PASS",
            "manual": False,
            "notes": "默认满级与25木材强化分开记录。",
            "bindings": [("h013", "A0AP"), ("h024", "A0V7")],
            "script_lines": ["18547-18550", "50951-50964"],
        },
        {
            "name": "死亡呐喊",
            "scope": "1级与满级",
            "ability_ids": ["A00F", "A04Q"],
            "effect": "1级实际同时降低18%移动速度和18%攻击速度，范围650，持续3秒，冷却3秒。满级默认同时降低50%，持续4秒，冷却2秒；25木材强化后同时降低70%。",
            "damage": "无直接伤害",
            "damage_type": "不适用",
            "cooldown": "1级3秒；满级2秒",
            "range": "650",
            "probability": "必定生效",
            "trigger": "普通攻击时自动尝试施放",
            "status": "WARNING",
            "manual": True,
            "notes": "1级游戏说明只写减移动且持续4秒；对象数据实际还减攻击速度，持续3秒。",
            "bindings": [("h013", "A00F"), ("h024", "A04Q")],
            "script_lines": ["18547-18550", "50951-50964"],
        },
    ],
    "科技塔": [
        {
            "name": "科技增幅",
            "scope": "1级与满级",
            "ability_ids": ["A04G", "A03H", "A04H", "A04E"],
            "effect": "1级：剑圣触发所需攻击次数减1；炼金每次攻击额外获得0.3魔法；神圣群攻伤害增加50%，切换冷却减少5秒；扫射杀敌额外获得0.2魔法。满级对应减4次、加1.2魔法、群攻增加200%且切换冷却减少20秒、杀敌加0.8魔法。",
            "damage": "只增强其他塔，不直接造成伤害",
            "damage_type": "随被增强技能",
            "cooldown": "神圣切换冷却由90秒降至85秒或70秒",
            "range": "全玩家被动关系",
            "probability": "按对应技能规则",
            "trigger": "拥有科技塔后由脚本读取科技等级",
            "status": "PASS",
            "manual": False,
            "notes": "科技塔本身没有独立可见技能按钮，效果来自塔说明、等级变量和被增强技能。",
            "bindings": [],
            "tower_text_ids": ["h02P", "h02O"],
            "script_lines": ["18364-18540", "19635-19635", "20366-20366", "21243-21243", "21544-21565", "42162-42162"],
        }
    ],
    "燃烧塔": [
        {
            "name": "燃烧之油",
            "scope": "1级",
            "ability_ids": ["A00Q"],
            "effect": "普通攻击附带燃烧：每0.2秒5点，即每秒25点；范围200；对象数据持续3秒。",
            "damage": "25点/秒",
            "damage_type": "魔法",
            "cooldown": "随普通攻击触发",
            "range": "200",
            "probability": "每次有效攻击",
            "trigger": "普通攻击命中",
            "status": "WARNING",
            "manual": True,
            "notes": "游戏说明写持续2秒，对象数据为3秒。",
            "bindings": [("h03T", "A00Q")],
            "script_lines": [],
        },
        {
            "name": "燃烧之油",
            "scope": "满级",
            "ability_ids": ["A02V", "A0E9"],
            "effect": "实际每秒伤害按技能1至11级为1500、2000、2500、3000、3500、4000、4500、5000、5500、16500、36500；持续3.0、3.1、3.2、3.3、3.4、3.5、3.6、3.7、3.8、4.0、4.0秒；实际范围200。技能等级在攻击时按当前魔法值每40点提升1级。25木材强化增加200点魔法上限。",
            "damage": "1500至36500点/秒，随技能等级",
            "damage_type": "魔法",
            "cooldown": "随普通攻击触发",
            "range": "200",
            "probability": "每次有效攻击",
            "trigger": "普通攻击时按魔法值更新技能等级",
            "status": "WARNING",
            "manual": True,
            "notes": "说明文字把范围写成250、持续时间少写1秒，并把10/11级写成10000/22000；对象数据分别为16500/36500。仅靠25木材强化可把魔法上限提高到400，对应10级；11级如何达到仍需人工核对。",
            "bindings": [("h040", "A02V")],
            "script_lines": ["20545-20546", "50967-50970"],
            "w3a": True,
        },
    ],
    "炎魔塔": [
        {
            "name": "烈焰燃烧",
            "scope": "1级与满级",
            "ability_ids": ["A06Q", "A06S", "A06T", "A07V"],
            "effect": "可选择1至10级释放档位；魔法门槛和消耗依次为11、24、39、56、75、96、119、144、171、200。正常攻击状态会生成900范围燃烧，实际每秒伤害依次为20、50、120、250、500、900、1500、2500、4000、6000，持续6秒。",
            "damage": "20至6000点/秒，随释放档位",
            "damage_type": "魔法",
            "cooldown": "由攻击间隔和魔法门槛共同决定",
            "range": "900",
            "probability": "魔法达到门槛时触发",
            "trigger": "普通攻击；魔法达到档位乘以档位加10",
            "status": "WARNING",
            "manual": True,
            "notes": "说明写1级10点、3级150点，实际对象分别为20点、120点。未找到说明中“档位乘波数乘100”的独立直接伤害调用。",
            "bindings": [("n00J", "A06Q"), ("n00J", "A06S"), ("n00J", "A06T"), ("n00S", "A06Q"), ("n00S", "A06S"), ("n00S", "A06T")],
            "script_lines": ["18962-19047", "22346-22369"],
            "w3a": True,
        },
        {
            "name": "伤害状态切换",
            "scope": "1级与满级",
            "ability_ids": ["A07U", "A07T", "A07V"],
            "effect": "可在正常状态和瘫痪状态间切换。正常状态使用当前档位；瘫痪状态改用另一套范围施法。游戏说明称瘫痪状态不能击杀且技能高1级。",
            "damage": "由当前烈焰燃烧档位决定",
            "damage_type": "魔法",
            "cooldown": "切换1秒",
            "range": "900",
            "probability": "主动切换",
            "trigger": "点击切换",
            "status": "WARNING",
            "manual": True,
            "notes": "脚本确认切换两套施法，但未找到明确的保留1点生命逻辑；“不能击杀”需要游戏内实测。",
            "bindings": [("n00J", "A07U"), ("n00J", "A07T"), ("n00S", "A07U"), ("n00S", "A07T")],
            "script_lines": ["18964-19047", "22363-22369"],
        },
        {
            "name": "魔法吸收与MAX强化",
            "scope": "1级与满级",
            "ability_ids": ["A059"],
            "effect": "每次攻击的基础回魔实际为：1级1.5、2级2.5、3级3.5、满级4点，另叠加其他加成。魔石塔选择炎魔增幅时再增加0.5、1、1.5、2点。满级25木材强化实际增加80%攻击速度。",
            "damage": "不直接造成伤害",
            "damage_type": "不适用",
            "cooldown": "随普通攻击",
            "range": "不适用",
            "probability": "每次攻击",
            "trigger": "普通攻击；MAX强化需25木材",
            "status": "WARNING",
            "manual": True,
            "notes": "塔说明把基础回魔写成1/2/3/4；脚本1至3级额外多0.5。强化提示写增加60%攻速，但实际附加能力为80%。",
            "bindings": [],
            "script_lines": ["19049-19060", "50951-51004"],
        },
    ],
    "灵魂塔": [
        {
            "name": "灵魂锁链",
            "scope": "1级与满级",
            "ability_ids": ["A0S4", "A0S3"],
            "effect": "每次普通攻击会向当前目标自动释放。1级造成1000点魔法伤害，使目标护甲被无视1秒，冷却3秒，并给兽王与伏魔各增加0.4魔法。满级造成40000点，护甲无视1秒，冷却2秒，并各增加1魔法。",
            "damage": "1级1000；满级40000；另受魔石选择值小幅增加",
            "damage_type": "魔法",
            "cooldown": "1级3秒；满级2秒",
            "range": "900",
            "probability": "攻击时自动施放，受技能冷却限制",
            "trigger": "普通攻击",
            "status": "WARNING",
            "manual": True,
            "notes": "脚本中魔石选择灵魂后只增加15/30/45/60点或80/160/240/320点，并不是说明写的25%至100%。塔本体旧说明中的60至2400伤害也不是当前技能实际值。",
            "bindings": [("n003", "A0S4"), ("n00X", "A0S3")],
            "script_lines": ["19070-19072", "21103-21129", "22409-22528"],
        },
        {
            "name": "灵魂锁链速技",
            "scope": "满级25木材强化",
            "ability_ids": ["A0S3"],
            "effect": "伤害仍为40000点；护甲无视时间缩短为0.5秒，冷却缩短为1秒。",
            "damage": "40000",
            "damage_type": "魔法",
            "cooldown": "1秒",
            "range": "900",
            "probability": "MAX强化后生效",
            "trigger": "25木材强化",
            "status": "PASS",
            "manual": False,
            "notes": "强化减少的是冷却，同时也缩短了单次护甲无视时间。",
            "bindings": [("n00X", "A0S3")],
            "script_lines": ["50986-50989"],
        },
    ],
    "魔石塔": [
        {
            "name": "双层灼烧",
            "scope": "1级与满级",
            "ability_ids": ["A0NL", "A0NM", "A078", "A077"],
            "effect": "1级同时装载600范围每秒40点的永久燃烧，以及400范围每秒20点的神石气息。满级同时装载600范围每秒2000点永久燃烧，以及400范围每秒800点神石气息。",
            "damage": "1级40/秒与20/秒；满级2000/秒与800/秒",
            "damage_type": "魔法",
            "cooldown": "持续生效",
            "range": "600与400",
            "probability": "持续生效",
            "trigger": "敌人进入范围",
            "status": "WARNING",
            "manual": True,
            "notes": "对象数据确认两种能力同时存在；是否在同一目标上完全叠加受游戏光环叠加规则影响，需实测，不直接相加成60或2800。",
            "bindings": [("n00Z", "A0NL"), ("n00Z", "A078"), ("n00Y", "A0NM"), ("n00Y", "A077")],
            "script_lines": [],
        },
        {
            "name": "切换提升塔类",
            "scope": "1级与满级",
            "ability_ids": ["A070"],
            "effect": "四种选择只保留一种：剑圣相关触发按魔石等级形成25%、50%、75%、100%的额外分支；天神相关伤害增幅10%、20%、30%、40%；炎魔每次攻击额外回魔0.5、1、1.5、2点；灵魂技能实际仅增加固定值，1级技能每档加15点，满级技能每档加80点。",
            "damage": "随所选塔类",
            "damage_type": "随所选塔类",
            "cooldown": "切换2秒",
            "range": "全玩家被动关系",
            "probability": "剑圣分支25%至100%；其余按对应技能",
            "trigger": "主动切换后持续生效",
            "status": "WARNING",
            "manual": True,
            "notes": "技能说明一处写深渊、一处写炎魔；脚本确认该变量直接增加炎魔回魔，同时也参与超级深渊分支。灵魂百分比说明与实际固定加值冲突。",
            "bindings": [("n00Z", "A070"), ("n00Y", "A070")],
            "script_lines": ["19049-19060", "20316-20316", "21103-21129", "22401-22538", "24249-24255"],
        },
        {
            "name": "神石气息群伤",
            "scope": "满级25木材强化",
            "ability_ids": ["A0FU", "A0NM"],
            "effect": "把满级400范围每秒800点的神石气息替换为1000范围每秒2000点；600范围每秒2000点的永久燃烧仍保留。",
            "damage": "神石气息2000点/秒；永久燃烧2000点/秒",
            "damage_type": "魔法",
            "cooldown": "持续生效",
            "range": "1000与600",
            "probability": "强化后持续生效",
            "trigger": "25木材强化",
            "status": "PASS",
            "manual": False,
            "notes": "不把两种持续伤害擅自相加。",
            "bindings": [("n00Y", "A0NM")],
            "script_lines": ["50979-50983"],
        },
    ],
    "巨箭塔": [
        {
            "name": "伤害等级",
            "scope": "1级与满级",
            "ability_ids": ["A0IB"],
            "effect": "伤害等级从0升到10，每次消耗2木材。内部技能等级比显示伤害等级高1，因此伤害计算使用内部等级减1。",
            "damage": "由双刃箭模式计算",
            "damage_type": "通用/强化伤害调用",
            "cooldown": "升级按钮1秒",
            "range": "不适用",
            "probability": "主动升级",
            "trigger": "点击升级且木材不少于2",
            "status": "PASS",
            "manual": False,
            "notes": "用户纠正后的正式名称为巨箭塔。",
            "bindings": [("n05I", "A0IB"), ("n05H", "A0IB")],
            "script_lines": ["25395-25406"],
        },
        {
            "name": "双刃箭",
            "scope": "1级与满级",
            "ability_ids": ["A0I8", "A0IA", "A0IB"],
            "effect": "每次触发消耗2魔法。单体模式额外伤害为伤害等级乘1500，并眩晕0.8秒；范围模式对200范围造成伤害等级乘250，不眩晕。模式切换冷却3秒。",
            "damage": "单体1500乘伤害等级；范围250乘伤害等级",
            "damage_type": "通用/强化；说明称无视护甲",
            "cooldown": "随普通攻击；切换3秒",
            "range": "单体；范围模式200",
            "probability": "魔法不少于2时每次攻击触发",
            "trigger": "普通攻击",
            "status": "WARNING",
            "manual": True,
            "notes": "脚本伤害调用为通用攻击加强化伤害；是否完全绕过护甲仍需游戏内核对，不能只凭说明写成绝对无视。",
            "bindings": [("n05I", "A0I8"), ("n05H", "A0I8"), ("n05I", "A0IA"), ("n05H", "A0IA")],
            "script_lines": ["20264-20300", "25379-25393"],
        },
        {
            "name": "伤害加深",
            "scope": "满级25木材强化",
            "ability_ids": ["A0I8"],
            "effect": "单体伤害提高为伤害等级乘3000；范围伤害提高为伤害等级乘400，范围由200提高到250。",
            "damage": "单体3000乘伤害等级；范围400乘伤害等级",
            "damage_type": "通用/强化；说明称无视护甲",
            "cooldown": "随普通攻击",
            "range": "单体；范围模式250",
            "probability": "强化后、魔法不少于2时每次攻击触发",
            "trigger": "25木材强化",
            "status": "PASS",
            "manual": False,
            "notes": "强化由塔的用户状态标记控制。",
            "bindings": [("n05H", "A0I8")],
            "script_lines": ["20268-20282", "51068-51070"],
        },
    ],
    "地精塔": [
        {
            "name": "火箭群",
            "scope": "1级与满级",
            "ability_ids": ["A0IC"],
            "effect": "魔法不足10时保持单体攻击；达到10时切换为1000范围、最多100个目标的弹幕攻击，并立即消耗10魔法。杀敌额外获得1魔法。",
            "damage": "沿用当前塔的普通攻击伤害",
            "damage_type": "混乱普通攻击",
            "cooldown": "随普通攻击",
            "range": "单体或1000",
            "probability": "魔法达到10时触发群攻",
            "trigger": "普通攻击",
            "status": "WARNING",
            "manual": True,
            "notes": "塔说明写“攻击全体敌人3次”，但对象数据只确认最多100个目标，未找到明确的3次计数。",
            "bindings": [("n05M", "A0IC"), ("n05J", "A0IC")],
            "script_lines": ["20524-20538", "25408-25418"],
        },
        {
            "name": "魔法恢复与MAX强化",
            "scope": "1级与满级",
            "ability_ids": ["A0ID"],
            "effect": "单位数据实际每秒回魔：1级0.5，满级1.5。满级25木材强化再增加2.5点/秒。",
            "damage": "不直接造成伤害",
            "damage_type": "不适用",
            "cooldown": "持续生效",
            "range": "不适用",
            "probability": "持续生效",
            "trigger": "单位自带回魔；MAX强化需25木材",
            "status": "WARNING",
            "manual": True,
            "notes": "游戏说明写等级对应每秒1/1.5/2点，与单位表的0.5/1/1/1.5不一致。",
            "bindings": [],
            "balance_fields": [("n05M", "regenMana"), ("n05J", "regenMana")],
            "script_lines": ["51061-51064"],
        },
        {
            "name": "机械强化",
            "scope": "满级",
            "ability_ids": ["A0IE"],
            "effect": "只要拥有地精塔MAX：神圣塔MAX攻击时追加当前魔法值乘以1加科技等级除以32的400范围伤害；扫射塔技能额外追加100乘炮击等级平方的200范围伤害。",
            "damage": "神圣：魔法值乘以（1加科技等级除以32）；扫射：100乘炮击等级平方",
            "damage_type": "通用/强化伤害调用",
            "cooldown": "随被增强攻击或技能",
            "range": "神圣400；扫射200",
            "probability": "拥有地精塔MAX时按对应技能触发",
            "trigger": "被增强塔攻击或施法",
            "status": "WARNING",
            "manual": True,
            "notes": "技能说明把神圣额外伤害简写为1倍魔法值；脚本还叠加科技等级除以32。是否完全无视护甲需实测。",
            "bindings": [("n05J", "A0IE")],
            "script_lines": ["18361-18365", "22799-22803"],
        },
    ],
    "深渊塔": [
        {
            "name": "深渊咆哮",
            "scope": "1级与满级",
            "ability_ids": ["A03U", "A03T"],
            "effect": "辅助塔每次攻击都会对目标周围100范围追加伤害。公式为90乘辅助塔等级乘深渊变量；1级深渊变量为1，满级为8，所以辅助塔1至4级时，1级深渊追加90/180/270/360，满级追加720/1440/2160/2880。腐蚀为穿刺，冰霜为魔法，暴击为普通，重击为混乱。",
            "damage": "1级90至360；满级720至2880",
            "damage_type": "按辅助塔：穿刺/魔法/普通/混乱",
            "cooldown": "随辅助塔普通攻击",
            "range": "100",
            "probability": "脚本主伤害路径为每次攻击",
            "trigger": "腐蚀、冰霜、暴击或重击塔普通攻击",
            "status": "WARNING",
            "manual": True,
            "notes": "塔说明写10%至18%概率、250至450范围；实际主伤害脚本没有该随机门槛，范围固定100。",
            "bindings": [("n015", "A03U"), ("n002", "A03T")],
            "script_lines": ["18692-18741", "21573-21590", "21607-21682", "22028-22049"],
        },
        {
            "name": "暴击塔Bingo",
            "scope": "满级",
            "ability_ids": ["A03T"],
            "effect": "暴击塔攻击时存在额外Bingo分支，实际造成300范围的80000乘倍率伤害；脚本写的是1/20随机条件，不是说明中的30%，也不是直接秒杀命令。",
            "damage": "80000乘倍率",
            "damage_type": "普通或通用，取决于超级深渊状态",
            "cooldown": "随暴击塔普通攻击",
            "range": "300",
            "probability": "脚本文字条件含1/20，但条件组合存在疑点",
            "trigger": "暴击塔普通攻击且深渊条件满足",
            "status": "WARNING",
            "manual": True,
            "notes": "条件中的或关系可能让普通MAX深渊绕过随机判断，必须游戏内实测后才能确定真实触发率。",
            "bindings": [("n002", "A03T")],
            "script_lines": ["18734-18761", "21596-21602", "22051-22068"],
        },
        {
            "name": "进化超级深渊",
            "scope": "满级可选进化",
            "ability_ids": ["A0EQ"],
            "effect": "需要11400金币，并受无主塔、4个辅助MAX和科技塔MAX等对象前置条件限制。进化后深渊变量设为10。说明写18%概率和450范围，但当前辅助伤害脚本仍使用100范围。",
            "damage": "90乘辅助塔等级乘10",
            "damage_type": "按辅助塔",
            "cooldown": "主动进化按钮3秒",
            "range": "脚本主伤害100；说明450",
            "probability": "脚本主伤害路径为每次攻击；说明18%",
            "trigger": "满足条件后主动进化",
            "status": "WARNING",
            "manual": True,
            "notes": "超级深渊不属于本次1级/满级主体统计，只作为满级技能出口保留。",
            "bindings": [("n002", "A0EQ")],
            "script_lines": ["24236-24258"],
        },
    ],
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="审计另类塔的1级、满级本体与技能效果")
    parser.add_argument("--artifacts", required=True, type=Path)
    parser.add_argument("--output-prefix", required=True, type=Path)
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def clean_name(value: str) -> str:
    return analyzer.strip_war3_color(value).strip()


def parse_slk_source_lines(path: Path, id_field: str) -> dict[str, dict[str, int]]:
    headers: dict[int, str] = {}
    rows: dict[int, dict[str, int]] = {}
    values: dict[int, dict[str, str]] = {}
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
        if x is None or value is None:
            continue
        if y is None:
            y = last_y
        else:
            last_y = y
        if y is None:
            continue
        if y == 1:
            headers[x] = value
            continue
        field = headers.get(x, str(x))
        rows.setdefault(y, {})[field] = line_number
        values.setdefault(y, {})[field] = value
    return {
        row_values[id_field]: rows[row_number]
        for row_number, row_values in values.items()
        if row_values.get(id_field)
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
            field = line.split("=", 1)[0]
            result.setdefault(current, {})[field] = line_number
    return result


def enabled_slots(weapon: dict[str, str]) -> list[int]:
    raw = weapon.get("weapsOn", "")
    mask = int(float(raw)) if raw else 0
    return [slot for slot, bit in ((1, 1), (2, 2)) if mask & bit]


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
    slots = enabled_slots(weapon)
    lines = weapon_lines.get(unit_id, {})
    if not slots:
        attack = "无普通攻击"
        attack_min = None
        attack_max = None
        attack_type = "不适用"
        interval = "不适用"
        attack_range = "不适用"
        status = "PASS"
        manual = False
        note = "攻击栏未启用；休眠攻击字段不作为实际攻击数据。"
        source_fields = ["unitWeapID"]
    else:
        if len(slots) != 1:
            raise ValueError(f"{unit_id} 启用了多个攻击栏，需新增多攻击栏处理: {slots}")
        slot = slots[0]
        damage = analyzer.calc_damage_range_for_slot(weapon, slot)
        if damage:
            left, right = damage.split("-", 1) if "-" in damage else (damage, damage)
            attack_min = int(left)
            attack_max = int(right)
            attack = left if left == right else damage
            status = "PASS"
            manual = False
            note = "按实际启用的攻击栏计算。"
        else:
            attack_min = None
            attack_max = None
            attack = "未找到"
            status = "WARNING"
            manual = True
            note = "攻击栏已启用，但基础伤害加值未显式设置，未按0或1擅自推断。"
        attack_type = analyzer.attack_type_text(weapon, slot) or "未找到"
        interval = analyzer.to_int_text(weapon.get(f"cool{slot}", "")) or "未找到"
        attack_range = analyzer.to_int_text(weapon.get(f"rangeN{slot}", "")) or "未找到"
        source_fields = [
            "unitWeapID",
            "weapsOn",
            f"dmgplus{slot}",
            f"dice{slot}",
            f"sides{slot}",
            f"atkType{slot}",
            f"cool{slot}",
            f"rangeN{slot}",
        ]
    record = {
        "classification": "另类塔",
        "tower_name": spec.name,
        "level": level,
        "unit_id": unit_id,
        "unit_name": clean_name(strings.get(unit_id, {}).get("Name", "")),
        "attack_min": attack_min,
        "attack_max": attack_max,
        "attack": attack,
        "attack_type": attack_type,
        "attack_interval": interval,
        "range": attack_range,
        "audit_status": status,
        "needs_manual_review": manual,
        "notes": note,
        "map_id": metadata["mapId"],
        "map_sha256": metadata["mapSha256"],
        "sources": [
            {
                "source_file": "Units__UnitWeapons.slk",
                "source_lines": {
                    field: lines.get(field) for field in source_fields if lines.get(field)
                },
                "evidence_type": "object_data",
            },
            {
                "source_file": "Units__CampaignUnitStrings.txt",
                "source_lines": {
                    "Name": string_lines.get(unit_id, {}).get("Name"),
                    "Ubertip": string_lines.get(unit_id, {}).get("Ubertip"),
                },
                "evidence_type": "game_text",
            },
        ],
    }
    actual = (attack, attack_type, interval, attack_range)
    expected = BODY_EXPECTED[unit_id]
    if actual != expected:
        raise AssertionError(f"{unit_id} 本体数据不一致: actual={actual}, expected={expected}")
    return record


def ability_source(
    ability_id: str,
    ability_lines: dict[str, dict[str, int]],
    ability_data_lines: dict[str, dict[str, int]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
) -> list[dict[str, Any]]:
    text_lines = ability_lines.get(ability_id, {})
    data_lines = ability_data_lines.get(ability_id, {})
    sources: list[dict[str, Any]] = [
        {
            "source_file": "Units__CampaignAbilityStrings.txt",
            "source_lines": {
                field: text_lines.get(field)
                for field in ("section", "Name", "Tip", "Ubertip")
                if text_lines.get(field)
            },
            "ability_id": ability_id,
            "evidence_type": "game_text",
        },
        {
            "source_file": "Units__AbilityData.slk",
            "source_lines": {
                field: data_lines.get(field)
                for field in ABILITY_FIELDS.get(ability_id, ())
                if data_lines.get(field)
            },
            "ability_id": ability_id,
            "evidence_type": "object_data",
        },
    ]
    if w3a_mods.get(ability_id):
        sources.append(
            {
                "source_file": "war3map.w3a",
                "source_line": None,
                "ability_id": ability_id,
                "evidence_type": "binary_object_data",
                "notes": "二进制对象文件没有文本行号",
                "fields": w3a_mods[ability_id],
            }
        )
    return sources


def build_skill_records(
    unit_abilities: dict[str, dict[str, str]],
    unit_ability_lines: dict[str, dict[str, int]],
    unit_balance_lines: dict[str, dict[str, int]],
    unit_string_lines: dict[str, dict[str, int]],
    ability_strings: dict[str, dict[str, str]],
    ability_lines: dict[str, dict[str, int]],
    ability_data: dict[str, dict[str, str]],
    ability_data_lines: dict[str, dict[str, int]],
    w3a_mods: dict[str, dict[str, list[dict[str, str]]]],
    script_line_count: int,
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for spec in TOWERS:
        for item in SKILLS[spec.name]:
            sources: list[dict[str, Any]] = []
            for ability_id in item["ability_ids"]:
                if ability_id not in ability_data:
                    raise ValueError(f"{spec.name} 未找到技能对象 {ability_id}")
                if ability_id not in ability_strings:
                    raise ValueError(f"{spec.name} 未找到技能文字 {ability_id}")
                sources.extend(
                    ability_source(
                        ability_id,
                        ability_lines,
                        ability_data_lines,
                        w3a_mods,
                    )
                )
            for unit_id, ability_id in item.get("bindings", []):
                abilities = unit_abilities.get(unit_id, {}).get("abilList", "").split(",")
                if ability_id not in abilities:
                    raise ValueError(f"{spec.name} {unit_id} 未绑定 {ability_id}")
                sources.append(
                    {
                        "source_file": "Units__UnitAbilities.slk",
                        "source_lines": {
                            "abilList": unit_ability_lines.get(unit_id, {}).get("abilList")
                        },
                        "tower_id": unit_id,
                        "ability_id": ability_id,
                        "evidence_type": "binding",
                    }
                )
            for unit_id in item.get("tower_text_ids", []):
                sources.append(
                    {
                        "source_file": "Units__CampaignUnitStrings.txt",
                        "source_lines": {
                            field: unit_string_lines.get(unit_id, {}).get(field)
                            for field in ("Name", "Ubertip")
                            if unit_string_lines.get(unit_id, {}).get(field)
                        },
                        "tower_id": unit_id,
                        "evidence_type": "game_text",
                    }
                )
            for unit_id, field in item.get("balance_fields", []):
                source_line = unit_balance_lines.get(unit_id, {}).get(field)
                if source_line is None:
                    raise ValueError(f"{spec.name} 未找到单位字段行号 {unit_id}.{field}")
                sources.append(
                    {
                        "source_file": "Units__UnitBalance.slk",
                        "source_lines": {field: source_line},
                        "tower_id": unit_id,
                        "evidence_type": "object_data",
                    }
                )
            for line_range in item["script_lines"]:
                start_text, end_text = line_range.split("-", 1)
                start = int(start_text)
                end = int(end_text)
                if start < 1 or end < start or end > script_line_count:
                    raise ValueError(f"脚本行号越界: {line_range}")
                sources.append(
                    {
                        "source_file": "war3map.j",
                        "source_line_start": start,
                        "source_line_end": end,
                        "evidence_type": "script_calculation",
                    }
                )
            records.append(
                {
                    "classification": "另类塔",
                    "tower_name": spec.name,
                    "skill_name": item["name"],
                    "scope": item["scope"],
                    "ability_ids": item["ability_ids"],
                    "effect": item["effect"],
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
    return records


def verify_w3a(w3a: dict[str, dict[str, list[dict[str, str]]]]) -> None:
    def value(ability_id: str, field: str, level: str) -> str | None:
        for item in w3a.get(ability_id, {}).get(field, []):
            if item.get("level") == level:
                return item.get("value")
        return None

    expected = {
        ("A02V", "Hfs1", "10"): "3300",
        ("A02V", "Hfs1", "11"): "7300",
        ("A02V", "adur", "10"): "4",
        ("A02V", "adur", "11"): "4",
        ("A07V", "Hbz5", "5"): "500",
        ("A07V", "Hbz5", "10"): "6000",
    }
    for key, expected_value in expected.items():
        actual = value(*key)
        if actual != expected_value:
            raise AssertionError(f"war3map.w3a 字段不一致 {key}: {actual} != {expected_value}")


def write_body_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    columns = (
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
        "source_refs",
    )
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            refs = []
            for source in row["sources"]:
                lines = sorted(
                    {line for line in source.get("source_lines", {}).values() if line}
                )
                refs.append(f"{source['source_file']}:{','.join(map(str, lines)) or '无文本行号'}")
            writer.writerow({**{key: row.get(key, "") for key in columns}, "source_refs": "；".join(refs)})


def write_skill_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    columns = (
        "classification",
        "tower_name",
        "skill_name",
        "scope",
        "effect",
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
        "source_refs",
    )
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            refs: list[str] = []
            for source in row["sources"]:
                if source["source_file"] == "war3map.j":
                    refs.append(
                        f"war3map.j:{source['source_line_start']}-{source['source_line_end']}"
                    )
                    continue
                lines = sorted(
                    {line for line in source.get("source_lines", {}).values() if line}
                )
                refs.append(f"{source['source_file']}:{','.join(map(str, lines)) or '无文本行号'}")
            writer.writerow({**{key: row.get(key, "") for key in columns}, "source_refs": "；".join(dict.fromkeys(refs))})


def write_markdown(
    path: Path,
    metadata: dict[str, Any],
    body_rows: list[dict[str, Any]],
    skill_rows: list[dict[str, Any]],
) -> None:
    body_by_tower: dict[str, dict[str, dict[str, Any]]] = {}
    skills_by_tower: dict[str, list[dict[str, Any]]] = {}
    for row in body_rows:
        body_by_tower.setdefault(row["tower_name"], {})[row["level"]] = row
    for row in skill_rows:
        skills_by_tower.setdefault(row["tower_name"], []).append(row)
    lines = [
        "# 另类塔原始数据审计",
        "",
        f"- 地图：{metadata['sourceFile']}",
        f"- 地图哈希：{metadata['mapSha256']}",
        f"- 解析时间：{metadata['parsedAt']}",
        "- 范围：9座另类塔，仅统计1级与满级本体，技能保留影响实际玩法的完整特效。",
        "- 规则：关闭的攻击栏不算普通攻击；说明文字与实际对象/脚本冲突时，以实际数据为主并标记人工核对。",
        "",
        "## 本体数据总表",
        "",
        "| 塔名 | 1级攻击 | 1级类型 | 1级间隔 | 1级范围 | 满级攻击 | 满级类型 | 满级间隔 | 满级范围 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for spec in TOWERS:
        level_one = body_by_tower[spec.name]["1级"]
        maximum = body_by_tower[spec.name]["满级"]
        lines.append(
            f"| {spec.name} | {level_one['attack']} | {level_one['attack_type']} | {level_one['attack_interval']} | {level_one['range']} | "
            f"{maximum['attack']} | {maximum['attack_type']} | {maximum['attack_interval']} | {maximum['range']} |"
        )
    lines.extend(["", "## 逐塔技能与特效", ""])
    for spec in TOWERS:
        lines.extend([f"### {spec.name}", ""])
        for row in skills_by_tower[spec.name]:
            review = "是" if row["needs_manual_review"] else "否"
            lines.extend(
                [
                    f"#### {row['skill_name']}（{row['scope']}）",
                    "",
                    row["effect"],
                    "",
                    f"- 伤害：{row['damage']}",
                    f"- 伤害类型：{row['damage_type']}",
                    f"- 冷却：{row['cooldown']}",
                    f"- 范围：{row['range']}",
                    f"- 概率：{row['probability']}",
                    f"- 触发：{row['trigger']}",
                    f"- 审计：{row['audit_status']}；可信度：{row['confidence']}；人工核对：{review}",
                    f"- 说明：{row['notes']}",
                    "",
                ]
            )
    warnings = [row for row in body_rows + skill_rows if row["audit_status"] == "WARNING"]
    lines.extend(
        [
            "## 完整性统计",
            "",
            f"- 另类塔：{len(TOWERS)}/9",
            f"- 本体记录：{len(body_rows)}/18",
            f"- 技能/机制记录：{len(skill_rows)}",
            f"- PASS：{sum(row['audit_status'] == 'PASS' for row in body_rows + skill_rows)}",
            f"- WARNING：{len(warnings)}",
            f"- FAIL：{sum(row['audit_status'] == 'FAIL' for row in body_rows + skill_rows)}",
            "",
            "## 重点异常",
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
            "- 本体攻击：Units__UnitWeapons.slk；塔名与升级关系：Units__CampaignUnitStrings.txt。",
            "- 技能中文说明：Units__CampaignAbilityStrings.txt。",
            "- 技能实际对象值：Units__AbilityData.slk 与 war3map.w3a。war3map.w3a 是二进制对象文件，没有文本行号。",
            "- 脚本触发、伤害公式、资源消耗和强化关系：war3map.j。",
            "- 每条具体来源和行号保存在同名JSON与CSV中，报告不粘贴脚本代码。",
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
    weapon_path = raw / "Units__UnitWeapons.slk"
    ability_strings_path = raw / "Units__CampaignAbilityStrings.txt"
    ability_data_path = raw / "Units__AbilityData.slk"
    unit_abilities_path = raw / "Units__UnitAbilities.slk"
    unit_balance_path = raw / "Units__UnitBalance.slk"
    script_path = raw / "war3map.j"

    strings = analyzer.parse_txt_sections(strings_path)
    weapons = analyzer.parse_slk(weapon_path)
    ability_strings = analyzer.parse_txt_sections(ability_strings_path)
    ability_data = analyzer.parse_slk(ability_data_path)
    unit_abilities = analyzer.parse_slk(unit_abilities_path)
    w3a_mods = parse_w3a_ability_mods(analyzer, raw)
    verify_w3a(w3a_mods)

    string_lines = parse_txt_source_lines(strings_path)
    weapon_lines = parse_slk_source_lines(weapon_path, "unitWeapID")
    ability_lines = parse_txt_source_lines(ability_strings_path)
    ability_data_lines = parse_slk_source_lines(ability_data_path, "alias")
    unit_ability_lines = parse_slk_source_lines(unit_abilities_path, "unitAbilID")
    unit_balance_lines = parse_slk_source_lines(unit_balance_path, "unitBalanceID")

    for spec in TOWERS:
        for current, following in zip(spec.chain, spec.chain[1:]):
            upgrades = [part.strip() for part in strings.get(current, {}).get("Upgrade", "").split(",") if part.strip()]
            if following not in upgrades:
                raise AssertionError(f"{spec.name} 升级链断开: {current} -> {following}; raw={upgrades}")

    body_rows: list[dict[str, Any]] = []
    for spec in TOWERS:
        body_rows.append(
            body_record(
                spec,
                "1级",
                spec.base_id,
                weapons,
                weapon_lines,
                strings,
                string_lines,
                metadata,
            )
        )
        body_rows.append(
            body_record(
                spec,
                "满级",
                spec.max_id,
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
        unit_balance_lines,
        string_lines,
        ability_strings,
        ability_lines,
        ability_data,
        ability_data_lines,
        w3a_mods,
        script_line_count,
    )
    document = {
        "schema_version": 1,
        "audit_type": "alternative_tower_level_one_maximum_and_skill_effects",
        "classification": "另类塔",
        "map": {
            key: metadata[key]
            for key in ("mapId", "mapSha256", "sourceFile", "parsedAt", "parserVersion")
        },
        "scope": {
            "tower_count": len(TOWERS),
            "body_record_count": len(body_rows),
            "skill_record_count": len(skill_rows),
            "levels": ["1级", "满级"],
        },
        "tower_links": [
            {
                "tower_name": spec.name,
                "level_one_unit_id": spec.base_id,
                "maximum_unit_id": spec.max_id,
                "upgrade_chain": list(spec.chain),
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
            "pass": sum(row["audit_status"] == "PASS" for row in body_rows + skill_rows),
            "warning": sum(row["audit_status"] == "WARNING" for row in body_rows + skill_rows),
            "fail": sum(row["audit_status"] == "FAIL" for row in body_rows + skill_rows),
            "manual_review": sum(bool(row["needs_manual_review"]) for row in body_rows + skill_rows),
        },
    }

    json_path = output_prefix.with_suffix(".json")
    md_path = output_prefix.with_suffix(".md")
    body_csv_path = output_prefix.with_name(output_prefix.name + "-body").with_suffix(".csv")
    skill_csv_path = output_prefix.with_name(output_prefix.name + "-skills").with_suffix(".csv")
    json_path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_body_csv(body_csv_path, body_rows)
    write_skill_csv(skill_csv_path, skill_rows)
    write_markdown(md_path, metadata, body_rows, skill_rows)
    print(
        json.dumps(
            {
                "tower_count": len(TOWERS),
                "body_record_count": len(body_rows),
                "skill_record_count": len(skill_rows),
                "pass": document["summary"]["pass"],
                "warning": document["summary"]["warning"],
                "fail": document["summary"]["fail"],
                "outputs": [str(md_path), str(json_path), str(body_csv_path), str(skill_csv_path)],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
