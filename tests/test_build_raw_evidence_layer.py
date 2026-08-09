import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_raw_evidence_layer.py"


def load_module():
    spec = importlib.util.spec_from_file_location("build_raw_evidence_layer", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def write_rows(path: Path, rows: list[dict[str, str]], columns: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


class BuildRawEvidenceLayerTests(unittest.TestCase):
    def test_evidence_layer_preserves_text_script_raw_and_binding_sources(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            version_dir.mkdir(parents=True)
            (version_dir / "version_info.json").write_text('{"version":"v-test"}', encoding="utf-8")

            write_rows(
                version_dir / "text_index" / "chinese_skill_text_index.csv",
                [
                    {
                        "version": "v-test",
                        "text_type": "skill_detail",
                        "text": "攻击时30%概率造成力量*25点混乱伤害。",
                        "source_file": "war3map.j",
                        "source_line": "100",
                        "raw_field": "jp:218",
                        "ability_id": "A001",
                        "ability_name": "烈焰斩",
                        "tower_id": "h001",
                        "tower_name": "火焰塔",
                        "tower_type": "hero_tower",
                        "is_game_tooltip": "True",
                        "is_script_generated": "True",
                        "confidence": "medium",
                        "needs_manual_review": "True",
                        "notes": "脚本动态生成",
                    }
                ],
                [
                    "version",
                    "text_type",
                    "text",
                    "source_file",
                    "source_line",
                    "raw_field",
                    "ability_id",
                    "ability_name",
                    "tower_id",
                    "tower_name",
                    "tower_type",
                    "is_game_tooltip",
                    "is_script_generated",
                    "confidence",
                    "needs_manual_review",
                    "notes",
                ],
            )
            write_rows(
                version_dir / "tables" / "tower_script_refs.csv",
                [
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "火焰塔",
                        "tower_type": "hero_tower",
                        "function": "Foo",
                        "source_file": "war3map.j",
                        "source_line": "120",
                        "reason": "命中技能ID",
                        "evidence": "return GetSpellAbilityId()==$41303031",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                    }
                ],
                [
                    "version",
                    "tower_id",
                    "tower_name",
                    "tower_type",
                    "function",
                    "source_file",
                    "source_line",
                    "reason",
                    "evidence",
                    "confidence",
                    "needs_manual_review",
                ],
            )
            write_rows(
                version_dir / "tables" / "tower_damage_formulas.csv",
                [
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "火焰塔",
                        "tower_type": "hero_tower",
                        "ability_id": "A001",
                        "formula_text": "call UnitDamageTarget(...,ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL)",
                        "attack_type": "ATTACK_TYPE_CHAOS",
                        "damage_type": "DAMAGE_TYPE_NORMAL",
                        "talent_refs": "Ob[1]",
                        "source_file": "war3map.j",
                        "source_line": "130",
                        "evidence": "call UnitDamageTarget(...)",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                    }
                ],
                [
                    "version",
                    "tower_id",
                    "tower_name",
                    "tower_type",
                    "ability_id",
                    "formula_text",
                    "attack_type",
                    "damage_type",
                    "talent_refs",
                    "source_file",
                    "source_line",
                    "evidence",
                    "confidence",
                    "needs_manual_review",
                ],
            )
            write_rows(
                version_dir / "tables" / "tower_skill_raw.csv",
                [
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "火焰塔",
                        "ability_id": "A001",
                        "ability_name": "烈焰斩",
                        "level": "1",
                        "raw_field": "Cool1",
                        "raw_value": "2.0",
                        "source_file": "Units/AbilityData.slk",
                        "source_line": "",
                        "confidence": "medium",
                    }
                ],
                [
                    "version",
                    "tower_id",
                    "tower_name",
                    "ability_id",
                    "ability_name",
                    "level",
                    "raw_field",
                    "raw_value",
                    "source_file",
                    "source_line",
                    "confidence",
                ],
            )
            write_rows(
                version_dir / "tables" / "tower_skill_bindings.csv",
                [
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "火焰塔",
                        "tower_type": "hero_tower",
                        "ability_id": "A001",
                        "ability_name": "烈焰斩",
                        "bind_source": "Units/UnitAbilities.slk",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                    }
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

            summary = module.generate_raw_evidence_layer(version_dir)

            output_dir = version_dir / "tower_database" / "evidence"
            self.assertEqual(summary["skill_text_evidence_rows"], 1)
            self.assertEqual(summary["script_evidence_rows"], 2)
            self.assertEqual(summary["raw_field_evidence_rows"], 1)
            self.assertEqual(summary["tower_binding_evidence_rows"], 1)
            self.assertTrue((output_dir / "skill_text_evidence.csv").exists())
            self.assertTrue((output_dir / "script_evidence.csv").exists())
            self.assertTrue((output_dir / "raw_field_evidence.csv").exists())
            self.assertTrue((output_dir / "tower_binding_evidence.csv").exists())
            self.assertTrue((output_dir / "all_evidence.csv").exists())
            self.assertTrue((output_dir / "review_queue.csv").exists())
            self.assertTrue((output_dir / "hero_tower_evidence_queue.csv").exists())
            self.assertTrue((output_dir / "growth_tower_evidence_queue.csv").exists())
            self.assertTrue((output_dir / "duplicate_evidence_report.csv").exists())
            self.assertTrue((output_dir / "evidence_gap_report.md").exists())
            self.assertTrue((output_dir / "evidence_fields.md").exists())
            self.assertTrue((output_dir / "by_tower" / "h001_火焰塔.csv").exists())
            self.assertTrue((output_dir / "by_ability" / "A001.csv").exists())
            self.assertTrue((output_dir / "evidence_manifest.json").exists())
            self.assertTrue((output_dir / "evidence_audit.md").exists())
            self.assertFalse((output_dir / "player_skill_descriptions.csv").exists())

            with (output_dir / "skill_text_evidence.csv").open(encoding="utf-8-sig", newline="") as handle:
                text_rows = list(csv.DictReader(handle))
            self.assertEqual(text_rows[0]["evidence_type"], "skill_text")
            self.assertEqual(text_rows[0]["source_file"], "war3map.j")
            self.assertEqual(text_rows[0]["source_line"], "100")
            self.assertEqual(text_rows[0]["raw_value"], "攻击时30%概率造成力量*25点混乱伤害。")
            self.assertEqual(text_rows[0]["is_script_generated"], "true")
            self.assertEqual(text_rows[0]["has_source_file"], "true")
            self.assertEqual(text_rows[0]["has_source_line"], "true")
            self.assertEqual(text_rows[0]["has_tower_id"], "true")
            self.assertEqual(text_rows[0]["has_ability_id"], "true")
            self.assertEqual(text_rows[0]["is_direct_game_text"], "false")
            self.assertEqual(text_rows[0]["is_formula_source"], "false")
            self.assertEqual(text_rows[0]["is_binding_only"], "false")

            manifest = json.loads((output_dir / "evidence_manifest.json").read_text(encoding="utf-8-sig"))
            self.assertEqual(manifest["version"], "v-test")
            self.assertEqual(manifest["all_evidence_rows"], 5)
            self.assertEqual(manifest["by_tower_files"], 1)
            self.assertEqual(manifest["by_ability_files"], 1)
            self.assertEqual(manifest["review_queue_rows"], 5)
            self.assertIn("不生成玩家说明", manifest["scope"])

            with (output_dir / "review_queue.csv").open(encoding="utf-8-sig", newline="") as handle:
                queue_rows = list(csv.DictReader(handle))
            self.assertEqual(len(queue_rows), 5)
            self.assertEqual(queue_rows[0]["tower_id"], "h001")
            self.assertEqual(queue_rows[0]["ability_id"], "A001")
            self.assertTrue(queue_rows[0]["review_priority"].isdigit())

            gap_report = (output_dir / "evidence_gap_report.md").read_text(encoding="utf-8-sig")
            self.assertIn("有塔ID但没有技能ID", gap_report)
            self.assertIn("脚本公式有塔ID但没技能ID", gap_report)


if __name__ == "__main__":
    unittest.main()
