import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "generate_player_skill_db.py"
spec = importlib.util.spec_from_file_location("generate_player_skill_db", MODULE_PATH)
generator = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = generator
spec.loader.exec_module(generator)


class GeneratePlayerSkillDbTests(unittest.TestCase):
    def test_script_effect_summary_translates_damage_summon_and_chance(self):
        function = {
            "name": "BNZ",
            "start_line": 10,
            "end_line": 20,
            "text": "\n".join(
                [
                    "function BNZ takes nothing returns boolean",
                    "return GetUnitAbilityLevelSwapped($41304654,GetAttacker())==1 and GetRandomInt(1,10)==1",
                    "endfunction",
                    "function BNa takes nothing returns nothing",
                    "call CreateNUnitsAtLocFacingLocBJ(1,$6E303454,GetOwningPlayer(GetAttacker()),Qs,Qs)",
                    "call UnitApplyTimedLifeBJ(2.1,$42487765,GetLastCreatedUnit())",
                    "call UnitDamagePointLoc(GetAttacker(),.1,150.,Qs,I2R(GetHeroStatBJ(bj_HEROSTAT_STR,UG,false))*35.,ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)",
                    "endfunction",
                ]
            ),
        }

        summary = generator.summarize_script_functions_for_player([function])

        self.assertIn("10%几率", summary["effect_text"])
        self.assertIn("召唤 n04T", summary["effect_text"])
        self.assertIn("持续 2.1 秒", summary["effect_text"])
        self.assertEqual(summary["damage_summary"][0]["attack_type"], "英雄")
        self.assertEqual(summary["damage_summary"][0]["formula"], "力量 x 35")

    def test_script_effect_summary_keeps_summon_thresholds(self):
        function = {
            "name": "BO7",
            "text": "\n".join(
                [
                    "function BO7 takes nothing returns nothing",
                    "if GetHeroStatBJ(bj_HEROSTAT_INT,GetAttacker(),false)>=320 then",
                    "call CreateNUnitsAtLoc(1,$6E303447,GetOwningPlayer(GetAttacker()),Qs,bj_UNIT_FACING)",
                    "call UnitApplyTimedLifeBJ(3.+I2R(GC[GetConvertedPlayerId(GetOwningPlayer(GetAttacker()))]),$42726169,GetLastCreatedUnit())",
                    "else",
                    "if GetHeroStatBJ(bj_HEROSTAT_INT,GetAttacker(),false)<80 then",
                    "call CreateNUnitsAtLoc(1,$6E303433,GetOwningPlayer(GetAttacker()),Qs,bj_UNIT_FACING)",
                    "endif",
                    "endfunction",
                ]
            ),
        }

        summary = generator.summarize_script_functions_for_player([function])

        self.assertIn("智力≥320：召唤 n04G", summary["effect_text"])
        self.assertIn("智力<80：召唤 n043", summary["effect_text"])
        self.assertIn("持续 3+脚本变量 秒", summary["effect_text"])

    def test_generic_skill_uses_script_summary_when_available(self):
        profile = {
            "tower_id": "h001",
            "tower_name": "测试塔",
            "confidence": "medium",
        }
        pair = {"trigger_ability_id": "A001", "learned_ability_id": "A002"}
        script_summary = {
            "effect_text": "攻击时 20%几率召唤 n000，造成敏捷 x 30 穿刺伤害。",
            "damage_summary": [{"formula": "敏捷 x 30", "attack_type": "穿刺", "damage_type": "NORMAL", "range": "300", "confidence": "medium"}],
            "key_values": {"触发": "攻击时"},
        }

        record = generator.build_generic_skill_record(1, pair, profile, {}, script_summary)

        self.assertIn("20%几率", record["actual_effect_summary"])
        self.assertEqual(record["damage_summary"][0]["formula"], "敏捷 x 30")
        self.assertEqual(record["needs_manual_review"], True)

    def test_generic_skill_prefers_found_game_prompt_for_player_effect(self):
        profile = {
            "tower_id": "h001",
            "tower_name": "测试塔",
            "confidence": "medium",
            "learned_abilities": [{"ability_id": "A002", "raw_fields": {}}],
        }
        pair = {"trigger_ability_id": "A001", "learned_ability_id": "A002"}
        skill_texts = {
            "A002": [
                generator.SkillText(
                    ability_id="A002",
                    field="ubertip",
                    text="攻击敌人时造成力量*25点混乱伤害。",
                    source_file="war3map.j",
                    source_line="100",
                    is_dynamic="是",
                )
            ]
        }
        script_summary = {
            "effect_text": "施放技能时触发；设置 A002 等级 = 1",
            "damage_summary": [],
            "key_values": {"脚本函数": "ABC"},
        }

        record = generator.build_generic_skill_record(1, pair, profile, skill_texts, script_summary)

        self.assertEqual(record["actual_effect_summary"], "攻击敌人时造成力量*25点混乱伤害。")

    def test_player_prompt_removes_dynamic_placeholder_tail(self):
        skill_texts = {
            "A002": [
                generator.SkillText(
                    ability_id="A002",
                    field="ubertip",
                    text="攻击敌人造成[力量*25]点混乱伤害 天赋：[]****{Ob[1], I2S(Om[1])}",
                    source_file="war3map.j",
                    source_line="100",
                    is_dynamic="是",
                )
            ]
        }

        prompt = generator.ability_prompt("A002", skill_texts)

        self.assertEqual(prompt["text"], "攻击敌人造成[力量*25]点混乱伤害")

    def test_water_tower_override_has_five_player_skills(self):
        profile = {
            "version": "test",
            "tower_id": "h04N",
            "tower_name": "水魔",
            "operator_unit_ids": ["Hamg"],
            "learning_buttons": [{"button_id": "A0CT", "child_ability_ids": ["A0CU"]}],
            "child_ability_ids": ["A0CU", "A0CW", "A0CZ", "A0D2", "A0FR"],
            "learned_ability_ids": ["A0CV", "A0CX", "A0CY", "A0D1", "A0FT"],
        }
        record = generator.water_tower_override(profile, {"tip": "水魔塔", "ubertip": "说明"})

        self.assertEqual(record["tower_name"], "水魔")
        self.assertEqual(len(record["skills"]), 5)
        self.assertIn("敏捷", record["skills"][1]["damage_summary"][0]["formula"])
        self.assertEqual(record["skills"][1]["confidence"], "high")

    def test_totem_tower_override_keeps_two_player_skills(self):
        profile = {
            "version": "test",
            "tower_id": "h06L",
            "tower_name": "图腾",
            "operator_unit_id": "H06K",
            "operator_unit_ids": ["H06K"],
            "learning_buttons": [{"button_id": "A0AL", "child_ability_ids": ["A0AJ", "A0AK"]}],
            "learned_output_skills": ["A0AA", "A0AB", "A0AH", "A0AI"],
            "skill_panels": [
                {
                    "ability_id": "A0AJ",
                    "name": "随机学习技能",
                    "summary": "随机学会穿刺、物理/普通、混乱、魔法四种输出切换中的一个。",
                    "actual_rules": ["最多学习 4 个输出切换技能。"],
                    "confidence": "high",
                    "needs_manual_review": False,
                },
                {
                    "ability_id": "A0AK",
                    "name": "随机升级技能",
                    "summary": "随机把已学习的一个输出切换技能提升 1 级。",
                    "actual_rules": ["木材消耗：12。"],
                    "confidence": "medium",
                    "needs_manual_review": True,
                },
            ],
            "damage_formula": "JL=总属性；JR=随机伤害",
            "damage_outputs": [{"attack_type_cn": "穿刺", "damage_type": "DAMAGE_TYPE_NORMAL", "range": "1000"}],
            "cooldown_rule": {"summary": "共享冷却。", "script_table": ["敏捷 >= 300：6 秒"]},
            "manual_review_notes": ["需核对。"],
        }

        record = generator.totem_tower_override(profile, {"tip": "图腾塔", "ubertip": "说明"})

        self.assertEqual(len(record["skills"]), 2)
        self.assertIn("随机学习技能", record["skills"][0]["skill_display_name"])
        self.assertIn("JL=总属性", record["skills"][1]["actual_effect_summary"])
        self.assertEqual(record["skills"][1]["damage_summary"][0]["attack_type"], "穿刺")

    def test_render_tower_markdown_has_no_jass_code(self):
        record = {
            "tower_id": "h001",
            "tower_name": "测试塔",
            "operator_unit_ids": ["H001"],
            "tower_game_tip": "提示",
            "tower_game_description": "说明",
            "learning_button_ids": ["A001"],
            "learnable_ability_ids": ["A002"],
            "learned_ability_ids": ["A003"],
            "learning_rule": {"summary": "规则", "costs": []},
            "skills": [
                {
                    "skill_index": 1,
                    "skill_display_name": "测试技能",
                    "trigger_ability_id": "A002",
                    "learned_ability_id": "A003",
                    "game_prompt": "游戏提示",
                    "actual_effect_summary": "实际效果",
                    "damage_summary": [{"formula": "力量 x 10", "attack_type": "混乱", "damage_type": "NORMAL", "range": "300"}],
                    "confidence": "medium",
                    "needs_manual_review": True,
                    "review_notes": [],
                }
            ],
        }
        text = generator.render_tower_markdown(record)

        self.assertIn("测试塔", text)
        self.assertIn("实际效果", text)
        self.assertNotIn("call ", text)
        self.assertNotIn("UnitDamage", text)

    def test_build_database_from_current_fixture(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            current_dir = root / "current"
            profile_dir = (
                current_dir
                / "hero_skill_text"
                / "tower_skill_profiles"
                / "h001_test"
            )
            raw_dir = current_dir / "raw"
            skill_text_dir = current_dir / "skill_text_descriptions"
            profile_dir.mkdir(parents=True)
            raw_dir.mkdir(parents=True)
            skill_text_dir.mkdir(parents=True)
            (profile_dir / "skill_profile.json").write_text(
                json.dumps(
                    {
                        "version": "fixture",
                        "tower_id": "h001",
                        "tower_name": "测试英雄塔",
                        "child_ability_ids": ["A001"],
                        "learned_ability_ids": [],
                        "child_abilities": [
                            {
                                "ability_id": "A001",
                                "ability_name": "测试技能",
                                "description": "造成100点魔法伤害。",
                                "raw_fields": {},
                            }
                        ],
                        "confidence": "high",
                        "needs_manual_review": False,
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            (raw_dir / "Units__CampaignUnitStrings.txt").write_text(
                "[h001]\nName=测试英雄塔\nTip=测试提示\nUbertip=测试说明\n",
                encoding="utf-8",
            )
            (raw_dir / "war3map.j").write_text("", encoding="utf-8")
            (
                skill_text_dir / "地图技能文字描述库.csv"
            ).write_text(
                "ability_id,field,text,source_file,source_line,is_dynamic\n"
                "A001,ubertip,造成100点魔法伤害。,fixture.txt,1,否\n",
                encoding="utf-8",
            )
            output_dir = root / "output"

            database = generator.build_database(current_dir, output_dir)

            self.assertEqual(database["tower_count"], 1)
            self.assertEqual(database["skill_count"], 1)
            self.assertEqual(
                database["towers"][0]["skills"][0]["game_prompt"],
                "造成100点魔法伤害。",
            )
            self.assertTrue((output_dir / "hero_tower_player_skill_db.json").exists())
            self.assertTrue(
                (output_dir / "hero_tower_player_skill_descriptions.md").exists()
            )


if __name__ == "__main__":
    unittest.main()
