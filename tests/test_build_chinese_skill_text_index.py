import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_chinese_skill_text_index.py"


def load_module():
    spec = importlib.util.spec_from_file_location("build_chinese_skill_text_index", MODULE_PATH)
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


class BuildChineseSkillTextIndexTests(unittest.TestCase):
    def test_collects_skill_text_with_source_and_tower_links(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            raw_dir = version_dir / "raw"
            raw_dir.mkdir(parents=True)
            (version_dir / "version_info.json").write_text(
                json.dumps({"version": "v-test"}, ensure_ascii=False),
                encoding="utf-8",
            )
            (raw_dir / "Units__ItemAbilityStrings.txt").write_text(
                "\n".join(
                    [
                        "[A001]",
                        "Name=烈焰斩",
                        "Tip=烈焰斩",
                        "Ubertip=攻击时30%概率造成力量*25点混乱伤害，范围600，冷却2秒。",
                    ]
                ),
                encoding="utf-8",
            )
            (raw_dir / "Units__CampaignUnitStrings.txt").write_text(
                "\n".join(
                    [
                        "[h001]",
                        "Name=火焰英雄塔",
                        "Ubertip=这是塔本体说明，不应当当成技能说明。",
                    ]
                ),
                encoding="utf-8",
            )
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function Test takes nothing returns nothing",
                        'call BlzSetAbilityTooltip($41303032,"学习寒冰箭",1)',
                        'call BlzSetAbilityExtendedTooltip($41303032,"学习后攻击时造成敏捷*10点穿刺伤害，冷却1秒。",1)',
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_skill_bindings.csv",
                [
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "火焰英雄塔",
                        "tower_type": "hero_tower",
                        "ability_id": "A001",
                        "ability_name": "烈焰斩",
                        "bind_source": "test",
                        "confidence": "high",
                        "needs_manual_review": "false",
                    },
                    {
                        "version": "v-test",
                        "tower_id": "n001",
                        "tower_name": "寒冰成长塔",
                        "tower_type": "growth_tower",
                        "ability_id": "A002",
                        "ability_name": "寒冰箭",
                        "bind_source": "test",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                    },
                ],
                [
                    "version",
                    "tower_id",
                    "tower_name",
                    "tower_type",
                    "ability_id",
                    "ability_name",
                    "bind_source",
                    "confidence",
                    "needs_manual_review",
                ],
            )

            result = module.build_text_index(version_dir)
            rows = result["rows"]

            skill_row = next(row for row in rows if row["ability_id"] == "A001" and row["raw_field"].lower() == "ubertip")
            self.assertEqual(skill_row["tower_id"], "h001")
            self.assertEqual(skill_row["tower_name"], "火焰英雄塔")
            self.assertEqual(skill_row["text_type"], "skill_detail")
            self.assertEqual(skill_row["source_file"], "Units__ItemAbilityStrings.txt")
            self.assertEqual(skill_row["source_line"], "4")
            self.assertTrue(skill_row["is_game_tooltip"])
            self.assertFalse(skill_row["is_script_generated"])
            self.assertFalse(skill_row["needs_manual_review"])

            script_row = next(row for row in rows if row["ability_id"] == "A002" and row["raw_field"] == "BlzSetAbilityExtendedTooltip")
            self.assertEqual(script_row["tower_id"], "n001")
            self.assertEqual(script_row["tower_name"], "寒冰成长塔")
            self.assertEqual(script_row["text_type"], "skill_detail")
            self.assertTrue(script_row["is_game_tooltip"])
            self.assertTrue(script_row["is_script_generated"])
            self.assertTrue(script_row["needs_manual_review"])

            tower_row = next(row for row in rows if row["tower_id"] == "h001" and row["ability_id"] == "" and row["raw_field"] == "Ubertip")
            self.assertEqual(tower_row["text_type"], "tower_description")
            self.assertIn("塔本体说明", tower_row["notes"])

    def test_generate_text_index_writes_required_files(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            raw_dir = version_dir / "raw"
            raw_dir.mkdir(parents=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")
            (raw_dir / "Units__ItemAbilityStrings.txt").write_text(
                "[A001]\nName=烈焰斩\nUbertip=造成100点伤害。",
                encoding="utf-8",
            )
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function Audit takes nothing returns nothing",
                        'call DisplayTextToForce(GetPlayersAll(),"系统提示")',
                        'call DisplayTextToForce(GetPlayersAll(),"攻击造成100点伤害，冷却1秒")',
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            summary = module.generate_text_index(version_dir)

            output_dir = version_dir / "text_index"
            self.assertEqual(summary["total_chinese_texts"], 3)
            self.assertTrue((output_dir / "chinese_skill_text_index.csv").exists())
            self.assertTrue((output_dir / "chinese_skill_text_index.json").exists())
            self.assertTrue((output_dir / "chinese_skill_text_index.md").exists())
            self.assertTrue((output_dir / "text_source_audit.md").exists())
            self.assertTrue((output_dir / "raw_text_coverage_audit.md").exists())
            self.assertTrue((output_dir / "raw_text_coverage_candidates.csv").exists())
            self.assertEqual(summary["raw_text_coverage"]["possible_skill_text_missing"], 0)

            with (output_dir / "raw_text_coverage_candidates.csv").open(encoding="utf-8-sig", newline="") as handle:
                coverage_rows = list(csv.DictReader(handle))
            self.assertEqual(len(coverage_rows), 1)
            self.assertEqual(coverage_rows[0]["source_file"], "war3map.j")
            self.assertEqual(coverage_rows[0]["source_line"], "2")
            self.assertEqual(coverage_rows[0]["text"], "系统提示")
            self.assertEqual(coverage_rows[0]["reason"], "jass_chinese_string_filtered_non_skill")
            self.assertEqual(coverage_rows[0]["has_skill_keyword"], "false")


if __name__ == "__main__":
    unittest.main()
