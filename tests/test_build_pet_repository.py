import importlib.util
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_pet_repository.py"


def load_builder():
    spec = importlib.util.spec_from_file_location("build_pet_repository", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class BuildPetRepositoryTests(unittest.TestCase):
    def test_repository_scope_is_exactly_the_approved_twelve_pets(self):
        builder = load_builder()

        self.assertEqual(
            [spec.unit_id for spec in builder.PET_SPECS],
            [
                "n037", "n038", "n05P", "n03G", "n03A", "n039",
                "n03E", "n03J", "n05A", "n05B", "n06G", "n085",
            ],
        )
        self.assertNotIn("n086", {spec.unit_id for spec in builder.PET_SPECS})
        self.assertNotIn("n08F", {spec.unit_id for spec in builder.PET_SPECS})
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
        self.assertEqual(horse["ordinaryTalentEffect"], "普通天赋不增加糖果补贴")
        self.assertEqual(
            [level["effect"] for level in horse["candyLevels"]],
            ["每2秒补贴1金币", "每2秒补贴2金币", "每2秒补贴3金币", "每2秒补贴4金币"],
        )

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

    def test_latest_map_all_tower_links_have_specific_details(self):
        builder = load_builder()
        version_dir = ROOT / "app_data" / "maps" / "5af54bd3-b387-4ed6-982d-5cc1d3e5d355" / "artifacts"
        raw_dir = version_dir / "raw"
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

        self.assertEqual(len(associations), 17)
        self.assertTrue(all(entry["details"] for entry in associations))
        self.assertFalse(any("具体数值未找到" in detail["effect"] for entry in associations for detail in entry["details"]))
        self.assertFalse(any("某些" in entry["effect"] for entry in associations))
        self.assertFalse(any("提升炼金、幻影、龙鹰" in entry["effect"] for entry in associations))
        self.assertIn(
            "最低攻击系数额外增加6个百分点",
            next(entry for entry in associations if entry["towerName"] == "先知" and entry["details"][0]["label"] == "最低攻击")["details"][0]["effect"],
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
            with_hero[1]["details"],
            [{"label": "小鬼减速光环", "effect": "普通天赋由2级提高到3级，减速25% -> 27%"}],
        )


if __name__ == "__main__":
    unittest.main()
