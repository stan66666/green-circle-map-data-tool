import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "extract_tower_profiles.py"


def load_module():
    spec = importlib.util.spec_from_file_location("extract_tower_profiles", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class ExtractTowerProfilesTest(unittest.TestCase):
    def test_same_unit_id_can_have_separate_hero_and_growth_profiles(self):
        profiles = load_module()
        tables = {
            "hero_towers": [{"分类": "英雄塔", "单位ID": "h001", "名称": "剑圣塔1级"}],
            "growth_towers": [{"分类": "成长塔", "单位ID": "h001", "名称": "剑圣塔1级"}],
            "tower_skills": [],
            "raw_abilities": [],
        }

        with TemporaryDirectory() as temp_dir:
            temp = Path(temp_dir)
            result = profiles.generate_tower_profiles(
                analyzer=None,
                raw_dir=temp / "raw",
                tables=tables,
                version="test_version",
                profiles_dir=temp / "tower_profiles",
                tables_dir=temp / "tables",
            )

            self.assertEqual(result["profile_count"], 2)
            self.assertEqual(result["hero_tower_count"], 1)
            self.assertEqual(result["growth_tower_count"], 1)
            self.assertTrue(list((temp / "tower_profiles" / "hero_towers").glob("h001_*")))
            self.assertTrue(list((temp / "tower_profiles" / "growth_towers").glob("h001_*")))

    def test_generates_one_profile_directory_per_tower_and_index_tables(self):
        profiles = load_module()
        tables = {
            "hero_towers": [
                {
                    "分类": "英雄塔",
                    "单位ID": "h001",
                    "名称": "火焰英雄塔",
                    "生命值": "80000",
                    "护甲值": "5",
                    "护甲类型": "魔法",
                    "攻击力": "8-10",
                    "攻击类型": "普通",
                    "攻击间隔": "1",
                    "攻击范围": "700",
                    "武器类型": "missile",
                    "移动速度": "",
                    "模型": "hero.mdl",
                    "技能/机制": "英雄卷轴(I030)随机池；技能: A001:火焰斩",
                    "脚本行": "12",
                    "备注": "疑似由英雄卷轴识别",
                }
            ],
            "growth_towers": [
                {
                    "分类": "成长塔",
                    "单位ID": "n002",
                    "名称": "剑圣成长塔1级",
                    "生命值": "80000",
                    "护甲值": "5",
                    "护甲类型": "城甲",
                    "攻击力": "50-50",
                    "攻击类型": "普通",
                    "攻击间隔": "0.8",
                    "攻击范围": "700",
                    "技能/机制": "成长塔绑定(Qf=1)；技能: A002:成长光环",
                    "脚本行": "34",
                    "备注": "疑似由成长塔脚本识别",
                }
            ],
            "tower_skills": [
                {
                    "塔类型": "英雄塔",
                    "单位ID": "h001",
                    "塔名": "火焰英雄塔",
                    "技能ID": "A001",
                    "技能名/模板": "火焰斩 / AHfs",
                    "技能说明": "造成火焰伤害",
                    "伤害/数值": "DataA1=100",
                    "冷却": "1:2",
                    "范围": "Rng1=700",
                    "目标": "targs1=enemy",
                    "脚本公式": "88: call UnitDamageTargetBJ(GetTriggerUnit(), GetEnumUnit(), 100)",
                    "来源": "Units/UnitAbilities.slk; Units/AbilityData.slk; war3map.j",
                    "可信度": "中：含脚本公式",
                },
                {
                    "塔类型": "成长塔",
                    "单位ID": "n002",
                    "塔名": "剑圣成长塔1级",
                    "技能ID": "A002",
                    "技能名/模板": "成长光环 / AEar",
                    "技能说明": "提高攻击力",
                    "伤害/数值": "DataA1=0.15",
                    "冷却": "",
                    "范围": "Rng1=900",
                    "目标": "targs1=friend,self",
                    "脚本公式": "",
                    "来源": "Units/UnitAbilities.slk; Units/AbilityData.slk",
                    "可信度": "高",
                },
            ],
            "raw_abilities": [
                {
                    "技能ID": "A001",
                    "技能名": "火焰斩",
                    "提示": "火焰斩",
                    "说明": "造成火焰伤害",
                    "来源文件": "Units/AbilityData.slk",
                    "原始字段": json.dumps({"DataA1": "100", "Cool1": "2", "Rng1": "700"}, ensure_ascii=False),
                },
                {
                    "技能ID": "A002",
                    "技能名": "成长光环",
                    "提示": "成长光环",
                    "说明": "提高攻击力",
                    "来源文件": "Units/AbilityData.slk",
                    "原始字段": json.dumps({"DataA1": "0.15", "Rng1": "900"}, ensure_ascii=False),
                },
            ],
        }

        with TemporaryDirectory() as temp_dir:
            temp = Path(temp_dir)
            result = profiles.generate_tower_profiles(
                analyzer=None,
                raw_dir=temp / "raw",
                tables=tables,
                version="test_version",
                profiles_dir=temp / "tower_profiles",
                tables_dir=temp / "tables",
            )

            self.assertEqual(result["profile_count"], 2)
            self.assertEqual(result["hero_tower_count"], 1)
            self.assertEqual(result["growth_tower_count"], 1)

            hero_dirs = list((temp / "tower_profiles" / "hero_towers").glob("h001_*"))
            growth_dirs = list((temp / "tower_profiles" / "growth_towers").glob("n002_*"))
            self.assertEqual(len(hero_dirs), 1)
            self.assertEqual(len(growth_dirs), 1)

            profile = json.loads((hero_dirs[0] / "tower_profile.json").read_text(encoding="utf-8"))
            self.assertEqual(profile["version"], "test_version")
            self.assertEqual(profile["tower_type"], "hero_tower")
            self.assertEqual(profile["tower_id"], "h001")
            self.assertEqual(profile["unit_data"]["attack"], "8-10")
            self.assertEqual(profile["skills"][0]["ability_id"], "A001")
            self.assertIn("DataA1", profile["skills"][0]["damage_or_value_fields"])
            self.assertTrue(profile["skills"][0]["script_evidence_refs"])
            self.assertTrue(profile["skills"][0]["needs_manual_review"])

            self.assertTrue((hero_dirs[0] / "unit_raw.json").exists())
            self.assertTrue((hero_dirs[0] / "skills_raw.json").exists())
            self.assertTrue((hero_dirs[0] / "script_evidence.md").exists())
            self.assertTrue((hero_dirs[0] / "tower_profile.md").exists())

            with (temp / "tables" / "tower_profiles_index.csv").open(encoding="utf-8-sig", newline="") as file:
                index_rows = list(csv.DictReader(file))
            with (temp / "tables" / "tower_skill_bindings.csv").open(encoding="utf-8-sig", newline="") as file:
                binding_rows = list(csv.DictReader(file))
            with (temp / "tables" / "tower_skill_raw.csv").open(encoding="utf-8-sig", newline="") as file:
                raw_rows = list(csv.DictReader(file))
            self.assertEqual(len(index_rows), 2)
            self.assertEqual(len(binding_rows), 2)
            self.assertTrue(any(row["raw_field"] == "DataA1" and row["raw_value"] == "100" for row in raw_rows))
            self.assertTrue(any(row["source_file"] == "war3map.j" for row in raw_rows))


if __name__ == "__main__":
    unittest.main()
