import importlib.util
import sys
import unittest
from pathlib import Path

from exact_map_test_inputs import exact_raw


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_pet_repository.py"


def load_builder():
    spec = importlib.util.spec_from_file_location("build_pet_repository", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class BuildPetRepositoryTests(unittest.TestCase):
    def test_repository_scope_includes_all_three_random_pet_forms(self):
        builder = load_builder()

        self.assertEqual(
            [spec.unit_id for spec in builder.PET_SPECS],
            [
                "n037", "n038", "n05P", "n03G", "n03A", "n039",
                "n03E", "n03J", "n05A", "n05B", "n06G", "n085", "n086", "n08F",
            ],
        )
        self.assertEqual(sum(len(specs) for specs in builder.RANDOM_BRANCH_SPECS.values()), 6)
        self.assertEqual(builder.FROG_INCLUDED_ABILITY_ID, "A0RF")
        self.assertNotEqual(builder.FROG_INCLUDED_ABILITY_ID, "A0RL")

    def test_ability_pet_uses_four_candy_levels_without_rewriting_source_values(self):
        builder = load_builder()
        row = {
            "levels": "7",
            "DataA2": "-0.25",
            "DataA3": "-0.27",
            "DataA4": "-0.29",
            "DataA5": "-0.32",
            "DataA6": "-0.36",
            "DataA7": "-0.40",
            "Area2": "180",
        }

        pet = builder.build_ability_pet(builder.PET_SPEC_BY_ID["n039"], row)

        self.assertEqual(pet["ordinaryTalentEffect"], "降低周围敌人25%移动速度，范围180")
        self.assertEqual(
            [level["effect"] for level in pet["candyLevels"]],
            [
                "降低周围敌人27%移动速度，范围180",
                "降低周围敌人29%移动速度，范围180",
                "降低周围敌人32%移动速度，范围180",
                "降低周围敌人36%移动速度，范围180",
            ],
        )
        self.assertEqual(
            pet["conditionalEffect"],
            "场上有鬼时，普通天赋从27%开始；糖果四级依次为29%/32%/36%/40%。",
        )

    def test_script_pet_values_keep_null_and_zero_semantics(self):
        builder = load_builder()

        script = """
if ms($6E303542,GetOwningPlayer(GetTriggerUnit()))>=1 then
call SetUnitState(Ru[1],ConvertUnitState(18),I2R(Kr[1]*200))
else
if ms($6E303647,GetOwningPlayer(GetTriggerUnit()))>=1 then
set Ks=Ks+1
else
if ms($6E303835,GetOwningPlayer(GetTriggerUnit()))>=1 then
call DoNothing()
function subsidy takes nothing returns nothing
set H2=CountPlayersInForceBJ(M6)
call AdjustPlayerStateBJ(Hj*H2,LeaderboardGetIndexedPlayerBJ(H2,RI),PLAYER_STATE_RESOURCE_GOLD)
call AdjustPlayerStateBJ(Ks,LeaderboardGetIndexedPlayerBJ(H2,RI),PLAYER_STATE_RESOURCE_GOLD)
endfunction
function register takes nothing returns nothing
call TriggerRegisterTimerEventPeriodic(jV,2.)
call TriggerAddAction(jV,function subsidy)
endfunction
"""
        fish = builder.build_script_pet(builder.PET_SPEC_BY_ID["n05B"], script)
        horse = builder.build_script_pet(builder.PET_SPEC_BY_ID["n06G"], script)

        self.assertEqual(
            [level["effect"] for level in fish["candyLevels"]],
            [
                "宠物累计增加200点攻击力",
                "宠物累计增加600点攻击力",
                "宠物累计增加1200点攻击力",
                "宠物累计增加2000点攻击力",
            ],
        )
        self.assertEqual(
            fish["conditionalEffect"],
            "计入普通天赋后，总增攻依次为500/900/1500/2300点。",
        )
        self.assertEqual(
            horse["ordinaryTalentEffect"],
            "开启金币补贴：每2秒发放当前玩家数金币；重复获得不会翻倍",
        )
        self.assertEqual(
            [level["effect"] for level in horse["candyLevels"]],
            [
                "本匹小马累计使全场每次补贴+1金币",
                "本匹小马累计使全场每次补贴+2金币",
                "本匹小马累计使全场每次补贴+3金币",
                "本匹小马累计使全场每次补贴+4金币",
            ],
        )
        self.assertEqual(
            horse["conditionalEffect"],
            "每次补贴 = 当前玩家数 + 全场小马糖果累计升级次数；金币发给杀敌数最后一名玩家。",
        )

    def test_horse_disabled_weapon_configuration_is_not_reported_as_a_real_attack(self):
        builder = load_builder()
        balance = {"n06G": {"HP": "15", "defType": "medium", "def": "0", "spd": "350"}}
        weapon = {
            "n06G": {
                "atkType1": "hero",
                "cool1": "0.3",
                "dice1": "1",
                "dmgplus1": "15",
                "sides1": "1",
                "rangeN1": "300",
                "targs1": "ground,enemies,air",
                "weapTp1": "missile",
            },
        }

        body = builder._body_stats(builder.PET_SPEC_BY_ID["n06G"], balance, weapon)

        self.assertFalse(body["attackEnabled"])
        self.assertEqual(body["attackDamage"], "不攻击")
        self.assertEqual(body["attackType"], "不攻击")
        self.assertEqual(body["attackInterval"], "不攻击")
        self.assertEqual(body["attackRange"], "不攻击")
        self.assertEqual(body["attackTargets"], "不攻击")

    def test_common_rules_accept_obfuscated_variable_names_but_not_missing_evidence(self):
        builder = load_builder()
        script = """
if Kr[GetConvertedPlayerId(GetTriggerPlayer())]>=4 then
else
if Kv[GetConvertedPlayerId(GetTriggerPlayer())]>=2 then
if GetRandomInt(1,30)==10 then
else
if GetRandomInt(1,1+(Kr[GetConvertedPlayerId(GetTriggerPlayer())]+1)*(Kr[GetConvertedPlayerId(GetTriggerPlayer())]+1))==2 or Kt[GetConvertedPlayerId(GetTriggerPlayer())]>=Kr[GetConvertedPlayerId(GetTriggerPlayer())]*5+0 then
if GetRandomInt(1,100)<=15 and Kr[GetConvertedPlayerId(GetTriggerPlayer())]<4 then
"""

        rules = builder._common_rules(script)
        missing = builder._common_rules("")

        self.assertTrue(rules["scriptEvidenceComplete"])
        self.assertEqual(rules["maximumLevel"], 4)
        self.assertFalse(missing["scriptEvidenceComplete"])
        self.assertIsNone(missing["maximumLevel"])
        self.assertEqual(missing["stages"][0]["randomChance"], "未找到，需人工核对")

    def test_missing_script_effect_is_not_filled_from_a_newer_map(self):
        builder = load_builder()

        horse = builder.build_script_pet(builder.PET_SPEC_BY_ID["n06G"], "")

        self.assertEqual(horse["ordinaryTalentEffect"], "未找到")
        self.assertEqual(
            [level["effect"] for level in horse["candyLevels"]],
            ["未找到", "未找到", "未找到", "未找到"],
        )

    def test_tower_associations_are_built_from_current_map_text(self):
        builder = load_builder()
        items = {
            "I01Z": {
                "Description": "技能：攻击时重击敌人，增加天神和图腾塔的伤害",
            },
            "I022": {
                "Description": "技能：10%几率造成6倍伤害（天赋增加小狼60%攻击速度）/增加战神塔与狂狼塔某些伤害",
            },
            "I026": {
                "Description": "技能：释放雷霆一击。[提升邪冰、图腾]",
            },
        }
        auxiliary = "绵羊每级额外提升2%几率"
        script = """
set Gq[GetConvertedPlayerId(GetTriggerPlayer())]=2
set LX=2
set OR=I2R(GetUnitAbilityLevelSwapped($41303658,GetTriggerUnit()))*(40.*(10.+Dy[1]+DY[1]+Gq[1]))
set JQ=70
set JR=GetRandomInt(JL*(JQ+LX*3)/100,JL)
set Kx[GetConvertedPlayerId(GetTriggerPlayer())]=2
call UnitAddAbilityBJ($41305230,R4)
call SetUnitAbilityLevelSwapped($41304743,FirstOfGroup(g),2)
if GetUnitAbilityLevelSwapped($41304744,GetTriggerUnit())>=1 then
call SetUnitAbilityLevelSwapped($41304743,GetLastCreatedUnit(),2)
endif
"""
        ability_rows = {
            "A0R0": {"DataA1": "0.09"},
            "A0GC": {"DataA1": "55000", "DataA2": "70000", "DataB1": "5", "DataB2": "7"},
        }

        raccoon = builder.build_tower_associations(
            builder.PET_SPEC_BY_ID["n037"], items, "", script, ability_rows, {},
        )
        sheep = builder.build_tower_associations(
            builder.PET_SPEC_BY_ID["n05A"], items, auxiliary, script, ability_rows, {},
        )
        wolf = builder.build_tower_associations(
            builder.PET_SPEC_BY_ID["n03A"], items, "", "", {}, {},
        )

        self.assertEqual(
            [(entry["towerName"], entry["towerCategory"]) for entry in raccoon],
            [("天神塔", "成长塔"), ("图腾", "英雄塔")],
        )
        self.assertEqual(
            raccoon[0]["activationCondition"],
            "购买浣熊后立即作用于购买者的天神塔；无需普通天赋或糖果升级",
        )
        self.assertEqual(
            raccoon[0]["details"],
            [{"label": "增加攻击上限", "effect": "攻击上限额外增加：技能等级 × 80"}],
        )
        self.assertEqual(
            raccoon[1]["details"],
            [{"label": "普通攻击伤害下限", "effect": "随机伤害下限增加6个百分点；当前70%时变为76%"}],
        )
        self.assertEqual(
            [entry["effect"] for entry in wolf],
            ["具体效果", "具体效果"],
        )
        self.assertTrue(all(entry["needsManualReview"] for entry in wolf))
        self.assertEqual(
            [(entry["towerName"], entry["details"]) for entry in sheep],
            [
                ("邪冰", [{"label": "究极闪冰术", "effect": "召唤物的闪冰术伤害55000 -> 70000，弹射数量5 -> 7"}]),
                ("图腾", [{"label": "攻击速度", "effect": "额外增加9%攻击速度"}]),
                ("先知", [{"label": "命运", "effect": "每级触发最大攻击的概率由6%提高到8%"}]),
            ],
        )
        self.assertEqual(
            sheep[0]["activationCondition"],
            "购买绵羊后，已有的究极闪冰术召唤物立即强化；以后新召唤物也会读取该强化；无需普通天赋或糖果升级",
        )
        self.assertEqual(
            sheep[1]["activationCondition"],
            "获得绵羊联动时必须已有图腾；只强化当时的图腾，未找到后建图腾补发；无需普通天赋或糖果升级",
        )

    def test_latest_map_all_tower_links_have_specific_details(self):
        builder = load_builder()
        raw_dir = exact_raw("V8.7.9", (
            "war3map.j", "war3map.w3a", "Units__ItemStrings.txt",
            "Units__CampaignAbilityStrings.txt", "Units__CampaignUnitStrings.txt",
            "Units__AbilityData.slk", "Units__UpgradeData.slk",
        ))
        script = (raw_dir / "war3map.j").read_text(encoding="utf-8", errors="replace")
        items = builder.parse_string_sections(raw_dir / "Units__ItemStrings.txt")
        auxiliary = "\n".join(
            (raw_dir / name).read_text(encoding="utf-8", errors="replace")
            for name in ("Units__CampaignAbilityStrings.txt", "Units__CampaignUnitStrings.txt")
        )
        ability_rows = builder.monster_builder._merge_ability_rows(
            builder.monster_builder.analyzer.parse_slk(raw_dir / "Units__AbilityData.slk"),
            builder.monster_builder.BASE_ABILITY_DEFAULTS,
            builder.monster_builder.parse_w3a_ability_mods(builder.monster_builder.analyzer, raw_dir),
        )
        upgrade_rows = builder.monster_builder.analyzer.parse_slk(raw_dir / "Units__UpgradeData.slk")

        associations = [
            entry
            for spec in builder.PET_SPECS
            for entry in builder.build_tower_associations(
                spec, items, auxiliary, script, ability_rows, upgrade_rows,
            )
        ]

        self.assertEqual(len(associations), 18)
        self.assertTrue(all(entry["details"] for entry in associations))
        self.assertFalse(any("具体数值未找到" in detail["effect"] for entry in associations for detail in entry["details"]))
        self.assertFalse(any("某些" in entry["effect"] for entry in associations))
        self.assertFalse(any("提升炼金、幻影、龙鹰" in entry["effect"] for entry in associations))
        self.assertEqual(sum(entry["needsManualReview"] for entry in associations), 0)
        self.assertIn(
            "最低攻击系数额外增加6个百分点",
            next(entry for entry in associations if entry["towerName"] == "先知" and entry["details"][0]["label"] == "最低攻击")["details"][0]["effect"],
        )
        horse_link = next(entry for entry in associations if entry["towerName"] == "人马塔")
        self.assertEqual(
            horse_link["details"],
            [
                {"label": "雷踏无视护甲伤害", "effect": "伤害倍率1 -> 1.1（提升10%）"},
                {"label": "雷踏范围", "effect": "能量不超过9时增加100；能量超过9时增加1"},
            ],
        )
        self.assertFalse(horse_link["needsManualReview"])

        cow_link = next(entry for entry in associations if entry["towerName"] == "神牛")
        self.assertIn("普通天赋后", cow_link["details"][0]["effect"])
        self.assertIn("0.06", cow_link["details"][0]["effect"])
        self.assertEqual(
            cow_link["activationCondition"],
            "购买小牛后立即获得基础加成；普通天赋会把联动加成由0.03提高到0.06",
        )

        wind_link = next(
            entry for entry in associations
            if entry["towerName"] == "风行塔" and entry["sourceItemId"] == ""
        )
        self.assertEqual(
            wind_link["details"],
            [{"label": "普通天赋联动", "effect": "当时已存在的风行塔增加80%攻击速度"}],
        )
        self.assertEqual(
            wind_link["activationCondition"],
            "给小狼开启普通天赋时生效；当时必须已有风行塔，未找到后建补发链路",
        )

        seer_link = next(
            entry for entry in associations
            if entry["towerName"] == "先知" and entry["details"][0]["label"] == "命运"
        )
        self.assertFalse(seer_link["needsManualReview"])
        self.assertEqual(
            seer_link["details"],
            [{"label": "命运", "effect": "每级触发最大攻击的概率由6%提高到8%"}],
        )
        self.assertEqual(
            seer_link["activationCondition"],
            "购买绵羊后立即作用于购买者的先知；无需普通天赋或糖果升级",
        )

        sheep_totem = next(
            entry for entry in associations
            if entry["towerName"] == "图腾" and entry["sourceItemId"] == "I026"
        )
        self.assertIn("必须已有图腾", sheep_totem["activationCondition"])
        self.assertIn("未找到后建图腾补发", sheep_totem["activationCondition"])

        fish_link = next(entry for entry in associations if entry["towerName"] == "渔人")
        self.assertEqual(
            fish_link["details"],
            [
                {"label": "召唤大鱼概率", "effect": "购买者的召唤概率阈值增加4个百分点"},
                {"label": "大鱼数量上限", "effect": "全场前2次获得小鱼人时，每次使全局上限+2；普通天赋再使全局上限+1"},
            ],
        )

        dragonhawk_link = next(entry for entry in associations if entry["towerName"] == "龙鹰")
        self.assertEqual(
            dragonhawk_link["details"],
            [{"label": "随机技能强化", "effect": "天雷、轰雷、引雷、激电中随机1个，伤害计算等级额外+1；游戏说明称伤害增加10%"}],
        )

    def test_reverse_hero_link_requires_current_map_script_evidence(self):
        builder = load_builder()
        spec = builder.PET_SPEC_BY_ID["n039"]
        items = {"I021": {"Description": "技能：降低敌人移动速度，增加巫妖伤害"}}

        without_hero = builder.build_tower_associations(spec, items, "", "", {}, {})
        with_hero = builder.build_tower_associations(
            spec,
            items,
            "",
            "if my($6E303339,GetTriggerPlayer())==1 then\nif my($48303734,GetTriggerPlayer())==1 then",
            {"A0DK": {"DataA2": "-0.25", "DataA3": "-0.27"}},
            {},
        )

        self.assertEqual([entry["towerName"] for entry in without_hero], ["巫妖塔"])
        self.assertEqual([entry["towerName"] for entry in with_hero], ["巫妖塔", "鬼"])
        self.assertEqual(with_hero[1]["direction"], "英雄强化宠物")
        self.assertEqual(
            with_hero[1]["activationCondition"],
            "场上有鬼英雄，并给小鬼开启普通天赋时生效",
        )
        self.assertEqual(
            with_hero[1]["details"],
            [{"label": "小鬼减速光环", "effect": "普通天赋由2级提高到3级，减速25% -> 27%"}],
        )

    def test_pet_stage_labels_and_frog_random_branch_are_explicit(self):
        builder = load_builder()
        rows = {
            "A0QT": {"DataA1": "1.5", "Dur1": "1", "Cool1": "10"},
            "A0QS": {"DataA1": "10", "DataB1": "6"},
            "A0RF": {"DataA2": "140", "Dur2": "120", "DataA3": "160", "DataA4": "180", "DataA5": "200", "DataA6": "240"},
        }
        records = builder.build_pet_records(
            {spec.unit_id: {"HP": "15"} for spec in builder.PET_SPECS},
            {spec.unit_id: {"weapsOn": "1"} for spec in builder.PET_SPECS},
            rows,
            "",
            {},
            "",
            {},
        )
        by_name = {record["name"]: record for record in records}

        self.assertEqual(by_name["小牛"]["effectStageLabel"], "基础技能")
        self.assertEqual(by_name["小狼"]["effectStageLabel"], "基础技能")
        self.assertEqual(by_name["马"]["effectStageLabel"], "购买后生效")
        self.assertEqual(by_name["浣熊"]["effectStageLabel"], "普通天赋")
        self.assertIn("随机二选一", by_name["青蛙"]["conditionalEffect"])
        self.assertEqual([branch["abilityId"] for branch in by_name["青蛙"]["skillBranches"]], ["A0RF", "A0RL"])
        self.assertTrue(by_name["青蛙"]["needsManualReview"])


if __name__ == "__main__":
    unittest.main()
