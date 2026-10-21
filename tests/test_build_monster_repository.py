import importlib.util
import os
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_monster_repository.py"


def load_builder():
    spec = importlib.util.spec_from_file_location("build_monster_repository", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class BuildMonsterRepositoryTests(unittest.TestCase):
    def setUp(self):
        self.builder = load_builder()

    def test_wave_spell_damage_is_not_multiplied_by_visual_projectiles(self):
        for code in ('ANrf', 'AHbz'):
            value = self.builder._actual_ability_effect_text({
                'code': code, 'levels': '1', 'DataA1': '1', 'DataB1': '300',
                'DataC1': '20', 'DataD1': '0.5', 'DataE1': '5', 'DataF1': '100000',
            })
            self.assertIn('每波伤害', value)
            self.assertNotIn('每枚', value)
            self.assertNotIn('每块', value)

    def test_damage_formula_preserves_fractional_addition(self):
        value = self.builder._translate_damage_formula('10.+0.5', 'If', ['IX'], 'beastmaster')
        self.assertIn('0.5', value)

    def test_latest_pet_damage_sources_and_role_bindings(self):
        explicit_script = os.environ.get('GREEN_CIRCLE_TEST_MAP_SCRIPT')
        path = Path(explicit_script) if explicit_script else ROOT / 'app_data/maps/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/war3map.j'
        if not path.exists():
            if explicit_script:
                self.fail('显式指定的原图脚本不存在：' + str(path))
            self.skipTest('本机地图源文件不可用')
        script = path.read_text(encoding='utf-8')
        lines = script.splitlines()
        blocks = self.builder._function_blocks(script)
        all_effects = {}
        for role, ability in self.builder.CAPTURE_ABILITY_IDS.items():
            _, action = self.builder._capture_action(script, ability)
            effects = self.builder._pet_spell_damage_effects(role, blocks, action)
            all_effects[role] = effects
            self.assertEqual(len(effects), 7)
            for skill_effects in effects.values():
                for effect in skill_effects:
                    self.assertIn(effect['rawFormula'], lines[effect['sourceLine'] - 1])
            row = {'monsterId': 'test', 'retainedAbilities': [{
                'abilityId': 'A0MK', 'levelCount': 5, 'scriptDamageEffects': [],
            }]}
            pet = self.builder._pet_record(row, role, {}, effects)
            self.assertEqual(pet['retainedAbilities'][0]['scriptDamageEffects'][0]['formula'], effects['A0MK'][0]['formula'])
            self.assertEqual(row['retainedAbilities'][0]['scriptDamageEffects'], [])
        self.assertIn('25', all_effects['beastmaster']['A0MK'][0]['formula'])
        self.assertIn('第一只伏魔宝宝', all_effects['fumo']['A0MK'][0]['formula'])
        self.assertEqual(all_effects['beastmaster']['A0ML'][0]['centerText'], '以最近一次抓取时记录的主塔位置为中心')
        self.assertEqual(all_effects['fumo']['A0ML'][0]['centerText'], '以施法宝宝的位置为中心')

    def test_passive_stats_use_map_values_and_do_not_shift_missing_levels(self):
        result = self.builder._actual_ability_effect_text({
            'code': 'AEev', 'levels': '1', 'DataA1': '0.9',
        })
        self.assertIn('闪避概率90%', result)
        result = self.builder._actual_ability_effect_text({
            'code': 'AOae', 'levels': '2', 'DataA2': '-1', 'DataB2': '0.3',
        })
        self.assertIn('1级：移动速度加成未解析', result)
        self.assertIn('2级：移动速度加成-100%，攻击速度加成30%', result)
        self.assertNotIn('1级：移动速度加成-100%', result)
        rows = self.builder._merge_ability_rows(
            {'A000': {'code': 'Ainf', 'levels': '5', 'DataA4': '4'}}, {},
            {'A000': {'Inf1': [{'level': '5', 'value': '7'}]}},
        )
        self.assertEqual(rows['A000']['DataA5'], '7')

    def test_pet_high_level_fields_are_mapped_from_w3a(self):
        ability_data = {
            "A0DK": {"code": "AUau", "levels": "7", "DataA4": "-0.29"},
            "A0DM": {"code": "Aakb", "levels": "6", "DataA4": "0.35"},
        }
        w3a_mods = {
            "A0DK": {"Uau1": [{"level": "5", "value": "-0.32"}]},
            "A0DM": {"Akb1": [{"level": "5", "value": "0.42"}]},
        }

        rows = self.builder._merge_ability_rows(ability_data, {}, w3a_mods)

        self.assertEqual(rows["A0DK"]["DataA5"], "-0.32")
        self.assertEqual(rows["A0DM"]["DataA5"], "0.42")

    def test_approved_special_monsters_use_stable_unit_identities(self):
        self.assertEqual(
            self.builder.SPECIAL_MONSTER_IDS,
            {
                "n090",
                "h09H",
                "o005",
                "n094",
                "nenp",
                "nalb",
                "n091",
                "n09H",
                "earc",
                "n09J",
                "n07Y",
                "n083",
                "n07J",
                "n08P",
            },
        )

    def test_extracts_every_main_variant_extra_unit_and_dynamic_selector(self):
        script = """
function pickSpecial takes nothing returns nothing
if GetRandomInt(1,2)==1 then
set Uj=$6E303752
else
set Uj=$6E303753
endif
endfunction
function initSpecial takes nothing returns nothing
set VQ=CreateTrigger()
call TriggerAddAction(VQ,function pickSpecial)
endfunction
function waveOne takes nothing returns nothing
if GetRandomInt(1,2)==1 then
set Uj=$6E303851
else
set Uj=$6E62616E
endif
call CreateNUnitsAtLoc(1,$6E646D75,Player(11),Somewhere,bj_UNIT_FACING)
call CreateNUnitsAtLoc(1,$6E646D75,Player(11),Somewhere,bj_UNIT_FACING)
call DisplayTextToForce(GetPlayersAll(),"第一波开始")
endfunction
function waveTwo takes nothing returns nothing
set DB=2
call EnableTrigger(VQ)
call DisplayTextToForce(GetPlayersAll(),"第二波开始")
endfunction
""".strip()

        waves = self.builder.extract_wave_candidates(script)

        self.assertEqual([wave["waveNumber"] for wave in waves], [1, 2])
        first = waves[0]["candidates"]
        self.assertEqual(
            [(item["unitId"], item["appearance"]) for item in first],
            [("n08Q", "random_main"), ("nban", "random_main"), ("ndmu", "extra")],
        )
        second = waves[1]["candidates"]
        self.assertEqual(
            [(item["unitId"], item["appearance"]) for item in second],
            [("n07R", "random_main"), ("n07S", "random_main")],
        )

    def test_new_monster_rawcode_in_future_wave_is_collected_without_known_list(self):
        script = """
function futureWave takes nothing returns nothing
set DB=31
set Uj=$6E4E4557
call DisplayTextToForce(GetPlayersAll(),"第三十一波开始")
endfunction
""".strip()

        waves = self.builder.extract_wave_candidates(script)

        self.assertEqual(len(waves), 1)
        self.assertEqual(waves[0]["waveNumber"], 31)
        self.assertEqual(waves[0]["candidates"][0]["unitId"], "nNEW")

    def test_wave_candidate_probability_follows_nested_random_branches(self):
        script = """
function waveOne takes nothing returns nothing
if GetRandomInt(1,2)==1 then
if GetRandomInt(1,4)==1 then
set Uj=$6E303930
else
set Uj=$6E737062
endif
else
set Uj=$68726966
endif
call DisplayTextToForce(GetPlayersAll(),"第一波开始")
endfunction
""".strip()

        waves = self.builder.extract_wave_candidates(script)
        candidates = {item["unitId"]: item for item in waves[0]["candidates"]}

        self.assertEqual(
            candidates["n090"]["appearanceChance"],
            {
                "status": "exact",
                "scope": "static_uniform_independent_draw_model",
                "runtimeCertified": False,
                "numerator": 1,
                "denominator": 8,
                "percentText": "12.5%",
                "displayText": "出现概率 12.5%（1/8）",
                "source": "map_random_branch",
            },
        )
        self.assertEqual(candidates["nspb"]["appearanceChance"]["displayText"], "出现概率 37.5%（3/8）")
        self.assertEqual(candidates["hrif"]["appearanceChance"]["displayText"], "出现概率 50%（1/2）")

    def test_wave_candidate_probability_keeps_cross_wave_selector_state(self):
        script = """
function waveOne takes nothing returns nothing
if GetRandomInt(1,2)==1 then
set DC=1
else
set DC=0
endif
set Uj=$6E62616E
call DisplayTextToForce(GetPlayersAll(),"第一波开始")
endfunction
function waveTwo takes nothing returns nothing
if DC==1 then
if GetRandomInt(1,3)==1 then
set Uj=$6E303948
else
set Uj=$6E616E65
endif
else
set Uj=$75637279
endif
call DisplayTextToForce(GetPlayersAll(),"第二波开始")
endfunction
""".strip()

        waves = self.builder.extract_wave_candidates(script)
        second = {item["unitId"]: item for item in waves[1]["candidates"]}

        self.assertEqual(second["n09H"]["appearanceChance"]["displayText"], "出现概率 16.67%（1/6）")
        self.assertEqual(second["nane"]["appearanceChance"]["displayText"], "出现概率 33.33%（1/3）")
        self.assertEqual(second["ucry"]["appearanceChance"]["displayText"], "出现概率 50%（1/2）")

    def test_attack_forms_preserve_visible_and_hidden_configurations(self):
        weapon = {
            "weapsOn": "1",
            "atkType1": "normal",
            "dmgplus1": "9",
            "dice1": "1",
            "sides1": "3",
            "cool1": "1.2",
            "rangeN1": "100",
            "weapTp1": "normal",
            "targs1": "enemies,ground,air",
            "showUI1": "1",
            "atkType2": "magic",
            "dmgplus2": "19",
            "dice2": "1",
            "sides2": "1",
            "cool2": "2",
            "rangeN2": "500",
            "showUI2": "0",
        }

        forms = self.builder.build_attack_forms(weapon)

        self.assertEqual(len(forms), 2)
        self.assertEqual(forms[0]["attackType"], "普通")
        self.assertEqual(forms[0]["damage"], "10-12")
        self.assertTrue(forms[0]["isDisplayed"])
        self.assertEqual(forms[0]["targetText"], "敌人、地面、空中")
        self.assertEqual(forms[0]["weaponType"], "近战")
        self.assertEqual(forms[0]["enabledState"], "原始状态已启用")
        self.assertEqual(forms[1]["attackType"], "魔法")
        self.assertFalse(forms[1]["isDisplayed"])
        self.assertTrue(forms[1]["needsManualReview"])

    def test_attack_damage_uses_whichever_map_components_are_present(self):
        fixed_damage = self.builder.build_attack_forms(
            {
                "dmgplus1": "500",
                "cool1": "1",
                "rangeN1": "500",
                "atkType1": "magic",
            }
        )
        dice_damage = self.builder.build_attack_forms(
            {
                "dice1": "2",
                "sides1": "4",
                "cool1": "1",
                "rangeN1": "100",
                "atkType1": "normal",
            }
        )

        self.assertEqual(fixed_damage[0]["damage"], "500")
        self.assertEqual(dice_damage[0]["damage"], "2-8")

    def test_standard_unit_weapon_defaults_fill_only_fields_omitted_by_map(self):
        merged = self.builder.merge_unit_weapon_defaults(
            {
                "nbdm": {
                    "dice1": "1",
                    "sides1": "1",
                    "cool1": "1.35",
                    "rangeN1": "100",
                },
                "ugho": {"castbsw": "0.51"},
            }
        )

        self.assertEqual(merged["nbdm"]["dmgplus1"], "11")
        self.assertEqual(merged["nbdm"]["castpt"], "0.5")
        self.assertEqual(merged["nbdm"]["sides1"], "1")
        self.assertEqual(merged["ugho"]["castpt"], "0")

    def test_capture_eligibility_uses_map_level_hero_and_exclusion_rules(self):
        eligible = self.builder.capture_eligibility(
            "n08Q", {"level": "12", "Primary": "_"}
        )
        high_level = self.builder.capture_eligibility(
            "n08Q", {"level": "13", "Primary": "_"}
        )
        hero = self.builder.capture_eligibility(
            "Ntin", {"level": "10", "Primary": "INT"}
        )
        excluded = self.builder.capture_eligibility(
            "Udre", {"level": "10", "Primary": "_"}
        )

        self.assertTrue(eligible["eligible"])
        self.assertFalse(high_level["eligible"])
        self.assertEqual(high_level["reason"], "等级超过12级")
        self.assertFalse(hero["eligible"])
        self.assertEqual(hero["reason"], "英雄单位不能驯化")
        self.assertFalse(excluded["eligible"])
        self.assertEqual(excluded["reason"], "地图脚本明确排除")

    def test_pet_attack_variants_follow_first_capture_weapon_choices(self):
        forms = [
            {"slot": 1, "label": "攻击方式一", "attackType": "普通", "interval": "1"},
            {"slot": 2, "label": "攻击方式二", "attackType": "混乱", "interval": "1"},
        ]
        upgrades = {
            "R015": {"effect1": "renw", "base1": "1"},
            "R017": {"effect1": "renw", "base1": "2"},
            "R01F": {"effect1": "renw", "base1": "1"},
        }

        variants = self.builder.build_pet_attack_variants(
            {"upgrades": "R015,R017"},
            forms,
            upgrades,
            [("R015", "R017")],
            ["R01F"],
        )

        self.assertEqual(len(variants), 2)
        self.assertEqual(variants[0]["attackForms"][0]["attackType"], "普通")
        self.assertEqual(variants[1]["attackForms"][0]["attackType"], "混乱")
        self.assertEqual(variants[0]["chanceText"], "二选一，概率各50%")
        self.assertEqual(variants[0]["attackForms"][0]["operationalStatus"], "ready")

    def test_missing_attack_interval_makes_selected_weapon_branch_invalid(self):
        forms = [
            {"slot": 1, "targets": "ground,enemies", "interval": "1.75"},
            {"slot": 2, "targets": "ground,enemies", "interval": ""},
        ]
        upgrades = {
            "R019": {"effect1": "renw", "base1": "2"},
            "R01D": {"effect1": "renw", "base1": "1"},
        }

        audit = self.builder.build_pet_basic_attack_audit(
            {"upgrades": "R019,R01D"},
            forms,
            upgrades,
            [("R019", "R01D")],
            [],
            "odoc",
        )
        variants = self.builder.build_pet_attack_variants(
            {"upgrades": "R019,R01D"},
            forms,
            upgrades,
            [("R019", "R01D")],
            [],
        )

        self.assertEqual(audit["status"], "chance_wandering")
        self.assertEqual(audit["wanderingChance"], 50)
        self.assertEqual(variants[0]["attackForms"][0]["operationalStatus"], "invalid")
        self.assertIn("不会进行普通攻击", variants[0]["attackForms"][0]["operationalStatusText"])

    def test_attack_template_without_an_enabled_weapon_is_wandering(self):
        audit = self.builder.build_pet_basic_attack_audit(
            {"upgrades": "Rhar"},
            [
                {
                    "slot": 1,
                    "targets": "ground,structure,debris,air,item,ward",
                    "enabledState": "地图未直接标明",
                }
            ],
            {},
            [],
            [],
            "even",
        )

        self.assertEqual(audit["status"], "wandering")
        self.assertEqual(audit["wanderingChance"], 100)
        self.assertFalse(audit["manualConfirmed"])
        self.assertEqual(audit["manualDecisionStatus"], "pending_scope_verification")

    def test_random_air_only_branch_is_chance_wandering(self):
        audit = self.builder.build_pet_basic_attack_audit(
            {"upgrades": "R014,R01G"},
            [
                {"slot": 1, "targets": "enemies,ground,air", "interval": "1", "enabledState": "地图未直接标明"},
                {"slot": 2, "targets": "air", "interval": "1", "enabledState": "地图未直接标明"},
            ],
            {
                "R014": {"effect1": "renw", "base1": "2"},
                "R01G": {"effect1": "renw", "base1": "1"},
            },
            [("R014", "R01G")],
            [],
            "ufro",
        )

        self.assertEqual(audit["status"], "chance_wandering")
        self.assertEqual(audit["wanderingChance"], 50)
        self.assertFalse(audit["manualConfirmed"])
        self.assertEqual(audit["manualDecisionStatus"], "pending_scope_verification")

    def test_original_ground_attack_keeps_attacking_when_random_extra_slot_is_empty(self):
        audit = self.builder.build_pet_basic_attack_audit(
            {"upgrades": "R019,R01D"},
            [
                {"slot": 1, "targets": "ground,enemies,air", "interval": "1", "enabledState": "原始状态已启用"},
            ],
            {
                "R019": {"effect1": "renw", "base1": "2"},
                "R01D": {"effect1": "renw", "base1": "1"},
            },
            [("R019", "R01D")],
            [],
            "n09I",
        )

        self.assertEqual(audit["status"], "attacks")
        self.assertEqual(audit["wanderingChance"], 0)

    def test_unscoped_capture_confirmation_is_pending_when_level_is_missing(self):
        for unit_id in ("nder", "e004", "enec", "nalb"):
            result = self.builder.capture_eligibility(unit_id, {"Primary": "_"})
            self.assertIsNone(result["eligible"])
            self.assertEqual(result["source"], "needs_review")
            self.assertEqual(result["manualDecisionStatus"], "pending_scope_verification")

    def test_pet_record_adds_skill_cast_timing_without_changing_wave_record(self):
        monster = {
            "monsterId": "n08Q",
            "name": "蝙蝠",
            "attackForms": [],
        }

        pet = self.builder._pet_record(
            monster,
            "beastmaster",
            {"n08Q": {"castpt": "0.30", "castbsw": "0.51"}},
        )

        self.assertEqual(
            pet["skillCastTiming"],
            {"castPoint": "0.3", "castBackswing": "0.51"},
        )
        self.assertEqual(pet["role"], "beastmaster")
        self.assertNotIn("skillCastTiming", monster)
        self.assertNotIn("role", monster)

    def test_unit_record_keeps_source_model_path_for_player_facing_disambiguation(self):
        record = self.builder._unit_record(
            "e007",
            {"e007": {"file": r"Units\Creeps\PandarenBrewmaster\PandarenBrewmaster.mdl"}},
            {"e007": {"level": "2", "HP": "9000", "def": "10", "defType": "magic", "spd": "340"}},
            {"e007": {}},
            {},
            {},
            {},
            {},
            [],
            [],
            {"e007": {"Name": "小熊猫"}},
        )

        self.assertEqual(
            record["modelPath"],
            r"Units\Creeps\PandarenBrewmaster\PandarenBrewmaster.mdl",
        )

    def test_pet_record_preserves_missing_cast_timing_as_empty(self):
        pet = self.builder._pet_record(
            {"monsterId": "n08Q", "name": "蝙蝠"},
            "fumo",
            {},
        )

        self.assertEqual(
            pet["skillCastTiming"],
            {"castPoint": "", "castBackswing": ""},
        )

    def test_ability_detail_keeps_chinese_text_values_and_script_damage(self):
        detail = self.builder._ability_detail(
            "A001",
            {
                "A001": {
                    "levels": "2",
                    "Cool1": "3",
                    "Cool2": "2",
                    "Rng1": "600",
                    "Rng2": "700",
                    "Area1": "200",
                    "Area2": "300",
                    "targs1": "enemies,ground",
                    "targs2": "enemies,ground",
                }
            },
            {"A001": {"Tip": "火球", "Ubertip": "造成地图记录的火焰伤害。"}},
            script_damage_effects=[
                {
                    "formula": "随从等级 × 主塔智力",
                    "attackType": "混乱",
                    "damageType": "普通伤害",
                    "condition": "技能命中时",
                }
            ],
        )

        self.assertEqual(detail["name"], "火球")
        self.assertEqual(detail["cooldownText"], "1级 3秒；2级 2秒")
        self.assertEqual(detail["rangeText"], "1级 600；2级 700")
        self.assertEqual(detail["targetText"], "敌人、地面")
        self.assertEqual(detail["scriptDamageEffects"][0]["attackType"], "混乱")

    def test_w3a_level_five_values_are_merged_before_ability_summary(self):
        merged = self.builder._merge_ability_rows(
            {
                "A0PG": {
                    "alias": "A0PG",
                    "code": "AUdd",
                    "levels": "5",
                    "DataA1": "0.07",
                    "DataA2": "0.10",
                    "DataA3": "0.13",
                    "DataA4": "0.16",
                    "Cool1": "10",
                    "Cool2": "8",
                    "Cool3": "7",
                    "Cool4": "6",
                }
            },
            {"AUdd": {"DataB1": "1"}},
            {
                "A0PG": {
                    "Udd1": [{"level": "5", "value": "0.19"}],
                    "acdn": [{"level": "5", "value": "5"}],
                }
            },
        )

        self.assertEqual(merged["A0PG"]["DataA5"], "0.19")
        self.assertEqual(merged["A0PG"]["Cool5"], "5")
        self.assertEqual(merged["A0PG"]["DataB1"], "1")

    def test_death_and_decay_actual_effect_uses_map_percent_values(self):
        detail = self.builder._ability_detail(
            "A0PG",
            {
                "A0PG": {
                    "code": "AUdd",
                    "levels": "5",
                    "DataA1": "0.07",
                    "DataA2": "0.10",
                    "DataA3": "0.13",
                    "DataA4": "0.16",
                    "DataA5": "0.19",
                    "Dur1": "1",
                    "Dur2": "1",
                    "Dur3": "1",
                    "Dur4": "1",
                    "Dur5": "1",
                }
            },
            {
                "A0PG": {
                    "Tip": "死亡凋零",
                    "Ubertip": "对范围内敌人造成800点伤害。",
                }
            },
        )

        self.assertIn("最大生命值的7%/10%/13%/16%/19%魔法伤害", detail["actualEffectText"])
        self.assertIn("7%/10%/13%/16%/19%", detail["actualEffectText"])
        self.assertIn("最大生命值", detail["actualEffectText"])
        self.assertNotIn("损失", detail["actualEffectText"])
        self.assertNotIn("魔法百分比伤害：", detail["actualEffectText"])
        self.assertNotIn("800", detail["actualEffectText"])
        self.assertEqual(detail["description"], "对范围内敌人造成800点伤害。")

    def test_unverified_actual_effect_is_left_empty_instead_of_inventing_text(self):
        detail = self.builder._ability_detail(
            "A001",
            {"A001": {"code": "unknown", "levels": "1"}},
            {"A001": {"Tip": "地图技能", "Ubertip": "游戏内原说明。"}},
        )

        self.assertEqual(detail["description"], "游戏内原说明。")
        self.assertEqual(detail["actualEffectText"], "")
        self.assertTrue(detail["needsManualReview"])

    def test_retained_attack_abilities_expose_actual_object_damage_parameters(self):
        cases = {
            "Aflk": (
                {
                    "code": "Aflk",
                    "levels": "1",
                    "DataA1": "150",
                    "DataB1": "325",
                    "DataC1": "7",
                    "DataD1": "6",
                    "DataE1": "5",
                },
                ("7/6/5", "150", "325"),
            ),
            "Afsh": (
                {
                    "code": "Afsh",
                    "levels": "1",
                    "DataA1": "275",
                    "DataB1": "250",
                    "DataC1": "25",
                    "DataD1": "2000",
                    "DataE1": "12",
                },
                ("25/2000/12", "275", "250"),
            ),
            "Aroc": (
                {
                    "code": "Aroc",
                    "levels": "1",
                    "DataA1": "25",
                    "DataB1": "630",
                    "DataC1": "9",
                },
                ("25", "630", "9"),
            ),
            "Aadm": (
                {"code": "Aadm", "levels": "1", "DataB1": "300"},
                ("300", "召唤单位", "伤害"),
            ),
            "Aliq": (
                {
                    "code": "Aliq",
                    "levels": "1",
                    "DataA1": "8",
                    "Dur1": "3",
                },
                ("每秒8", "3秒", "伤害"),
            ),
            "Auco": (
                {
                    "code": "Auco",
                    "levels": "1",
                    "DataB1": "600",
                    "DataC1": "200",
                    "DataD1": "140",
                },
                ("600", "200", "140"),
            ),
        }

        for ability_id, (row, expected_parts) in cases.items():
            with self.subTest(ability_id=ability_id):
                actual = self.builder._actual_ability_effect_text(row)
                for expected in expected_parts:
                    self.assertIn(expected, actual)

    def test_unmodified_storm_bolt_damage_is_inherited_from_base_ability(self):
        merged = self.builder._merge_ability_rows(
            {
                "A0R7": {
                    "alias": "A0R7",
                    "code": "AHtb",
                    "levels": "3",
                    "Dur1": "5",
                    "Dur2": "10",
                    "Dur3": "15",
                    "Cool3": "8",
                }
            },
            {
                "AHtb": {
                    "DataA1": "100",
                    "DataA2": "225",
                    "DataA3": "350",
                    "Cool1": "9",
                    "Cool2": "9",
                    "Cool3": "9",
                }
            },
            {},
        )

        detail = self.builder._ability_detail(
            "A0R7",
            merged,
            {"A0R7": {"Tip": "风暴之锤", "Ubertip": "旧说明"}},
        )

        self.assertIn("100/225/350", detail["actualEffectText"])
        self.assertNotIn("下方", detail["actualEffectText"])
        self.assertEqual(detail["cooldownText"], "1级 9秒；2级 9秒；3级 8秒")

    def test_missing_intermediate_custom_level_is_not_filled_from_previous_level(self):
        merged = self.builder._merge_ability_rows(
            {
                "A01K": {
                    "alias": "A01K",
                    "code": "Asta",
                    "levels": "3",
                    "DataA1": "1",
                    "DataA2": "0.5",
                }
            },
            {"Asta": {"DataA1": "10"}},
            {},
        )

        self.assertEqual(merged["A01K"]["DataA1"], "1")
        self.assertEqual(merged["A01K"]["DataA2"], "0.5")
        self.assertNotIn("DataA3", merged["A01K"])

    def test_fumo_formula_names_the_first_pet_growth_value(self):
        formula = self.builder._translate_damage_formula(
            "I2R(GetUnitUserData(IZ)*GetHeroInt(Ua,false))/4.",
            "Ua",
            ["IZ", "Ib", "Ia"],
            "fumo",
        )

        self.assertEqual(formula, "第一只伏魔宝宝的成长值 × 主塔智力 ÷ 4")

    def test_beastmaster_random_damage_formula_expands_each_skill_level(self):
        detail = self.builder._ability_detail(
            "A0ML",
            {"A0ML": {"code": "ANrf", "levels": "5"}},
            {"A0ML": {"Tip": "火焰雨", "Ubertip": "召唤火焰雨。"}},
            script_damage_effects=[
                {
                    "formula": "随从等级 × 10至30随机值 × 主塔当前魔法",
                    "attackType": "普通",
                    "damageType": "无视护甲",
                    "condition": "技能释放时追加",
                    "areaText": "1200",
                    "delayText": "0.8秒",
                }
            ],
        )

        effect = detail["scriptDamageEffects"][0]
        self.assertEqual(
            effect["levelDamageText"],
            "1至5级追加伤害范围：主塔当前魔法 × 10至30/20至60/30至90/40至120/50至150。",
        )
        self.assertEqual(effect["areaText"], "1200")
        self.assertEqual(effect["delayText"], "0.8秒")

    def test_beastmaster_squared_damage_formula_expands_each_skill_level(self):
        detail = self.builder._ability_detail(
            "A0MM",
            {"A0MM": {"code": "ANbl", "levels": "5"}},
            {"A0MM": {"Tip": "暴风雪", "Ubertip": "召唤暴风雪。"}},
            script_damage_effects=[
                {
                    "formula": "随从等级 × 随从等级 × 3000",
                    "attackType": "普通",
                    "damageType": "无视护甲",
                    "condition": "技能释放时追加",
                    "areaText": "300",
                    "delayText": "0.8秒",
                }
            ],
        )

        self.assertEqual(
            detail["scriptDamageEffects"][0]["levelDamageText"],
            "1至5级追加伤害：3000/12000/27000/48000/75000。",
        )

    def test_pet_script_damage_keeps_map_area_and_delay_parameters(self):
        effects = self.builder._pet_spell_damage_effects(
            "beastmaster",
            [
                {"name": "PetCondition", "lines": ["return GetTriggerUnit()==IX"]},
                {
                    "name": "PetRegister",
                    "lines": [
                        "call TriggerAddCondition(t,Condition(function PetCondition))",
                        "call TriggerAddAction(t,function PetAction)",
                    ],
                },
                {
                    "name": "PetAction",
                    "lines": [
                        "if GetSpellAbilityId()==$41303031 then",
                        "call UnitDamagePointLoc(If,.8,1200.,Qu,I2R(GetUnitUserData(GetTriggerUnit()))*25.*GetUnitStateSwap(UNIT_STATE_MANA,If),ATTACK_TYPE_PIERCE,DAMAGE_TYPE_ENHANCED)",
                        "endif",
                    ],
                },
            ],
            {"lines": ["set IX=GetSpellTargetUnit()"]},
        )

        self.assertEqual(effects["A001"][0]["areaText"], "1200")
        self.assertEqual(effects["A001"][0]["delayText"], "0.8秒")
        self.assertEqual(effects["A001"][0]["condition"], "技能释放时追加")

    def test_random_skill_pool_follows_the_map_roll_variable_name(self):
        action = {
            "lines": [
                "function OldCaptureAction takes nothing returns nothing",
                "local integer IQ=GetRandomInt(1,2)",
                "if IQ==1 then",
                "call UnitAddAbilityBJ($41303031,GetSpellTargetUnit())",
                'call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,"该随从拥有技能：技能一")',
                "else",
                "if IQ==2 then",
                "call UnitAddAbilityBJ($41303032,GetSpellTargetUnit())",
                'call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,"该随从拥有技能：技能二")',
                "endif",
                "endif",
                "endfunction",
            ]
        }

        pool = self.builder._random_skill_pool(
            "beastmaster",
            action,
            {
                "A001": {"code": "AIat", "levels": "1", "DataA1": "10"},
                "A002": {"code": "AIat", "levels": "1", "DataA1": "20"},
            },
            {
                "A001": {"Tip": "技能一", "Ubertip": "技能一说明"},
                "A002": {"Tip": "技能二", "Ubertip": "技能二说明"},
            },
            {},
        )

        self.assertEqual([item["name"] for item in pool], ["技能一", "技能二"])
        self.assertEqual([item["chanceText"] for item in pool], ["声明随机池共2种；静态均匀独立抽样模型下本项权重1/2"] * 2)

    def test_additional_random_roll_is_separate_from_base_pool(self):
        action = {
            "startLine": 200,
            "lines": [
                "function CaptureAction takes nothing returns nothing",
                "local integer IP=GetRandomInt(1,2)",
                "if IP==1 then",
                "call UnitAddAbilityBJ($41303031,GetSpellTargetUnit())",
                'call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,"该随从拥有技能：技能一")',
                "endif",
                "if IP==2 then",
                "call UnitAddAbilityBJ($41303032,GetSpellTargetUnit())",
                'call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,"该随从拥有技能：技能二")',
                "endif",
                "if GetRandomInt(1,50)==2 then",
                "set IP=GetRandomInt(1,2)",
                "if IP==1 then",
                "call UnitAddAbilityBJ($41303031,GetSpellTargetUnit())",
                'call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,"该随从拥有技能：技能一")',
                "endif",
                "if IP==2 then",
                "call UnitAddAbilityBJ($41303032,GetSpellTargetUnit())",
                'call DisplayTimedTextToPlayer(GetTriggerPlayer(),0,0,5.,"该随从拥有技能：技能二")',
                "endif",
                "endif",
                "endfunction",
            ],
        }
        data = {
            "A001": {"code": "AIat", "levels": "1", "DataA1": "10"},
            "A002": {"code": "AIat", "levels": "1", "DataA1": "20"},
        }
        text = {
            "A001": {"Tip": "技能一", "Ubertip": "技能一说明"},
            "A002": {"Tip": "技能二", "Ubertip": "技能二说明"},
        }

        base = self.builder._random_skill_pool(
            "beastmaster", action, data, text, {}
        )
        bonus = self.builder._additional_random_skill_rolls(
            "beastmaster", action, data, text, {}
        )

        self.assertEqual([item["name"] for item in base], ["技能一", "技能二"])
        self.assertEqual(len(bonus), 1)
        self.assertEqual(bonus[0]["chance"]["displayText"], "额外随机技能判定 2%（1/50）")
        self.assertEqual(
            [item["name"] for item in bonus[0]["randomSkillPool"]],
            ["技能一", "技能二"],
        )

    def test_extracts_target_specific_bonus_skill_after_normal_random_skill(self):
        action = {
            "startLine": 100,
            "lines": [
                "function CaptureAction takes nothing returns nothing",
                "if GetRandomInt(1,3)==1 and GetUnitTypeId(GetSpellTargetUnit())==$68303758 then",
                "call UnitAddAbilityBJ($41304D4B,GetSpellTargetUnit())",
                "endif",
                "endfunction",
            ],
        }
        pool = [
            {"name": "雷霆一击", "abilities": [{"abilityId": "A0MK"}]},
            {"name": "火焰雨", "abilities": [{"abilityId": "A0ML"}]},
            {"name": "醉酒云雾", "abilities": [{"abilityId": "A0U7"}]},
        ]

        rows = self.builder._conditional_bonus_skills(
            "beastmaster",
            action,
            pool,
            {"A0MK": {"code": "AIat", "levels": "1", "DataA1": "10"}},
            {"A0MK": {"Tip": "雷霆一击", "Ubertip": "造成范围伤害。"}},
            {},
            {},
            {},
        )

        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["targetUnitId"], "h07X")
        self.assertEqual(rows[0]["abilityId"], "A0MK")
        self.assertEqual(rows[0]["abilityName"], "雷霆一击")
        self.assertEqual(rows[0]["chance"]["numerator"], 1)
        self.assertEqual(rows[0]["chance"]["denominator"], 3)
        self.assertEqual(rows[0]["sourceLine"], 101)
        self.assertIn("2/9", rows[0]["distinctSkillChanceText"])

        self.assertEqual(
            self.builder._conditional_bonus_skills(
                "beastmaster", {**action, "lines": ["function CaptureAction takes nothing returns nothing", "endfunction"]},
                pool, {}, {}, {}, {}, {},
            ),
            [],
        )

    def test_script_damage_types_are_expressed_by_armor_handling(self):
        self.assertEqual(
            self.builder.SCRIPT_DAMAGE_TYPE_ZH["DAMAGE_TYPE_ENHANCED"],
            "无视护甲",
        )
        self.assertEqual(
            self.builder.SCRIPT_DAMAGE_TYPE_ZH["DAMAGE_TYPE_NORMAL"],
            "不无视护甲",
        )

    def test_native_damage_profiles_cover_the_four_random_damage_skills(self):
        cases = {
            "A0MU": ({"code": "AUcs", "levels": "1", "DataA1": "500", "DataB1": "999999", "DataC1": "800", "DataD1": "300"}, "音波（Sonic）"),
            "A0MV": ({"code": "AOcl", "levels": "1", "DataA1": "200", "DataB1": "8", "DataC1": "0.15"}, "闪电（Lightning）"),
            "A0K9": ({"code": "AHbh", "levels": "1", "DataA1": "100", "DataC1": "5000", "Dur1": "1.2"}, "并入普通攻击"),
            "A0MT": ({"code": "ANbf", "levels": "1", "DataA1": "3000", "DataE1": "500", "Dur1": "5"}, "初始伤害为音波（Sonic）"),
        }
        for ability_id, (data, expected_type) in cases.items():
            detail = self.builder._ability_detail(
                ability_id,
                {ability_id: data},
                {ability_id: {"Tip": ability_id, "Ubertip": "造成伤害。"}},
            )
            self.assertIn(expected_type, detail["nativeDamageTypeText"])
            self.assertTrue(detail["nativeDamageBehaviorText"])
            self.assertIn("War3Patch.mpq", detail["nativeDamageSourceText"])
    def test_drunken_haze_skill_family_keeps_player_facing_relation(self):
        haze = self.builder._ability_detail(
            "A0U7",
            {"A0U7": {"code": "ANdh", "levels": "1"}},
            {"A0U7": {"Tip": "醉酒云雾", "Ubertip": "给目标施加醉酒云雾。"}},
        )
        breath = self.builder._ability_detail(
            "A0MT",
            {"A0MT": {"code": "ANbf", "levels": "1"}},
            {"A0MT": {"Tip": "火焰吐息", "Ubertip": "对目标呼出火焰。"}},
        )
        storm = self.builder._ability_detail(
            "A0R7",
            {"A0R7": {"code": "AHtb", "levels": "1"}},
            {"A0R7": {"Tip": "风暴之锤", "Ubertip": "投掷魔法锤。"}},
            script_damage_effects=[
                {
                    "formula": "随从等级 × 20",
                    "attackType": "英雄",
                    "damageType": "无视护甲",
                    "condition": "目标带有醉酒云雾时追加",
                }
            ],
        )

        self.assertIn("风暴之锤、火焰吐息和霜冻新星", haze["relationText"])
        self.assertIn("醉酒云雾", breath["relationText"])
        self.assertIn("额外触发一段伤害", storm["relationText"])

    def test_upgrade_choices_are_extracted_as_five_independent_pairs(self):
        action = {
            "lines": [
                "if GetRandomInt(1,2)==1 then",
                "call SetPlayerTechResearchedSwap($52303135,1,GetTriggerPlayer())",
                "else",
                "call SetPlayerTechResearchedSwap($52303137,1,GetTriggerPlayer())",
                "endif",
                "if GetRandomInt(1,2)==1 then",
                "call SetPlayerTechResearchedSwap($52303136,1,GetTriggerPlayer())",
                "else",
                "call SetPlayerTechResearchedSwap($52303141,1,GetTriggerPlayer())",
                "endif",
            ]
        }

        self.assertEqual(
            self.builder._upgrade_choice_pairs(action),
            [("R015", "R017"), ("R016", "R01A")],
        )

if __name__ == "__main__":
    unittest.main()
