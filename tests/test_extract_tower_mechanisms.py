import csv
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "extract_tower_mechanisms.py"


def load_module():
    spec = importlib.util.spec_from_file_location("extract_tower_mechanisms", MODULE_PATH)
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
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


class ExtractTowerMechanismsTest(unittest.TestCase):
    def test_extracts_hidden_skill_summon_damage_formula_and_talents(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h097_月之女神"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)

            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h097",
                        "tower_name": "月之女神",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "unit_data": {"attack": "8-10"},
                        "skills": [
                            {"ability_id": "A04B", "ability_name": "AHtc"},
                            {"ability_id": "A04D", "ability_name": "Absk"},
                        ],
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [
                    {
                        "version": "v-test",
                        "tower_id": "h097",
                        "tower_name": "月之女神",
                        "tower_type": "hero_tower",
                        "skill_count": "2",
                        "confidence": "medium",
                        "needs_manual_review": "true",
                        "profile_path": str(profile_dir),
                    }
                ],
            )
            write_csv(
                version_dir / "tables" / "tower_skill_bindings.csv",
                [
                    {"version": "v-test", "tower_id": "h097", "tower_name": "月之女神", "tower_type": "hero_tower", "ability_id": "A04B", "ability_name": "AHtc"},
                    {"version": "v-test", "tower_id": "h097", "tower_name": "月之女神", "tower_type": "hero_tower", "ability_id": "A04D", "ability_name": "Absk"},
                ],
            )
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function MoonGuard takes nothing returns nothing",
                        "if GetUnitTypeId(GetConstructedStructure())==$68303937 then",
                        "call UnitAddAbilityBJ($41305730,GetTriggerUnit())",
                        "call jp(UF,$41305730,1,218,\"在指定位置召唤小(大)精灵守卫，对经过的敌人造成[智力*智力+攻击力*4]穿刺伤害\")",
                        "call CreateNUnitsAtLoc(1,$75303045,GetOwningPlayer(UF),hR,bj_UNIT_FACING)",
                        "call UnitDamagePointLoc(UF,.8,150.,hL,I2R(GetHeroInt(UF,false))*(25.+I2R(Oa[7]*2+Oa[9]*1)),ATTACK_TYPE_HERO,DAMAGE_TYPE_ENHANCED)",
                        "set Ob[11]=\"|cffC0FF3E[精灵守卫]|r增加15%伤害\"",
                        "endif",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            stats = mechanisms.generate_tower_mechanisms(version_dir)

            self.assertEqual(stats["tower_count"], 1)
            self.assertGreaterEqual(stats["hidden_skill_rows"], 1)
            self.assertGreaterEqual(stats["summon_rows"], 1)
            self.assertGreaterEqual(stats["damage_formula_rows"], 1)
            self.assertGreaterEqual(stats["talent_rows"], 1)

            hidden_rows = read_csv(version_dir / "tables" / "tower_hidden_skills.csv")
            summon_rows = read_csv(version_dir / "tables" / "tower_summons.csv")
            damage_rows = read_csv(version_dir / "tables" / "tower_damage_formulas.csv")
            talent_rows = read_csv(version_dir / "tables" / "tower_talents.csv")

            self.assertTrue(any(row["ability_id"] == "A0W0" for row in hidden_rows))
            self.assertTrue(any(row["summon_unit_id"] == "u00E" for row in summon_rows))
            self.assertTrue(any("GetHeroInt" in row["formula_text"] and row["attack_type"] == "ATTACK_TYPE_HERO" for row in damage_rows))
            self.assertTrue(any(row["talent_ref"] == "Oa[7]" for row in talent_rows))
            self.assertTrue((version_dir / "index" / "script_index.json").exists())

    def test_direct_skill_common_function_does_not_create_fake_hidden_skills(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h001_test"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "test",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "skills": [{"ability_id": "A04B", "ability_name": "common"}],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [{"version": "v-test", "tower_id": "h001", "tower_name": "test", "tower_type": "hero_tower", "profile_path": str(profile_dir)}],
            )
            write_csv(
                version_dir / "tables" / "tower_skill_bindings.csv",
                [{"version": "v-test", "tower_id": "h001", "tower_name": "test", "tower_type": "hero_tower", "ability_id": "A04B", "ability_name": "common"}],
            )
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function CommonSkill takes nothing returns nothing",
                        "return GetSpellAbilityId()==$41303442 or GetSpellAbilityId()==$41303443",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            mechanisms.generate_tower_mechanisms(version_dir)

            hidden_rows = read_csv(version_dir / "tables" / "tower_hidden_skills.csv")
            self.assertEqual(hidden_rows, [])

    def test_known_hidden_mechanism_collects_nearby_helper_function_formulas(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h097_月之女神"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h097",
                        "tower_name": "月之女神",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "skills": [],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [{"version": "v-test", "tower_id": "h097", "tower_name": "月之女神", "tower_type": "hero_tower", "profile_path": str(profile_dir)}],
            )
            write_csv(version_dir / "tables" / "tower_skill_bindings.csv", [])
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function MoonCast takes nothing returns nothing",
                        "return GetSpellAbilityId()==$41305730",
                        "endfunction",
                        "function MoonHelper takes nothing returns nothing",
                        "call SetUnitState(GetLastCreatedUnit(),ConvertUnitState(18),(I2R(GetHeroInt(UF,false))*I2R(GetHeroStatBJ(bj_HEROSTAT_INT,UF,false))+GetUnitStateSwap(ConvertUnitState(18),UF)*4.))",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            mechanisms.generate_tower_mechanisms(version_dir)

            damage_rows = read_csv(version_dir / "tables" / "tower_damage_formulas.csv")
            self.assertTrue(any("GetHeroInt" in row["formula_text"] for row in damage_rows))

    def test_common_direct_skill_summon_is_candidate_not_confirmed_hero_summon(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h001_test"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "test",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "skills": [{"ability_id": "A04B", "ability_name": "common"}],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [{"version": "v-test", "tower_id": "h001", "tower_name": "test", "tower_type": "hero_tower", "profile_path": str(profile_dir)}],
            )
            write_csv(
                version_dir / "tables" / "tower_skill_bindings.csv",
                [{"version": "v-test", "tower_id": "h001", "tower_name": "test", "tower_type": "hero_tower", "ability_id": "A04B", "ability_name": "common"}],
            )
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function CommonSkillSummon takes nothing returns nothing",
                        "if GetSpellAbilityId()==$41303442 or GetSpellAbilityId()==$41303443 then",
                        "call CreateNUnitsAtLoc(1,$68393939,GetTriggerPlayer(),Qs,bj_UNIT_FACING)",
                        "endif",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            mechanisms.generate_tower_mechanisms(version_dir)

            confirmed_rows = read_csv(version_dir / "tables" / "hero_tower_summon_units.csv")
            candidate_rows = read_csv(version_dir / "tables" / "hero_tower_summon_candidates.csv")
            self.assertEqual(confirmed_rows, [])
            self.assertEqual(len(candidate_rows), 1)
            self.assertEqual(candidate_rows[0]["summon_unit_id"], "h999")
            self.assertEqual(candidate_rows[0]["association_level"], "low")
            self.assertEqual(candidate_rows[0]["needs_manual_review"], "true")

    def test_tower_id_build_or_transform_unit_is_candidate_not_skill_summon(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h001_test"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "test",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "skills": [],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [{"version": "v-test", "tower_id": "h001", "tower_name": "test", "tower_type": "hero_tower", "profile_path": str(profile_dir)}],
            )
            write_csv(version_dir / "tables" / "tower_skill_bindings.csv", [])
            (raw_dir / "Units__CampaignUnitStrings.txt").write_text("[h999]\nName=测试马甲\n", encoding="utf-8")
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function TowerOwnSummon takes nothing returns nothing",
                        "if GetUnitTypeId(GetTriggerUnit())==$68303031 then",
                        "call CreateNUnitsAtLoc(1,$68393939,GetTriggerPlayer(),Qs,bj_UNIT_FACING)",
                        "endif",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            mechanisms.generate_tower_mechanisms(version_dir)

            confirmed_rows = read_csv(version_dir / "tables" / "hero_tower_summon_units.csv")
            candidate_rows = read_csv(version_dir / "tables" / "hero_tower_summon_candidates.csv")
            self.assertEqual(confirmed_rows, [])
            self.assertEqual(len(candidate_rows), 1)
            self.assertEqual(candidate_rows[0]["summon_unit_id"], "h999")
            self.assertEqual(candidate_rows[0]["summon_unit_name"], "测试马甲")
            self.assertEqual(candidate_rows[0]["source_function"], "TowerOwnSummon")
            self.assertEqual(candidate_rows[0]["summon_unit_kind"], "建造/转化/形态单位")
            self.assertTrue((profile_dir / "summons.json").exists())
            self.assertTrue((profile_dir / "summons.md").exists())
            summons = json.loads((profile_dir / "summons.json").read_text(encoding="utf-8"))
            self.assertEqual(summons, [])

    def test_large_tower_list_only_confirms_summons_near_current_tower_branch(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h001_test"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "test",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "skills": [],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [{"version": "v-test", "tower_id": "h001", "tower_name": "test", "tower_type": "hero_tower", "profile_path": str(profile_dir)}],
            )
            write_csv(version_dir / "tables" / "tower_skill_bindings.csv", [])
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function BigTowerList takes nothing returns nothing",
                        "if GetSpellAbilityId()==$41303031 and CountUnitsInGroup(m4($68303031))==0 then",
                        "call CreateNUnitsAtLoc(1,$68393939,GetTriggerPlayer(),Qs,bj_UNIT_FACING)",
                        "endif",
                        "if GetSpellAbilityId()==$41303032 and CountUnitsInGroup(m4($68303032))==0 then",
                        "call CreateNUnitsAtLoc(1,$68393938,GetTriggerPlayer(),Qs,bj_UNIT_FACING)",
                        "endif",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            mechanisms.generate_tower_mechanisms(version_dir)

            confirmed_rows = read_csv(version_dir / "tables" / "hero_tower_summon_units.csv")
            candidate_rows = read_csv(version_dir / "tables" / "hero_tower_summon_candidates.csv")
            self.assertEqual(confirmed_rows, [])
            self.assertEqual([row["summon_unit_id"] for row in candidate_rows], ["h999", "h998"])
            self.assertTrue(all(row["summon_unit_kind"] == "建造/转化/形态单位" for row in candidate_rows))

    def test_global_build_limit_notice_unit_is_candidate_not_confirmed_summon(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h001_test"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h001",
                        "tower_name": "test",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "skills": [],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [{"version": "v-test", "tower_id": "h001", "tower_name": "test", "tower_type": "hero_tower", "profile_path": str(profile_dir)}],
            )
            write_csv(version_dir / "tables" / "tower_skill_bindings.csv", [])
            (raw_dir / "Units__CampaignUnitStrings.txt").write_text("[h999]\nName=只能建造一个主塔\n", encoding="utf-8")
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function TowerBuildLimit takes nothing returns nothing",
                        "if CountUnitsInGroup(m4($68303031))>1 then",
                        "call CreateNUnitsAtLoc(1,$68393939,GetTriggerPlayer(),Qs,bj_UNIT_FACING)",
                        "endif",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            mechanisms.generate_tower_mechanisms(version_dir)

            confirmed_rows = read_csv(version_dir / "tables" / "hero_tower_summon_units.csv")
            candidate_rows = read_csv(version_dir / "tables" / "hero_tower_summon_candidates.csv")
            self.assertEqual(confirmed_rows, [])
            self.assertEqual([row["summon_unit_id"] for row in candidate_rows], ["h999"])
            self.assertEqual(candidate_rows[0]["summon_unit_kind"], "系统提示/限制单位")

    def test_fumo_tower_is_excluded_from_hero_skill_summon_outputs(self):
        mechanisms = load_module()
        with TemporaryDirectory() as temp_dir:
            version_dir = Path(temp_dir) / "version"
            raw_dir = version_dir / "raw"
            profile_dir = version_dir / "tower_profiles" / "hero_towers" / "h05Z_伏魔"
            raw_dir.mkdir(parents=True)
            profile_dir.mkdir(parents=True)
            (profile_dir / "tower_profile.json").write_text(
                json.dumps(
                    {
                        "version": "v-test",
                        "tower_id": "h05Z",
                        "tower_name": "伏魔",
                        "tower_type": "hero_tower",
                        "classification_confidence": "medium",
                        "needs_manual_review": True,
                        "skills": [{"ability_id": "A999", "ability_name": "伏魔测试技能"}],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            write_csv(
                version_dir / "tables" / "tower_profiles_index.csv",
                [{"version": "v-test", "tower_id": "h05Z", "tower_name": "伏魔", "tower_type": "hero_tower", "profile_path": str(profile_dir)}],
            )
            write_csv(
                version_dir / "tables" / "tower_skill_bindings.csv",
                [{"version": "v-test", "tower_id": "h05Z", "tower_name": "伏魔", "tower_type": "hero_tower", "ability_id": "A999", "ability_name": "伏魔测试技能"}],
            )
            (raw_dir / "war3map.j").write_text(
                "\n".join(
                    [
                        "function FumoSkillSummon takes nothing returns nothing",
                        "if GetSpellAbilityId()==$41393939 then",
                        "call CreateNUnitsAtLoc(1,$68393939,GetTriggerPlayer(),Qs,bj_UNIT_FACING)",
                        "endif",
                        "endfunction",
                    ]
                ),
                encoding="utf-8",
            )

            mechanisms.generate_tower_mechanisms(version_dir)

            confirmed_rows = read_csv(version_dir / "tables" / "hero_tower_summon_units.csv")
            candidate_rows = read_csv(version_dir / "tables" / "hero_tower_summon_candidates.csv")
            self.assertEqual(confirmed_rows, [])
            self.assertEqual(candidate_rows, [])
            self.assertTrue((profile_dir / "summons.json").exists())
            summons = json.loads((profile_dir / "summons.json").read_text(encoding="utf-8"))
            self.assertEqual(summons, [])


if __name__ == "__main__":
    unittest.main()
