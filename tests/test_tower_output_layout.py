import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "tower_output_layout.py"


def load_module():
    spec = importlib.util.spec_from_file_location("tower_output_layout", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def write_csv(path: Path, rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    columns: list[str] = []
    for row in rows:
        for key in row:
            if key not in columns:
                columns.append(key)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def write_profile(root: Path, folder: str, tower_id: str, tower_name: str, tower_type: str) -> str:
    profile_dir = root / "tower_profiles" / folder / f"{tower_id}_{tower_name}"
    profile_dir.mkdir(parents=True)
    payload = {
        "version": "test_version",
        "tower_id": tower_id,
        "tower_name": tower_name,
        "tower_type": tower_type,
        "classification_confidence": "high",
        "needs_manual_review": False,
        "unit_data": {
            "life": "80000",
            "armor": "5",
            "attack": "8-10",
            "attack_type": "普通",
            "attack_interval": "1",
            "attack_range": "700",
            "raw_fields": {"UnitWeapons.slk": {"atkType1": "normal"}},
        },
        "skills": [
            {
                "ability_id": "A001",
                "ability_name": "测试技能",
                "levels": ["1"],
                "description": "测试说明",
                "raw_fields": {"AbilityData.slk": {"DataA1": "100"}},
                "damage_or_value_fields": {"DataA1": "100"},
                "source_files": ["Units/AbilityData.slk"],
                "confidence": "high",
                "needs_manual_review": False,
            }
        ],
    }
    (profile_dir / "tower_profile.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return str(profile_dir)


class TowerOutputLayoutTest(unittest.TestCase):
    def test_write_split_tower_data_creates_separate_current_folders(self):
        layout = load_module()
        with TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            (root / "version_info.json").write_text(
                json.dumps(
                    {
                        "version": "test_version",
                        "source_file": "test_map.w3x",
                        "imported_at": "20260703_120000",
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            hero_profile = write_profile(root, "hero_towers", "h001", "火焰英雄塔", "hero_tower")
            growth_profile = write_profile(root, "growth_towers", "n001", "成长塔", "growth_tower")
            unknown_profile = write_profile(root, "unknown_towers", "u001", "未知塔", "unknown")
            write_csv(
                root / "tables" / "tower_profiles_index.csv",
                [
                    {"version": "test_version", "tower_id": "h001", "tower_name": "火焰英雄塔", "tower_type": "hero_tower", "skill_count": "1", "confidence": "high", "needs_manual_review": "false", "profile_path": hero_profile},
                    {"version": "test_version", "tower_id": "n001", "tower_name": "成长塔", "tower_type": "growth_tower", "skill_count": "1", "confidence": "high", "needs_manual_review": "false", "profile_path": growth_profile},
                    {"version": "test_version", "tower_id": "u001", "tower_name": "未知塔", "tower_type": "unknown", "skill_count": "1", "confidence": "low", "needs_manual_review": "true", "profile_path": unknown_profile},
                ],
            )
            write_csv(
                root / "tables" / "tower_skill_bindings.csv",
                [
                    {"version": "test_version", "tower_id": "h001", "tower_name": "火焰英雄塔", "tower_type": "hero_tower", "ability_id": "A001", "ability_name": "测试技能", "bind_source": "Units/AbilityData.slk", "confidence": "high", "needs_manual_review": "false"},
                    {"version": "test_version", "tower_id": "n001", "tower_name": "成长塔", "tower_type": "growth_tower", "ability_id": "A002", "ability_name": "成长技能", "bind_source": "Units/AbilityData.slk", "confidence": "high", "needs_manual_review": "false"},
                ],
            )
            write_csv(
                root / "tables" / "tower_skill_raw.csv",
                [
                    {"version": "test_version", "tower_id": "h001", "tower_name": "火焰英雄塔", "ability_id": "A001", "ability_name": "测试技能", "level": "1", "raw_field": "DataA1", "raw_value": "100", "source_file": "Units/AbilityData.slk", "confidence": "high"},
                    {"version": "test_version", "tower_id": "n001", "tower_name": "成长塔", "ability_id": "A002", "ability_name": "成长技能", "level": "1", "raw_field": "DataA1", "raw_value": "200", "source_file": "Units/AbilityData.slk", "confidence": "high"},
                ],
            )

            stats = layout.write_split_tower_data(root)

            self.assertEqual(stats["hero_towers"], 1)
            self.assertEqual(stats["growth_towers"], 1)
            self.assertEqual(stats["unknown_towers"], 1)
            self.assertTrue((root / "hero_towers" / "hero_towers.csv").exists())
            self.assertTrue((root / "hero_towers" / "hero_towers.json").exists())
            self.assertTrue((root / "hero_towers" / "hero_tower_skills.csv").exists())
            self.assertTrue((root / "hero_towers" / "hero_tower_raw.csv").exists())
            self.assertTrue((root / "growth_towers" / "growth_towers.csv").exists())
            self.assertTrue((root / "unknown_towers" / "unknown_towers.csv").exists())

            hero_rows = read_csv(root / "hero_towers" / "hero_towers.csv")
            self.assertEqual(hero_rows[0]["tower_id"], "h001")
            self.assertEqual(hero_rows[0]["tower_type"], "hero")
            self.assertEqual(hero_rows[0]["source_map"], "test_map.w3x")
            self.assertEqual(hero_rows[0]["parsed_at"], "20260703_120000")

            raw_rows = read_csv(root / "hero_towers" / "hero_tower_raw.csv")
            self.assertEqual(raw_rows[0]["raw_field"], "DataA1")
            self.assertEqual(raw_rows[0]["raw_value"], "100")


if __name__ == "__main__":
    unittest.main()
