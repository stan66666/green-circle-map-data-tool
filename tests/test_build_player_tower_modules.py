import importlib.util
import hashlib
import json
import re
import sqlite3
import sys
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_player_tower_modules.py"
from historical_artifact_inputs import (
    historical_artifacts, historical_connection, historical_maps_directory,
    historical_original, registered_maps,
)


def published_modules():
    return historical_artifacts('44034ea2-1d28-4bf0-9da3-549072827188') / 'player_profiles'


def load_builder():
    spec = importlib.util.spec_from_file_location("build_player_tower_modules", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class BuildPlayerTowerModulesBootstrapTests(unittest.TestCase):
    def test_player_tower_module_builder_exists(self):
        self.assertTrue(MODULE_PATH.exists(), "正式塔模块生成器尚未建立")


class BuildPlayerTowerModulesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.builder = load_builder()

    def published_player_roots(self):
        rows = registered_maps()
        map_roots = sorted(historical_artifacts(row['id']) / 'player_profiles' for row in rows)
        registered_map_ids = {row['id'] for row in rows}
        artifact_map_ids = {player_root.parents[1].name for player_root in map_roots}
        self.assertEqual(artifact_map_ids, registered_map_ids)
        return map_roots

    def test_inventory_excludes_sword_master_from_heroes(self):
        inventory = json.loads(
            (published_modules() / "player_profiles.json").read_text(encoding="utf-8")
        )

        self.assertEqual(len(inventory["hero_towers"]), 35)
        self.assertEqual(len(inventory["growth_towers"]), 17)
        self.assertEqual(len(inventory["classified_towers"]), 51)
        self.assertNotIn("h02S", {item["tower_id"] for item in inventory["hero_towers"]})
        self.assertIn("h05X", {item["tower_id"] for item in inventory["hero_towers"]})
        self.assertIn("h02S", {item["tower_id"] for item in inventory["growth_towers"]})

    def test_all_published_versions_include_alchemist_without_legacy_moon_backfill(self):
        legacy_without_moon = {
            "a8b28dcf-8d49-4986-bc8d-5fb002209a40",
            "b47f4674-19ce-44df-9579-f77b41bcd284",
        }
        map_roots = self.published_player_roots()

        for player_root in map_roots:
            inventory = json.loads(
                (player_root / "player_profiles.json").read_text(encoding="utf-8")
            )
            hero_ids = {item["tower_id"] for item in inventory["hero_towers"]}
            self.assertIn("h05X", hero_ids, player_root)
            if player_root.parents[1].name in legacy_without_moon:
                self.assertNotIn("h097", hero_ids, player_root)

    def test_all_published_versions_include_complete_fumo_family_summon_details(self):
        map_roots = self.published_player_roots()

        for player_root in map_roots:
            inventory = json.loads(
                (player_root / "player_profiles.json").read_text(encoding="utf-8")
            )
            fumo = next(
                item for item in inventory["hero_towers"] if item["tower_id"] == "h05Z"
            )
            family = next(
                item for item in fumo["skills"] if item["skill_key"] == "A0NG"
            )
            details = {item["key"]: item["value"] for item in family["detail_rows"]}

            self.assertEqual(len(details), 6, player_root)
            self.assertEqual(
                details["variant:火焰"],
                "攻击力 2000，攻击间隔 0.2秒，攻击距离 500，伤害范围 100",
            )
            self.assertEqual(
                details["variant:风暴"],
                "攻击力 6000，攻击间隔 0.6秒，攻击距离 800，伤害范围 150",
            )
            self.assertEqual(
                details["variant:大地"],
                "攻击力 13000，攻击间隔 1.2秒，攻击距离 300，伤害范围 450",
            )
            self.assertEqual(len(details["skill_pool"].split("、")), 18)
            self.assertEqual(details["family_talent"], "攻击力增加8000，攻击速度提高80%")
            self.assertEqual(details["capture_talent"], "攻击力增加15000，攻击速度提高150%")

    def test_published_versions_persist_fumo_details_in_tower_database(self):
        map_roots = self.published_player_roots()

        for player_root in map_roots:
            profile_document = json.loads(
                (player_root / "player_profiles.json").read_text(encoding="utf-8")
            )
            profile_fumo = next(
                item
                for item in profile_document["hero_towers"]
                if item["tower_id"] == "h05Z"
            )
            profile_family = next(
                item for item in profile_fumo["skills"] if item["skill_key"] == "A0NG"
            )
            database_document = json.loads(
                (
                    player_root.parent
                    / "tower_database"
                    / "hero_towers"
                    / "h05Z.json"
                ).read_text(encoding="utf-8")
            )
            database_family = next(
                item
                for item in database_document["skills"]
                if item["skill_id"] == "A0NG"
            )

            self.assertEqual(database_family["detail_rows"], profile_family["detail_rows"])
            for tower in (
                profile_document["hero_towers"]
                + profile_document["growth_towers"]
                + profile_document["classified_towers"]
            ):
                for skill in tower["skills"]:
                    if "detail_rows" in skill:
                        self.assertTrue(skill["detail_rows"], (player_root, skill["name"]))
                    if "comparison_detail_fields" in skill:
                        self.assertTrue(
                            skill["comparison_detail_fields"],
                            (player_root, skill["name"]),
                        )

    def test_all_published_versions_persist_prophet_soul_formulas_from_own_script(self):
        map_roots = self.published_player_roots()

        for player_root in map_roots:
            script_path = player_root.parent / "raw" / "war3map.j"
            expected = self.builder.extract_prophet_soul_absorb_details(
                script_path.read_text(encoding="utf-8", errors="replace")
            )
            self.assertTrue(expected, player_root)
            document = json.loads(
                (player_root / "player_profiles.json").read_text(encoding="utf-8")
            )
            prophet = next(
                item for item in document["hero_towers"] if item["tower_id"] == "h06T"
            )
            soul = next(
                item for item in prophet["skills"] if item["skill_key"] == "A0PT"
            )
            details = {item["key"]: item["value"] for item in soul["detail_rows"]}

            self.assertEqual(
                details,
                {
                    key: (
                        f"最小攻击：{expected[key]['min']}；"
                        f"最大攻击：{expected[key]['max']}"
                    )
                    for key in ("normal", "aura", "critical")
                },
                player_root,
            )

    def test_published_map_resolves_combat_units_and_intervals_for_all_heroes(self):
        inventory = json.loads(
            (published_modules() / "player_profiles.json").read_text(encoding="utf-8")
        )
        catalog = self.builder.load_unit_catalog(published_modules().parent)

        missing_units = []
        missing_intervals = []
        for tower in inventory["hero_towers"]:
            tower_id = tower["tower_id"]
            if not self.builder._hero_combat_unit_ids(tower_id, catalog):
                missing_units.append(tower_id)
            if not self.builder._hero_primary_attack_interval(tower_id, catalog):
                missing_intervals.append(tower_id)

        self.assertEqual(missing_units, [])
        self.assertEqual(missing_intervals, [])

    def test_player_text_removes_codes_and_keeps_chinese_values(self):
        text = "|cffffcc00风暴|r CD12秒 Max智力320 A0B4，20W伤害 ATTACK_TYPE_CHAOS"

        cleaned = self.builder.clean_player_text(text)

        self.assertEqual(cleaned, "风暴 冷却12秒 上限智力320，20万伤害 混乱伤害")
        self.assertIsNone(re.search(r"[A-Za-z]", cleaned))

    def test_hero_skill_fallback_excludes_builder_controls(self):
        skills, missing = self.builder.hero_skill_records(
            tower={
                "skills": [
                    {"ability_id": "A03C"},
                    {"ability_id": "A04B"},
                    {"ability_id": "A04D"},
                    {"ability_id": "A0TJ"},
                ]
            },
            profile={},
            player_record={},
            ability_texts={
                "A03C": {"tip": "random build"},
                "A04B": {"tip": "refund"},
                "A04D": {"tip": "query"},
                "A0TJ": {"tip": "infernal gift", "ubertip": "grant one random skill"},
            },
        )

        self.assertEqual(missing, 0)
        self.assertEqual([skill["skill_key"] for skill in skills], ["A0TJ"])

    def test_hero_combat_unit_map_uses_construct_and_registered_create_chains(self):
        script = """
function DirectAction takes nothing returns nothing
    if GetUnitTypeId(GetConstructedStructure())==$68303544 then
        call CreateNUnitsAtLoc(1,$48303543,GetOwningPlayer(GetTriggerUnit()),Zc,bj_UNIT_FACING)
    endif
endfunction
function RegisteredCondition takes nothing returns boolean
    return GetUnitTypeId(GetConstructedStructure())==$68303654
endfunction
function RegisteredAction takes nothing returns nothing
    call CreateNUnitsAtLoc(1,$48303653,GetOwningPlayer(GetTriggerUnit()),Zc,bj_UNIT_FACING)
endfunction
function WrappedCreate takes integer count,integer unitId,player owner,location where,real facing returns group
    return CreateNUnitsAtLoc(count,unitId,owner,where,facing)
endfunction
function WrappedCondition takes nothing returns boolean
    return GetUnitTypeId(GetConstructedStructure())==$68303352
endfunction
function WrappedAction takes nothing returns nothing
    call WrappedCreate(1,$48303550,GetOwningPlayer(GetTriggerUnit()),Zc,bj_UNIT_FACING)
    call WrappedCreate(1,$48303351,GetOwningPlayer(GetTriggerUnit()),Zc,bj_UNIT_FACING)
endfunction
function Init takes nothing returns nothing
    call TriggerAddCondition(t,Condition(function RegisteredCondition))
    call TriggerAddAction(t,function RegisteredAction)
    call TriggerAddCondition(u,Condition(function WrappedCondition))
    call TriggerAddAction(u,function WrappedAction)
endfunction
function UnrelatedCatalog takes nothing returns nothing
    call SetPlayerTechMaxAllowedSwap($68303544,0,p)
    call CreateNUnitsAtLoc(1,$48303939,p,Zc,bj_UNIT_FACING)
endfunction
"""

        mappings = self.builder._build_hero_combat_unit_map(script)

        self.assertEqual(mappings["h05D"], ["H05C"])
        self.assertEqual(mappings["h06T"], ["H06S"])
        self.assertEqual(mappings["h03R"], ["H05P", "H03Q"])
        self.assertNotIn("H099", mappings["h05D"])

    def test_fixed_hero_rule_follows_named_unlock_trigger_and_keeps_membership(self):
        script = """
function UnlockCondition takes nothing returns boolean
    return GetSpellAbilityId()==$41305641
endfunction
function UnlockAction takes nothing returns nothing
    call UnitRemoveAbilityBJ($41305641,GetTriggerUnit())
    call UnitAddAbilityBJ($4130414F,GetTriggerUnit())
    call UnitAddAbilityBJ($41305731,GetTriggerUnit())
    call UnitAddAbilityBJ($41395030,GetTriggerUnit())
    call UnitAddAbilityBJ($41303939,GetLastCreatedUnit())
endfunction
function Init takes nothing returns nothing
    call TriggerAddCondition(t,Condition(function UnlockCondition))
    call TriggerAddAction(t,function UnlockAction)
endfunction
"""
        rules = self.builder.extract_fixed_hero_rules(
            script,
            {
                "A0VA": {"tip": "召唤固定英雄(R)"},
                "A0AO": {"tip": "龙鹰(F)"},
                "A0W1": {"tip": "月之女神(W)"},
                "A9P0": {"tip": "凤凰塔(G)"},
                "A099": {"tip": "无关技能"},
            },
        )

        self.assertEqual(len(rules), 1)
        self.assertEqual(rules[0]["trigger_ability_id"], "A0VA")
        self.assertEqual(
            [(item["ability_id"], item["name"]) for item in rules[0]["members"]],
            [("A0AO", "龙鹰"), ("A0W1", "月之女神"), ("A9P0", "凤凰塔")],
        )
        self.assertNotIn("A099", {item["ability_id"] for item in rules[0]["members"]})

    def test_fumo_family_summon_extracts_berserk_cats_and_separates_talents(self):
        class FakeAnalyzer:
            @staticmethod
            def visible_attack_slots(_weapon):
                return [1]

            @staticmethod
            def calc_damage_range_for_slot(weapon, _slot):
                return weapon["attack"]

            @staticmethod
            def to_int_text(value):
                return str(value)

        script = """
function FamilyCondition takes nothing returns boolean
    return GetSpellAbilityId()==$41304E47
endfunction
function FamilyAction takes nothing returns nothing
    call CreateNUnitsAtLoc(1,$6E303843,p,l,0.)
    call CreateNUnitsAtLoc(1,$6E303844,p,l,0.)
    call CreateNUnitsAtLoc(1,$6E303845,p,l,0.)
    if IQ==7 then
        call UnitAddAbilityBJ($41304D58,GetLastCreatedUnit())
        call UnitAddAbilityBJ($41304E30,GetLastCreatedUnit())
        call DisplayTimedTextToPlayer(p,0,0,5.,"该随从拥有技能：加强天赋")
    endif
    call DisplayTimedTextToPlayer(p,0,0,5.,"该随从拥有技能：咆哮")
    call DisplayTimedTextToPlayer(p,0,0,5.,"该随从拥有技能：火焰雨")
endfunction
function CaptureAction takes nothing returns nothing
    if IQ==7 then
        call UnitAddAbilityBJ($41304D59,GetSpellTargetUnit())
        call UnitAddAbilityBJ($41304D5A,GetSpellTargetUnit())
        call DisplayTimedTextToPlayer(p,0,0,5.,"该随从拥有技能：加强天赋")
    endif
endfunction
function Init takes nothing returns nothing
    call TriggerAddCondition(t,Condition(function FamilyCondition))
    call TriggerAddAction(t,function FamilyAction)
endfunction
"""
        catalog = {
            "analyzer": FakeAnalyzer(),
            "weapons": {
                "n08C": {
                    "attack": "2000-2000",
                    "cool1": "0.2",
                    "rangeN1": "500",
                    "Farea1": "100",
                },
                "n08D": {
                    "attack": "6000-6000",
                    "cool1": "0.6",
                    "rangeN1": "800",
                    "Farea1": "150",
                },
                "n08E": {
                    "attack": "13000-13000",
                    "cool1": "1.2",
                    "rangeN1": "300",
                    "Farea1": "450",
                },
            },
            "ui": {},
            "strings": {
                "n08C": {"Name": "狂暴的火焰"},
                "n08D": {"Name": "狂暴的风暴"},
                "n08E": {"Name": "狂暴的大地"},
            },
            "ability_data": {
                "A0MX": {"code": "AIat", "DataA1": "8000"},
                "A0N0": {"code": "AIas", "DataA1": "0.8"},
                "A0MY": {"code": "AIat", "DataA1": "15000"},
                "A0MZ": {"code": "AIas", "DataA1": "1.5"},
            },
        }

        details = self.builder.extract_fumo_family_summon_details(script, catalog)

        self.assertEqual(
            details["variants"],
            [
                {
                    "name": "火焰",
                    "attack": "2000",
                    "attack_interval": "0.2秒",
                    "attack_range": "500",
                    "damage_area": "100",
                },
                {
                    "name": "风暴",
                    "attack": "6000",
                    "attack_interval": "0.6秒",
                    "attack_range": "800",
                    "damage_area": "150",
                },
                {
                    "name": "大地",
                    "attack": "13000",
                    "attack_interval": "1.2秒",
                    "attack_range": "300",
                    "damage_area": "450",
                },
            ],
        )
        self.assertEqual(details["skill_names"], ["加强天赋", "咆哮", "火焰雨"])
        self.assertEqual(details["family_talent"], "攻击力增加8000，攻击速度提高80%")
        self.assertEqual(details["capture_talent"], "攻击力增加15000，攻击速度提高150%")

    def test_prophet_soul_absorb_extracts_normal_aura_and_critical_ranges(self):
        script = """
function SoulAction takes nothing returns nothing
    if GetSpellAbilityId()==$41305054 then
        if GetUnitAbilityLevelSwapped($41303431,target)>=1 then
            if GetRandomInt(1,20)==3 then
                set minimum=GetRandomInt(GetUnitAbilityLevelSwapped($41305053,u)*145+100,GetUnitAbilityLevelSwapped($41305053,u)*145+100)
                set maximum=GetRandomInt(GetUnitAbilityLevelSwapped($41305053,u)*145+100,GetUnitAbilityLevelSwapped($41305053,u)*180+100)
            else
                set minimum=GetRandomInt(GetUnitAbilityLevelSwapped($41305053,u)*50+50,GetUnitAbilityLevelSwapped($41305053,u)*120+50)
                set maximum=GetRandomInt(GetUnitAbilityLevelSwapped($41305053,u)*50+50,GetUnitAbilityLevelSwapped($41305053,u)*140+50)
            endif
        else
            if GetRandomInt(1,20)==5 then
                set minimum=GetRandomInt(GetUnitAbilityLevelSwapped($41305053,u)*80+80,GetUnitAbilityLevelSwapped($41305053,u)*110+80)
                set maximum=GetRandomInt(GetUnitAbilityLevelSwapped($41305053,u)*170+50,GetUnitAbilityLevelSwapped($41305053,u)*200+50)
            endif
        endif
    endif
endfunction
"""

        details = self.builder.extract_prophet_soul_absorb_details(script)

        self.assertEqual(
            details,
            {
                "normal": {
                    "min": "（吸收个数＋1）×110＋80",
                    "max": "（吸收个数＋1）×200＋50",
                },
                "aura": {
                    "min": "（吸收个数＋1）×120＋50",
                    "max": "（吸收个数＋1）×140＋50",
                },
                "critical": {
                    "min": "（吸收个数＋1）×145＋100",
                    "max": "（吸收个数＋1）×180＋100",
                },
            },
        )

    def test_hero_stats_use_default_combat_unit_attack_interval(self):
        class FakeAnalyzer:
            @staticmethod
            def unit_data_row(unit_id, *_args):
                return {"攻击间隔": {"H060": "0.98", "H05S": "1"}.get(unit_id, "")}

        catalog = {
            "analyzer": FakeAnalyzer(),
            "ui": {},
            "balance": {},
            "weapons": {},
            "strings": {},
            "hero_combat_units": {"h05R": ["H060", "H05S"]},
        }
        tower = {
            "tower_id": "h05R",
            "tower_name": "猛犸",
            "unit_data": {"attack_interval": "1.5", "raw_fields": {}},
        }

        stats = self.builder.tower_stat_record(tower, "hero", catalog)

        self.assertEqual(stats["attackInterval"], "1 秒")

    def test_hero_actual_fields_keep_alternate_form_and_use_default_interval(self):
        class FakeAnalyzer:
            @staticmethod
            def unit_data_row(unit_id, *_args):
                return {
                    "名称": {"H060": "猛犸强化形态", "H05S": "猛犸"}.get(unit_id, ""),
                    "攻击间隔": {"H060": "0.98", "H05S": "1"}.get(unit_id, ""),
                }

            @staticmethod
            def visible_attack_slots(_weapon):
                return []

        catalog = {
            "analyzer": FakeAnalyzer(),
            "ui": {},
            "balance": {},
            "weapons": {"H060": {}, "H05S": {}},
            "strings": {},
            "hero_combat_units": {"h05R": ["H060", "H05S"]},
        }

        fields = self.builder._actual_base_unit_fields(
            {"tower_id": "h05R", "tower_name": "猛犸"}, "hero", catalog
        )
        form_fields = self.builder._actual_unit_form_fields("h05R", "hero", catalog)

        self.assertEqual(fields["unit.attack_interval"], "1")
        self.assertEqual(form_fields["unit.form:H060:attack_interval"], "0.98")
        self.assertFalse(any(key.startswith("unit.form:H05S:") for key in form_fields))

    def test_skill_name_uses_named_switch_instead_of_first_color_state(self):
        name = self.builder.choose_skill_name(
            {
                "A0TW": {
                    "name": "DYH----------\u5207\u6362",
                    "tip": "\u7eff,\u9ec4,\u6a59,\u7ea2",
                }
            },
            "A0TW",
            [],
            1,
        )

        self.assertEqual(name, "\u5207\u6362")

    def test_skill_name_uses_named_switch_for_long_state_labels(self):
        name = self.builder.choose_skill_name(
            {
                "A0X0": {
                    "name": "--------------------切换效果",
                    "tip": "切换效果加速,切换效果晕眩,切换效果加强,切换效果减甲",
                }
            },
            "A0X0",
            [],
            1,
        )

        self.assertEqual(name, "切换效果")

    def test_dynamic_runtime_text_becomes_structured_actual_skill_data(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "主动使用，消耗80点魔法，冷却12秒，30%概率对150范围内敌人"
                                "造成150范围[智力乘30]点魔法伤害并眩晕3秒。"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertEqual(fields["damage"], "智力乘30")
        self.assertEqual(fields["damage_type"], "魔法伤害")
        self.assertEqual(fields["cooldown"], "12秒")
        self.assertEqual(fields["range"], "150")
        self.assertEqual(fields["probability"], "30%")
        self.assertEqual(fields["trigger"], "主动使用")
        self.assertEqual(fields["duration"], "眩晕3秒")
        self.assertEqual(fields["resource_cost"], "80点魔法")
        self.assertEqual(fields["targets"], "范围内敌人")

    def test_structured_actual_data_handles_real_map_damage_and_cost_wording(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "召唤剑魂对周围400范围敌人造成每秒[20-30000]点魔法伤害，"
                                "持续5秒。最后结束时造成一次[智力*700]的混乱伤害。"
                                "重置技能消耗15魔法和150金币；升级消耗8木材；"
                                "重置天赋消耗[等级*4+10]点魔法。"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertEqual(fields["damage"], "20-30000；智力乘700")
        self.assertEqual(fields["damage_type"], "混乱伤害、魔法伤害")
        self.assertEqual(
            fields["resource_cost"],
            "15点魔法、150金币、8木材、等级乘4+10点魔法",
        )

    def test_attribute_thresholds_are_not_mistaken_for_resource_costs(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "40智力以后，每加20点智力增加200点攻击力。"
                                "再次学习消耗1万金币。"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertEqual(fields["resource_cost"], "1万金币")
        self.assertNotIn("40点智力", fields["resource_cost"])
        self.assertNotIn("20点智力", fields["resource_cost"])

    def test_actual_fields_accept_alternate_cooldown_range_and_trigger_wording(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "每隔2秒自动对敌人释放，冷却时间：5秒，作用半径为300，"
                                "技能每级提高12%触发概率。"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertEqual(fields["cooldown"], "5秒")
        self.assertEqual(fields["range"], "300")
        self.assertEqual(fields["trigger"], "每隔2秒")
        self.assertEqual(fields["probability"], "12%")

    def test_actual_fields_handle_map_specific_trigger_duration_and_damage_type(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "每攻击5次对300攻击范围敌人造成[力量*2]点无视护甲通用伤害，"
                                "持续4波，CD30S，最后一击有50%的翻倍概率。"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertEqual(fields["damage"], "力量乘2")
        self.assertEqual(fields["damage_type"], "通用伤害、无视护甲")
        self.assertIn("每攻击5次", fields["trigger"])
        self.assertEqual(fields["duration"], "持续4波")
        self.assertEqual(fields["cooldown"], "30秒")
        self.assertEqual(fields["range"], "300")
        self.assertEqual(fields["probability"], "50%")

    def test_ability_specific_damage_call_becomes_actual_formula_and_type(self):
        fields = self.builder._actual_skill_fields(
            ["A001"],
            {
                "A001": [
                    {
                        "ability_id": "A001",
                        "script_evidence_refs": [
                            {
                                "code": (
                                    "call UnitDamageTargetBJ(source,target,"
                                    "GetHeroStatBJ(bj_HEROSTAT_INT,source,false)*30,"
                                    "ATTACK_TYPE_MAGIC,DAMAGE_TYPE_MAGIC)"
                                )
                            }
                        ],
                    }
                ]
            },
            {"A001": {"tip": "群体流星", "ubertip": "对敌人造成伤害"}},
            {"A001": {"Cool1": "12", "Cost1": "80", "Dur1": "3", "Rng1": "600"}},
            {},
        )

        self.assertEqual(fields["damage"], "基础智力乘30")
        self.assertEqual(fields["attack_type"], "魔法伤害")
        self.assertIn("魔法伤害", fields["damage_type"])
        self.assertEqual(fields["cooldown"], "一级 12秒")
        self.assertEqual(fields["resource_cost"], "一级 80点魔法")
        self.assertEqual(fields["duration"], "一级 3秒")
        self.assertEqual(fields["range"], "一级 600")

    def test_player_skill_group_source_text_is_persisted_as_actual_group_data(self):
        fields = self.builder._actual_skill_fields(
            ["A001"],
            {"A001": [{"ability_id": "A001"}]},
            {"A001": {"tip": "测试技能", "ubertip": "学习后获得效果"}},
            {},
            {},
            supplemental_descriptions=[
                "每攻击5次对300范围敌人造成[力量*2]点无视护甲通用伤害。"
            ],
        )

        self.assertEqual(fields["damage"], "力量乘2")
        self.assertEqual(fields["damage_type"], "通用伤害、无视护甲")
        self.assertEqual(fields["range"], "300")
        self.assertIn("每攻击5次", fields["trigger"])

    def test_damage_text_extractor_keeps_explicit_attack_scaling_and_dot_values(self):
        formulas = self.builder.extract_damage_formulas(
            "给予100%的概率额外附带攻击力20%的无视护甲普通伤害；"
            "每秒600点伤害；额外造成1000点伤害。"
        )

        self.assertIn("攻击力20%", formulas)
        self.assertIn("每秒600", formulas)
        self.assertIn("1000", formulas)

    def test_object_damage_evidence_reads_bash_and_barrage_inherited_values(self):
        bash = self.builder._object_damage_evidence(
            {
                "code": "AHbh",
                "levels": "1",
                "DataA1": "10",
                "DataC1": "1000",
            },
            ["10%概率额外附带1000点伤害"],
        )
        barrage = self.builder._object_damage_evidence(
            {
                "code": "Aroc",
                "levels": "2",
                "DataA1": "25",
                "DataA2": "25",
                "DataB1": "9999999",
                "DataB2": "9999999",
                "DataC1": "3",
                "DataC2": "5",
            },
            ["同时攻击多个敌人"],
        )

        self.assertEqual(bash["damage"], "额外伤害1000点")
        self.assertEqual(bash["probability"], "10%")
        self.assertEqual(barrage["damage"], "每个目标25点；目标数3/5")

    def test_object_damage_evidence_preserves_object_and_tooltip_conflict(self):
        evidence = self.builder._object_damage_evidence(
            {
                "code": "Aspo",
                "levels": "3",
                "DataA1": "600",
                "DataA2": "2000",
                "DataA3": "1000",
            },
            [
                "每秒600点伤害",
                "每秒20000点伤害",
                "每秒5000点伤害",
            ],
        )

        self.assertIn("地图对象：每秒600/2000/1000点", evidence["damage"])
        self.assertIn("游戏内说明：每秒600/20000/5000点", evidence["damage"])
        self.assertIn("需人工核对", evidence["damage"])

    def test_script_rule_extractor_keeps_life_percent_and_nested_formulas(self):
        script = """
function TowerCondition takes nothing returns boolean
    return GetSpellAbilityId()==$41304F48
endfunction
function TowerAction takes nothing returns nothing
    if counter>=8 then
        call SetUnitLifePercentBJ(target,GetUnitLifePercent(target)*.88)
    endif
endfunction
function HeroCondition takes nothing returns boolean
    return GetUnitTypeId(GetTriggerUnit())==$48303653
endfunction
function HeroAction takes nothing returns nothing
    if GetSpellAbilityId()==$41305054 then
        call UnitDamageTargetBJ(GetTriggerUnit(),GetSpellTargetUnit(),I2R(total+GetHeroStatBJ(bj_HEROSTAT_AGI,GetTriggerUnit(),false)*2)*5.,ATTACK_TYPE_HERO,DAMAGE_TYPE_ENHANCED)
    endif
endfunction
function Init takes nothing returns nothing
    call TriggerAddCondition(t1,Condition(function TowerCondition))
    call TriggerAddAction(t1,function TowerAction)
    call TriggerAddCondition(t2,Condition(function HeroCondition))
    call TriggerAddAction(t2,function HeroAction)
endfunction
"""

        fields = self.builder.extract_script_rule_fields(script)

        self.assertIn("扣除目标当前生命值12%", fields["A0OH"]["damage"])
        self.assertIn("前8次", fields["A0OH"]["damage"])
        self.assertEqual(fields["A0PT"]["damage"], "（累计攻击值加敏捷乘2）乘5")

    def test_tower_database_writes_one_independent_module_per_tower(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_hash = "a" * 64
            hero_profile = {
                "tower_id": "h001",
                "tower_name": "测试英雄",
                "tower_type": "英雄塔",
                "stats": {"attack": "100"},
                "skills": [
                    {
                        "skill_key": "A001",
                        "name": "测试技能",
                        "related_names": [],
                        "descriptions": ["造成100点魔法伤害"],
                        "effect": "未找到",
                        "damage": "未找到",
                        "damage_type": "未找到",
                        "cooldown": "未找到",
                        "range": "未找到",
                        "probability": "未找到",
                        "trigger": "未找到",
                    }
                ],
            }
            hero_evidence = {
                "tower_key": "h001",
                "tower_name": "测试英雄",
                "fields": {"unit.attack": "100"},
                "skills": [
                    {
                        "skill_key": "A001",
                        "name": "测试技能",
                        "fields": {"damage": "100", "damage_type": "魔法伤害"},
                    }
                ],
            }

            report = self.builder.write_tower_database(
                root,
                map_hash,
                [hero_profile],
                [],
                [hero_evidence],
                [],
            )

            index = json.loads((root / "index.json").read_text(encoding="utf-8"))
            module_path = root / index["hero_towers"][0]["path"]
            module = json.loads(module_path.read_text(encoding="utf-8"))
            self.assertEqual(report["tower_database_count"], 1)
            self.assertEqual(module["tower"]["tower_name"], "测试英雄")
            self.assertEqual(module["skills"][0]["actual_data"]["damage"], "100")
            self.assertEqual(
                module["skills"][0]["actual_data"]["damage_type"], "魔法伤害"
            )
            self.assertEqual(module["skills"][0]["actual_data"]["cooldown"], "未找到")
            self.assertEqual(module["schema_version"], 2)
            self.assertEqual(
                module["skills"][0]["expected_fields"], ["damage", "damage_type"]
            )
            self.assertEqual(module["skills"][0]["unresolved_fields"], [])
            self.assertNotIn("comparison_evidence", module)

    def test_tower_database_explains_every_manual_review_flag(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            profile = {
                "tower_id": "h001",
                "tower_name": "测试英雄",
                "tower_type": "英雄塔",
                "skills": [
                    {
                        "skill_key": "A001",
                        "name": "消耗技能",
                        "descriptions": ["释放技能需要消耗100点魔法。"],
                    }
                ],
            }
            evidence = {
                "tower_key": "h001",
                "tower_name": "测试英雄",
                "fields": {},
                "skills": [{"skill_key": "A001", "name": "消耗技能", "fields": {}}],
            }

            self.builder.write_tower_database(
                root,
                "a" * 64,
                [profile],
                [],
                [evidence],
                [],
            )

            module = json.loads(
                (root / "hero_towers" / "h001.json").read_text(encoding="utf-8")
            )
            skill = module["skills"][0]
            self.assertTrue(skill["needs_manual_review"])
            self.assertEqual(skill["unresolved_fields"], ["resource_cost"])
            self.assertIn("资源消耗", skill["review_notes"][0])
            self.assertIn("不能据此猜测", skill["review_notes"][0])

    def test_internal_source_refs_keep_locations_without_script_code(self):
        refs = self.builder._actual_skill_source_refs(
            ["A001"],
            {
                "A001": [
                    {
                        "dynamic_descriptions": [
                            {"source_line": "120", "text": "造成100点伤害"}
                        ],
                        "script_evidence_refs": [
                            {"line": "240", "code": "call hidden implementation"}
                        ],
                        "raw_fields": {"war3map.w3a": {"Cool1": "5"}},
                    }
                ]
            },
            {
                "A001": {
                    "_source_refs": [
                        {
                            "source_file": "Units__CampaignAbilityStrings.txt",
                            "source_line": "35",
                            "source_type": "game_text",
                            "raw_field": "ubertip",
                        }
                    ]
                }
            },
            {"A001": {"Cool1": "5"}},
        )

        self.assertEqual(
            {(item["source_file"], item["source_line"]) for item in refs},
            {
                ("Units__CampaignAbilityStrings.txt", "35"),
                ("war3map.j", "120"),
                ("war3map.j", "240"),
                ("war3map.w3a", ""),
                ("Units__AbilityData.slk", ""),
            },
        )
        self.assertNotIn("code", json.dumps(refs, ensure_ascii=False).lower())

    def test_skill_name_distinguishes_potions_by_their_documented_damage_type(self):
        name = self.builder.choose_skill_name(
            {
                "A0Q1": {
                    "tip": "\u836f\u6c34Q\u53f7",
                    "ubertip": "\u7b2c\u4e00\u91ca\u653e\uff1a\u666e\u901a\u4f24\u5bb3 \u7b2c\u4e8c\u91ca\u653e\uff1a\u529b\u91cf",
                }
            },
            "A0Q1",
            [],
            1,
        )

        self.assertEqual(name, "\u836f\u6c34\uff08\u666e\u901a\u4f24\u5bb3\uff09")

    def test_current_map_contains_campaign_ability_strings(self):
        data = self.builder.read_campaign_ability_strings(
            historical_original('44034ea2-1d28-4bf0-9da3-549072827188')
        )
        texts = self.builder.parse_ability_texts(data)

        self.assertIn("刀风之锁", texts["A063"]["tip"])
        self.assertIn("穿刺致命", texts["A0LF"]["tip"])
        self.assertIn("雷霆", texts["A0M8"]["tip"])

    def test_standard_map_extractor_includes_campaign_ability_strings(self):
        analyzer = self.builder.load_map_analyzer()

        self.assertIn("Units\\CampaignAbilityStrings.txt", analyzer.KNOWN_FILES)

    def test_published_modules_are_complete_without_player_visible_codes(self):
        with self.subTest(source="published-artifacts"):
            output_root = published_modules()

            hero_files = sorted((output_root / "hero_towers").glob("*.md"))
            growth_files = sorted((output_root / "growth_towers").glob("*.md"))
            self.assertEqual(len(hero_files), 35)
            self.assertEqual(len(growth_files), 17)
            classified_files = sorted(
                (output_root.parent / "tower_database" / "classified_towers").glob("*.json")
            )
            self.assertEqual(len(classified_files), 51)
            self.assertFalse((output_root / "hero_towers" / "剑圣塔1级.md").exists())
            self.assertTrue((output_root / "growth_towers" / "剑圣塔1级.md").exists())

            forbidden = re.compile(
                r"(?<![A-Za-z0-9])(?:[A-Z][A-Za-z0-9]{3}|[Hhnou][A-Za-z0-9]{3})(?![A-Za-z0-9])|来源文件|来源行号|技能编号|塔编号|可信度|人工核对|脚本代码|代码|需进一步翻译|设置 等级|地图内部|底层|隐藏技能候选|尚未确认|未找到游戏内中文技能说明"
            )
            for path in hero_files + growth_files:
                content = path.read_text(encoding="utf-8")
                self.assertIsNone(forbidden.search(content), path.name)
                # Parser 53 keeps unrecognized source atoms and map hotkeys.
                # Removing these can make distinct unknown formulas compare equal.
                # They are not translated into invented gameplay semantics.
                allowed_source_atoms = set("ABCDEFGHIJKLMNOPQRSTUVWXYZ") | {"s", "WEQ", "CZ"}
                self.assertTrue(set(re.findall(r"[A-Za-z]+", content)) <= allowed_source_atoms, path.name)
                self.assertNotIn('"', content, path.name)
                self.assertIsNone(re.search(r"(?m)^- 范围：=", content), path.name)
                self.assertIsNone(re.search(r"\[\d+\]\s*=", content), path.name)
                self.assertIn("## 塔本体", content)
                self.assertIn("## 技能", content)
                self.assertNotIn("乘乘", content, path.name)

            audit = (output_root / "完整性检查.md").read_text(encoding="utf-8")
            self.assertIn("## 逐塔检查", audit)
            audit_rows = [
                line
                for line in audit.splitlines()
                if line.startswith("| 英雄塔 |") or line.startswith("| 成长塔 |")
            ]
            self.assertEqual(len(audit_rows), 52)

            direct_only_note = (
                "当前地图没有找到能够稳定归到这座塔的完整英雄技能面板"
            )
            expected_skill_counts = {
                "伏魔": 4,
                "驯龙": 3,
                "先知": 5,
                "鬼": 5,
                "巨魔召唤师": 3,
                "地狱火": 3,
            }
            for tower_name, expected_skill_count in expected_skill_counts.items():
                content = (output_root / "hero_towers" / f"{tower_name}.md").read_text(
                    encoding="utf-8"
                )
                self.assertNotIn(direct_only_note, content, tower_name)
                self.assertEqual(content.count("\n### "), expected_skill_count, tower_name)

            wind = (output_root / "hero_towers" / "风神.md").read_text(encoding="utf-8")
            gun = (output_root / "hero_towers" / "枪神.md").read_text(encoding="utf-8")
            mammoth = (output_root / "hero_towers" / "猛犸.md").read_text(encoding="utf-8")
            phoenix = (output_root / "hero_towers" / "凤凰.md").read_text(encoding="utf-8")
            moon = (output_root / "hero_towers" / "月之女神.md").read_text(encoding="utf-8")
            wizard = (output_root / "hero_towers" / "大巫师.md").read_text(encoding="utf-8")
            self.assertNotIn(direct_only_note, wind)
            for name in ("刀风之锁", "嗜血狂风", "狂风肆虐", "风暴之锤", "混乱飓风"):
                self.assertIn(f"### {name}", wind)
            for name in ("穿刺致命", "魔法致命", "混乱致命", "一击致命"):
                self.assertIn(f"### {name}", gun)
            for name in ("雷霆", "践踏", "狂妄", "力量", "元神"):
                self.assertIn(f"### {name}", mammoth)
            self.assertEqual(phoenix.count("\n### "), 8)
            self.assertEqual(moon.count("\n### "), 5)
            self.assertEqual(wizard.count("\n### "), 6)
            self.assertIn(
                "- 关联技能或状态：精灵一击、群体流星、[精灵守卫]、怒吼之箭、大地灵力、火焰之箭",
                moon,
            )
            demon = (output_root / "hero_towers" / "恶魔之子.md").read_text(
                encoding="utf-8"
            )
            self.assertIn("- 关联技能或状态：混沌变身", demon)
            self.assertNotIn("神力升华.1", "".join(path.read_text(encoding="utf-8") for path in hero_files))

            wind_lock = wind.split("### 刀风之锁", 1)[1].split("### 嗜血狂风", 1)[0]
            self.assertNotIn("技能等级乘技能等级乘100", wind_lock)
            self.assertIn("智力乘65", wind_lock)
            self.assertNotIn("英雄伤害", wind_lock)

            fatal = gun.split("### 一击致命", 1)[1]
            probability_line = next(
                line for line in fatal.splitlines() if line.startswith("- 概率：")
            )
            self.assertNotIn("80%", probability_line)

            profile_path = output_root / "player_profiles.json"
            self.assertTrue(profile_path.exists())
            profiles = json.loads(profile_path.read_text(encoding="utf-8"))
            self.assertEqual(profiles["schema_version"], 4)
            self.assertEqual(
                profiles["map_sha256"],
                hashlib.sha256(
                    historical_original('44034ea2-1d28-4bf0-9da3-549072827188').read_bytes()
                ).hexdigest(),
            )
            self.assertEqual(len(profiles["hero_towers"]), 35)
            self.assertEqual(len(profiles["growth_towers"]), 17)
            self.assertEqual(len(profiles["classified_towers"]), 51)
            forbidden_skill_names = {"随机建造", "回收", "查询"}
            for tower in [
                *profiles["hero_towers"],
                *profiles["growth_towers"],
                *profiles["classified_towers"],
            ]:
                self.assertTrue(
                    forbidden_skill_names.isdisjoint(
                        {skill["name"] for skill in tower["skills"]}
                    ),
                    tower["tower_name"],
                )

            evidence_path = output_root / "comparison_evidence.json"
            self.assertTrue(evidence_path.exists())
            evidence = json.loads(evidence_path.read_text(encoding="utf-8"))
            self.assertEqual(evidence["schema_version"], 1)
            self.assertEqual(evidence["map_sha256"], profiles["map_sha256"])
            self.assertEqual(len(evidence["hero_towers"]), 35)
            self.assertEqual(len(evidence["growth_towers"]), 17)
            self.assertEqual(len(evidence["classified_towers"]), 51)
            self.assertNotIn(
                "h02S", {item["tower_key"] for item in evidence["hero_towers"]}
            )
            sword = next(
                item
                for item in evidence["growth_towers"]
                if item["tower_key"] == "h02S"
            )
            storm = next(
                item for item in sword["skills"] if item["skill_key"] == "A01H"
            )
            self.assertIn("每攻击6次", storm["fields"]["description"])
            self.assertIn("200混乱伤害", storm["fields"]["description"])
            self.assertIn("unit.attack", sword["fields"])
            self.assertEqual(sword["fields"]["unit.weapon_type"], "missile")
            self.assertFalse(
                any(key.startswith("unit.form:h008:") for key in sword["fields"])
            )
            self.assertEqual(
                sword["fields"]["unit.form:h02V:name"], "剑圣塔Max"
            )
            self.assertEqual(
                sword["fields"]["unit.form:h02V:weapon:1:attack"], "3000-3000"
            )
            self.assertEqual(
                sword["fields"]["unit.form:h02V:weapon:1:attack_interval"], "0.35"
            )
            self.assertEqual(
                sword["fields"]["unit.form:h02V:weapon:2:attack"], "3000-3000"
            )
            self.assertEqual(
                sword["fields"]["unit.form:h02V:weapon:2:attack_interval"], "0.7"
            )
            self.assertIn("value.Dur1", storm["fields"])

            moon_profile = next(
                item for item in profiles["hero_towers"] if item["tower_name"] == "月之女神"
            )
            moon_talent = next(
                item for item in moon_profile["skills"] if item["name"] == "天赋[3]"
            )
            self.assertEqual(
                moon_talent["related_names"],
                ["精灵一击", "群体流星", "[精灵守卫]", "怒吼之箭", "大地灵力", "火焰之箭"],
            )
            self.assertEqual(
                sum(item["direct_only"] for item in profiles["hero_towers"]), 0
            )
            self.assertTrue(
                all(
                    skill["descriptions"]
                    for tower in [*profiles["hero_towers"], *profiles["growth_towers"]]
                    for skill in tower["skills"]
                )
            )
            expected_supplemental = {
                "h05I": "巫祭",
                "h06L": "范围攻击",
                "h073": "切换效果",
                "h093": "随机天赋",
                "h097": "天赋进阶",
            }
            for tower_id, skill_name in expected_supplemental.items():
                tower = next(
                    item for item in profiles["hero_towers"] if item["tower_id"] == tower_id
                )
                self.assertIn(skill_name, {skill["name"] for skill in tower["skills"]})
            self.assertEqual(
                set(moon_talent),
                {
                    "skill_key",
                    "name",
                    "related_names",
                    "summary_lines",
                    "descriptions",
                    "effect",
                    "damage",
                    "damage_type",
                    "cooldown",
                    "range",
                    "probability",
                    "trigger",
                    "levels",
                },
            )
            serialized = json.dumps(profiles, ensure_ascii=False)
            for forbidden_key in ("source_file", "source_line", "code", "confidence"):
                self.assertNotIn(forbidden_key, serialized)

    def test_hero_skill_keeps_internal_trigger_identity(self):
        records, missing = self.builder.hero_skill_records(
            {"tower_id": "h001", "tower_name": "测试英雄", "skills": []},
            {
                "learn_actions": [
                    {
                        "trigger_ability_id": "A001",
                        "learned_ability_id": "A002",
                    }
                ]
            },
            {"skills": []},
            {
                "A001": {"tip": "测试技能", "ubertip": "测试说明"},
                "A002": {"tip": "关联技能", "ubertip": "关联说明"},
            },
        )

        self.assertEqual(missing, 0)
        self.assertEqual(records[0]["skill_key"], "A001")
        self.assertEqual(
            self.builder.structured_skill(records[0])["skill_key"], "A001"
        )

    def test_dynamic_script_tooltip_exposes_concise_damage_rule(self):
        fields = self.builder._actual_skill_fields(
            ["A0W0"],
            {
                "A0W0": [
                    {
                        "dynamic_descriptions": [
                            {
                                "source_line": "100",
                                "text": "对经过的敌人造成[智力*智力+攻击力*4]穿刺伤害。大精灵是小精灵2倍攻速。",
                            }
                        ]
                    }
                ]
            },
            {"A0W0": {"tip": "精灵守卫", "ubertip": "旧静态说明"}},
            {},
            {},
        )

        self.assertEqual(fields["ability:A0W0:damage"], "智力乘智力+攻击力乘4")
        self.assertEqual(fields["ability:A0W0:effect"], "大精灵是小精灵2倍攻速")

    def test_script_probability_rule_is_discovered_for_any_ability(self):
        fields = self.builder.extract_script_rule_fields(
            "if GetRandomInt(1,100)<=25*GetUnitAbilityLevelSwapped($41313233,u) then"
        )

        self.assertEqual(fields["A123"]["probability"], "技能每级25%")

    def test_script_target_filter_is_resolved_from_execution_predicate(self):
        script = "\n".join(
            [
                "function IsAlive takes unit candidate returns boolean",
                "return candidate!=null and GetUnitTypeId(candidate)!=0 and GetUnitState(candidate,UNIT_STATE_LIFE)>.405",
                "endfunction",
                "function IsValidTarget takes unit candidate returns boolean",
                "return IsAlive(candidate) and GetOwningPlayer(candidate)==Player(11) and not IsUnitType(candidate,UNIT_TYPE_STRUCTURE)",
                "endfunction",
                "function ApplySkill takes unit source,unit target returns nothing",
                "if not IsValidTarget(target) then",
                "return",
                "endif",
                "call SaveInteger(table,GetHandleId(target),1,GetUnitAbilityLevel(source,$41313233))",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)["A123"]

        self.assertEqual(
            fields["targets"],
            "玩家12所属的存活非建筑单位（地图内部未排除地面或空中）",
        )
        self.assertEqual(fields["_execution_functions"], ["ApplySkill"])
        self.assertEqual(fields["_source_lines"], ["11", "8", "5", "2"])

    def test_script_target_filter_requires_a_complete_static_predicate(self):
        script = "\n".join(
            [
                "function IsAlive takes unit candidate returns boolean",
                "return candidate!=null and GetUnitTypeId(candidate)!=0 and GetUnitState(candidate,UNIT_STATE_LIFE)>.405",
                "endfunction",
                "function IsValidTarget takes unit candidate returns boolean",
                "return IsAlive(candidate) and GetOwningPlayer(candidate)==Player(11)",
                "endfunction",
                "function ApplySkill takes unit source,unit target returns nothing",
                "if not IsValidTarget(target) then",
                "return",
                "endif",
                "call SaveInteger(table,GetHandleId(target),1,GetUnitAbilityLevel(source,$41313233))",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)

        self.assertNotIn("A123", fields)

    def test_script_target_filter_rejects_unmodelled_extra_conditions(self):
        script = "\n".join(
            [
                "function IsAlive takes unit candidate returns boolean",
                "return candidate!=null and GetUnitTypeId(candidate)!=0 and GetUnitState(candidate,UNIT_STATE_LIFE)>.405",
                "endfunction",
                "function IsValidTarget takes unit candidate returns boolean",
                "return IsAlive(candidate) and GetOwningPlayer(candidate)==Player(11) and not IsUnitType(candidate,UNIT_TYPE_STRUCTURE) and not IsUnitType(candidate,UNIT_TYPE_MAGIC_IMMUNE)",
                "endfunction",
                "function ApplySkill takes unit source,unit target returns nothing",
                "if not IsValidTarget(target) then",
                "return",
                "endif",
                "call SaveInteger(table,GetHandleId(target),1,GetUnitAbilityLevel(source,$41313233))",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)

        self.assertNotIn("A123", fields)

    def test_probability_modifier_links_repeated_damage_to_primary_hit(self):
        fields = self.builder.extract_script_rule_fields(
            "\n".join(
                [
                    "call UnitDamagePointLoc(source,0.,150.,where,amount,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_ENHANCED)",
                    "if GetRandomInt(1,100)<=2*GetUnitAbilityLevelSwapped($41313233,source) then",
                    "call UnitDamagePointLoc(source,0.,150.,where,amount,ATTACK_TYPE_HERO,DAMAGE_TYPE_ENHANCED)",
                    "endif",
                ]
            )
        )["A123"]

        self.assertEqual(fields["damage"], "与同一触发中的主伤害相同")
        self.assertEqual(fields["attack_type"], "英雄伤害")
        self.assertEqual(fields["damage_type"], "强化伤害")
        self.assertEqual(fields["range"], "150")

    def test_script_trigger_graph_persists_actual_damage_duration_and_probability(self):
        script = "\n".join(
            [
                "function SkillCondition takes nothing returns boolean",
                "return GetRandomInt(1,10)==1 and GetUnitAbilityLevelSwapped($41313233,GetAttacker())==1",
                "endfunction",
                "function SkillAction takes nothing returns nothing",
                "call CreateNUnitsAtLoc(1,$6E303031,owner,where,0.)",
                "call UnitDamagePointLoc(GetAttacker(),0.,400.,where,GetHeroStatBJ(bj_HEROSTAT_INT,hero,false)*30.,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_ENHANCED)",
                "call UnitApplyTimedLifeBJ(3.,$42487765,GetLastCreatedUnit())",
                "endfunction",
                "function RegisterSkill takes nothing returns nothing",
                "call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_ATTACKED)",
                "call TriggerAddCondition(t,Condition(function SkillCondition))",
                "call TriggerAddAction(t,function SkillAction)",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)["A123"]

        self.assertEqual(fields["probability"], "10%")
        self.assertEqual(fields["trigger"], "攻击时")
        self.assertEqual(fields["damage"], "基础智力乘30")
        self.assertEqual(fields["attack_type"], "魔法伤害")
        self.assertEqual(fields["damage_type"], "强化伤害")
        self.assertEqual(fields["range"], "400")
        self.assertEqual(fields["duration"], "持续3秒")
        self.assertEqual(fields["_related_unit_ids"], ["n001"])
        self.assertTrue(fields["_source_lines"])

    def test_script_trigger_graph_follows_unit_creation_wrapper(self):
        script = "\n".join(
            [
                "function createGroup takes integer count,integer unitId,player owner,location where,real facing returns group",
                "local group result",
                "set result=CreateNUnitsAtLoc(count,unitId,owner,where,facing)",
                "return result",
                "endfunction",
                "function SkillCondition takes nothing returns boolean",
                "return GetSpellAbilityId()==$41313233",
                "endfunction",
                "function SkillAction takes nothing returns nothing",
                "call createGroup(1,$6E303031,owner,where,0.)",
                "call UnitApplyTimedLifeBJ(3.,$42487765,GetLastCreatedUnit())",
                "endfunction",
                "function RegisterSkill takes nothing returns nothing",
                "call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_SPELL_EFFECT)",
                "call TriggerAddCondition(t,Condition(function SkillCondition))",
                "call TriggerAddAction(t,function SkillAction)",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)["A123"]

        self.assertEqual(fields["_related_unit_ids"], ["n001"])
        self.assertEqual(fields["duration"], "持续3秒")

    def test_multi_skill_action_keeps_related_units_in_their_own_branch(self):
        script = "\n".join(
            [
                "function SkillCondition takes nothing returns boolean",
                "return GetSpellAbilityId()==$41313233 or GetSpellAbilityId()==$41313234",
                "endfunction",
                "function SkillAction takes nothing returns nothing",
                "if GetSpellAbilityId()==$41313233 then",
                "call CreateNUnitsAtLoc(1,$6E303031,owner,where,0.)",
                "else",
                "if GetSpellAbilityId()==$41313234 then",
                "call CreateNUnitsAtLoc(1,$6E303032,owner,where,0.)",
                "endif",
                "endif",
                "endfunction",
                "function RegisterSkill takes nothing returns nothing",
                "call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_SPELL_EFFECT)",
                "call TriggerAddCondition(t,Condition(function SkillCondition))",
                "call TriggerAddAction(t,function SkillAction)",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)

        self.assertEqual(fields["A123"]["_related_unit_ids"], ["n001"])
        self.assertEqual(fields["A124"]["_related_unit_ids"], ["n002"])

    def test_attack_trigger_ability_branches_keep_summoned_units_with_their_skill(self):
        script = "\n".join(
            [
                "function SkillCondition takes nothing returns boolean",
                "return GetAttacker()==tower",
                "endfunction",
                "function SkillAction takes nothing returns nothing",
                "if GetUnitAbilityLevelSwapped($41313233,GetAttacker())>=1 then",
                "call CreateNUnitsAtLoc(1,$6E303031,owner,where,0.)",
                "endif",
                "if GetUnitAbilityLevelSwapped($41313234,GetAttacker())>=1 then",
                "call CreateNUnitsAtLoc(1,$6E303032,owner,where,0.)",
                "endif",
                "endfunction",
                "function RegisterSkill takes nothing returns nothing",
                "call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_ATTACKED)",
                "call TriggerAddCondition(t,Condition(function SkillCondition))",
                "call TriggerAddAction(t,function SkillAction)",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)

        self.assertEqual(fields["A123"]["_related_unit_ids"], ["n001"])
        self.assertEqual(fields["A124"]["_related_unit_ids"], ["n002"])
        self.assertEqual(fields["A123"]["trigger"], "攻击时")
        self.assertEqual(fields["A124"]["trigger"], "攻击时")

    def test_multi_skill_action_without_explicit_branch_does_not_guess_ownership(self):
        script = "\n".join(
            [
                "function SkillCondition takes nothing returns boolean",
                "return GetSpellAbilityId()==$41313233 or GetSpellAbilityId()==$41313234",
                "endfunction",
                "function SkillAction takes nothing returns nothing",
                "call CreateNUnitsAtLoc(1,$6E303031,owner,where,0.)",
                "call UnitDamagePointLoc(source,0.,400.,where,amount,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_ENHANCED)",
                "endfunction",
                "function RegisterSkill takes nothing returns nothing",
                "call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_SPELL_EFFECT)",
                "call TriggerAddCondition(t,Condition(function SkillCondition))",
                "call TriggerAddAction(t,function SkillAction)",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)

        self.assertNotIn("_related_unit_ids", fields["A123"])
        self.assertNotIn("_related_unit_ids", fields["A124"])
        self.assertNotIn("damage", fields["A123"])
        self.assertNotIn("damage", fields["A124"])

    def test_explicit_ability_branch_ends_at_endif(self):
        script = "\n".join(
            [
                "function SkillCondition takes nothing returns boolean",
                "return GetSpellAbilityId()==$41313233 or GetSpellAbilityId()==$41313234",
                "endfunction",
                "function SkillAction takes nothing returns nothing",
                "if GetSpellAbilityId()==$41313233 then",
                "call CreateNUnitsAtLoc(1,$6E303031,owner,where,0.)",
                "endif",
                "call CreateNUnitsAtLoc(1,$6E303039,owner,where,0.)",
                "endfunction",
                "function RegisterSkill takes nothing returns nothing",
                "call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_SPELL_EFFECT)",
                "call TriggerAddCondition(t,Condition(function SkillCondition))",
                "call TriggerAddAction(t,function SkillAction)",
                "endfunction",
            ]
        )

        fields = self.builder.extract_script_rule_fields(script)

        self.assertEqual(fields["A123"]["_related_unit_ids"], ["n001"])
        self.assertNotIn("_related_unit_ids", fields["A124"])

    def test_actual_skill_database_keeps_related_summon_unit_stats(self):
        class Analyzer:
            @staticmethod
            def visible_attack_slots(_weapon):
                return [1]

            @staticmethod
            def calc_damage_range_for_slot(_weapon, _slot):
                return "100 至 120"

            @staticmethod
            def attack_type_text(_weapon, _slot):
                return "穿刺伤害"

            @staticmethod
            def to_int_text(value):
                return str(value)

            @staticmethod
            def unit_data_row(*_args):
                return {"名称": "测试召唤物", "生命": "500", "护甲值": "2"}

        fields = self.builder._actual_skill_fields(
            ["A001"],
            {"A001": [{"ability_id": "A001"}]},
            {"A001": {"tip": "召唤技能", "ubertip": "召唤单位攻击敌人"}},
            {},
            {"A001": {"_related_unit_ids": ["n001"], "_source_lines": ["20"]}},
            unit_catalog={
                "analyzer": Analyzer(),
                "ui": {},
                "balance": {"n001": {"goldcost": "0"}},
                "weapons": {
                    "n001": {
                        "cool1": "0.8",
                        "rangeN1": "600",
                        "weapTp1": "missile",
                        "targs1": "ground,air,enemy",
                    }
                },
                "unit_abilities": {"n001": {"abilList": "A002"}},
                "ability_data": {"A002": {"Area1": "250", "Cool1": "5"}},
                "strings": {"n001": {"Name": "测试召唤物"}},
            },
        )

        self.assertEqual(fields["related_unit:n001:unit.attack"], "100 至 120")
        self.assertEqual(fields["related_unit:n001:unit.attack_interval"], "0.8")
        self.assertEqual(fields["related_unit:n001:unit.attack_range"], "600")
        self.assertEqual(fields["related_unit:n001:ability:A002:value.Area1"], "250")
        self.assertEqual(fields["damage"], "召唤单位攻击力100 至 120")
        self.assertEqual(fields["damage_type"], "穿刺伤害")
        self.assertEqual(fields["range"], "召唤单位攻击范围600；召唤技能范围250")

    def test_related_units_with_same_range_do_not_duplicate_skill_range(self):
        class Analyzer:
            @staticmethod
            def visible_attack_slots(_weapon):
                return [1]

            @staticmethod
            def calc_damage_range_for_slot(_weapon, _slot):
                return "100 至 100"

            @staticmethod
            def attack_type_text(_weapon, _slot):
                return "普通伤害"

            @staticmethod
            def to_int_text(value):
                return str(value)

            @staticmethod
            def unit_data_row(*_args):
                return {"名称": "测试召唤物", "生命": "100", "护甲值": "0"}

        fields = self.builder._actual_skill_fields(
            ["A001"],
            {},
            {"A001": {"tip": "召唤", "ubertip": "召唤两个单位"}},
            {},
            {"A001": {"_related_unit_ids": ["n001", "n002"]}},
            unit_catalog={
                "analyzer": Analyzer(),
                "ui": {},
                "balance": {"n001": {}, "n002": {}},
                "weapons": {
                    "n001": {"rangeN1": "600"},
                    "n002": {"rangeN1": "600"},
                },
                "unit_abilities": {},
                "ability_data": {},
                "strings": {},
            },
        )

        self.assertEqual(fields["range"], "召唤单位攻击范围600")

    def test_script_helper_unit_is_kept_but_not_promoted_without_summon_semantics(self):
        class Analyzer:
            @staticmethod
            def visible_attack_slots(_weapon):
                return [1]

            @staticmethod
            def calc_damage_range_for_slot(_weapon, _slot):
                return "2 至 2"

            @staticmethod
            def attack_type_text(_weapon, _slot):
                return "普通伤害"

            @staticmethod
            def to_int_text(value):
                return str(value)

            @staticmethod
            def unit_data_row(*_args):
                return {"名称": "技能辅助单位", "生命": "1", "护甲值": "0"}

        fields = self.builder._actual_skill_fields(
            ["A001"],
            {},
            {"A001": {"tip": "攻击强化", "ubertip": "攻击力提升200%，持续2秒"}},
            {},
            {"A001": {"_related_unit_ids": ["n001"]}},
            unit_catalog={
                "analyzer": Analyzer(),
                "ui": {},
                "balance": {"n001": {}},
                "weapons": {"n001": {"rangeN1": "1000"}},
                "unit_abilities": {},
                "ability_data": {},
                "strings": {},
            },
        )

        self.assertEqual(fields["related_unit:n001:unit.attack"], "2 至 2")
        self.assertNotIn("damage", fields)
        self.assertNotIn("range", fields)

    def test_overlapping_related_ability_ranges_are_flattened_and_deduplicated(self):
        class Analyzer:
            @staticmethod
            def visible_attack_slots(_weapon):
                return []

            @staticmethod
            def unit_data_row(*_args):
                return {"名称": "测试单位", "生命": "100", "护甲值": "0"}

        fields = self.builder._actual_skill_fields(
            ["A001"],
            {},
            {"A001": {"tip": "召唤", "ubertip": "召唤两个单位"}},
            {},
            {"A001": {"_related_unit_ids": ["n001", "n002"]}},
            unit_catalog={
                "analyzer": Analyzer(),
                "ui": {},
                "balance": {"n001": {}, "n002": {}},
                "weapons": {},
                "unit_abilities": {
                    "n001": {"abilList": "A002"},
                    "n002": {"abilList": "A003"},
                },
                "ability_data": {
                    "A002": {"Rng1": "900", "Rng2": "800"},
                    "A003": {"Rng1": "900", "Rng2": "800", "Rng3": "800"},
                },
                "strings": {},
            },
        )

        self.assertEqual(
            fields["range"],
            "召唤技能范围一级 900；二级 800；三级 800",
        )

    def test_actual_damage_extracts_summon_attack_and_relative_base_attack(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "召唤飞鸟，初始攻击力为300，每点力量增加800点攻击力，"
                                "具有[12000]点通用攻击力。元神在1000范围内造成与猛犸同等伤害，"
                                "范围外造成猛犸33%的伤害。腐蚀之雨拥有巨人基础伤害"
                                "100%+[智力]%的攻击力。"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertIn("召唤单位初始攻击力300", fields["damage"])
        self.assertIn("每点力量增加800点攻击力", fields["damage"])
        self.assertIn("召唤单位攻击力12000", fields["damage"])
        self.assertIn("猛犸基础攻击力100%", fields["damage"])
        self.assertIn("猛犸基础攻击力33%", fields["damage"])
        self.assertIn("巨人基础攻击力乘（100%+智力%）", fields["damage"])

    def test_damage_formula_does_not_absorb_following_bracketed_clauses(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "漩涡造成[敏捷乘倍率乘英雄等级]点通用伤害。"
                                "[减少另一个技能冷却2秒][敏捷:0-900/倍率:1-5]"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertEqual(fields["damage"], "敏捷乘倍率乘英雄等级")

    def test_real_tooltip_damage_and_duration_wording_is_extracted(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {
                            "text": (
                                "受攻击的敌人受到150点魔法伤害。"
                                "每次攻击额外增加[最大伤害的2%+120]点通用伤害。"
                                "增加流星晕眩时间为1.5秒。"
                            )
                        }
                    ]
                }
            ]
        )

        self.assertEqual(fields["damage"], "150；最大伤害的2%+120")
        self.assertEqual(fields["duration"], "晕眩时间为1.5秒")

    def test_non_numeric_range_and_duration_modifiers_are_not_missing_actual_values(self):
        expected = self.builder.expected_actual_fields(
            ["对范围敌人疯狂乱射。升级后增加冰雹术持续时间。"]
        )

        self.assertNotIn("range", expected)
        self.assertNotIn("duration", expected)

    def test_semantic_values_are_deduplicated_across_repeated_sources(self):
        fields = self.builder._dynamic_script_rule_fields(
            [
                {
                    "dynamic_descriptions": [
                        {"text": "攻击时造成6点的穿刺伤害；攻击时造成6点的穿刺伤害。"},
                        {"text": "攻击时造成6点的穿刺伤害。"},
                    ]
                }
            ]
        )

        self.assertEqual(fields["damage"], "6")
        self.assertEqual(fields["damage_type"], "穿刺伤害")
        self.assertEqual(fields["trigger"], "攻击时")

    def test_target_and_trigger_phrases_match_real_tooltip_wording(self):
        self.assertEqual(self.builder.extract_targets("攻击敌方地面单位"), "敌方地面单位")
        self.assertEqual(self.builder.infer_trigger("需要杀死敌人后才能升级"), "杀死敌人后")

    def test_expected_fields_ignore_damage_multiplier_and_conditional_cooldown_wording(self):
        expected = self.builder.expected_actual_fields(
            [
                "毁灭状态下每次跺脚都会暴击，雷霆一击伤害提升为3倍。",
                "冷却小熊猫每次发动技能熊猫大哥会使用一次该技能。",
            ]
        )

        self.assertNotIn("damage", expected)
        self.assertNotIn("cooldown", expected)

    def test_non_summon_unit_id_does_not_create_related_unit_data(self):
        class Analyzer:
            @staticmethod
            def unit_data_row(*_args):
                return {"名称": "不应关联的单位", "生命": "100", "护甲值": "0"}

            @staticmethod
            def visible_attack_slots(_weapon):
                return []

        fields = self.builder._actual_skill_fields(
            ["A001"],
            {},
            {"A001": {"tip": "选择升级技能", "ubertip": "杀死敌人后自动升级"}},
            {"A001": {"UnitID1": "n001"}},
            {},
            unit_catalog={
                "analyzer": Analyzer(),
                "balance": {"n001": {}},
                "weapons": {},
                "ui": {},
                "strings": {"n001": {"Name": "不应关联的单位"}},
                "unit_abilities": {},
                "ability_data": {},
            },
        )

        self.assertFalse(any(key.startswith("related_unit:") for key in fields))

    def test_summon_description_allows_object_unit_id_fallback(self):
        class Analyzer:
            @staticmethod
            def unit_data_row(*_args):
                return {"名称": "测试召唤物", "生命": "100", "护甲值": "0"}

            @staticmethod
            def visible_attack_slots(_weapon):
                return []

        fields = self.builder._actual_skill_fields(
            ["A001"],
            {},
            {"A001": {"tip": "召唤", "ubertip": "召唤一个测试单位"}},
            {"A001": {"UnitID1": "n001"}},
            {},
            unit_catalog={
                "analyzer": Analyzer(),
                "balance": {"n001": {}},
                "weapons": {},
                "ui": {},
                "strings": {"n001": {"Name": "测试召唤物"}},
                "unit_abilities": {},
                "ability_data": {},
            },
        )

        self.assertEqual(fields["related_unit:n001:unit.name"], "测试召唤物")

    def test_growth_skill_keeps_internal_ability_identity(self):
        records, missing = self.builder.growth_skill_records(
            {
                "tower_id": "n001",
                "tower_name": "测试成长塔",
                "skills": [{"ability_id": "A003", "description": "成长说明"}],
            },
            {"A003": {"tip": "成长技能", "ubertip": "成长说明"}},
        )

        self.assertEqual(missing, 0)
        self.assertEqual(records[0]["skill_key"], "A003")
        self.assertEqual(
            self.builder.structured_skill(records[0])["skill_key"], "A003"
        )

    def test_growth_skill_omits_unexplained_internal_binding_from_player_profile(self):
        records, missing = self.builder.growth_skill_records(
            {
                "tower_id": "n001",
                "tower_name": "测试成长塔",
                "skills": [
                    {"ability_id": "A000"},
                    {"ability_id": "A001", "description": "造成100点伤害"},
                ],
            },
            {
                "A000": {"tip": "通用底层能力"},
                "A001": {"tip": "实际技能", "ubertip": "造成100点伤害"},
            },
        )

        self.assertEqual(missing, 0)
        self.assertEqual([item["skill_key"] for item in records], ["A001"])

    def test_growth_skills_merge_level_one_and_max_variants(self):
        records, missing = self.builder.growth_skill_records(
            {
                "tower_id": "n001",
                "tower_name": "测试成长塔1级",
                "skills": [{"ability_id": "A001", "description": "1级造成10点伤害"}],
            },
            {
                "A001": {"name": "神圣攻击", "tip": "神圣攻击等级1", "ubertip": "造成10点伤害"},
                "A002": {"name": "神圣攻击", "tip": "神圣攻击等级MAX", "ubertip": "造成100点伤害"},
                "A003": {"name": "最终能力", "tip": "最终能力", "ubertip": "仅MAX拥有"},
            },
            max_ability_ids=["A002", "A003"],
        )

        self.assertEqual(missing, 0)
        self.assertEqual([item["skill_key"] for item in records], ["A001", "A003"])
        self.assertEqual(records[0]["_ability_ids"], ["A001", "A002"])
        self.assertTrue(any(text.startswith("1级：") for text in records[0]["descriptions"]))
        self.assertTrue(any(text.startswith("满级：") for text in records[0]["descriptions"]))
        self.assertEqual(records[1]["descriptions"], ["满级：仅上限拥有"])

    def test_growth_skill_builds_separate_player_levels_from_game_text(self):
        records, missing = self.builder.growth_skill_records(
            {
                "tower_id": "n001",
                "tower_name": "测试成长塔1级",
                "skills": [{"ability_id": "A001", "description": "完整旧说明"}],
            },
            {
                "A001": {
                    "name": "寒冰攻击",
                    "tip": "寒冰攻击—等级 1,寒冰攻击—等级 2,寒冰攻击—Max",
                    "ubertip": (
                        "造成100点魔法伤害，范围300,"
                        "造成200点魔法伤害，范围400,"
                        "造成500点魔法伤害，范围600"
                    ),
                }
            },
        )

        self.assertEqual(missing, 0)
        structured = self.builder.structured_skill(records[0])
        self.assertEqual(structured["name"], "寒冰攻击")
        self.assertEqual(
            [level["label"] for level in structured["levels"]],
            ["1级", "2级", "满级"],
        )
        self.assertIn("100点魔法伤害", structured["levels"][0]["damage"])
        self.assertNotIn("500点魔法伤害", structured["levels"][0]["damage"])
        self.assertIn("500点魔法伤害", structured["levels"][2]["damage"])
        self.assertEqual(
            structured["levels"][1]["summary_lines"],
            ["造成200点魔法伤害，范围400"],
        )

    def test_growth_player_names_remove_base_level_suffix_only(self):
        self.assertEqual(self.builder.growth_tower_display_name("五行塔1级"), "五行塔")
        self.assertEqual(self.builder.growth_tower_display_name("狂狼塔"), "狂狼塔")
        self.assertEqual(
            self.builder.growth_skill_display_name("闪冰术—等级 1"),
            "闪冰术",
        )
        self.assertEqual(
            self.builder.growth_skill_display_name("切换伤害类型--穿刺、魔法"),
            "切换伤害类型--穿刺、魔法",
        )

    def test_quoted_level_descriptions_keep_commas_inside_each_level(self):
        fields = {
            "tip": "疯狂箭[等级 1],疯狂箭[Max],疯狂箭[未激活]",
            "ubertip": (
                '"造成100点伤害,持续3秒","造成500点伤害,持续5秒",'
                '"未激活"'
            ),
        }

        levels = self.builder.ability_level_records("A001", fields, "疯狂箭")

        self.assertEqual([item["level_label"] for item in levels], ["1级", "满级"])
        self.assertEqual(levels[0]["descriptions"], ["造成100点伤害；持续3秒"])
        self.assertEqual(levels[1]["descriptions"], ["造成500点伤害；持续5秒"])

    def test_mixed_quoted_level_descriptions_keep_every_level(self):
        fields = {
            "tip": "减防（等级 1）,减防（等级 2）,减防（等级max）",
            "ubertip": '减少15点护甲,减少30点护甲,"减少200点护甲,造成8000点伤害"',
        }

        levels = self.builder.ability_level_records(
            "A001", fields, "减防光环", mixed_quoted_slots=True
        )

        self.assertEqual([item["level_label"] for item in levels], ["1级", "2级", "满级"])
        self.assertEqual(levels[2]["descriptions"], ["减少200点护甲；造成8000点伤害"])

    def test_five_element_branches_are_discovered_with_source_levels(self):
        ability_texts = {
            "A001": {
                "name": "=强化五行*木",
                "tip": "木·强化（等级 1）,木·强化（等级 7）[Max五行塔],木·强化（等级max）",
                "ubertip": "造成300点普通伤害,造成14700点普通伤害,造成30000点普通伤害",
            },
        }

        branches = self.builder.five_element_branch_records(ability_texts)

        self.assertEqual(len(branches), 1)
        self.assertEqual(branches[0]["element"], "木")
        self.assertEqual(branches[0]["name"], "强化五行")
        self.assertEqual(
            [item["level_label"] for item in branches[0]["_levels"]],
            ["1级", "7级", "满级"],
        )

    def test_player_level_damage_is_compact_and_chance_is_recognized(self):
        record = self.builder.make_skill_record(
            skill_key="A001",
            name="疯狂箭",
            descriptions=[
                "攻击时有10%的机会激发疯狂箭，对范围敌人造成200点穿刺伤害，持续3秒"
            ],
            effect="按游戏内说明执行",
            damage_rows=[],
            cooldown="",
            range_text="",
        )

        self.assertEqual(record["probability"], "10%")
        self.assertEqual(self.builder.render_compact_damage(record["damage_rows"]), "200点穿刺伤害")

    def test_level_positions_survive_blank_intermediate_tip_names(self):
        fields = {
            "tip": "强攻,,,,强攻[Max]",
            "ubertip": "造成10点伤害,造成20点伤害,造成30点伤害,造成40点伤害,造成50点伤害",
        }

        levels = self.builder.ability_level_records("A001", fields, "强攻")

        self.assertEqual(
            [item["level_label"] for item in levels],
            ["1级", "2级", "3级", "4级", "满级"],
        )

    def test_missing_last_level_description_is_not_invented(self):
        fields = {
            "tip": "流星[等级 1],流星[等级 2],流星[Max]",
            "ubertip": '"造成10点伤害","造成20点伤害"',
        }

        levels = self.builder.ability_level_records("A001", fields, "流星")

        self.assertEqual([item["level_label"] for item in levels], ["1级", "2级"])
        self.assertNotIn("满级", [item["level_label"] for item in levels])

    def test_growth_summary_removes_duplicate_aggregate_text(self):
        detail = "当前可激活（金） 1.攻击光环 增加60%攻击力。"
        descriptions = [
            detail,
            "切换五行(金)；切换五行(木)",
            f"切换五行(金)；切换五行(木)；{detail}",
        ]

        self.assertEqual(
            self.builder.concise_description_lines(descriptions),
            [detail.rstrip("。")],
        )

    def test_five_element_summary_is_split_by_element_and_effect(self):
        description = (
            "[魔法值200+木材3会自动升级下列技能] 当前可激活（金） "
            "（使用五行激活可激活） 1.攻击光环 增加60%攻击力。 "
            "2.五行塔 增加80点基础攻击力；"
            "[魔法值200+木材3会自动升级下列技能] 当前可激活（木） "
            "（使用五行激活可激活） 1.五行塔 增加120点基础攻击力。 "
            "2.减速光环 减少敌人10%移动速度；"
            "[魔法值200+木材3会自动升级下列技能] 当前可激活（水） "
            "（使用五行激活可激活） 1.减速光环 减少敌人50%移动速度。 "
            "2.加速光环 增加建筑30%攻击速度；"
            "[魔法值200+木材3会自动升级下列技能] 当前可激活（火） "
            "（使用五行激活可激活） 1.加速光环 增加建筑10%攻击速度。 "
            "2.减防光环 减少敌人20点护甲；"
            "[魔法值200+木材3会自动升级下列技能] 当前可激活（土） "
            "（使用五行激活可激活） 1.减防光环 减少敌人18点护甲。 "
            "2.攻击光环 增加建筑30%攻击力"
        )

        self.assertEqual(
            self.builder.concise_description_lines([description]),
            [
                "升级：200魔法 + 3木材",
                "金｜攻击光环 增加60%攻击力。",
                "金｜五行塔 增加80点基础攻击力",
                "木｜五行塔 增加120点基础攻击力。",
                "木｜减速光环 减少敌人10%移动速度",
                "水｜减速光环 减少敌人50%移动速度。",
                "水｜加速光环 增加建筑30%攻击速度",
                "火｜加速光环 增加建筑10%攻击速度。",
                "火｜减防光环 减少敌人20点护甲",
                "土｜减防光环 减少敌人18点护甲。",
                "土｜攻击光环 增加建筑30%攻击力",
            ],
        )

    def test_five_element_activation_mapping_is_split_by_element(self):
        description = (
            "只能对1级光环塔使用。激活技能列表："
            "五行--强光环---强技能---伤害类型 "
            "金：攻击光环--五 行 塔--穿刺伤害 "
            "木：五 行 塔--减速光环--普通伤害 "
            "水：减速光环--加速光环--混乱伤害 "
            "火：加速光环--减防光环--魔法伤害 "
            "土：减防光环--攻击光环--通用伤害"
        )

        self.assertEqual(
            self.builder.concise_description_lines([description]),
            [
                "只能对1级光环塔使用。",
                "金｜攻击光环 → 五行塔 → 穿刺伤害",
                "木｜五行塔 → 减速光环 → 普通伤害",
                "水｜减速光环 → 加速光环 → 混乱伤害",
                "火｜加速光环 → 减防光环 → 魔法伤害",
                "土｜减防光环 → 攻击光环 → 通用伤害",
            ],
        )

    def test_growth_comparison_forms_only_keep_base_and_max_leaves(self):
        catalog = {
            "strings": {
                "n001": {"Upgrade": "n002"},
                "n002": {"Upgrade": "n003"},
                "n003": {"Upgrade": ""},
            },
            "ui": {},
        }

        self.assertEqual(
            self.builder._comparison_form_ids("n001", catalog),
            ["n001", "n003"],
        )

    def test_all_registered_maps_publish_compact_growth_skill_levels(self):
        maps_root = historical_maps_directory()
        registered_map_ids = {row['id'] for row in registered_maps() if row['deleted_at'] is None}
        self.assertTrue(registered_map_ids, 'Active historical registrations must be nonempty')
        checked = 0
        for map_directory in sorted(path for path in maps_root.iterdir() if path.is_dir()):
            if map_directory.name not in registered_map_ids:
                continue
            profile_path = historical_artifacts(map_directory.name) / 'player_profiles/player_profiles.json'
            self.assertTrue(profile_path.is_file(), 'Every registered historical profile is required')
            document = json.loads(profile_path.read_text(encoding="utf-8"))
            manifest = json.loads(
                (map_directory / "artifacts" / "manifest.json").read_text(encoding="utf-8")
            )
            self.assertEqual(document["schema_version"], 4, map_directory.name)
            self.assertEqual(
                len(document["growth_towers"]),
                manifest["counts"]["growthTowers"],
                map_directory.name,
            )
            self.assertEqual(
                len(document["classified_towers"]),
                51,
                map_directory.name,
            )
            self.assertEqual(
                len({tower["tower_id"] for tower in document["growth_towers"]}),
                len(document["growth_towers"]),
                map_directory.name,
            )
            for tower in document["growth_towers"]:
                self.assertNotRegex(tower["tower_name"], r"(?:1\s*级|一级)$")
                if tower["tower_name"] == "五行塔":
                    five_element_skill = next(
                        skill
                        for skill in tower["skills"]
                        if skill["name"] == "切换五行"
                    )
                    element_lines = [
                        line
                        for line in five_element_skill["summary_lines"]
                        if re.match(r"^[金木水火土]｜", line)
                    ]
                    self.assertEqual(
                        {line[0] for line in element_lines},
                        set("金木水火土"),
                        map_directory.name,
                    )
                    self.assertTrue(
                        all(
                            sum(line.startswith(f"{element}｜") for line in element_lines)
                            == 2
                            for element in "金木水火土"
                        ),
                        map_directory.name,
                    )
                    branches = five_element_skill.get("five_element_branches") or []
                    self.assertEqual(len(branches), 10, map_directory.name)
                    self.assertTrue(
                        all(
                            sum(branch["element"] == element for branch in branches) == 2
                            for element in "金木水火土"
                        ),
                        map_directory.name,
                    )
                    for branch in branches:
                        labels = [level["label"] for level in branch["levels"]]
                        self.assertEqual(len(labels), len(set(labels)), map_directory.name)
                        self.assertIn("1级", labels, map_directory.name)
                        self.assertIn("满级", labels, map_directory.name)
                    activation_skill = next(
                        skill
                        for skill in tower["skills"]
                        if skill["name"] == "五行激活"
                    )
                    activation_lines = [
                        line
                        for line in activation_skill["summary_lines"]
                        if re.match(r"^[金木水火土]｜", line)
                    ]
                    self.assertTrue(
                        all(
                            sum(
                                line.startswith(f"{element}｜")
                                for line in activation_lines
                            )
                            == 1
                            for element in "金木水火土"
                        ),
                        map_directory.name,
                    )
                database_path = (
                    map_directory
                    / "artifacts"
                    / "tower_database"
                    / "growth_towers"
                    / f"{tower['tower_id']}.json"
                )
                database = json.loads(database_path.read_text(encoding="utf-8"))
                database_skills = {
                    skill["skill_id"]: skill for skill in database["skills"]
                }
                for skill in tower["skills"]:
                    self.assertIn("summary_lines", skill)
                    self.assertIn("levels", skill)
                    labels = [level["label"] for level in skill["levels"]]
                    keys = [level["key"] for level in skill["levels"]]
                    self.assertEqual(len(labels), len(set(labels)), skill["name"])
                    self.assertEqual(len(keys), len(set(keys)), skill["name"])
                    for level in skill["levels"]:
                        self.assertTrue(level["descriptions"], skill["name"])
                        self.assertTrue(level["summary_lines"], skill["name"])
                    self.assertEqual(
                        database_skills[skill["skill_key"]]["player_levels"],
                        skill["levels"],
                    )
            checked += 1
        self.assertEqual(checked, len(registered_map_ids))


if __name__ == "__main__":
    unittest.main()
