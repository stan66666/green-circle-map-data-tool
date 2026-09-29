from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "audit_project_data_completeness",
    ROOT / "tools" / "audit_project_data_completeness.py",
)
assert SPEC and SPEC.loader
AUDIT = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = AUDIT
SPEC.loader.exec_module(AUDIT)


class ProjectDataCompletenessAuditTests(unittest.TestCase):
    def test_unresolved_script_formula_is_review_and_keeps_exact_evidence(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            folder = Path(temp_dir)
            module = {
                "map_sha256": "abc",
                "tower": {"tower_id": "h001", "tower_name": "测试塔"},
                "skills": [{
                    "skill_id": "A001", "name": "技能",
                    "descriptions": ["造成500点伤害。"],
                    "expected_fields": ["damage"],
                    "actual_data": {"damage": "玩家系数乘5"},
                    "sources": [{"source_type": "script_calculation", "source_file": "script.j", "source_line": 10}],
                }],
            }
            target = folder / "h001.json"
            target.write_text(json.dumps(module), encoding="utf-8")
            first = AUDIT.audit_tower_category(folder, "hero", "abc")
            self.assertEqual(first.confirmed_damage_gap_count, 0)
            self.assertEqual(first.missing_damage_count, 1)
            self.assertEqual(first.anomalies[0]["kind"], "unresolved_script_formula")
            self.assertEqual(first.anomalies[0]["severity"], "REVIEW")
            module["skills"][0]["actual_data"]["damage"] = "玩家系数乘6"
            target.write_text(json.dumps(module), encoding="utf-8")
            second = AUDIT.audit_tower_category(folder, "hero", "abc")
            self.assertNotEqual(first.anomalies[0]["damageEvidenceHash"], second.anomalies[0]["damageEvidenceHash"])
            module["skills"][0]["actual_data"]["damage"] = "未找到"
            target.write_text(json.dumps(module), encoding="utf-8")
            missing = AUDIT.audit_tower_category(folder, "hero", "abc")
            self.assertEqual(missing.anomalies[0]["severity"], "FAIL")

    def test_auxiliary_ability_without_own_tooltip_is_not_a_player_skill_text_gap(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            folder = Path(temp_dir)
            module = {
                "map_sha256": "abc",
                "tower": {"tower_id": "h001", "tower_name": "测试塔"},
                "skills": [
                    {
                        "skill_id": "A001",
                        "name": "主技能",
                        "descriptions": ["地图内完整中文说明"],
                        "abilities": [
                            {
                                "ability_id": "A001",
                                "name": "主技能",
                                "description": "地图内完整中文说明",
                            },
                            {
                                "ability_id": "A002",
                                "name": "当前攻击状态",
                                "description": "",
                            },
                        ],
                        "expected_fields": [],
                        "actual_data": {},
                        "sources": [{"source_file": "ability.txt", "source_line": 10}],
                    }
                ],
            }
            (folder / "h001.json").write_text(
                json.dumps(module, ensure_ascii=False), encoding="utf-8"
            )

            result = AUDIT.audit_tower_category(folder, "hero", "abc")

            self.assertEqual(result.missing_text_count, 0)
            self.assertEqual(result.missing_ability_text_count, 0)
            self.assertEqual(result.ability_without_independent_tooltip_count, 1)
            self.assertFalse(
                any(
                    issue["kind"] == "missing_ability_chinese_text"
                    for issue in result.anomalies
                )
            )

    def test_needs_review_artifact_status_is_review_not_failure(self):
        self.assertIsNone(AUDIT.artifact_status_issue("ready"))
        self.assertEqual(
            AUDIT.artifact_status_issue("needs_review"),
            {
                "severity": "REVIEW",
                "kind": "version_needs_review",
                "value": "needs_review",
            },
        )
        self.assertEqual(
            AUDIT.artifact_status_issue("failed"),
            {
                "severity": "FAIL",
                "kind": "version_not_ready",
                "value": "failed",
            },
        )

    def test_manual_review_without_reason_is_a_failure(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            folder = Path(temp_dir)
            module = {
                "map_sha256": "abc",
                "tower": {"tower_id": "h001", "tower_name": "测试塔"},
                "skills": [
                    {
                        "skill_id": "A001",
                        "name": "待核对技能",
                        "descriptions": ["需要消耗魔法。"],
                        "expected_fields": ["resource_cost"],
                        "actual_data": {"resource_cost": "未找到"},
                        "sources": [{"source_file": "ability.txt", "source_line": 10}],
                        "needs_manual_review": True,
                        "review_notes": [],
                    }
                ],
            }
            (folder / "h001.json").write_text(
                json.dumps(module, ensure_ascii=False), encoding="utf-8"
            )

            result = AUDIT.audit_tower_category(folder, "hero", "abc")

            self.assertEqual(result.manual_review_missing_note_count, 1)
            self.assertTrue(
                any(
                    issue["kind"] == "manual_review_without_reason"
                    and issue["severity"] == "FAIL"
                    for issue in result.anomalies
                )
            )
    def test_classified_numeric_damage_without_structured_value_is_confirmed_gap(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            folder = Path(temp_dir)
            module = {
                "map_sha256": "abc",
                "tower": {"tower_id": "h001", "tower_name": "测试塔"},
                "skills": [
                    {
                        "skill_id": "A001",
                        "name": "燃烧",
                        "descriptions": ["每秒造成25点伤害，持续2秒。"],
                        "expected_fields": ["damage"],
                        "actual_data": {"damage": "未找到"},
                        "sources": [{"source_file": "ability.txt", "source_line": 10}],
                    },
                    {
                        "skill_id": "A002",
                        "name": "联动技能",
                        "descriptions": ["冻结敌人4秒，并造成魔法伤害；关联等级为3。"],
                        "expected_fields": ["damage"],
                        "actual_data": {"damage": "未找到"},
                        "sources": [{"source_file": "script.j", "source_line": 20}],
                    },
                    {
                        "skill_id": "A003",
                        "name": "生命削减",
                        "descriptions": ["直接扣除敌人当前最大生命的12%生命。"],
                        "expected_fields": ["damage"],
                        "actual_data": {"damage": "未找到"},
                        "sources": [{"source_file": "ability.txt", "source_line": 30}],
                    },
                    {
                        "skill_id": "A004",
                        "name": "脚本伤害",
                        "descriptions": ["造成脚本计算的伤害。"],
                        "expected_fields": ["damage"],
                        "actual_data": {"damage": "力量乘10"},
                        "sources": [
                            {
                                "source_file": "script.j",
                                "source_line": 40,
                                "source_type": "script_calculation",
                            }
                        ],
                    },
                    {
                        "skill_id": "A005",
                        "name": "物编伤害",
                        "descriptions": ["造成物编记录的伤害。"],
                        "expected_fields": ["damage"],
                        "actual_data": {"damage": "500"},
                        "sources": [
                            {
                                "source_file": "AbilityData.slk",
                                "source_line": "",
                                "source_type": "object_data",
                            }
                        ],
                    },
                ],
            }
            (folder / "h001.json").write_text(
                json.dumps(module, ensure_ascii=False), encoding="utf-8"
            )

            result = AUDIT.audit_tower_category(folder, "classified", "abc")

            self.assertEqual(result.confirmed_damage_gap_count, 2)
            self.assertEqual(result.missing_damage_count, 3)
            self.assertEqual(result.anomalies[0]["severity"], "FAIL")
            self.assertEqual(result.anomalies[1]["severity"], "REVIEW")
            self.assertEqual(result.anomalies[2]["severity"], "FAIL")
            self.assertEqual(result.known_damage_with_script_source_count, 1)
            self.assertEqual(result.known_damage_without_script_source_count, 1)
            self.assertEqual(result.missing_damage_with_script_source_count, 0)
            self.assertEqual(result.missing_damage_without_script_source_count, 3)

    def test_monster_audit_separates_damage_gap_and_missing_damage_type(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "monster_repository.json"
            waves = [
                {
                    "waveNumber": number,
                    "candidates": (
                        [
                            {
                                "monsterId": "n001",
                                "name": "测试怪",
                                "health": "100",
                                "armorValue": "1",
                                "armorType": "物理",
                                "attackForms": [
                                    {
                                        "damage": "10-20",
                                        "attackType": "普通",
                                        "interval": "1",
                                        "range": "100",
                                    }
                                ],
                            }
                        ]
                        if number == 1
                        else []
                    ),
                }
                for number in range(1, 49)
            ]
            ability = {
                "abilityId": "A001",
                "name": "爆炸",
                "description": "对目标造成600点伤害。",
                "actualEffectText": "",
                "scriptDamageEffects": [],
                "needsManualReview": True,
            }
            random_ability = {
                "abilityId": "A002",
                "name": "冲击波",
                "description": "造成100点伤害。",
                "actualEffectText": "实际造成500点伤害。",
                "scriptDamageEffects": [],
            }
            pet = {
                "monsterId": "n001",
                "name": "测试怪",
                "retainedAbilities": [ability],
                "skillCastTiming": {"castPoint": "0.5", "castBackswing": "0.5"},
            }
            repository = {
                "mapSha256": "abc",
                "waves": waves,
                "beastmasterPets": [pet],
                "fumoPets": [pet],
                "captureRules": {
                    "beastmaster": {
                        "randomSkillPool": [
                            {"name": "冲击波", "abilities": [random_ability]}
                        ]
                    },
                    "fumo": {"randomSkillPool": []},
                },
            }
            path.write_text(json.dumps(repository, ensure_ascii=False), encoding="utf-8")

            result = AUDIT.audit_monsters(path, "abc")

            self.assertEqual(result["retainedAbilityDamageGapCount"], 1)
            self.assertEqual(result["randomSkillActualDamageGapCount"], 0)
            self.assertEqual(result["randomSkillDamageTypeGapCount"], 1)
            self.assertEqual(
                result["details"]["randomSkillDamageTypeGaps"][0]["sourceStatus"],
                "map_object_and_script_do_not_declare_damage_type",
            )
            self.assertEqual(result["missingCoreFieldCount"], 0)


if __name__ == "__main__":
    unittest.main()
