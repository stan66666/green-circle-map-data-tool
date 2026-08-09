from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "audit_tower_skill_completeness.py"


def load_module():
    spec = importlib.util.spec_from_file_location(
        "audit_tower_skill_completeness", MODULE_PATH
    )
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module


class AuditTowerSkillCompletenessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.audit = load_module()

    def test_reports_missing_semantic_fields_without_guessing_values(self):
        profiles = {
            "hero_towers": [
                {
                    "tower_id": "h001",
                    "tower_name": "测试英雄",
                    "skills": [{"skill_key": "A001", "descriptions": []}],
                }
            ],
            "growth_towers": [],
        }
        evidence = {
            "map_sha256": "hash",
            "hero_towers": [
                {
                    "tower_key": "h001",
                    "tower_name": "测试英雄",
                    "skills": [
                        {
                            "skill_key": "A001",
                            "name": "测试爆发",
                            "fields": {
                                "ability:A001:name": "测试爆发",
                                "ability:A001:description": "攻击敌人时有25%几率对300范围地面敌人造成[力量*2]点混乱伤害，冷却3秒，持续5秒，消耗100魔法并降低30%移动速度。",
                                "ability:A001:damage": "力量乘2",
                                "ability:A001:value.Cool1": "3",
                                "ability:A001:value.Area1": "300",
                                "ability:A001:value.Dur1": "5",
                                "ability:A001:value.Cost1": "100",
                                "ability:A001:value.targs1": "ground,enemy",
                            },
                        }
                    ],
                }
            ],
            "growth_towers": [],
        }

        result = self.audit.audit_documents(profiles, evidence)
        skill = result["hero_towers"][0]["skills"][0]

        self.assertEqual(skill["status"], "REVIEW")
        self.assertEqual(
            skill["missing_fields"],
            ["damage_type", "probability", "trigger", "effect"],
        )
        self.assertIn("damage", skill["present_fields"])
        self.assertIn("cooldown", skill["present_fields"])
        self.assertIn("range", skill["present_fields"])
        self.assertIn("duration", skill["present_fields"])
        self.assertIn("resource_cost", skill["present_fields"])
        self.assertIn("targets", skill["present_fields"])

    def test_missing_chinese_description_is_separate_from_missing_values(self):
        profiles = {
            "hero_towers": [],
            "growth_towers": [
                {
                    "tower_id": "n001",
                    "tower_name": "测试成长塔",
                    "skills": [{"skill_key": "A002", "descriptions": []}],
                }
            ],
        }
        evidence = {
            "map_sha256": "hash",
            "hero_towers": [],
            "growth_towers": [
                {
                    "tower_key": "n001",
                    "tower_name": "测试成长塔",
                    "skills": [
                        {
                            "skill_key": "A002",
                            "name": "未找到技能名称",
                            "fields": {"ability:A002:name": "未找到技能名称"},
                        }
                    ],
                }
            ],
        }

        result = self.audit.audit_documents(profiles, evidence)
        skill = result["growth_towers"][0]["skills"][0]

        self.assertEqual(skill["status"], "MISSING_TEXT")
        self.assertEqual(result["summary"]["missing_text_count"], 1)

    def test_semantic_duration_cost_and_targets_count_as_actual_fields(self):
        present = self.audit.field_presence(
            {
                "ability:A001:duration": "持续5秒",
                "ability:A001:resource_cost": "100点魔法",
                "ability:A001:targets": "范围内敌人",
            }
        )

        self.assertTrue({"duration", "resource_cost", "targets"}.issubset(present))

    def test_audits_player_skill_groups_from_tower_database(self):
        result = self.audit.audit_tower_database_modules(
            [
                {
                    "category": "hero",
                    "tower": {"tower_id": "h001", "tower_name": "测试英雄"},
                    "skills": [
                        {
                            "name": "测试技能",
                            "descriptions": [
                                "每攻击5次造成[力量*2]点混乱伤害，冷却3秒。"
                            ],
                            "actual_data": {
                                "damage": "力量乘2",
                                "damage_type": "混乱伤害",
                                "cooldown": "3秒",
                                "trigger": "每攻击5次",
                            },
                        }
                    ],
                }
            ],
            [],
        )

        self.assertEqual(result["summary"]["hero_skill_count"], 1)
        self.assertEqual(result["summary"]["review_count"], 0)
        self.assertEqual(result["hero_towers"][0]["status"], "PASS")

    def test_damage_modifiers_do_not_require_a_standalone_damage_formula(self):
        descriptions = [
            "变身后技能伤害增加25%，并将伤害改为无视护甲。",
            "重置当前技能伤害类型和伤害倍数。",
            "天赋使群体流星增加17%伤害。",
            "毁灭状态下每次跺脚都会暴击，雷霆一击伤害提升为3倍。",
        ]

        expected = self.audit.field_expectations(descriptions)

        self.assertNotIn("damage", expected)
        self.assertIn("effect", expected)
        self.assertIn("damage_type", expected)

    def test_conditional_cooldown_wording_does_not_require_numeric_cooldown(self):
        conditional = self.audit.field_expectations(
            ["冷却小熊猫每次发动技能熊猫大哥会使用一次该技能。"]
        )
        numeric = self.audit.field_expectations(["该技能冷却时间为12秒。"])

        self.assertNotIn("cooldown", conditional)
        self.assertIn("cooldown", numeric)

    def test_enemy_ground_unit_wording_requires_targets(self):
        expected = self.audit.field_expectations(["穿透之箭攻击敌方地面单位。"])

        self.assertIn("targets", expected)

    def test_non_numeric_range_and_duration_modifiers_do_not_require_values(self):
        expected = self.audit.field_expectations(
            ["对范围敌人疯狂乱射。升级后增加冰雹术持续时间。"]
        )

        self.assertNotIn("range", expected)
        self.assertNotIn("duration", expected)

    def test_numeric_probability_is_required_but_relative_probability_is_effect_only(self):
        absolute = self.audit.field_expectations(["攻击时有25%几率额外释放一次技能。"])
        relative = self.audit.field_expectations(["变身后吸收光的概率减少1倍。"])

        self.assertIn("probability", absolute)
        self.assertNotIn("probability", relative)
        self.assertIn("effect", relative)

    def test_player_markdown_does_not_show_internal_ids(self):
        document = {
            "summary": {
                "hero_tower_count": 1,
                "growth_tower_count": 0,
                "hero_skill_count": 1,
                "growth_skill_count": 0,
                "pass_count": 0,
                "review_count": 1,
                "missing_text_count": 0,
            },
            "hero_towers": [
                {
                    "tower_id": "h001",
                    "tower_name": "测试英雄",
                    "skill_count": 1,
                    "pass_count": 0,
                    "review_count": 1,
                    "missing_text_count": 0,
                    "missing_field_counts": {"damage": 1},
                    "skills": [
                        {
                            "skill_name": "测试技能",
                            "ability_ids": ["A001"],
                            "status": "REVIEW",
                            "present_fields": ["description"],
                            "missing_fields": ["damage"],
                            "notes": "需要补齐实际伤害",
                        }
                    ],
                }
            ],
            "growth_towers": [],
        }

        markdown = self.audit.render_markdown(document)

        self.assertNotIn("h001", markdown)
        self.assertNotIn("A001", markdown)
        self.assertIn("测试英雄", markdown)
        self.assertIn("测试技能", markdown)


if __name__ == "__main__":
    unittest.main()
