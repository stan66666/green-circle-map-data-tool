import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_fact_layer.py"


def load_module():
    spec = importlib.util.spec_from_file_location("build_fact_layer", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def write_csv(path: Path, rows: list[dict[str, str]], columns: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


EVIDENCE_COLUMNS = [
    "evidence_id",
    "version",
    "evidence_type",
    "evidence_group",
    "tower_id",
    "tower_name",
    "tower_type",
    "ability_id",
    "ability_name",
    "source_table",
    "source_file",
    "source_line",
    "raw_field",
    "raw_value",
    "raw_context",
    "is_game_tooltip",
    "is_script_generated",
    "confidence",
    "needs_manual_review",
    "notes",
    "has_source_file",
    "has_source_line",
    "has_tower_id",
    "has_ability_id",
    "is_direct_game_text",
    "is_formula_source",
    "is_binding_only",
    "review_priority",
]


class BuildFactLayerTests(unittest.TestCase):
    def test_shared_skill_text_uses_authoritative_single_tower_name(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            write_csv(
                version_dir / "hero_towers" / "hero_towers.csv",
                [
                    {
                        "tower_id": "h006",
                        "tower_name": "箭灵",
                        "tower_type": "hero",
                    }
                ],
                ["tower_id", "tower_name", "tower_type"],
            )
            write_csv(
                version_dir / "tower_database" / "evidence" / "all_evidence.csv",
                [
                    {
                        "evidence_id": "TXT-000001",
                        "evidence_type": "skill_text",
                        "tower_id": "h001;h006",
                        "tower_name": "地狱火;箭灵",
                        "tower_type": "hero_tower",
                        "ability_id": "A04B",
                    }
                ],
                EVIDENCE_COLUMNS,
            )

            rows = module.evidence_rows_for_towers(
                version_dir, ["h006:hero_tower"]
            )

            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["tower_id"], "h006")
            self.assertEqual(rows[0]["tower_name"], "箭灵")

    def test_fact_layer_links_ability_only_skill_text_to_sample_tower_bindings(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            evidence_dir = version_dir / "tower_database" / "evidence"
            (version_dir / "version_info.json").parent.mkdir(parents=True, exist_ok=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")
            write_csv(
                evidence_dir / "all_evidence.csv",
                [
                    {
                        "evidence_id": "BND-000097",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "h097",
                        "tower_name": "moon",
                        "tower_type": "hero_tower",
                        "ability_id": "A0VV",
                        "ability_name": "moon_skill",
                        "source_table": "tables/tower_skill_bindings.csv",
                        "source_file": "Units/UnitAbilities.slk; Units/AbilityData.slk; war3map.j",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A0VV",
                        "raw_context": "binding",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "binding",
                    },
                    {
                        "evidence_id": "TXT-004240",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "skill_detail",
                        "tower_id": "",
                        "tower_name": "",
                        "tower_type": "",
                        "ability_id": "A0VV",
                        "ability_name": "",
                        "source_table": "text_index/chinese_skill_text_index.csv",
                        "source_file": "war3map.j",
                        "source_line": "48899",
                        "raw_field": "jp:218",
                        "raw_value": "ability text from script",
                        "raw_context": "skill_detail",
                        "is_game_tooltip": "true",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "ability id found, tower id missing",
                    },
                    {
                        "evidence_id": "TXT-004241",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "skill_learn",
                        "tower_id": "",
                        "tower_name": "",
                        "tower_type": "",
                        "ability_id": "A0VE",
                        "ability_name": "",
                        "source_table": "text_index/chinese_skill_text_index.csv",
                        "source_file": "war3map.j",
                        "source_line": "48800",
                        "raw_field": "jp:215",
                        "raw_value": "learn button text",
                        "raw_context": "skill_learn",
                        "is_game_tooltip": "true",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "learning button text",
                    },
                ],
                EVIDENCE_COLUMNS,
            )

            summary = module.generate_fact_layer(version_dir, ["h097:hero_tower"])
            output_dir = version_dir / "tower_database" / "fact_layer"

            with (output_dir / "skill_text_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                text_facts = list(csv.DictReader(handle))
            self.assertEqual(len(text_facts), 1)
            self.assertEqual(text_facts[0]["tower_id"], "h097")
            self.assertEqual(text_facts[0]["tower_name"], "moon")
            self.assertEqual(text_facts[0]["tower_type"], "hero_tower")
            self.assertEqual(text_facts[0]["ability_id"], "A0VV")
            self.assertEqual(text_facts[0]["source_evidence_id"], "TXT-004240")
            self.assertIn("ability text from script", text_facts[0]["value"])
            self.assertIn("技能ID", text_facts[0]["notes"])
            profile_text = (output_dir / "sample_profiles" / "h097_moon.md").read_text(encoding="utf-8-sig")
            self.assertIn("## 已找到中文技能文本", profile_text)
            self.assertIn("A0VV / skill_detail", profile_text)
            self.assertIn("war3map.j:48899", profile_text)
            self.assertIn("ability text from script", profile_text)

            with (output_dir / "missing_skill_text_queue.csv").open(encoding="utf-8-sig", newline="") as handle:
                missing_rows = list(csv.DictReader(handle))
            self.assertNotIn(("h097", "A0VV"), {(row["tower_id"], row["ability_id"]) for row in missing_rows})
            self.assertEqual(summary["unaccounted_evidence_rows"], 0)

    def test_fact_layer_uses_hero_skill_table_as_reviewable_sample_binding_evidence(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            evidence_dir = version_dir / "tower_database" / "evidence"
            hero_skill_dir = version_dir / "hero_skill_text"
            (version_dir / "version_info.json").parent.mkdir(parents=True, exist_ok=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")
            write_csv(
                evidence_dir / "all_evidence.csv",
                [
                    {
                        "evidence_id": "TXT-004240",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "skill_detail",
                        "tower_id": "",
                        "tower_name": "",
                        "tower_type": "",
                        "ability_id": "A0VV",
                        "ability_name": "",
                        "source_table": "text_index/chinese_skill_text_index.csv",
                        "source_file": "war3map.j",
                        "source_line": "48899",
                        "raw_field": "jp:218",
                        "raw_value": "moon ability text",
                        "raw_context": "skill_detail",
                        "is_game_tooltip": "true",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "ability id found, tower id missing",
                    },
                    {
                        "evidence_id": "TXT-004241",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "skill_learn",
                        "tower_id": "",
                        "tower_name": "",
                        "tower_type": "",
                        "ability_id": "A0VE",
                        "ability_name": "",
                        "source_table": "text_index/chinese_skill_text_index.csv",
                        "source_file": "war3map.j",
                        "source_line": "48800",
                        "raw_field": "jp:215",
                        "raw_value": "learn button text",
                        "raw_context": "skill_learn",
                        "is_game_tooltip": "true",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "learning button text",
                    },
                ],
                EVIDENCE_COLUMNS,
            )
            write_csv(
                hero_skill_dir / "英雄塔技能数据检查表.csv",
                [
                    {
                        "序号": "1",
                        "英雄塔": "moon",
                        "建筑ID": "h097",
                        "实际单位ID": "H095",
                        "学习按钮ID": "A0VE",
                        "按钮内技能ID": "A0VC、A0VP",
                        "学到技能ID": "A0VV、A0VR",
                        "学到技能数量": "2",
                        "技能说明摘要": "A0VV dynamic text",
                        "伤害类型": "",
                        "伤害公式摘要": "",
                        "伤害证据条数": "0",
                        "可信度": "medium",
                        "需要人工核对": "是",
                        "状态": "derived table",
                        "档案路径": "data/current/hero_skill_text/tower_skill_profiles/h097_moon/skill_profile.md",
                    }
                ],
                [
                    "序号",
                    "英雄塔",
                    "建筑ID",
                    "实际单位ID",
                    "学习按钮ID",
                    "按钮内技能ID",
                    "学到技能ID",
                    "学到技能数量",
                    "技能说明摘要",
                    "伤害类型",
                    "伤害公式摘要",
                    "伤害证据条数",
                    "可信度",
                    "需要人工核对",
                    "状态",
                    "档案路径",
                ],
            )
            profile_dir = hero_skill_dir / "tower_skill_profiles" / "h097_moon"
            profile_dir.mkdir(parents=True, exist_ok=True)
            (profile_dir / "skill_profile.json").write_text(
                json.dumps(
                    {
                        "tower_id": "h097",
                        "tower_name": "moon",
                        "skill_panels": [
                            {
                                "ability_id": "A0VR",
                                "name": "moon script skill",
                                "summary": "script summary text",
                                "actual_rules": ["rule one"],
                                "source_lines": [48856, 48908],
                                "confidence": "medium",
                                "needs_manual_review": True,
                            }
                        ],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )

            module.generate_fact_layer(version_dir, ["h097:hero_tower"])
            output_dir = version_dir / "tower_database" / "fact_layer"

            with (output_dir / "skill_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                skill_rows = list(csv.DictReader(handle))
            derived_rows = [row for row in skill_rows if row["ability_id"] == "A0VV"]
            self.assertEqual(len(derived_rows), 1)
            derived = derived_rows[0]
            self.assertEqual(derived["tower_id"], "h097")
            self.assertEqual(derived["tower_type"], "hero_tower")
            self.assertEqual(derived["source_file"], "hero_skill_text/英雄塔技能数据检查表.csv")
            self.assertEqual(derived["source_line"], "2")
            self.assertIn("派生绑定", derived["notes"])
            self.assertEqual(derived["needs_manual_review"], "true")
            learning_button = next(row for row in skill_rows if row["ability_id"] == "A0VE")
            self.assertEqual(learning_button["source_file"], "hero_skill_text/英雄塔技能数据检查表.csv")
            self.assertEqual(learning_button["source_line"], "2")

            with (output_dir / "skill_text_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                text_rows = list(csv.DictReader(handle))
            self.assertIn(("h097", "A0VV", "TXT-004240"), {(row["tower_id"], row["ability_id"], row["source_evidence_id"]) for row in text_rows})
            self.assertIn(("h097", "A0VE", "TXT-004241"), {(row["tower_id"], row["ability_id"], row["source_evidence_id"]) for row in text_rows})

            with (output_dir / "script_summary_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                summary_rows = list(csv.DictReader(handle))
            self.assertIn(
                ("h097", "A0VR", "script summary text"),
                {(row["tower_id"], row["ability_id"], row["value"].split("；")[0]) for row in summary_rows},
            )

            with (output_dir / "missing_skill_text_queue.csv").open(encoding="utf-8-sig", newline="") as handle:
                missing_rows = list(csv.DictReader(handle))
            self.assertNotIn(("h097", "A0VR"), {(row["tower_id"], row["ability_id"]) for row in missing_rows})

            with (output_dir / "skill_resolution.csv").open(encoding="utf-8-sig", newline="") as handle:
                resolution_rows = list(csv.DictReader(handle))
            script_resolution = next(row for row in resolution_rows if row["ability_id"] == "A0VR")
            self.assertEqual(script_resolution["resolution_status"], "script_summary_found_no_game_text")
            with (output_dir / "hero_tower_fact_summary.csv").open(encoding="utf-8-sig", newline="") as handle:
                hero_summary = list(csv.DictReader(handle))
            self.assertEqual(hero_summary[0]["has_hero_skill_detail_profile"], "true")

    def test_fact_layer_counts_direct_evidence_profile_as_detail_profile(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            evidence_dir = version_dir / "tower_database" / "evidence"
            profile_dir = version_dir / "hero_skill_text" / "tower_skill_profiles" / "h08O_test"
            (version_dir / "version_info.json").parent.mkdir(parents=True, exist_ok=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")
            write_csv(
                evidence_dir / "all_evidence.csv",
                [
                    {
                        "evidence_id": "BND-000001",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "h08O",
                        "tower_name": "infernal",
                        "tower_type": "hero_tower",
                        "ability_id": "A04B",
                        "ability_name": "AHtc",
                        "source_table": "hero_towers/hero_tower_skills.csv",
                        "source_file": "Units/UnitAbilities.slk; Units/AbilityData.slk; war3map.j",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A04B",
                        "raw_context": "direct binding",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "direct binding",
                    },
                ],
                EVIDENCE_COLUMNS,
            )
            profile_dir.mkdir(parents=True)
            (profile_dir / "skill_profile.json").write_text(
                json.dumps(
                    {
                        "tower_id": "h08O",
                        "tower_name": "infernal",
                        "profile_kind": "direct_hero_evidence_profile",
                        "skill_panels": [],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )

            module.generate_fact_layer(version_dir, ["h08O:hero_tower"])
            output_dir = version_dir / "tower_database" / "fact_layer"

            with (output_dir / "hero_tower_fact_summary.csv").open(encoding="utf-8-sig", newline="") as handle:
                hero_summary = list(csv.DictReader(handle))
            self.assertEqual(hero_summary[0]["has_hero_skill_detail_profile"], "true")
            self.assertNotIn("未在", hero_summary[0]["notes"])

    def test_sample_profile_does_not_call_damage_only_bindings_found_text(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            evidence_dir = version_dir / "tower_database" / "evidence"
            hero_skill_dir = version_dir / "hero_skill_text"
            (version_dir / "version_info.json").parent.mkdir(parents=True, exist_ok=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")
            write_csv(
                evidence_dir / "all_evidence.csv",
                [
                    {
                        "evidence_id": "DMG-000001",
                        "version": "v-test",
                        "evidence_type": "damage_formula",
                        "evidence_group": "script_damage",
                        "tower_id": "h04O",
                        "tower_name": "电法",
                        "tower_type": "hero_tower",
                        "ability_id": "",
                        "ability_name": "",
                        "source_table": "script_index",
                        "source_file": "war3map.j",
                        "source_line": "700",
                        "raw_field": "damage_formula",
                        "raw_value": "h04O",
                        "raw_context": "damage evidence",
                        "is_game_tooltip": "false",
                        "is_script_generated": "true",
                        "confidence": "low",
                        "needs_manual_review": "true",
                        "notes": "tower damage evidence",
                    },
                ],
                EVIDENCE_COLUMNS,
            )
            write_csv(
                hero_skill_dir / "英雄塔技能数据检查表.csv",
                [
                    {
                        "序号": "1",
                        "英雄塔": "电法",
                        "建筑ID": "h04O",
                        "实际单位ID": "H04O",
                        "学习按钮ID": "",
                        "按钮内技能ID": "",
                        "学到技能ID": "A0BJ",
                        "学到技能数量": "1",
                        "技能说明摘要": "",
                        "伤害类型": "",
                        "伤害公式摘要": "",
                        "伤害证据条数": "1",
                        "可信度": "medium",
                        "需要人工核对": "是",
                        "状态": "derived table",
                        "档案路径": "",
                    }
                ],
                [
                    "序号",
                    "英雄塔",
                    "建筑ID",
                    "实际单位ID",
                    "学习按钮ID",
                    "按钮内技能ID",
                    "学到技能ID",
                    "学到技能数量",
                    "技能说明摘要",
                    "伤害类型",
                    "伤害公式摘要",
                    "伤害证据条数",
                    "可信度",
                    "需要人工核对",
                    "状态",
                    "档案路径",
                ],
            )

            module.generate_fact_layer(version_dir, ["h04O:hero_tower"])
            output_dir = version_dir / "tower_database" / "fact_layer"
            profile_text = (output_dir / "sample_profiles" / "h04O_电法.md").read_text(encoding="utf-8-sig")

            self.assertIn("只有脚本伤害证据，未找到游戏内中文技能文本", profile_text)
            self.assertIn("没有未解释的中文技能文本缺口", profile_text)
            self.assertNotIn("| A0BJ |  | 已找到 |", profile_text)

    def test_all_hero_mode_writes_independent_output_and_excludes_blademaster(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            evidence_dir = version_dir / "tower_database" / "evidence"
            hero_dir = version_dir / "hero_towers"
            (version_dir / "version_info.json").parent.mkdir(parents=True, exist_ok=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")
            write_csv(
                hero_dir / "hero_towers.csv",
                [
                    {
                        "version": "v-test",
                        "tower_id": "hAAA",
                        "tower_name": "测试英雄",
                        "tower_type": "hero",
                        "skill_ids": "A100",
                    },
                    {
                        "version": "v-test",
                        "tower_id": "h02S",
                        "tower_name": "剑圣塔1级",
                        "tower_type": "hero",
                        "skill_ids": "A999",
                    },
                ],
                ["version", "tower_id", "tower_name", "tower_type", "skill_ids"],
            )
            write_csv(
                evidence_dir / "all_evidence.csv",
                [
                    {
                        "evidence_id": "BND-000001",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "hAAA",
                        "tower_name": "测试英雄",
                        "tower_type": "hero_tower",
                        "ability_id": "A100",
                        "ability_name": "测试技能",
                        "source_table": "tables/tower_skill_bindings.csv",
                        "source_file": "Units/UnitAbilities.slk",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A100",
                        "raw_context": "",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "绑定证据",
                    },
                    {
                        "evidence_id": "TXT-000001",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "skill_detail",
                        "tower_id": "",
                        "tower_name": "",
                        "tower_type": "",
                        "ability_id": "A100",
                        "ability_name": "",
                        "source_table": "text_index/chinese_skill_text_index.csv",
                        "source_file": "war3map.j",
                        "source_line": "123",
                        "raw_field": "Ubertip",
                        "raw_value": "地图里的技能描述",
                        "raw_context": "",
                        "is_game_tooltip": "true",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "技能文本",
                    },
                    {
                        "evidence_id": "BND-000999",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "h02S",
                        "tower_name": "剑圣塔1级",
                        "tower_type": "hero_tower",
                        "ability_id": "A999",
                        "ability_name": "剑圣技能",
                        "source_table": "tables/tower_skill_bindings.csv",
                        "source_file": "Units/UnitAbilities.slk",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A999",
                        "raw_context": "",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "绑定证据",
                    },
                ],
                EVIDENCE_COLUMNS,
            )

            hero_specs = module.hero_tower_specs_from_table(version_dir)
            output_dir = version_dir / "tower_database" / "all_hero_fact_layer"
            summary = module.generate_fact_layer(
                version_dir,
                hero_specs,
                output_dir=output_dir,
                scope=module.ALL_HERO_SCOPE,
                profile_dir_name="profiles",
            )

            self.assertEqual(hero_specs, ["hAAA:hero_tower"])
            self.assertTrue((output_dir / "profiles" / "hAAA_测试英雄.md").exists())
            self.assertFalse((output_dir / "profiles" / "h02S_剑圣塔1级.md").exists())
            self.assertFalse((version_dir / "tower_database" / "fact_layer" / "fact_manifest.json").exists())
            with (output_dir / "hero_tower_fact_summary.csv").open(encoding="utf-8-sig", newline="") as handle:
                summary_rows = list(csv.DictReader(handle))
            self.assertEqual(len(summary_rows), 1)
            self.assertEqual(summary_rows[0]["tower_id"], "hAAA")
            self.assertEqual(summary_rows[0]["game_text_skill_count"], "1")
            self.assertEqual(summary["scope"], module.ALL_HERO_SCOPE)

    def test_fact_layer_keeps_sources_and_does_not_promote_tower_text_to_skill_text(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            evidence_dir = version_dir / "tower_database" / "evidence"
            (version_dir / "version_info.json").parent.mkdir(parents=True, exist_ok=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")
            write_csv(
                evidence_dir / "all_evidence.csv",
                [
                    {
                        "evidence_id": "BND-000001",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "",
                        "ability_id": "A04B",
                        "ability_name": "AHtc",
                        "source_table": "tables/tower_skill_bindings.csv",
                        "source_file": "Units/UnitAbilities.slk; Units/AbilityData.slk; war3map.j",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A04B",
                        "raw_context": "binding",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "绑定证据",
                    },
                    {
                        "evidence_id": "BND-000002",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "hero_tower",
                        "ability_id": "A100",
                        "ability_name": "水击",
                        "source_table": "tables/tower_skill_bindings.csv",
                        "source_file": "Units/UnitAbilities.slk",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A100",
                        "raw_context": "binding",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "high",
                        "needs_manual_review": "false",
                        "notes": "绑定证据",
                    },
                    {
                        "evidence_id": "TXT-000001",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "tower_description",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "hero_tower",
                        "ability_id": "",
                        "ability_name": "",
                        "source_table": "text_index/chinese_skill_text_index.csv",
                        "source_file": "Units__CampaignUnitStrings.txt",
                        "source_line": "4313",
                        "raw_field": "Ubertip",
                        "raw_value": "攻击伤害：高 伤害类型：混乱",
                        "raw_context": "tower_description",
                        "is_game_tooltip": "true",
                        "is_script_generated": "false",
                        "confidence": "high",
                        "needs_manual_review": "false",
                        "notes": "塔本体说明，不当作技能说明",
                    },
                    {
                        "evidence_id": "TXT-000002",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "skill_detail",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "hero_tower",
                        "ability_id": "A100",
                        "ability_name": "水击",
                        "source_table": "text_index/chinese_skill_text_index.csv",
                        "source_file": "war3map.j",
                        "source_line": "8000",
                        "raw_field": "BlzSetAbilityExtendedTooltip",
                        "raw_value": "造成力量*10点伤害。",
                        "raw_context": "skill_detail",
                        "is_game_tooltip": "true",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "脚本动态生成，需人工核对",
                    },
                    {
                        "evidence_id": "RAW-000001",
                        "version": "v-test",
                        "evidence_type": "raw_field",
                        "evidence_group": "ability_or_unit_raw_field",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "",
                        "ability_id": "A100",
                        "ability_name": "水击",
                        "source_table": "tables/tower_skill_raw.csv",
                        "source_file": "Units/AbilityData.slk",
                        "source_line": "",
                        "raw_field": "Cool1",
                        "raw_value": "3.0",
                        "raw_context": "raw",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "原始字段",
                    },
                    {
                        "evidence_id": "RAW-000002",
                        "version": "v-test",
                        "evidence_type": "raw_field",
                        "evidence_group": "ability_or_unit_raw_field",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "",
                        "ability_id": "A100",
                        "ability_name": "水击",
                        "source_table": "tables/tower_skill_raw.csv",
                        "source_file": "Units/AbilityData.slk",
                        "source_line": "",
                        "raw_field": "alias",
                        "raw_value": "A100",
                        "raw_context": "raw",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "原始字段",
                    },
                    {
                        "evidence_id": "SCR-000001",
                        "version": "v-test",
                        "evidence_type": "damage_formula",
                        "evidence_group": "script_damage_or_value",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "hero_tower",
                        "ability_id": "A100",
                        "ability_name": "水击",
                        "source_table": "tables/tower_damage_formulas.csv",
                        "source_file": "war3map.j",
                        "source_line": "8100",
                        "raw_field": "formula_text",
                        "raw_value": "call UnitDamageTarget(...)",
                        "raw_context": "damage_type=魔法",
                        "is_game_tooltip": "false",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "脚本公式证据，只保存原始公式",
                    },
                    {
                        "evidence_id": "SCR-000002",
                        "version": "v-test",
                        "evidence_type": "script_ref",
                        "evidence_group": "命中塔ID: h04N",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "hero_tower",
                        "ability_id": "",
                        "ability_name": "",
                        "source_table": "tables/tower_script_refs.csv",
                        "source_file": "war3map.j",
                        "source_line": "8200",
                        "raw_field": "qE",
                        "raw_value": "if GetUnitTypeId(GetTriggerUnit())==$6830344E then",
                        "raw_context": "",
                        "is_game_tooltip": "false",
                        "is_script_generated": "true",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "脚本引用",
                    },
                    {
                        "evidence_id": "BND-000003",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "h02S",
                        "tower_name": "剑圣塔1级",
                        "tower_type": "hero_tower",
                        "ability_id": "A777",
                        "ability_name": "错误英雄绑定",
                        "source_table": "tables/tower_skill_bindings.csv",
                        "source_file": "hero_towers.csv",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A777",
                        "raw_context": "binding",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "low",
                        "needs_manual_review": "true",
                        "notes": "剑圣不应按英雄塔样例处理",
                    },
                    {
                        "evidence_id": "BND-000004",
                        "version": "v-test",
                        "evidence_type": "tower_skill_binding",
                        "evidence_group": "tower_to_ability",
                        "tower_id": "h02S",
                        "tower_name": "剑圣塔1级",
                        "tower_type": "growth_tower",
                        "ability_id": "A888",
                        "ability_name": "成长剑圣技能",
                        "source_table": "tables/tower_skill_bindings.csv",
                        "source_file": "growth_towers.csv",
                        "source_line": "",
                        "raw_field": "ability_id",
                        "raw_value": "A888",
                        "raw_context": "binding",
                        "is_game_tooltip": "false",
                        "is_script_generated": "false",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "notes": "剑圣按成长塔样例处理",
                    },
                    {
                        "evidence_id": "",
                        "version": "v-test",
                        "evidence_type": "skill_text",
                        "evidence_group": "skill_detail",
                        "tower_id": "h04N",
                        "tower_name": "水魔",
                        "tower_type": "hero_tower",
                        "ability_id": "A999",
                        "ability_name": "无来源技能",
                        "source_table": "fixture",
                        "source_file": "war3map.j",
                        "source_line": "9999",
                        "raw_field": "Ubertip",
                        "raw_value": "这条不能进入事实层",
                        "raw_context": "",
                        "is_game_tooltip": "true",
                        "is_script_generated": "false",
                        "confidence": "low",
                        "needs_manual_review": "true",
                        "notes": "缺 evidence_id",
                    },
                ],
                EVIDENCE_COLUMNS,
            )

            summary = module.generate_fact_layer(version_dir, ["h04N", "h02S:growth_tower"])
            output_dir = version_dir / "tower_database" / "fact_layer"

            self.assertEqual(summary["scope"], "第二层第一步样例事实层；仅用于结构验收，不是最终玩家说明")
            self.assertTrue((output_dir / "fact_schema.json").exists())
            self.assertTrue((output_dir / "tower_facts.csv").exists())
            self.assertTrue((output_dir / "skill_facts.csv").exists())
            self.assertTrue((output_dir / "skill_text_facts.csv").exists())
            self.assertTrue((output_dir / "damage_facts.csv").exists())
            self.assertTrue((output_dir / "mechanic_facts.csv").exists())
            self.assertTrue((output_dir / "ability_raw_facts.csv").exists())
            self.assertTrue((output_dir / "fact_source_links.csv").exists())
            self.assertTrue((output_dir / "unresolved_fact_queue.csv").exists())
            self.assertTrue((output_dir / "fact_coverage_report.csv").exists())
            self.assertTrue((output_dir / "script_ref_classification.csv").exists())
            self.assertTrue((output_dir / "missing_skill_text_queue.csv").exists())
            self.assertTrue((output_dir / "script_summary_facts.csv").exists())
            self.assertTrue((output_dir / "skill_resolution.csv").exists())
            self.assertTrue((output_dir / "fact_gap_report.md").exists())
            self.assertTrue((output_dir / "sample_profiles" / "h04N_水魔.md").exists())

            with (output_dir / "skill_text_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                text_facts = list(csv.DictReader(handle))
            self.assertEqual([row["ability_id"] for row in text_facts], ["A100"])
            self.assertEqual(text_facts[0]["source_evidence_id"], "TXT-000002")
            self.assertNotIn("塔本体说明", text_facts[0]["value"])
            self.assertNotIn("A999", {row["ability_id"] for row in text_facts})

            with (output_dir / "skill_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                skill_facts = list(csv.DictReader(handle))
            common_binding = next(row for row in skill_facts if row["ability_id"] == "A04B")
            self.assertEqual(common_binding["value_status"], "疑似通用绑定")
            self.assertEqual(common_binding["needs_manual_review"], "true")

            with (output_dir / "mechanic_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                mechanic_facts = list(csv.DictReader(handle))
            self.assertEqual(mechanic_facts[0]["tower_type"], "hero_tower")

            with (output_dir / "ability_raw_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                ability_raw_facts = list(csv.DictReader(handle))
            self.assertIn("RAW-000002", {row["source_evidence_id"] for row in ability_raw_facts})

            with (output_dir / "script_ref_classification.csv").open(encoding="utf-8-sig", newline="") as handle:
                script_rows = list(csv.DictReader(handle))
            self.assertEqual(script_rows[0]["evidence_id"], "SCR-000002")
            self.assertEqual(script_rows[0]["classification"], "tower_id_hit")

            with (output_dir / "skill_facts.csv").open(encoding="utf-8-sig", newline="") as handle:
                skill_rows = list(csv.DictReader(handle))
            self.assertNotIn("A777", {row["ability_id"] for row in skill_rows})
            growth_skill = next(row for row in skill_rows if row["ability_id"] == "A888")
            self.assertEqual(growth_skill["tower_type"], "growth_tower")

            with (output_dir / "missing_skill_text_queue.csv").open(encoding="utf-8-sig", newline="") as handle:
                missing_text_rows = list(csv.DictReader(handle))
            self.assertIn(("h02S", "A888"), {(row["tower_id"], row["ability_id"]) for row in missing_text_rows})
            self.assertNotIn(("h04N", "A04B"), {(row["tower_id"], row["ability_id"]) for row in missing_text_rows})

            with (output_dir / "skill_resolution.csv").open(encoding="utf-8-sig", newline="") as handle:
                resolution_rows = list(csv.DictReader(handle))
            common_resolution = next(row for row in resolution_rows if row["ability_id"] == "A04B")
            self.assertEqual(common_resolution["resolution_status"], "excluded_common_binding")

            with (output_dir / "fact_coverage_report.csv").open(encoding="utf-8-sig", newline="") as handle:
                coverage_rows = list(csv.DictReader(handle))
            self.assertEqual(summary["unaccounted_evidence_rows"], 0)
            self.assertEqual(len(coverage_rows), 9)
            self.assertTrue(all(row["coverage_status"] for row in coverage_rows))

            with (output_dir / "fact_source_links.csv").open(encoding="utf-8-sig", newline="") as handle:
                links = list(csv.DictReader(handle))
            self.assertTrue(links)
            self.assertTrue(all(row["evidence_id"] for row in links))
            self.assertNotIn("", {row["evidence_id"] for row in links})


if __name__ == "__main__":
    unittest.main()
