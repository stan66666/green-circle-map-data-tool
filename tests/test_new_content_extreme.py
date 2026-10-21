import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from historical_artifact_inputs import (
    historical_artifacts, historical_maps_directory, registered_maps,
)


ROOT = Path(__file__).resolve().parents[1]


def load_module(name: str, relative_path: str):
    path = ROOT / relative_path
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def rawcode_literal(rawcode: str) -> str:
    return "$" + rawcode.encode("latin1").hex().upper()


class NewContentExtremeParserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.importer = load_module(
            "new_content_extreme_importer", "tools/import_map_version.py"
        )
        cls.monsters = load_module(
            "new_content_extreme_monsters", "tools/build_monster_repository.py"
        )
        cls.registered_parser = load_module(
            "new_content_extreme_registered_parser", "tools/parse_registered_map.py"
        )
        cls.player_modules = load_module(
            "new_content_extreme_player_modules", "tools/build_player_tower_modules.py"
        )
        cls.analyzer = cls.importer.load_analyzer()

    def test_large_future_hero_pool_is_discovered_from_map_script(self):
        hero_ids = [f"hA{index:02d}" for index in range(32)]
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            unlocks = "\n".join(
                f"call SetPlayerTechMaxAllowedSwap({rawcode_literal(unit_id)},-1,GetTriggerPlayer())"
                for unit_id in hero_ids
            )
            script.write_text(
                "function FutureHeroCondition takes nothing returns boolean\n"
                "return GetItemTypeId(GetManipulatedItem())==$49303330\n"
                "endfunction\n"
                "function FutureHeroAction takes nothing returns nothing\n"
                f"{unlocks}\n"
                "endfunction\n"
                "function FutureHeroInit takes nothing returns nothing\n"
                "call TriggerAddCondition(heroTrigger,Condition(function FutureHeroCondition))\n"
                "call TriggerAddAction(heroTrigger,function FutureHeroAction)\n"
                "endfunction\n",
                encoding="utf-8",
            )

            refs = self.importer.extract_item_unlock_refs(
                self.analyzer, script, "I030", "future hero scroll"
            )

        self.assertEqual([item["unit_id"] for item in refs], hero_ids)
        self.assertEqual(len({item["unit_id"] for item in refs}), len(hero_ids))

    def test_expanded_future_growth_pool_is_discovered_without_fixed_count(self):
        growth_ids = [f"nG{index:02d}" for index in range(40)]
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            lines = [
                "function SaveFutureGrowth takes nothing returns nothing",
                'call SaveFutureValue(GetTriggerPlayer(),"bd2",FutureGrowth[GetConvertedPlayerId(GetTriggerPlayer())])',
                "endfunction",
                "function UnlockFutureGrowth takes nothing returns nothing",
                f"set FutureGrowth[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomInt(1,{len(growth_ids)})",
            ]
            for binding_no, unit_id in enumerate(growth_ids, start=1):
                lines.extend(
                    [
                        f"if FutureGrowth[GetConvertedPlayerId(GetTriggerPlayer())]=={binding_no} then",
                        f"call SetPlayerTechMaxAllowedSwap({rawcode_literal(unit_id)},-1,GetTriggerPlayer())",
                        "endif",
                    ]
                )
            lines.append("endfunction")
            script.write_text("\n".join(lines) + "\n", encoding="utf-8")

            refs = self.importer.extract_growth_tower_refs(self.analyzer, script)

        self.assertEqual([item["unit_id"] for item in refs], growth_ids)
        self.assertEqual(refs[-1]["binding_no"], "40")

    def test_future_wave_keeps_many_previously_unknown_monsters(self):
        monster_ids = [f"nM{index:02d}" for index in range(48)]
        with TemporaryDirectory() as temp_dir:
            script = Path(temp_dir) / "war3map.j"
            lines = [
                "function FutureWave takes nothing returns nothing",
                "set DB=77",
                f"set Uj={rawcode_literal(monster_ids[0])}",
            ]
            lines.extend(
                f"call CreateNUnitsAtLoc(1,{rawcode_literal(unit_id)},Player(11),Somewhere,bj_UNIT_FACING)"
                for unit_id in monster_ids[1:]
            )
            lines.extend(
                [
                    'call DisplayTextToForce(GetPlayersAll(),"第七十七波开始")',
                    "endfunction",
                ]
            )
            script.write_text("\n".join(lines) + "\n", encoding="utf-8")

            waves = self.monsters.extract_wave_candidates(
                script.read_text(encoding="utf-8")
            )

        self.assertEqual(len(waves), 1)
        self.assertEqual(waves[0]["waveNumber"], 77)
        discovered = [item["unitId"] for item in waves[0]["candidates"]]
        self.assertEqual(discovered, monster_ids)
        self.assertEqual(len(set(discovered)), len(monster_ids))

    def test_completely_changed_generation_routes_unknown_content_to_review(self):
        catalog = {
            "ui": {
                "hALT": {"name": "异构英雄", "file": "FutureHero.mdl"},
                "gALT": {"name": "异构成长塔", "file": "FutureGrowth.mdl"},
                "MALT": {"name": "异构怪物", "file": "FutureMonster.mdl"},
                "mOLD": {"name": "已识别怪物", "file": "KnownMonster.mdl"},
            },
            "balance": {
                "hALT": {"HP": "90000", "level": "1"},
                "gALT": {"HP": "80000", "level": "1"},
                "MALT": {"HP": "6500", "def": "8", "level": "12"},
                "mOLD": {"HP": "5000", "def": "5", "level": "10"},
            },
            "weapons": {
                "hALT": {"dmgplus1": "99", "cool1": "0.9"},
                "gALT": {"dmgplus1": "79", "cool1": "1.1"},
                "MALT": {"dmgplus1": "149", "cool1": "1.2"},
                "mOLD": {"dmgplus1": "99", "cool1": "1.4"},
            },
            "unit_abilities": {
                "hALT": {"heroAbilList": "AHE1", "abilList": ""},
                "gALT": {"heroAbilList": "", "abilList": "AGR1"},
                "MALT": {"heroAbilList": "", "abilList": "AMN1"},
            },
            "ability_data": {
                "AHE1": {"DataA1": "1800", "Cool1": "6"},
                "AGR1": {"DataA1": "450", "Cool1": "8"},
                "AMN1": {"DataA1": "12"},
            },
            "ability_texts": {
                "AHE1": {"Tip": "异构英雄技能", "Ubertip": "造成1800点魔法伤害"},
                "AGR1": {"Tip": "异构成长技能", "Ubertip": "造成450点魔法伤害"},
                "AMN1": {"Tip": "异构怪物技能", "Ubertip": "降低目标护甲"},
            },
            "strings": {},
            "hero_combat_units": {},
            "script_text": (
                "function DeployFutureContent takes nothing returns nothing\n"
                f"call DeployHeroPrototype(GetTriggerPlayer(),{rawcode_literal('hALT')})\n"
                f"call DeployGrowthPrototype(GetTriggerPlayer(),{rawcode_literal('gALT')})\n"
                f"call CompletelyDifferentWave(Player(11),{rawcode_literal('MALT')})\n"
                f"call CompletelyDifferentWave(Player(11),{rawcode_literal('mOLD')})\n"
                "endfunction\n"
            ),
        }
        review = self.registered_parser.collect_unknown_content_review(
            {"hero_towers": [], "growth_towers": [], "classified_towers": []},
            catalog,
            {
                "knownMonsterIds": ["mOLD"],
                "monsterNames": {"mOLD": "已识别怪物"},
                "unknownNameMonsterIds": [],
                "missingBalanceMonsterIds": [],
            },
        )

        self.assertTrue(review["needsReview"])
        self.assertEqual(review["summary"], {
            "potentialTowerCount": 2,
            "unresolvedMonsterCount": 1,
            "unresolvedAbilityCount": 3,
        })
        towers = {item["unitId"]: item for item in review["potentialTowers"]}
        self.assertEqual(set(towers), {"hALT", "gALT"})
        self.assertEqual(towers["hALT"]["abilityIds"], ["AHE1"])
        self.assertEqual(towers["gALT"]["abilityIds"], ["AGR1"])
        self.assertTrue(all(item["needsManualReview"] for item in towers.values()))
        self.assertNotIn("towerType", towers["hALT"])

        unresolved = review["unresolvedMonsters"]
        self.assertEqual([item["monsterId"] for item in unresolved], ["MALT"])
        self.assertEqual(unresolved[0]["name"], "异构怪物")
        self.assertIn("脚本使用敌方玩家生成，但当前波次链路未识别", unresolved[0]["reviewReasons"])
        self.assertEqual(unresolved[0]["sourceLines"], [4])
        self.assertEqual(unresolved[0]["rawFields"]["unitBalance"]["HP"], "6500")

        abilities = {item["abilityId"]: item for item in review["unresolvedAbilities"]}
        self.assertEqual(set(abilities), {"AHE1", "AGR1", "AMN1"})
        self.assertEqual(abilities["AHE1"]["description"], "造成1800点魔法伤害")
        self.assertEqual(abilities["AMN1"]["attachedUnitIds"], ["MALT"])

    def test_published_versions_do_not_report_known_content_as_fallback(self):
        maps = registered_maps()
        artifact_roots = sorted(historical_maps_directory().glob("*/artifacts"))
        registered_map_ids = {row["id"] for row in maps}
        artifact_map_ids = {artifact_root.parent.name for artifact_root in artifact_roots}
        self.assertEqual(artifact_map_ids, registered_map_ids)
        artifact_roots = [historical_artifacts(map_id) for map_id in sorted(artifact_map_ids)]

        false_towers = []
        false_monsters = []
        for artifact_root in artifact_roots:
            profiles = json.loads(
                (artifact_root / "player_profiles" / "player_profiles.json").read_text(
                    encoding="utf-8"
                )
            )
            repository = json.loads(
                (artifact_root / "monsters" / "monster_repository.json").read_text(
                    encoding="utf-8"
                )
            )
            catalog = self.player_modules.load_unit_catalog(artifact_root)
            raw_dir = artifact_root / "raw"
            catalog["ability_texts"] = catalog["analyzer"].merge_txt_sections(
                sorted(raw_dir.glob("Units__*AbilityStrings.txt"))
            )
            monster_names = {}
            known_monster_ids = set()
            for wave in repository.get("waves") or []:
                for monster in wave.get("candidates") or []:
                    monster_id = str(
                        monster.get("monsterId") or monster.get("unitId") or ""
                    )
                    if monster_id:
                        known_monster_ids.add(monster_id)
                        monster_names.setdefault(monster_id, str(monster.get("name") or ""))
            review_input = dict(repository.get("audit") or {})
            review_input["knownMonsterIds"] = sorted(known_monster_ids)
            review_input["monsterNames"] = monster_names
            review = self.registered_parser.collect_unknown_content_review(
                profiles, catalog, review_input
            )

            false_towers.extend(
                (artifact_root.parent.name, item["unitId"])
                for item in review["potentialTowers"]
                if "单位携带英雄技能列表，但不在已识别英雄塔清单"
                in item["detectionReasons"]
            )
            false_monsters.extend(
                (artifact_root.parent.name, item["monsterId"])
                for item in review["unresolvedMonsters"]
                if "脚本使用敌方玩家生成，但当前波次链路未识别"
                in item["reviewReasons"]
            )

        self.assertEqual(
            len(false_towers),
            0,
            f"误将已发布版本中的已知单位判为新英雄塔：共 {len(false_towers)} 条，"
            f"前 30 条 {false_towers[:30]}",
        )
        self.assertEqual(
            len(false_monsters),
            0,
            f"误将已发布版本中的敌方内部单位判为新波次怪物：共 {len(false_monsters)} 条，"
            f"前 30 条 {false_monsters[:30]}",
        )


if __name__ == "__main__":
    unittest.main()
