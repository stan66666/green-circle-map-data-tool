import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "compare_tower_versions.py"


def load_module():
    spec = importlib.util.spec_from_file_location("compare_tower_versions", MODULE_PATH)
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


def write_profile(root: Path, tower_id: str, tower_name: str, attack: str, skills: list[dict[str, str]]) -> str:
    folder = root / "tower_profiles" / "hero_towers" / f"{tower_id}_{tower_name}"
    folder.mkdir(parents=True)
    payload = {
        "version": root.name,
        "tower_id": tower_id,
        "tower_name": tower_name,
        "tower_type": "hero_tower",
        "classification_confidence": "medium",
        "needs_manual_review": True,
        "unit_data": {"attack": attack, "life": "80000", "armor": "5"},
        "skills": skills,
    }
    (folder / "tower_profile.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return str(folder)


class CompareTowerVersionsTest(unittest.TestCase):
    def test_compare_reports_tower_skill_and_raw_field_changes(self):
        compare = load_module()
        with TemporaryDirectory() as temp_dir:
            temp = Path(temp_dir)
            baseline = temp / "baseline"
            current = temp / "current"
            out = temp / "diff"

            old_profile = write_profile(
                baseline,
                "h001",
                "火塔",
                "8-10",
                [{"ability_id": "A001", "ability_name": "火焰", "description": "旧说明", "damage_or_value_fields": {"DataA1": "100"}, "confidence": "high", "needs_manual_review": False}],
            )
            new_profile = write_profile(
                current,
                "h001",
                "火塔",
                "9-11",
                [
                    {"ability_id": "A001", "ability_name": "火焰", "description": "新说明", "damage_or_value_fields": {"DataA1": "120"}, "confidence": "high", "needs_manual_review": False},
                    {"ability_id": "A002", "ability_name": "新技能", "description": "", "damage_or_value_fields": {}, "confidence": "medium", "needs_manual_review": True},
                ],
            )
            write_csv(
                baseline / "tower_profiles_index.csv",
                [{"version": "old", "tower_id": "h001", "tower_name": "火塔", "tower_type": "hero_tower", "skill_count": "1", "confidence": "medium", "needs_manual_review": "true", "profile_path": old_profile}],
            )
            write_csv(
                current / "tower_profiles_index.csv",
                [{"version": "new", "tower_id": "h001", "tower_name": "火塔", "tower_type": "hero_tower", "skill_count": "2", "confidence": "medium", "needs_manual_review": "true", "profile_path": new_profile}],
            )
            write_csv(
                baseline / "tower_skill_bindings.csv",
                [{"version": "old", "tower_id": "h001", "tower_name": "火塔", "tower_type": "hero_tower", "ability_id": "A001", "ability_name": "火焰", "confidence": "high", "needs_manual_review": "false"}],
            )
            write_csv(
                current / "tower_skill_bindings.csv",
                [
                    {"version": "new", "tower_id": "h001", "tower_name": "火塔", "tower_type": "hero_tower", "ability_id": "A001", "ability_name": "火焰", "confidence": "high", "needs_manual_review": "false"},
                    {"version": "new", "tower_id": "h001", "tower_name": "火塔", "tower_type": "hero_tower", "ability_id": "A002", "ability_name": "新技能", "confidence": "medium", "needs_manual_review": "true"},
                ],
            )
            write_csv(
                baseline / "tower_skill_raw.csv",
                [{"version": "old", "tower_id": "h001", "tower_name": "火塔", "ability_id": "A001", "ability_name": "火焰", "level": "1", "raw_field": "DataA1", "raw_value": "100", "source_file": "Units/AbilityData.slk", "confidence": "high"}],
            )
            write_csv(
                current / "tower_skill_raw.csv",
                [{"version": "new", "tower_id": "h001", "tower_name": "火塔", "ability_id": "A001", "ability_name": "火焰", "level": "1", "raw_field": "DataA1", "raw_value": "120", "source_file": "Units/AbilityData.slk", "confidence": "high"}],
            )

            report = compare.compare_tower_versions(baseline, current, out)
            fields = {(item["change_field"], item["change_type"]) for item in report["changes"]}

            self.assertIn(("unit_data.attack", "修改"), fields)
            self.assertIn(("skill_binding.A002", "新增"), fields)
            self.assertIn(("skill.A001.description", "修改"), fields)
            self.assertIn(("raw.A001.DataA1[1]", "修改"), fields)
            self.assertTrue((out / "tower_change_report.json").exists())
            self.assertTrue((out / "tower_change_report.md").exists())
            self.assertTrue((out / "tower_change_report.html").exists())
            self.assertTrue((out / "tower_change_report.xlsx").exists())

    def test_report_groups_hero_growth_and_unknown_changes(self):
        compare = load_module()

        def write_typed_profile(root: Path, tower_type: str, tower_id: str, tower_name: str, attack: str) -> str:
            folder_name = {
                "hero_tower": "hero_towers",
                "growth_tower": "growth_towers",
                "unknown": "unknown_towers",
            }[tower_type]
            folder = root / "tower_profiles" / folder_name / f"{tower_id}_{tower_name}"
            folder.mkdir(parents=True)
            payload = {
                "version": root.name,
                "tower_id": tower_id,
                "tower_name": tower_name,
                "tower_type": tower_type,
                "classification_confidence": "medium",
                "needs_manual_review": tower_type == "unknown",
                "unit_data": {"attack": attack, "life": "80000", "armor": "5"},
                "skills": [],
            }
            (folder / "tower_profile.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            return str(folder)

        with TemporaryDirectory() as temp_dir:
            temp = Path(temp_dir)
            baseline = temp / "baseline"
            current = temp / "current"
            out = temp / "diff"

            old_hero = write_typed_profile(baseline, "hero_tower", "h001", "火焰英雄塔", "8-10")
            new_hero = write_typed_profile(current, "hero_tower", "h001", "火焰英雄塔", "9-11")
            old_growth = write_typed_profile(baseline, "growth_tower", "n001", "成长塔", "50-50")
            new_growth = write_typed_profile(current, "growth_tower", "n001", "成长塔", "50-50")
            new_unknown = write_typed_profile(current, "unknown", "u001", "未知塔", "1-1")

            write_csv(
                baseline / "tower_profiles_index.csv",
                [
                    {"version": "old", "tower_id": "h001", "tower_name": "火焰英雄塔", "tower_type": "hero_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "false", "profile_path": old_hero},
                    {"version": "old", "tower_id": "n001", "tower_name": "成长塔", "tower_type": "growth_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "false", "profile_path": old_growth},
                ],
            )
            write_csv(
                current / "tower_profiles_index.csv",
                [
                    {"version": "new", "tower_id": "h001", "tower_name": "火焰英雄塔", "tower_type": "hero_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "false", "profile_path": new_hero},
                    {"version": "new", "tower_id": "n001", "tower_name": "成长塔", "tower_type": "growth_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "false", "profile_path": new_growth},
                    {"version": "new", "tower_id": "u001", "tower_name": "未知塔", "tower_type": "unknown", "skill_count": "0", "confidence": "low", "needs_manual_review": "true", "profile_path": new_unknown},
                ],
            )
            write_csv(
                baseline / "tower_skill_raw.csv",
                [{"version": "old", "tower_id": "n001", "tower_name": "成长塔", "ability_id": "A001", "ability_name": "成长技能", "level": "1", "raw_field": "DataA1", "raw_value": "100", "source_file": "Units/AbilityData.slk", "confidence": "high"}],
            )
            write_csv(
                current / "tower_skill_raw.csv",
                [{"version": "new", "tower_id": "n001", "tower_name": "成长塔", "ability_id": "A001", "ability_name": "成长技能", "level": "1", "raw_field": "DataA1", "raw_value": "120", "source_file": "Units/AbilityData.slk", "confidence": "high"}],
            )

            report = compare.compare_tower_versions(baseline, current, out)

            self.assertEqual(report["summary"]["hero_tower"]["修改"], 1)
            self.assertEqual(report["summary"]["growth_tower"]["修改"], 1)
            self.assertEqual(report["summary"]["unknown_tower"]["新增"], 1)
            html_text = (out / "tower_change_report.html").read_text(encoding="utf-8")
            self.assertIn("英雄塔改动", html_text)
            self.assertIn("成长塔改动", html_text)
            self.assertIn("unknown_towers 变化", html_text)

    def test_compare_reports_totem_script_mechanism_change(self):
        compare = load_module()
        with TemporaryDirectory() as temp_dir:
            temp = Path(temp_dir)
            baseline = temp / "baseline"
            current = temp / "current"
            out = temp / "diff"
            baseline_raw = baseline / "raw"
            current_raw = current / "raw"
            baseline_raw.mkdir(parents=True)
            current_raw.mkdir(parents=True)

            old_profile = write_profile(baseline, "h06L", "图腾", "8-10", [])
            new_profile = write_profile(current, "h06L", "图腾", "8-10", [])
            write_csv(
                baseline / "tower_profiles_index.csv",
                [{"version": "old", "tower_id": "h06L", "tower_name": "图腾", "tower_type": "hero_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "true", "profile_path": old_profile}],
            )
            write_csv(
                current / "tower_profiles_index.csv",
                [{"version": "new", "tower_id": "h06L", "tower_name": "图腾", "tower_type": "hero_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "true", "profile_path": new_profile}],
            )
            baseline_raw.joinpath("war3map.j").write_text(
                "function qo takes nothing returns nothing\n"
                "call SetUnitAbilityLevelSwapped($41303357,SD[GetForLoopIndexA()],nS(ConvertedPlayer(GetForLoopIndexA()),\"DS27\")/20+1)\n"
                "endfunction\n",
                encoding="utf-8",
            )
            current_raw.joinpath("war3map.j").write_text(
                "function qo takes nothing returns nothing\n"
                "call SetUnitAbilityLevelSwapped($41303357,SD[GetForLoopIndexA()],(nS(GetTriggerPlayer(),\"D27+1\")+20)/20+1)\n"
                "endfunction\n",
                encoding="utf-8",
            )

            report = compare.compare_tower_versions(baseline, current, out)
            script_changes = [item for item in report["changes"] if item.get("category") == "script_mechanism"]

            self.assertEqual(len(script_changes), 1)
            change = script_changes[0]
            self.assertEqual(change["tower_id"], "h06L")
            self.assertEqual(change["tower_name"], "图腾")
            self.assertEqual(change["ability_id"], "A03W")
            self.assertIn("DS27", change["old_value"])
            self.assertIn("D27+1", change["new_value"])
            self.assertEqual(report["summary"]["hero_tower"]["修改"], 1)


    def test_compare_reports_moon_goddess_spirit_guard_formula_change(self):
        compare = load_module()
        with TemporaryDirectory() as temp_dir:
            temp = Path(temp_dir)
            baseline = temp / "baseline"
            current = temp / "current"
            out = temp / "diff"
            baseline_raw = baseline / "raw"
            current_raw = current / "raw"
            baseline_raw.mkdir(parents=True)
            current_raw.mkdir(parents=True)

            old_profile = write_profile(baseline, "h097", "moon_goddess", "8-10", [])
            new_profile = write_profile(current, "h097", "moon_goddess", "8-10", [])
            write_csv(
                baseline / "tower_profiles_index.csv",
                [{"version": "old", "tower_id": "h097", "tower_name": "moon_goddess", "tower_type": "hero_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "true", "profile_path": old_profile}],
            )
            write_csv(
                current / "tower_profiles_index.csv",
                [{"version": "new", "tower_id": "h097", "tower_name": "moon_goddess", "tower_type": "hero_tower", "skill_count": "0", "confidence": "medium", "needs_manual_review": "true", "profile_path": new_profile}],
            )
            baseline_raw.joinpath("war3map.j").write_text(
                "function moon_old takes nothing returns nothing\n"
                "call jr(UE,$41305730,1,218,\"在指定位置召唤小(大)精灵守卫，对经过的敌人造成[智力*60+攻击力]穿刺伤害\")\n"
                "endfunction\n",
                encoding="utf-8",
            )
            current_raw.joinpath("war3map.j").write_text(
                "function moon_new takes nothing returns nothing\n"
                "call jp(UF,$41305730,1,218,\"在指定位置召唤小(大)精灵守卫，对经过的敌人造成[智力*智力+攻击力*4]穿刺伤害\")\n"
                "endfunction\n",
                encoding="utf-8",
            )

            report = compare.compare_tower_versions(baseline, current, out)
            script_changes = [
                item
                for item in report["changes"]
                if item.get("category") == "script_mechanism" and item.get("tower_id") == "h097"
            ]

            self.assertEqual(len(script_changes), 1)
            change = script_changes[0]
            self.assertEqual(change["ability_id"], "A0W0")
            self.assertIn("智力*60+攻击力", change["old_value"])
            self.assertIn("智力*智力+攻击力*4", change["new_value"])


if __name__ == "__main__":
    unittest.main()
