import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "extract_hero_skill_panels.py"


def load_module():
    spec = importlib.util.spec_from_file_location("extract_hero_skill_panels", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


TOTEM_SCRIPT = "\n".join(
    [
        "function BUp takes nothing returns boolean",
        "return GetUnitTypeId(GetConstructedStructure())==$6830364C",
        "endfunction",
        "function BUq takes nothing returns nothing",
        "call CreateNUnitsAtLoc(1,$4830364B,GetOwningPlayer(GetTriggerUnit()),Za,bj_UNIT_FACING)",
        "set R2=GetLastCreatedUnit()",
        "endfunction",
        "function BUs takes nothing returns boolean",
        "return GetSpellAbilityId()==$4130414A or GetSpellAbilityId()==$4130414B",
        "endfunction",
        "function BUt takes nothing returns nothing",
        "if GetSpellAbilityId()==$4130414B then",
        "if GetPlayerState(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_LUMBER)>=12 and GetUnitStateSwap(UNIT_STATE_MANA,GetTriggerUnit())>=300. then",
        "set JK[1]=JK[1]+1",
        "call SetUnitManaBJ(R2,GetUnitStateSwap(UNIT_STATE_MANA,R2)-300.)",
        "call DisplayTimedTextToPlayer(GetOwningPlayer(GetTriggerUnit()),0,0,5.,\"|cff20c000穿刺升级成功|r\")",
        "call DisplayTimedTextToPlayer(GetOwningPlayer(GetTriggerUnit()),0,0,5.,\"|cff20c000普通升级成功|r\")",
        "call DisplayTimedTextToPlayer(GetOwningPlayer(GetTriggerUnit()),0,0,5.,\"|cff20c000混乱升级成功|r\")",
        "call DisplayTimedTextToPlayer(GetOwningPlayer(GetTriggerUnit()),0,0,5.,\"|cff20c000魔法升级成功|r\")",
        "endif",
        "endif",
        "if GetSpellAbilityId()==$4130414A then",
        "if DU[GetConvertedPlayerId(GetTriggerPlayer())]<4 and GetPlayerState(GetTriggerPlayer(),PLAYER_STATE_RESOURCE_LUMBER)>=1*(DU[GetConvertedPlayerId(GetTriggerPlayer())]*18) and GetHeroStatBJ(bj_HEROSTAT_STR,GetTriggerUnit(),true)>=DU[GetConvertedPlayerId(GetTriggerPlayer())]*80 then",
        "call UnitAddAbilityBJ($41304141,GetSpellAbilityUnit())",
        "call UnitAddAbilityBJ($41304142,GetSpellAbilityUnit())",
        "call UnitAddAbilityBJ($41304148,GetSpellAbilityUnit())",
        "call UnitAddAbilityBJ($41304149,GetSpellAbilityUnit())",
        "endif",
        "endif",
        "endfunction",
        "function BUw takes nothing returns nothing",
        "set JL=JN[1]*JN[2]*(JN[3]*JN[4])*(GetHeroStr(R2,false)+GetHeroAgi(R2,false)+GetHeroInt(R2,false))/1",
        "set JR=GetRandomInt(JL*(JQ+LX*3)/100,JL)",
        "call UnitDamagePointLoc(R2,.1,1000.,bX,I2R(JR),ATTACK_TYPE_PIERCE,DAMAGE_TYPE_NORMAL)",
        "call UnitDamagePointLoc(R2,.1,1000.,bX,I2R(JR),ATTACK_TYPE_MELEE,DAMAGE_TYPE_NORMAL)",
        "call UnitDamagePointLoc(R2,.1,1000.,bX,I2R(JR),ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL)",
        "call UnitDamagePointLoc(R2,.1,1000.,bX,I2R(JR),ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)",
        "endfunction",
    ]
)


class ExtractHeroSkillPanelsTest(unittest.TestCase):
    def test_spellbook_profile_keeps_meaningful_direct_operator_skills(self):
        panels = load_module()

        supplemental = panels.operator_supplemental_ability_ids(
            operator_ids=["H001"],
            learning_buttons=[{"button_id": "A100", "child_ability_ids": ["A101"]}],
            unit_abilities={
                "H001": {
                    "abilList": "A100,A102,A103,A0B6,Avul",
                }
            },
            ability_texts={
                "A100": {"tip": "学习技能"},
                "A102": {"tip": "范围攻击", "ubertip": "攻击范围内所有敌人"},
                "A103": {"name": "球体"},
            },
        )

        self.assertEqual(supplemental, ["A102"])

    def test_dynamic_tooltip_array_is_resolved_without_leaking_script_text(self):
        panels = load_module()
        script = "\n".join(
            [
                'call renamedTooltipFunction(hero,$41303031,1,215,""+Talent[Choice[1]])',
                'set Talent[1]="增加20%力量伤害"',
                'set Talent[2]="减少0.5秒冷却"',
            ]
        )

        descriptions = panels.collect_dynamic_descriptions(script, ["A001"])["A001"]

        self.assertEqual(
            [item["text"] for item in descriptions],
            ["增加20%力量伤害", "减少0.5秒冷却"],
        )
        self.assertNotIn("call jp", json.dumps(descriptions, ensure_ascii=False))

    def test_dynamic_tooltip_keeps_referenced_runtime_formula_options(self):
        panels = load_module()
        script = "\n".join(
            [
                "function UpdateTooltip takes nothing returns nothing",
                'set Formula="[（力量*力量）/6]"',
                'set DamageType="普通"',
                'set Formula="[（敏捷*敏捷）/9]"',
                'set DamageType="穿刺"',
                'call renamedTooltipFunction(hero,$41303031,1,218,"造成"+Formula+DamageType+"伤害")',
                "endfunction",
            ]
        )

        descriptions = panels.collect_dynamic_descriptions(script, ["A001"])["A001"]
        texts = [item["text"] for item in descriptions]

        self.assertIn("造成 伤害", texts)
        self.assertIn("实际伤害候选：[（力量*力量）/6]、[（敏捷*敏捷）/9]", texts)
        self.assertIn("实际伤害类型候选：普通、穿刺", texts)
        self.assertNotIn("set Formula", json.dumps(descriptions, ensure_ascii=False))

    def test_direct_operator_profile_keeps_real_skills_and_excludes_builder_controls(self):
        panels = load_module()
        script = "\n".join(
            [
                "function GrantCondition takes nothing returns boolean",
                "return GetSpellAbilityId()==$4130544A",
                "endfunction",
                "function GrantAction takes nothing returns nothing",
                "call UnitAddAbilityBJ($4130544B,GetTriggerUnit())",
                "endfunction",
                "function RegisterGrant takes nothing returns nothing",
                "call TriggerAddCondition(t,Condition(function GrantCondition))",
                "call TriggerAddAction(t,function GrantAction)",
                "endfunction",
            ]
        )

        profile = panels.build_direct_operator_profile(
            tower={"tower_id": "h08O", "tower_name": "infernal", "version": "v-test"},
            operator_ids=["H08W"],
            unit_abilities={
                "H08W": {
                    "abilList": "A03C,A04B,A04D,A0B6,A0CD,A0TJ,Avul",
                    "heroAbilList": "A05Y,A060,A05Z,A0FL",
                }
            },
            script_text=script,
            ability_texts={
                "A0TJ": {"tip": "infernal gift", "ubertip": "grant one random skill"},
                "A0TK": {"tip": "green swarm", "ubertip": "green swarm details"},
            },
            ability_data={"A0TJ": {"code": "AOsf"}, "A0TK": {"code": "Acri"}},
        )

        self.assertEqual(profile["profile_kind"], "direct_operator_profile")
        self.assertEqual(profile["child_ability_ids"], ["A0TJ"])
        self.assertEqual(profile["learned_ability_ids"], ["A0TK"])
        self.assertEqual(profile["child_abilities"][0]["description"], "grant one random skill")
        self.assertEqual(profile["learned_abilities"][0]["description"], "green swarm details")

    def test_direct_operator_profile_does_not_claim_skills_granted_to_a_target(self):
        panels = load_module()
        script = "\n".join(
            [
                "function Tame takes nothing returns nothing",
                "if GetSpellAbilityId()==$41304E46 then",
                "call UnitAddAbilityBJ($41304D52,GetSpellTargetUnit())",
                "endif",
                "endfunction",
            ]
        )

        profile = panels.build_direct_operator_profile(
            tower={"tower_id": "h05Z", "tower_name": "tamer", "version": "v-test"},
            operator_ids=["H05Y"],
            unit_abilities={"H05Y": {"abilList": "A0NF,A0MP,A0MO,A0NG,Avul"}},
            script_text=script,
            ability_texts={
                ability_id: {"tip": ability_id, "ubertip": f"{ability_id} details"}
                for ability_id in ["A0NF", "A0MP", "A0MO", "A0NG", "A0MR"]
            },
            ability_data={},
        )

        self.assertEqual(profile["child_ability_ids"], ["A0NF", "A0MP", "A0MO", "A0NG"])
        self.assertEqual(profile["learned_ability_ids"], [])

    def test_no_learning_button_tower_gets_source_backed_evidence_profile(self):
        panels = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h08O_test"
            profile_dir.mkdir(parents=True)
            (version_dir / "hero_towers").mkdir(parents=True)
            (version_dir / "tower_database" / "evidence").mkdir(parents=True)
            (version_dir / "hero_towers" / "hero_towers.csv").write_text(
                "\n".join(
                    [
                        "version,tower_id,tower_name",
                        "v-test,h08O,test",
                    ]
                ),
                encoding="utf-8",
            )
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h08O",
                        "tower_name": "test",
                        "tower_type": "hero_tower",
                        "unit_data": {
                            "raw_fields": {
                                "UnitStrings": {
                                    "Name": "test",
                                    "Tip": "test tip",
                                    "Ubertip": "test tower body text",
                                }
                            }
                        },
                        "skills": [
                            {
                                "ability_id": "A04B",
                                "ability_name": "AHtc",
                                "cooldown": "1:1",
                                "description": "",
                                "source_files": ["Units/UnitAbilities.slk", "Units/AbilityData.slk"],
                            }
                        ],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            (profile_dir / "mechanisms.json").write_text(
                json.dumps(
                    [
                        {
                            "mechanism_type": "hidden_skill",
                            "ability_id": "A0TW",
                            "source_file": "war3map.j",
                            "source_line": 47239,
                            "evidence": "call SetUnitAbilityLevelSwapped($41305457,GetLastCreatedUnit(),4)",
                            "confidence": "medium",
                            "needs_manual_review": "true",
                        }
                    ],
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            (version_dir / "tower_database" / "evidence" / "all_evidence.csv").write_text(
                "\n".join(
                    [
                        "evidence_id,version,evidence_type,evidence_group,tower_id,tower_name,tower_type,ability_id,ability_name,source_table,source_file,source_line,raw_field,raw_value,raw_context,is_game_tooltip,is_script_generated,confidence,needs_manual_review,notes,has_source_file,has_source_line,has_tower_id,has_ability_id,is_direct_game_text,is_formula_source,is_binding_only,review_priority",
                        "TXT-1,v-test,skill_text,tower_description,h08O,test,hero_tower,,,text_index/chinese_skill_text_index.csv,Units__CampaignUnitStrings.txt,5681,Ubertip,test tower body text,tower_description,true,false,high,false,,true,true,true,false,true,false,false,90",
                    ]
                ),
                encoding="utf-8",
            )

            stats = panels.write_individual_learning_profiles(version_dir)

            output = version_dir / "hero_skill_text" / "tower_skill_profiles" / "h08O_test" / "skill_profile.json"
            self.assertEqual(stats["direct_evidence_profile_count"], 1)
            self.assertTrue(output.exists())
            profile = json.loads(output.read_text(encoding="utf-8"))
            self.assertEqual(profile["profile_kind"], "direct_hero_evidence_profile")
            self.assertEqual(profile["learning_button_status"], "not_found")
            self.assertEqual(profile["game_skill_tooltip_status"], "not_found")
            self.assertEqual(profile["tower_description_texts"][0]["source_line"], "5681")
            self.assertEqual(profile["direct_ability_bindings"][0]["ability_id"], "A04B")
            self.assertEqual(profile["hidden_skill_candidates"][0]["ability_id"], "A0TW")

    def test_read_hero_tower_rows_excludes_blademaster_growth_tower(self):
        panels = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            (version_dir / "hero_towers").mkdir(parents=True)
            (version_dir / "hero_towers" / "hero_towers.csv").write_text(
                "\n".join(
                    [
                        "version,tower_id,tower_name",
                        "v-test,h02S,blademaster",
                        "v-test,h08O,infernal",
                    ]
                ),
                encoding="utf-8",
            )

            rows = panels.read_hero_tower_rows(version_dir)

            self.assertEqual([row["tower_id"] for row in rows], ["h08O"])

    def test_totem_script_is_converted_to_player_skill_panel(self):
        panels = load_module()

        profile = panels.build_totem_skill_panel(TOTEM_SCRIPT, "v-test")

        self.assertEqual(profile["tower_id"], "h06L")
        self.assertEqual(profile["operator_unit_id"], "H06K")
        self.assertEqual(profile["skill_panels"][0]["ability_id"], "A0AJ")
        self.assertEqual(profile["skill_panels"][0]["name"], "随机学习技能")
        self.assertEqual(profile["skill_panels"][1]["ability_id"], "A0AK")
        self.assertEqual(profile["skill_panels"][1]["name"], "随机升级技能")
        self.assertEqual(profile["learned_output_skills"], ["A0AA", "A0AB", "A0AH", "A0AI"])
        self.assertEqual(
            [item["attack_type_cn"] for item in profile["damage_outputs"]],
            ["穿刺", "物理/普通", "混乱", "魔法"],
        )
        self.assertIn("JN[1]*JN[2]*(JN[3]*JN[4])", profile["damage_formula"])
        self.assertIn("GetRandomInt", profile["damage_formula"])
        self.assertTrue(profile["needs_manual_review"])

    def test_report_writer_outputs_concise_chinese_text(self):
        panels = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            (version_dir / "raw").mkdir(parents=True)
            (version_dir / "raw" / "war3map.j").write_text(TOTEM_SCRIPT, encoding="utf-8")

            stats = panels.generate_hero_skill_panels(version_dir)

            report_path = version_dir / "hero_skill_text" / "英雄塔技能排查版.md"
            text = report_path.read_text(encoding="utf-8")
            self.assertEqual(stats["totem_panel_count"], 1)
            self.assertIn("## 图腾", text)
            self.assertIn("随机学习技能", text)
            self.assertIn("随机升级技能", text)
            self.assertIn("穿刺 / 物理/普通 / 混乱 / 魔法", text)
            self.assertIn("伤害公式", text)

    def test_operator_candidates_skip_notice_unit_and_keep_real_hero_units(self):
        panels = load_module()
        script = "\n".join(
            [
                "function BTO takes nothing returns boolean",
                "return GetUnitTypeId(GetConstructedStructure())==$68303552",
                "endfunction",
                "function BTP takes nothing returns nothing",
                "call CreateNUnitsAtLoc(1,$6F766C6E,GetTriggerPlayer(),Za,bj_UNIT_FACING)",
                "endfunction",
                "function BTU takes nothing returns nothing",
                "if GetUnitTypeId(GetConstructedStructure())==$68303552 then",
                "call CreateNUnitsAtLoc(1,$48303630,GetOwningPlayer(GetTriggerUnit()),Za,bj_UNIT_FACING)",
                "call CreateNUnitsAtLoc(1,$48303553,GetOwningPlayer(GetTriggerUnit()),Za,bj_UNIT_FACING)",
                "endif",
                "endfunction",
            ]
        )

        candidates = panels.infer_constructed_operator_candidates(script, "h05R")

        self.assertEqual([item["unit_id"] for item in candidates], ["H060", "H05S"])

    def test_operator_candidates_follow_unit_creation_wrapper(self):
        panels = load_module()
        script = "\n".join(
            [
                "function createUnitGroup takes integer count,integer unitId,player owner,location where,real facing returns group",
                "local group result",
                "set result=CreateNUnitsAtLoc(count,unitId,owner,where,facing)",
                "return result",
                "endfunction",
                "function BuildHero takes nothing returns nothing",
                "if GetUnitTypeId(GetConstructedStructure())==$68303352 then",
                "call createUnitGroup(1,$48303351,GetTriggerPlayer(),Za,bj_UNIT_FACING)",
                "endif",
                "endfunction",
            ]
        )

        candidates = panels.infer_constructed_operator_candidates(script, "h03R")

        self.assertEqual([item["unit_id"] for item in candidates], ["H03Q"])

    def test_spellbook_learning_button_summary_uses_operator_abil_list(self):
        panels = load_module()

        buttons = panels.find_learning_buttons(
            ["H06K"],
            {"H06K": {"abilList": "A0AM,A0AL,Avul"}},
            {"A0AM": {"code": "Aroc"}, "A0AL": {"code": "Aspb", "DataA1": "A0AJ,A0AK"}},
        )

        self.assertEqual(buttons, [{"button_id": "A0AL", "child_ability_ids": ["A0AJ", "A0AK"]}])

    def test_single_learning_profile_links_buttons_learned_skills_and_damage(self):
        panels = load_module()
        script = "\n".join(
            [
                "function Learn takes nothing returns nothing",
                "if GetSpellAbilityId()==$41303031 then",
                "call UnitAddAbilityBJ($41313031,GetSpellAbilityUnit())",
                "endif",
                "if GetSpellAbilityId()==$41303032 then",
                "call UnitAddAbilityBJ($41313032,GetSpellAbilityUnit())",
                "endif",
                "endfunction",
                "function Damage takes nothing returns nothing",
                "if GetUnitAbilityLevelSwapped($41313031,GetAttacker())>=1 then",
                "call UnitDamagePointLoc(GetAttacker(),.1,300.,Qs,100.,ATTACK_TYPE_MAGIC,DAMAGE_TYPE_NORMAL)",
                "endif",
                "if GetUnitAbilityLevelSwapped($41313032,GetAttacker())>=1 then",
                "call UnitDamagePointLoc(GetAttacker(),.1,200.,Qs,50.,ATTACK_TYPE_PIERCE,DAMAGE_TYPE_ENHANCED)",
                "endif",
                "endfunction",
            ]
        )

        profile = panels.build_single_learning_tower_profile(
            tower={"tower_id": "h001", "tower_name": "测试塔", "version": "v-test"},
            operator_ids=["H001"],
            learning_buttons=[{"button_id": "ABOK", "child_ability_ids": ["A001", "A002"]}],
            script_text=script,
            ability_texts={
                "A001": {"name": "学习魔法"},
                "A101": {"name": "魔法输出"},
                "A102": {"name": "穿刺输出"},
            },
            ability_data={},
        )

        self.assertEqual(profile["tower_name"], "测试塔")
        self.assertEqual(profile["learned_ability_ids"], ["A101", "A102"])
        self.assertEqual(
            [item["attack_type_cn"] for item in profile["damage_outputs"]],
            ["魔法", "穿刺"],
        )
        self.assertIn("A001", profile["learn_actions"][0]["trigger_ability_id"])

    def test_single_learning_profile_collects_nearby_helper_damage_without_skill_id(self):
        panels = load_module()
        script = "\n".join(
            [
                "function Learn takes nothing returns nothing",
                "if GetSpellAbilityId()==$41303031 then",
                "call UnitAddAbilityBJ($41313031,GetSpellAbilityUnit())",
                "endif",
                "endfunction",
                "function NearbyDamage takes nothing returns nothing",
                "call UnitDamagePointLoc(GetAttacker(),.1,250.,Qs,200.,ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL)",
                "endfunction",
            ]
        )

        profile = panels.build_single_learning_tower_profile(
            tower={"tower_id": "h001", "tower_name": "测试塔", "version": "v-test"},
            operator_ids=["H001"],
            learning_buttons=[{"button_id": "ABOK", "child_ability_ids": ["A001"]}],
            script_text=script,
            ability_texts={},
            ability_data={},
        )

        self.assertEqual([item["attack_type_cn"] for item in profile["damage_outputs"]], ["混乱"])

    def test_learning_profile_markdown_is_player_readable(self):
        panels = load_module()
        profile = {
            "tower_id": "h001",
            "tower_name": "测试塔",
            "operator_unit_ids": ["H001"],
            "learning_buttons": [{"button_id": "ABOK", "child_ability_ids": ["A001"]}],
            "child_abilities": [{"ability_id": "A001", "ability_name": "学习火焰", "description": "学习一个火焰技能", "dynamic_descriptions": []}],
            "learn_actions": [{"trigger_ability_id": "A001", "learned_ability_id": "A101", "source_line": "12"}],
            "learned_abilities": [{"ability_id": "A101", "ability_name": "火焰输出", "description": "", "dynamic_descriptions": []}],
            "damage_outputs": [{"attack_type_cn": "魔法", "attack_type": "ATTACK_TYPE_MAGIC", "damage_type": "DAMAGE_TYPE_NORMAL", "source_line": "20", "formula": "call UnitDamagePointLoc(...)", "confidence": "medium"}],
            "confidence": "medium",
            "needs_manual_review": True,
            "status": "自动初步档案",
        }

        text = panels.render_single_learning_profile_markdown(profile)

        self.assertIn("## 测试塔", text)
        self.assertIn("### 学习按钮", text)
        self.assertIn("学习火焰", text)
        self.assertIn("魔法", text)
        self.assertIn("需要人工核对", text)


if __name__ == "__main__":
    unittest.main()
