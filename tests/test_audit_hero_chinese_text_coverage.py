import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "audit_hero_chinese_text_coverage.py"


def load_module():
    spec = importlib.util.spec_from_file_location("audit_hero_chinese_text_coverage", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


class AuditHeroChineseTextCoverageTests(unittest.TestCase):
    def test_direct_evidence_profile_counts_as_detail_profile(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "current"
            write_text(version_dir / "version_info.json", json.dumps({"version": "v-test"}, ensure_ascii=False))
            write_text(
                version_dir / "tables" / "hero_towers.csv",
                "\n".join(["分类,单位ID,名称", "英雄塔,h08O,地狱火"]),
            )
            write_text(
                version_dir / "hero_skill_text" / "英雄塔技能数据检查表.csv",
                "建筑ID,学习按钮ID,按钮内技能ID,学到技能ID\n",
            )
            profile_dir = version_dir / "hero_skill_text" / "tower_skill_profiles" / "h08O_地狱火"
            write_text(
                profile_dir / "skill_profile.json",
                json.dumps({"tower_id": "h08O", "profile_kind": "direct_hero_evidence_profile"}, ensure_ascii=False),
            )
            fact_dir = version_dir / "tower_database" / "all_hero_fact_layer"
            write_text(
                fact_dir / "hero_tower_fact_summary.csv",
                "version,tower_id,tower_name,has_hero_skill_detail_profile,skill_binding_count,game_text_skill_count,game_text_row_count,missing_skill_text_count,notes\n"
                "v-test,h08O,地狱火,true,2,0,0,0,未找到游戏内中文技能文本\n",
            )
            write_text(
                fact_dir / "skill_text_facts.csv",
                "tower_id,tower_name,ability_id,fact_key,value,source_file,source_line,source_evidence_id\n",
            )
            write_text(fact_dir / "missing_skill_text_queue.csv", "tower_id,ability_id\n")
            write_text(
                version_dir / "text_index" / "chinese_skill_text_index.csv",
                "ability_id,text_type,text,source_file,source_line\n",
            )

            summary = module.build_audit(version_dir)

            self.assertEqual(summary["source_detail_profile_tower_count"], 1)
            self.assertEqual(summary["supplemental_direct_profile_count"], 1)
            self.assertEqual(summary["missing_detail_profile_count"], 0)
            with (fact_dir / "missing_hero_skill_detail_profiles.csv").open(encoding="utf-8-sig", newline="") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(rows, [])


if __name__ == "__main__":
    unittest.main()
