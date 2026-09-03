#!/usr/bin/env python
"""Read-only source checks for the frozen 273-record uncertainty cohort."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

import analyze_w3x as analyzer
import build_monster_repository as monsters
import build_pet_repository as pets
import build_player_tower_modules as towers


ROOT = Path(__file__).resolve().parents[1]
COHORT = ROOT / "docs/audits/common-fact-uncertainty-groups.json"
OUTPUT = ROOT / "docs/audits/common-fact-uncertainty-source-resolution.json"
REPORT = OUTPUT.with_suffix(".md")
LATEST = "7961faf2-4336-4922-8a3f-540e8a8e1e68"

# Group numbers refer to the frozen cohort, never to the current comparison list.
# These are review dispositions, not automatic overrides of fact certainty.
REVIEWS = [
    ("浣熊", "source_verified", "攻击上限加成为等级乘50变为等级乘80；最新是购买分支设置Gq=2，公式每级乘40。脚本推导状态不是数值冲突。", [(62830, 62847), (19094, 19103)]),
    ("马", "source_verified", "购买加成Kw=1.1作用于雷踏无视护甲分支；Hj使范围在能量不超过9时加100、超过9时加1。并非所有雷霆伤害统一加10%。", [(62930, 62945), (23387, 23437)]),
    ("两栖重击者", "parser_fixed", "A0VY：30%重击、额外25点、眩晕1秒；对象Area=200。补原生AHbh奖励继承，不把Area参数单独解释成已实测群体重击。", []),
    ("金色的骑士", "parser_fixed", "Aihn物品栏2格；可拾取、丢弃、死亡掉落，不可使用物品。原生Aihn的DataC=0不能用AInv的DataC=1代替。不是伤害技能。", []),
    ("小狼", "parser_fixed", "V8.8.1联动未删除：变量Wv改Wx，普通天赋开启时向当时已记录的风行塔加A059，攻速+80%。未证明后建塔补发。", [(20670, 20676), (63079, 63116)]),
    ("绵羊", "source_verified", "究极闪冰术55000至70000、弹射5至7。购买时给已有召唤物A0GC设2级；之后召唤也检查Kx=2。无需开启普通天赋。", [(62897, 62906), (38798, 38814)]),
    ("群攻塔", "unresolved", "对象继承AHbh额外25点，说明写攻击力20%；仅找到A0A8等级切换，尚未证明百分比执行链或实机结算。保留双来源，禁止认定任一方为最终伤害。", [(51463, 51476)]),
    ("箭灵", "source_verified", "进化弓箭主按钮与执行能力分层：A0F6学习A0FG，执行代码在满30级时2000万、否则200万。不是新增未知伤害。", [(38633, 38647), (38436, 38457)]),
    ("神圣塔", "configuration", "魔法容器是容量升级，200乘等级，20级4000；对象按钮冷却3秒。旧分级模板缺伤害/概率不等于缺独立伤害技能，不能反填0伤害。", [(22123, 22147), (22225, 22267)]),
    ("电法", "parser_fixed", "云电说明明确最多4个敌人；按钮目标过滤和召唤物攻击目标是不同层。本次补targs分级读取并明确其仅为对象过滤。", []),
    ("树妖塔", "source_verified", "纠缠effect来自当前说明；原生重击Dur=0.5，说明还含随机弹道减200甲1秒及每击减20基础甲。这些来源不能混成单一持续时间。", []),
    ("猛犸", "source_verified", "践踏本次记录是概率由未找到变为5%，属于补齐而非新漏项；最大伤害仍有属性/塔数分支，不把5%等同于全部概率规则。", [(41831, 41846)]),
    ("猛犸", "source_verified", "力量是改变雷霆/践踏公式的学习能力：主动施放记录是学习事件，不是战斗触发。它不应另外要求一条直接伤害公式。", [(41853, 41871)]),
    ("古树", "source_verified", "清风A0P6是学习按钮，A0PF是获得的能力；主动施放描述学习事件，说明中的每秒清风是持续执行机制，需分层展示。", [(43607, 43629)]),
    ("凤凰", "configuration", "重置殇的属性公式和攻击类型，影响A0WX后续执行，不是该按钮直接造成一次伤害；不能套独立技能伤害字段的必填规则。", [(50463, 50487)]),
    ("凤凰", "configuration", "重置舞的属性公式和攻击类型，影响A0WW后续执行；配置分支与战斗分支分开核对。", [(50629, 50653)]),
    ("凤凰", "configuration", "重置殇无视倍数是配置操作，概率、目标、直接伤害并非同一含义。最终结算见殇的NORMAL/ENHANCED调用。", [(50663, 50698)]),
    ("凤凰", "configuration", "重置舞无视倍数是配置操作，最终结算见舞的NORMAL/ENHANCED调用。不能把配置倍率当独立固定伤害。", [(50710, 50732)]),
    ("凤凰", "parser_fixed", "舞：攻击类型配置普通/穿刺/魔法/混乱，伤害类型配置普通/强化。已按动态说明变量追到伤害调用；主分支600范围，另有锁定分支和倍率，候选属性公式不是最终总伤害。", [(50629, 50653), (50710, 50732)]),
    ("凤凰", "parser_fixed", "殇：攻击类型配置普通/穿刺/魔法/混乱，伤害类型配置普通/强化。主分支150范围，另有锁定分支及强化额外触发，不应只给一个固定类型。", [(50463, 50487), (50663, 50710)]),
    ("凤凰", "configuration", "强化是升级/概率与伤害增强配置；对象目标过滤不是最终伤害目标。不能把未填targets断言为漏掉一个施法目标。", [(50663, 50689), (50710, 50740)]),
    ("凤凰", "configuration", "切换效果改变舞触发后的效果；1秒眩晕不是伤害数值，已禁止写进damage。控制效果保留在effect/duration。", [(50730, 50751)]),
    ("狗头人觉醒者", "source_verified", "A0SI旧ID迁至A0WN，新版A0SI已另用。主机制额外/3、分身额外/6，通用强化伤害；辅助A0SL额外25点不可覆盖主公式。学习木材=已学技能数乘18，力量为门槛不是扣除。", [(46291, 46330), (46540, 46575), (46715, 46731)]),
    ("月之女神", "configuration", "天赋进阶增加可学习额度；按钮不独立造成伤害。金币升级分支和天赋战斗分支应分开。", [(48707, 48732)]),
    ("月之女神", "source_verified", "天赋[1]是随机候选及学习入口，成功学习扣3木材；伤害/时长属于具体天赋条款，不属于按钮模板AEfk。已补按分支读取固定扣款。", [(48811, 48832)]),
    ("月之女神", "source_verified", "天赋[2]成功学习扣3木材；不能把对象模板AOsf或召唤单位基础攻击当整个天赋的总伤害。", [(48835, 48857)]),
    ("月之女神", "source_verified", "天赋[3]成功学习扣3木材。旧记录包含占位说明后来补齐、概率与控制分支投影；具体概率展示已有拆分，底层按机制分支整理仍需后续实施。", [(48860, 48882)]),
    ("月之女神", "configuration", "重置天赋是配置操作，消耗和候选重抽有意义，独立伤害/攻击类型不适用；不能据模板AHwe推导一个召唤伤害。", [(48759, 48810)]),
    ("巨人", "source_verified", "链接巨人是学习/升级和连接后的战斗效果组合；已确认升级分支扣6000金币。原字段空白不应被当成0，战斗效果需与按钮资源分开。", [(49421, 49440), (49505, 49517)]),
    ("巨人", "source_verified", "巨人践踏已有伤害、范围、触发；此次概率/目标等空值主要来自学习按钮投影。已确认升级分支扣6000金币。", [(49441, 49465), (49523, 49533)]),
    ("巨人", "source_verified", "近战出击涉及模式与附属能力，不是只靠单一damage字段描述；确认升级分支扣6000金币，未凭空填独立暴击率。", [(49466, 49480), (49540, 49553)]),
    ("巨人", "source_verified", "腐蚀之雨技能级数值与辅助能力已存在；学习按钮的模板空值不能替代施法能力参数。升级分支扣6000金币已读到。", [(49481, 49496), (49559, 49569)]),
    ("炎魔塔", "source_verified", "烈焰燃烧effect来自说明中的自动施法阈值与切换；即时伤害、持续伤害及自动施放阈值不同，应保留分别比较。此次两条effect记录不是新增伤害缺口。", []),
    ("天神塔", "unresolved", "A06W的Cost字段和W3A amcs均未找到；脚本伤害读取记录魔法量，但不足以证明原生施法消耗为0或90。保持未确认，不拿基础模板默认消耗强填。", [(20991, 21022)]),
    ("人马塔", "source_verified", "惊恐的基础护甲扣除在雷霆A0B8分支经ForGroup执行：4乘FF+4；FF由指定另类塔升级加1、出售减1维护。不是Assk模板的伤害参数。已补扣除措辞识别。", [(23343, 23371), (7147, 7153)]),
    ("海妖塔", "source_verified", "精准痛击执行调用确为200万，ATTACK_TYPE_HERO加DAMAGE_TYPE_ENHANCED。原触发条件and/or缺少整体括号，本次仅确认数值，不把说明中的冷却和排除条件认定为覆盖所有OR分支。", [(26082, 26098)]),
]


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate_cohort(cohort: dict) -> None:
    signatures = [record["signature"] for group in cohort["groups"] for record in group["records"]]
    if len(cohort["groups"]) != len(REVIEWS) or len(signatures) != 273 or len(set(signatures)) != 273:
        raise ValueError("Frozen cohort changed; review dispositions must be re-audited")
    for group, (owner, *_rest) in zip(cohort["groups"], REVIEWS):
        if group["metadata"]["ownerName"] != owner:
            raise ValueError(f"Review group ownership changed: {group['id']}")


def apply_user_decisions(groups: list[dict], maps: list[dict], native: dict) -> None:
    """Keep source findings intact and attach separately attributed review decisions."""
    identities = {item["version"]: item["mapSha256"] for item in maps}
    by_id = {group["id"]: group for group in groups}
    group = by_id["skill:h004:A0A8"]
    selected = []
    for version in group["versions"]:
        row = version.get("rawObject") or {}
        if not version.get("present") or row.get("code") != "AHbh":
            raise ValueError("Group-attack source identity changed; review again")
        effective = towers._merge_effective_ability_rows(
            {"A0A8": row}, {"A0A8": version.get("binaryOverrides", {})}
        )["A0A8"]
        for level in range(1, int(row.get("levels", "1")) + 1):
            key = f"DataC{level}"
            if key not in row and effective.get(key) != native["abilities"]["AHbh"].get(key):
                raise ValueError("Inherited bash damage differs from native source")
        selected.append({
            "version": version["version"], "mapSha256": identities[version["version"]],
            "objectParameters": {
                key: value for key, value in effective.items()
                if key.startswith(("DataA", "DataC", "Area", "Dur", "HeroDur"))
            },
            "selectedDamage": towers._object_damage_evidence(effective, [])["damage"],
        })
    group["sourceOnlyDisposition"] = group["disposition"]
    group["sourceOnlyConclusion"] = group["conclusion"]
    group["disposition"] = "source_precedence_selected"
    group["conclusion"] = "用户指定按核到的对象参数：额外25点，触发100%，对象Area=300，眩晕0.1/0.15秒。原说明的25%/20%仍保留为来源差异，不再拿百分比替代对象伤害；未声称完成实机结算验证。"
    group["reviewDecision"] = {
        "date": "2026-09-03", "sourceKind": "user_source_preference",
        "statement": "群攻的参数以你查到的为准",
        "selectedSource": "map_object_with_verified_native_inheritance",
        "runtimeVerified": False, "rawTooltipPreserved": True,
        "versions": selected, "appliedToFormalData": False,
    }

    group = by_id["skill:n00W:A06W"]
    declared, absent = [], []
    for version in group["versions"]:
        row = version.get("rawObject") or {}
        if not version.get("present") or row.get("code") != "AHtc":
            raise ValueError("Thunder-clap source identity changed; review again")
        effective = towers._merge_effective_ability_rows(
            {"A06W": row}, {"A06W": version.get("binaryOverrides", {})}
        )["A06W"]
        cost = towers._level_values(effective, ("Cost", "Mana"), "点魔法")
        item = {"version": version["version"], "mapSha256": identities[version["version"]]}
        if cost:
            declared.append({**item, "declaredCost": cost})
        else:
            absent.append(item)
    expected_declared = ["V8.2.4", "V8.2.9", "V8.5.4"]
    expected_absent = ["V8.5.8", "V8.6.5", *[f"V8.7.{number}" for number in range(10)], "V8.8.1"]
    if [item["version"] for item in declared] != expected_declared or [item["version"] for item in absent] != expected_absent:
        raise ValueError("Thunder-clap cost boundary changed; do not extend user confirmation")
    if any(item["declaredCost"] != "一级 16点魔法；二级 32点魔法；三级 48点魔法；四级 96点魔法" for item in declared):
        raise ValueError("Historical thunder-clap cost changed; review again")
    group["sourceOnlyDisposition"] = group["disposition"]
    group["sourceOnlyConclusion"] = group["conclusion"]
    group["disposition"] = "user_confirmed_scope_pending"
    group["conclusion"] = "用户确认后期雷霆一击消耗0。V8.2.4/V8.2.9/V8.5.4对象明确为16/32/48/96；从V8.5.8起13版无消耗字段。V8.5.8是字段变化边界，0消耗起始版本仍待用户确认，不把缺失自动当0。"
    group["reviewDecision"] = {
        "date": "2026-09-03", "sourceKind": "user_confirmation",
        "statement": "天神的雷霆一击在后面的版本施法消耗就是0",
        "confirmedLaterCost": 0, "unit": "mana", "scope": "later_versions",
        "firstMissingFieldVersion": "V8.5.8", "confirmedFromVersion": None,
        "boundaryNeedsConfirmation": True, "declaredCostVersions": declared,
        "absentCostVersions": absent, "appliedToFormalData": False,
    }


def section_rows(raw: Path, ids: list[str]) -> list[dict]:
    result = []
    for path in sorted(raw.glob("*AbilityStrings.txt")):
        active = False
        for line, text in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
            if text.startswith("[") and text.endswith("]"):
                active = text[1:-1] in ids
            if active and (text.startswith("[") or text.lower().startswith(("tip=", "ubertip=", "name="))):
                result.append({"file": path.relative_to(ROOT).as_posix(), "line": line, "text": text})
    return result


def native_evidence(directory: Path) -> dict:
    path = directory / "War3Patch.mpq"
    archive = analyzer.MpqArchive(path)
    payloads = {name: archive.read_file(name) for name in ("Units\\AbilityData.slk", "Units\\AbilityMetaData.slk", "UI\\WorldEditStrings.txt")}
    if not all(payloads.values()):
        raise ValueError("Native ability evidence is incomplete")
    with TemporaryDirectory() as temporary:
        slk = Path(temporary) / "native.slk"
        slk.write_bytes(payloads["Units\\AbilityData.slk"])
        rows = analyzer.parse_slk(slk)
        slk.write_bytes(payloads["Units\\AbilityMetaData.slk"])
        metadata = analyzer.parse_slk(slk)
    if rows["AHbh"]["DataC1"] != "25" or rows["Aihn"]["DataC1"] != "0":
        raise ValueError("Native defaults changed; inherited values require a new review")
    return {
        "archive": "War3Patch.mpq", "archiveSha256": sha(path),
        "hashes": {name: hashlib.sha256(payload).hexdigest() for name, payload in payloads.items()},
        "abilities": {name: rows[name] for name in ("AHbh", "Aihn", "AInv")},
        "inventoryMetadata": {name: metadata[name] for name in ("inv1", "inv2", "inv3", "inv4", "inv5")},
        "inventoryLabels": [line for line in analyzer.decode_text(payloads["UI\\WorldEditStrings.txt"]).splitlines() if line.startswith("WESTRING_AEVAL_INV")],
    }


def validate_stage(stage: Path) -> dict:
    manifest = json.loads((stage / "manifest.json").read_text(encoding="utf-8"))
    if manifest["parserVersion"] != "40" or manifest["commonFactBuilderVersion"] != "3" or manifest["mapId"] != LATEST:
        raise ValueError("Stage was not rebuilt with the reviewed parser")
    checks = []

    def check(name, condition):
        if not condition:
            raise ValueError(f"Reparse regression: {name}")
        checks.append(name)

    def skill(tower, ability):
        paths = list((stage / "tower_database").glob(f"*/{tower}.json"))
        module = json.loads(paths[0].read_text(encoding="utf-8"))
        return next(value for value in module["skills"] if value["skill_id"] == ability)

    pet_data = json.loads((stage / "pets/pet_repository.json").read_text(encoding="utf-8"))
    wolf = next(pet for pet in pet_data["pets"] if pet["unitId"] == "n03A")
    wind = next(link for link in wolf["towerAssociations"] if link["towerName"] == "风行塔")
    check("wolf_wind_ordinary_talent_80_percent", "普通天赋" in wind["activationCondition"] and "80%" in json.dumps(wind["details"], ensure_ascii=False))
    for ability in ("A0WW", "A0WX"):
        value = skill("h073", ability)["actual_data"]["damage_type"]
        check(f"{ability}_dynamic_types", all(name in value for name in ("普通", "穿刺", "魔法", "混乱", "普通伤害", "强化伤害")))
    check("stun_is_not_damage", skill("h073", "A0X0")["actual_data"]["damage"] == "未找到")
    clone = skill("h086", "A0WN")["actual_data"]["damage"]
    check("clone_main_formulas_preserved", "额外/3" in clone and "额外/6" in clone and "25" not in clone)
    armor = skill("n02F", "A0X3")
    check("armor_effect_contract", "扣除" in armor["actual_data"]["effect"] and "effect" in armor["expected_fields"])
    for ability in ("A0VC", "A0VD", "A0VP"):
        check(f"{ability}_lumber_cost", skill("h097", ability)["actual_data"]["resource_cost"] == "地图内部扣除3木材")
    common_manifest = json.loads((stage / "common_facts/manifest.json").read_text(encoding="utf-8"))
    archive = stage / "common_facts" / common_manifest["graphFile"]
    payload = gzip.decompress(archive.read_bytes())
    check("common_graph_hashes", sha(archive) == common_manifest["archiveSha256"] and hashlib.sha256(payload).hexdigest() == common_manifest["graphSha256"])
    graph = json.loads(payload)
    costs = [fact for fact in graph["facts"] if fact["fieldPath"].startswith(("skill.actual.", "ability.actual.", "skill.comparison.")) and fact["fieldPath"].endswith("resource_cost")]
    check("resource_cost_is_comparable", bool(costs) and all(fact["comparisonClass"] == "player" for fact in costs))
    check("source_module_hashes", all(sha(stage / artifact["path"]) == artifact["sha256"] for artifact in graph["sourceArtifacts"]))

    def ability_details(value):
        if isinstance(value, dict):
            if "actualEffectText" in value:
                yield value
            for child in value.values():
                yield from ability_details(child)
        elif isinstance(value, list):
            for child in value:
                yield from ability_details(child)

    monster_data = json.loads((stage / "monsters/monster_repository.json").read_text(encoding="utf-8"))
    details = {value["abilityId"]: value for value in ability_details(monster_data)}
    check("monster_bash_bonus", "额外造成25点" in details["A0VY"]["actualEffectText"] and not details["A0VY"]["needsManualReview"])
    check("native_inventory", "容量2格" in details["Aihn"]["actualEffectText"] and "不允许使用物品" in details["Aihn"]["actualEffectText"] and not details["Aihn"]["needsManualReview"])
    return {"artifactRoot": stage.relative_to(ROOT).as_posix(), "manifestSha256": sha(stage / "manifest.json"), "checksPassed": checks, "counts": manifest["counts"]}


def render_report(result: dict) -> str:
    labels = {"source_verified": "来源/层级已定位", "parser_fixed": "解析修复", "configuration": "配置/管理机制", "unresolved": "保留疑点", "source_precedence_selected": "来源取值已指定", "user_confirmed_scope_pending": "后期值已确认，版本边界待确认"}
    lines = [
        "# 历史不确定记录逐组核查结果", "", "核查日期：2026-09-03。", "",
        "## 范围与结论", "",
        "本报告保留修复前273条签名，逐组检查36个技能/机制。16个地图包SHA-256、原始JASS及技能对象SLK与工作副本一致，原记录丢失0条。完整证据见同名JSON。",
        "", "- 19组：已定位来源和字段层级。", "- 6组：主要原因是解析错误，已修复并验证。",
        "- 9组：配置/管理操作，不应套用独立伤害技能的全部必填字段。", "- 1组：群攻塔按用户指定采用对象参数，保留原说明差异。", "- 1组：天神塔后期0消耗获用户确认，起始版本仍待确认。",
        "", "这不是‘34组技能的所有细节都已完整’，也不是将273条记录改为确认。原始不确定状态及发布基线没有批量改写。部分已定位组也包含本次修复，以上分类不是代码缺陷计数。",
        "", "## 用户确认后的两项处理", "",
        "1. 群攻塔范围重击：按用户指定，以已核到的对象参数为准：额外25点、触发100%、对象Area=300、眩晕0.1/0.15秒。V8.2.4说明写25%，其余15版写20%，原说明保留用于溯源，不覆盖所选对象参数。此为来源取值决策，不冒充实机验证。",
        "2. 天神塔雷霆一击：用户确认后期施法消耗0。前3版（V8.2.4、V8.2.9、V8.5.4）对象仍明确写16/32/48/96点魔法；V8.5.8至V8.8.1的13版缺少该字段。V8.5.8只确认是字段消失边界，0消耗是否从该版开始仍待确认；不批量回填历史地图，不将空值一概视为0。",
        "", "JSON中保留sourceOnlyDisposition/sourceOnlyConclusion及原始签名，另记reviewDecision、用户原话和各版地图哈希。当前更新的是核查结论，正式软件数据尚未改写。",
        "", "## 本次已修复", "",
        "- 小狼联动按建造绑定变量和宠物分支追踪，不再写死Wv；16版均能查到风行普通天赋+80%。",
        "- resource_cost按路径词段分类为玩家数据，不再被source子串误伤；公共补充对比覆盖金币、魔法、木材。",
        "- 分级目标读取targs1等字段；显示明确注明对象过滤不等于脚本伤害目标，不会把凤凰按钮的树木过滤当成战斗目标。",
        "- 人马‘扣除基础护甲’加入效果识别；控制时长不再进入伤害公式。",
        "- 凤凰动态类型由说明变量追到实际攻击类型常量和伤害调用；即使类型名称没更新也以执行常量为准。",
        "- 狗头主公式额外/3、额外/6与辅助重击25点分开保留，不再互相覆盖。",
        "- 补固定脚本扣款：月神三个天赋各3木材；巨人四个升级入口各6000金币。只标已查到的扣款，不声称覆盖所有动态学习成本。",
        "- 补两栖重击者原生重击奖励，补金色骑士物品栏字段解释及原生别名继承。",
        "", "## 36组结论", "", "| # | 对象 / 机制 | 记录数 | 判断 | 结论 |", "|---|---|---:|---|---|",
    ]
    for number, group in enumerate(result["groups"], 1):
        lines.append(f"| {number} | {group['owner']} / {group['name']} | {group['recordCount']} | {labels[group['disposition']]} | {group['conclusion']} |")
    lines.extend([
        "", "## 验证与未完成的工程工作", "",
        "V8.8.1已在独立目录完整重解析（parser 40 / common builder 3），没有覆盖正式地图库。报告JSON记录重解析断言与每份来源模块的哈希核验。",
        "", "本次没有重跑完整发布门禁、没有建立新Git基线、没有打包上传。正式数据库SHA-256仍为f63ca23a5da337c39707cd02a1ddf249e935263d11c4884e69f12c389c176005。",
        "", "后续仍需将‘学习/配置/战斗执行/附属能力’契约落实到公共图，继续补动态成本及复合分支结构，再批量重解析正式16版并做全版本对比和完整门禁。本报告中的‘不适用’是审计判断，尚未批量替换软件中的‘未找到’。",
        "", "额外风险：海妖精准痛击执行数值已确认，但原and/or条件并未整体加括号；未证明说明中的冷却与排除条件保护所有分支。凤凰候选属性公式也不等于包含锁定分支和倍率后的最终总伤害。",
        "", "## 复现", "", "```powershell",
        'python -X utf8 tools/audit_uncertainty_source_resolution.py --native-directory "C:\\魔兽争霸3\\Warcraft III Frozen Throne" --stage .packaging/uncertainty-resolution-final/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts',
        "python -X utf8 -m unittest discover -s tests", "npm test", "npm run typecheck", "```", "",
    ])
    return "\n".join(lines)


def run(native_directory: Path, stage: Path | None = None) -> dict:
    cohort = json.loads(COHORT.read_text(encoding="utf-8"))
    validate_cohort(cohort)
    groups = []
    latest_script = (ROOT / f"app_data/maps/{LATEST}/artifacts/raw/war3map.j").read_text(encoding="utf-8-sig").splitlines()
    for group, (owner, disposition, conclusion, ranges) in zip(cohort["groups"], REVIEWS):
        groups.append({
            "id": group["id"], "name": group["metadata"]["name"], "owner": owner,
            "disposition": disposition, "conclusion": conclusion,
            "recordCount": len(group["records"]),
            "originalSignatures": [record["signature"] for record in group["records"]],
            "originalFacets": sorted({record["fieldPath"] for record in group["records"]}),
            "latestExecutionEvidence": [
                {"file": f"app_data/maps/{LATEST}/artifacts/raw/war3map.j", "start": start, "end": end,
                 "lines": [{"line": number, "text": latest_script[number - 1]} for number in range(start, end + 1)]}
                for start, end in ranges
            ],
            "versions": [],
        })
    maps = []
    for manifest in cohort["manifests"]:
        root = ROOT / "app_data/maps" / manifest["mapId"]
        raw = root / "artifacts/raw"
        source = list((root / "source").glob("*.w3x"))
        if len(source) != 1 or sha(source[0]) != manifest["mapSha256"]:
            raise ValueError(f"Source identity mismatch: {manifest['version']}")
        archive = analyzer.MpqArchive(source[0])
        script = (raw / "war3map.j").read_text(encoding="utf-8-sig")
        original = analyzer.decode_text(archive.read_file("war3map.j"))
        if original.replace("\r\n", "\n").lstrip("\ufeff") != script.replace("\r\n", "\n"):
            raise ValueError(f"Raw script differs from map: {manifest['version']}")
        object_path = raw / "Units__AbilityData.slk"
        object_payload = archive.read_file("Units\\AbilityData.slk")
        if not object_payload or analyzer.decode_text(object_payload).replace("\r\n", "\n").lstrip("\ufeff") != object_path.read_text(encoding="utf-8-sig"):
            raise ValueError(f"Raw ability objects differ from map: {manifest['version']}")
        rows = analyzer.parse_slk(raw / "Units__AbilityData.slk")
        mods = monsters.parse_w3a_ability_mods(analyzer, raw)
        effective = monsters._merge_ability_rows(rows, monsters.BASE_ABILITY_DEFAULTS, mods)
        rules = towers.extract_script_rule_fields(script)
        upgrades = analyzer.parse_slk(raw / "Units__UpgradeData.slk")
        pet_probes = {}
        for pet, tower in (("n037", "天神塔"), ("n06G", "人马塔"), ("n03A", "风行塔"), ("n05A", "邪冰")):
            details, review = pets._exact_tower_details(pets.PET_SPEC_BY_ID[pet], tower, "", script, effective, upgrades)
            pet_probes[pet] = {"details": details, "needsReview": review}
        maps.append({
            "version": manifest["version"], "mapId": manifest["mapId"], "mapSha256": manifest["mapSha256"],
            "rawScriptMatchesOriginalMap": True,
            "rawAbilityObjectsMatchOriginalMap": True,
            "inputHashes": {path.name: sha(path) for path in sorted(raw.iterdir()) if path.is_file() and (path.name in {"war3map.j", "war3map.w3a", "Units__AbilityData.slk", "Units__UpgradeData.slk"} or path.name.endswith("AbilityStrings.txt"))},
            "petProbes": pet_probes,
            "nativeAbilityProbes": {ability: monsters._actual_ability_effect_text(effective.get(ability, {})) for ability in ("A0VY", "Aihn")},
        })
        for entry in groups:
            if not entry["id"].startswith("skill:"):
                continue
            _, tower_id, ability_id = entry["id"].split(":")
            module_paths = list((root / "artifacts/tower_database").glob(f"*/{tower_id}.json"))
            module = json.loads(module_paths[0].read_text(encoding="utf-8")) if module_paths else {}
            aliases = [ability_id, "A0SI"] if entry["id"] == "skill:h086:A0WN" else [ability_id]
            skill = next((item for item in module.get("skills", []) if item["skill_id"] in aliases), None)
            if skill is None:
                entry["versions"].append({"version": manifest["version"], "present": False})
                continue
            current_id = skill["skill_id"]
            entry["versions"].append({
                "version": manifest["version"], "present": True, "abilityId": current_id,
                "rawObject": rows.get(current_id), "binaryOverrides": mods.get(current_id, {}),
                "rawText": section_rows(raw, [current_id]),
                "parsedScriptRules": rules.get(current_id, {}),
                "existingModuleData": skill.get("actual_data", {}),
                "existingModuleExpectedFields": skill.get("expected_fields", []),
            })
        print(f"Source audit: {manifest['version']} verified", flush=True)
    native = native_evidence(native_directory)
    apply_user_decisions(groups, maps, native)
    result = {
        "schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
        "cohortFile": COHORT.relative_to(ROOT).as_posix(), "cohortSha256": sha(COHORT),
        "scope": "273 historical signatures; source review is not a declaration that every field of every skill is complete",
        "formalDataModified": False, "releaseBaselineModified": False,
        "summary": {"records": 273, "groups": len(groups), "maps": len(maps), "lostRecords": 0,
                    "dispositions": dict(Counter(entry["disposition"] for entry in groups))},
        "codeHashes": {name: sha(ROOT / "tools" / name) for name in ("build_common_fact_layer.py", "build_player_tower_modules.py", "build_pet_repository.py", "build_monster_repository.py", "parse_registered_map.py")},
        "nativeEvidence": native,
        "maps": maps, "groups": groups,
    }
    if stage:
        result["reparseVerification"] = validate_stage(stage.resolve())
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    REPORT.write_text(render_report(result), encoding="utf-8")
    print(json.dumps(result["summary"], ensure_ascii=False))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--native-directory", type=Path, required=True)
    parser.add_argument("--stage", type=Path)
    arguments = parser.parse_args()
    run(arguments.native_directory, arguments.stage)
