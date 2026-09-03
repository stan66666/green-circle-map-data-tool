import importlib.util
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


class UncertaintyParserRegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.common = load("build_common_fact_layer")
        cls.pets = load("build_pet_repository")
        cls.towers = load("build_player_tower_modules")
        cls.monsters = load("build_monster_repository")

    def test_resource_cost_is_player_data_not_source_metadata(self):
        for path in ("skill.actual.resource_cost", "ability.actual.resource_cost"):
            self.assertEqual(self.common.comparison_class(path), "player")
        for path in ("association.sourceItemId", "skill.source_file", "skill.needsManualReview", "artifact.hash"):
            self.assertEqual(self.common.comparison_class(path), "technical")

    def wind_script(self, variable="RenamedTower"):
        return f"""
function construction takes nothing returns nothing
if GetUnitTypeId(GetConstructedStructure())==$6E303431 then
set {variable}[GetConvertedPlayerId(GetTriggerPlayer())]=GetConstructedStructure()
endif
endfunction
function ordinaryTalent takes nothing returns nothing
if PetCount($6E303341,GetTriggerPlayer())==1 then
call UnitAddAbilityBJ($41303539,{variable}[GetConvertedPlayerId(GetTriggerPlayer())])
endif
endfunction
"""

    def test_wind_talent_follows_renamed_binding_and_current_bonus(self):
        for variable, bonus in (("Wv", ".8"), ("Wx", ".9"), ("RenamedTower", "0")):
            details, review = self.pets._exact_tower_details(
                self.pets.PET_SPEC_BY_ID["n03A"], "风行塔", "", self.wind_script(variable),
                {"A059": {"DataA1": bonus}}, {},
            )
            self.assertFalse(review)
            self.assertIn(f"{int(float(bonus) * 100)}%", details[0]["effect"])

    def test_wind_binding_does_not_cross_sibling_branches_or_other_towers(self):
        for script in (
            self.wind_script().replace("call UnitAddAbilityBJ", "else\ncall UnitAddAbilityBJ"),
            self.wind_script().replace("set RenamedTower", "else\nset RenamedTower"),
            self.wind_script().replace("$6E303431", "$6E303432"),
            self.wind_script().replace("$6E303341", "$6E303338"),
            self.wind_script().replace("$41303539,RenamedTower[", "$41303539,OtherTower["),
        ):
            self.assertFalse(self.pets._constructed_tower_talent_link(script, "n041", "n03A", "A059"))

    def test_actual_latest_map_wolf_wind_binding(self):
        path = ROOT / "app_data/maps/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw/war3map.j"
        self.assertTrue(self.pets._constructed_tower_talent_link(path.read_text(encoding="utf-8-sig"), "n041", "n03A", "A059"))

    def test_target_levels_are_preserved_and_blank_is_not_none(self):
        value = self.towers._ability_targets({"targs1": "ground,enemies", "targs2": "air,enemies"})
        self.assertIn("一级", value)
        self.assertIn("二级", value)
        self.assertIn("地面", value)
        self.assertIn("空中", value)
        self.assertEqual(self.towers._ability_targets({"targs1": "_", "targs": "_"}), "")
        self.assertIn("地面", self.towers._ability_targets({"targs": "ground"}))

    def test_stun_duration_is_not_a_damage_formula(self):
        text = "伤害模式[普通]，切换效果[晕眩敌人1秒]，下次造成[智力*10]伤害"
        self.assertEqual(self.towers.extract_damage_formulas(text), ["智力乘10"])
        self.assertIn("晕眩敌人1秒", self.towers.extract_duration(text))

    def test_secondary_bash_does_not_replace_main_clone_formulas(self):
        fields = self.towers._actual_skill_fields(
            ["A0WN", "A0SL"], {},
            {"A0WN": {"ubertip": "属性掌控造成[额外]/3的伤害；分身造成[额外]/6的伤害"}},
            {"A0SL": {"code": "AHbh", "levels": "1", "DataA1": "5", "DataC1": "25"}}, {},
        )
        self.assertIn("额外/3", fields["damage"])
        self.assertIn("额外/6", fields["damage"])
        self.assertIn("25", fields["ability:A0SL:damage"])

    def test_armor_deduction_has_an_effect_contract(self):
        text = "雷霆可以扣除敌人[4+上限另类个数乘4]点基础护甲"
        self.assertIn("effect", self.towers.expected_actual_fields([text]))
        self.assertTrue(self.towers.extract_effects(text))

    def test_resource_deduction_stays_in_its_ability_branch(self):
        text = """
function condition takes nothing returns boolean
return GetSpellAbilityId()==$41303031 or GetSpellAbilityId()==$41303032
endfunction
function action takes nothing returns nothing
if GetSpellAbilityId()==$41303031 then
call SetPlayerStateBJ(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_LUMBER,GetPlayerState(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_LUMBER)-3)
else
if GetSpellAbilityId()==$41303032 then
call SetPlayerStateBJ(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_GOLD,GetPlayerState(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_GOLD)-100)
endif
endif
call SetPlayerStateBJ(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_GOLD,GetPlayerState(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_GOLD)+50)
endfunction
function register takes nothing returns nothing
call TriggerRegisterAnyUnitEventBJ(T,EVENT_PLAYER_UNIT_SPELL_EFFECT)
call TriggerAddCondition(T,Condition(function condition))
call TriggerAddAction(T,function action)
endfunction
"""
        rules = self.towers.extract_script_rule_fields(text)
        self.assertEqual(rules["A001"]["resource_cost"], "地图内部扣除3木材")
        self.assertEqual(rules["A002"]["resource_cost"], "地图内部扣除100金币")

    def test_phoenix_dynamic_types_follow_tooltip_variable_and_damage_sink(self):
        path = ROOT / "app_data/maps/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw/war3map.j"
        text = path.read_text(encoding="utf-8-sig")
        for source in (text, text.replace("h0", "RenamedAttackType").replace("Pd", "RenamedTypeLabel").replace("UC", "RenamedHero")):
            rules = self.towers._dynamic_attack_type_rules(source)
            for ability in ("A0WW", "A0WX"):
                for name in ("普通", "穿刺", "魔法", "混乱", "普通伤害", "强化伤害"):
                    self.assertIn(name, rules[ability]["damage_type"])
                self.assertTrue(rules[ability]["_source_lines"])
            self.assertNotIn("A0WS", rules)
        changed_sink = text.replace("*Pu*Pv,h0,", "*Pu*Pv,UnrelatedType,")
        self.assertNotIn("A0WX", self.towers._dynamic_attack_type_rules(changed_sink))
        changed_type = text.replace("set h0=ATTACK_TYPE_MELEE", "set h0=ATTACK_TYPE_CHAOS")
        actual = self.towers._dynamic_attack_type_rules(changed_type)["A0WX"]["damage_type"]
        self.assertNotIn("普通", actual.split("；")[0])

    def test_bash_inherits_native_bonus_but_explicit_override_wins(self):
        for override, expected in (({}, "25"), ({"DataC1": "0"}, "0"), ({"DataC1": "80"}, "80")):
            data = {"code": "AHbh", "levels": "1", "DataA1": "30", "Dur1": "1", **override}
            merged = self.monsters._merge_ability_rows({"A0VY": data}, self.monsters.BASE_ABILITY_DEFAULTS, {})
            self.assertIn(f"额外造成{expected}点", self.monsters._actual_ability_effect_text(merged["A0VY"]))

    def test_inventory_uses_native_alias_and_respects_map_override(self):
        row = {"code": "AInv", "DataA1": "2", "DataB1": "1", "DataD1": "1", "DataE1": "1"}
        merged = self.monsters._merge_ability_rows({"Aihn": row}, {}, {})
        effect = self.monsters._actual_ability_effect_text(merged["Aihn"])
        self.assertIn("容量2格", effect)
        self.assertIn("不允许使用物品", effect)
        merged = self.monsters._merge_ability_rows({"Aihn": row}, {}, {"Aihn": {"inv3": [{"level": "1", "value": "1"}]}})
        self.assertNotIn("不允许使用物品", self.monsters._actual_ability_effect_text(merged["Aihn"]))
        merged = self.monsters._merge_ability_rows({"custom": row}, {}, {})
        self.assertNotIn("DataC1", merged["custom"])


if __name__ == "__main__":
    unittest.main()
