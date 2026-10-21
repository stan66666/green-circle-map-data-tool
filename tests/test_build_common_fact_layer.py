import copy
import hashlib
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "build_common_fact_layer.py"


def load_module():
    spec = importlib.util.spec_from_file_location("build_common_fact_layer", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def tower_module(map_hash: str, category: str, tower_id: str) -> dict:
    review = category == "classified"
    return {
        "schema_version": 2,
        "map_sha256": map_hash,
        "category": category,
        "tower": {
            "tower_id": tower_id,
            "tower_name": f"{category}-{tower_id}",
            "tower_type": category,
            "stats": {"attack": "10 至 20", "life": "100"},
            "actual_fields": {
                "unit.attack": "10-20",
                "unit.attack_interval": "1.0",
            },
        },
        "skills": [
            {
                "skill_id": "A001",
                "name": "测试技能",
                "comparison_fields": {
                    "damage": "100",
                    "value.DataA1": "100",
                },
                "actual_data": {"damage": "100"},
                "expected_fields": ["damage"],
                "needs_manual_review": review,
                "review_notes": ["来源冲突，测试保留"] if review else [],
                "sources": [
                    {
                        "source_type": "game_text",
                        "source_file": "Units__CampaignAbilityStrings.txt",
                        "source_line": "100",
                        "raw_field": "ubertip",
                    }
                ],
                "player_levels": [
                    {"label": "1级", "summary_lines": ["伤害100"]},
                    {"label": "2级", "summary_lines": ["伤害200"]},
                    {"label": "满级", "summary_lines": ["伤害300"]},
                ],
                "abilities": [
                    {
                        "ability_id": "A001",
                        "name": "测试技能",
                        "description": "造成100点伤害",
                        "actual_data": {"damage": "100"},
                        "raw_values": {"DataA1": "100"},
                    }
                ],
            }
        ],
    }


def write_fixture(root: Path, map_hash: str = "a" * 64) -> Path:
    artifact_root = root / "artifacts"
    database_root = artifact_root / "tower_database"
    index = {
        "schema_version": 2,
        "map_sha256": map_hash,
        "hero_towers": [],
        "growth_towers": [],
        "classified_towers": [],
    }
    for category, key, tower_id in (
        ("hero", "hero_towers", "h001"),
        ("growth", "growth_towers", "g001"),
        ("classified", "classified_towers", "c001"),
    ):
        relative = Path(f"{key}/{tower_id}.json")
        path = database_root / relative
        write_json(path, tower_module(map_hash, category, tower_id))
        index[key].append(
            {
                "tower_id": tower_id,
                "tower_name": f"{category}-{tower_id}",
                "path": relative.as_posix(),
                "sha256": sha256(path),
            }
        )
    write_json(database_root / "index.json", index)

    monster = {
        "schemaVersion": 10,
        "mapSha256": map_hash,
        "generatedFrom": "fresh_map_unpack",
        "sourceFiles": ["war3map.j"],
        "waves": [
            {
                "waveNumber": 1,
                "label": "第1波",
                "scenario": 1,
                "sourceLine": 10,
                "candidates": [
                    {
                        "monsterId": "m001",
                        "unitId": "m001",
                        "name": "剑士",
                        "health": "500",
                        "sourceLine": 11,
                        "appearance": "random_main",
                        "appearanceChance": {"status": "exact", "percentText": "50%"},
                        "attackForms": [
                            {"slot": 1, "damage": "10-20", "interval": "1.2"},
                            {"slot": 2, "damage": "30-40", "interval": "2.0"},
                        ],
                        "petAttackVariants": [
                            {
                                "label": "方案1",
                                "chanceText": "50%",
                                "attackForms": [{"slot": 2, "damage": "30-40"}],
                            }
                        ],
                        "retainedAbilities": [
                            {
                                "abilityId": "A002",
                                "name": "怪物技能",
                                "description": "造成伤害",
                                "needsManualReview": False,
                                "sourceFile": "war3map.w3a",
                            }
                        ],
                        "needsManualReview": False,
                    }
                ],
            }
        ],
        "captureRules": {
            "beastmaster": {
                "enabled": True,
                "conditionalBonusSkills": [
                    {
                        "role": "beastmaster",
                        "targetUnitId": "m001",
                        "targetName": "剑士",
                        "abilityId": "A004",
                        "abilityName": "雷霆一击",
                        "chance": {"status": "exact", "numerator": 1, "denominator": 3, "displayText": "额外技能判定 33.33%（1/3）"},
                        "effectText": "驯化后额外获得雷霆一击。",
                        "distinctSkillChanceText": "获得两个不同技能的实际概率为31.48%（17/54）。",
                        "sourceFile": "war3map.j",
                        "sourceLine": 20,
                        "needsManualReview": False,
                    }
                ],
            }
        },
        "beastmasterPets": [],
        "fumoPets": [],
        "audit": {"uniqueMonsterCount": 1},
    }
    write_json(artifact_root / "monsters" / "monster_repository.json", monster)

    pets = {
        "schemaVersion": 2,
        "mapSha256": map_hash,
        "generatedFrom": "fresh_map_unpack",
        "sourceFiles": ["war3map.j"],
        "commonRules": {"candy": "升级技能"},
        "pets": [
            {
                "unitId": "p001",
                "name": "浣熊",
                "abilityId": "A003",
                "skillName": "重击",
                "body": {"attackDamage": "29-29"},
                "candyLevels": [
                    {"level": "1级", "effect": "眩晕2秒"},
                    {"level": "MAX", "effect": "眩晕8秒"},
                ],
                "towerAssociations": [
                    {
                        "towerName": "天神塔",
                        "towerCategory": "成长塔",
                        "effect": "增加攻击上限",
                        "activationCondition": "购买后生效",
                        "sourceFile": "war3map.j",
                        "sourceItemId": "I001",
                        "needsManualReview": False,
                    }
                ],
                "needsManualReview": False,
            }
        ],
        "audit": {"petCount": 1},
    }
    write_json(artifact_root / "pets" / "pet_repository.json", pets)
    return artifact_root


class BuildCommonFactLayerTests(unittest.TestCase):
    def test_fixed_hero_system_rule_becomes_stable_membership_relations(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            artifact_root = write_fixture(Path(temp_dir))
            database_root = artifact_root / "tower_database"
            rule_path = database_root / "system_rules" / "hero-flag-fixed-heroes.json"
            write_json(rule_path, {
                "schema_version": 1,
                "map_sha256": "a" * 64,
                "rule_id": "hero-flag-fixed-heroes",
                "name": "英雄旗帜固定英雄",
                "trigger_ability_id": "A0VA",
                "members": [
                    {"ability_id": "A0AO", "name": "龙鹰"},
                    {"ability_id": "A9P0", "name": "凤凰塔"},
                ],
            })
            index_path = database_root / "index.json"
            index = json.loads(index_path.read_text(encoding="utf-8"))
            index["system_rules"] = [{
                "rule_id": "hero-flag-fixed-heroes",
                "name": "英雄旗帜固定英雄",
                "path": "system_rules/hero-flag-fixed-heroes.json",
                "sha256": sha256(rule_path),
            }]
            write_json(index_path, index)
            builder = module.GraphBuilder("a" * 64)

            module.load_tower_modules(builder, artifact_root, "a" * 64)
            document = builder.document()

            rule = next(item for item in document["entities"] if item["id"] == "system-rule:hero-flag-fixed-heroes")
            self.assertIn("tower:hero", rule["roles"])
            memberships = [item for item in document["relations"] if item["type"] == "rule_has_member"]
            self.assertEqual({item["toEntityId"] for item in memberships}, {"ability:A0AO", "ability:A9P0"})

    def test_retained_skill_facts_are_isolated_for_wave_and_both_pet_roles(self):
        module = load_module()
        graph = module.GraphBuilder('a' * 64)
        for context, damage in [('wave', 10), ('beastmaster', 20), ('fumo', 30)]:
            module.add_retained_abilities(graph, 'unit:u001', [{
                'abilityId': 'A001', 'name': '同名技能',
                'actualEffectText': f'伤害{damage}',
                'scriptDamageEffects': [{'formula': f'等级 × {damage}'}],
            }], [], context=context)
        doc = graph.document()
        relations = [r for r in doc['relations'] if r['type']=='unit_retains_ability']
        self.assertEqual({r['qualifier'] for r in relations}, {'A001@wave','A001@beastmaster','A001@fumo'})
        effects = [f for f in doc['facts'] if f['fieldPath']=='ability.monster.scriptDamageEffects']
        self.assertEqual(len(effects), 3)
        self.assertTrue(all(f['status']=='confirmed' for f in effects))
        self.assertEqual(len({f['subjectId'] for f in effects}), 3)

    def test_capture_empty_missing_and_unread_have_different_fact_states(self):
        module = load_module()
        with TemporaryDirectory() as directory:
            root=Path(directory)
            for value,coverage,status in [([],"read","confirmed"),([],"partial","unresolved"),(None,"unread","unresolved")]:
                graph=module.GraphBuilder('a'*64)
                rule={'extractionCoverage':{'additionalRandomSkillRolls':{'status':coverage}},'additionalRandomSkillRolls':value}
                write_json(root/'monsters/monster_repository.json',{'mapSha256':'a'*64,'captureRules':{'beastmaster':rule}})
                module.load_monsters(graph,root,'a'*64)
                fact=next(f for f in graph.document()['facts'] if f['fieldPath']=='captureRules.beastmaster.additionalRandomSkillRolls')
                self.assertEqual(fact['status'],status)
                self.assertEqual(fact['value'],value)
    def test_random_pet_branches_have_stable_ability_bindings_and_source_lines_are_provenance(self):
        module = load_module()
        with TemporaryDirectory() as directory:
            root = Path(directory)
            write_json(root / 'pets/pet_repository.json', {
                'mapSha256': 'a' * 64,
                'pets': [{'unitId': 'n085', 'name': '青蛙', 'sourceEvidence': [{'sourceLine': 1}], 'skillBranches': [
                    {'abilityId': 'A0RL', 'skillName': '爆冰术', 'ordinaryTalentEffect': '伤害300', 'sourceEvidence': [{'sourceFile': 'raw/war3map.j', 'sourceLine': 7791}], 'objectData': {'DataA1': '100'}, 'candyLevels': [{'level': 'MAX', 'effect': '伤害2000'}], 'needsManualReview': True},
                ]}],
            })
            builder = module.GraphBuilder('a' * 64)
            module.load_pets(builder, root, 'a' * 64)
            doc = builder.document()
            self.assertTrue(any(r['toEntityId'] == 'ability:A0RL' and r['type'] == 'pet_has_ability' for r in doc['relations']))
            pet_facts = [f for f in doc['facts'] if f['subjectId'] == 'unit:n085']
            self.assertFalse(any('sourceLine' in f['fieldPath'] or 'sourceEvidence' in f['fieldPath'] for f in pet_facts))
            self.assertTrue(any('A0RL' in f['fieldPath'] for f in pet_facts))

    def test_builds_stable_graph_for_all_current_domains(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            artifact_root = write_fixture(Path(temp_dir))
            report = module.build_common_fact_layer(artifact_root)
            output = artifact_root / "common_facts"
            graph_path = output / "common_fact_layer.json.gz"
            document = module.read_gzip_json(graph_path)

            self.assertTrue(report["coverageComplete"])
            self.assertEqual(report["builderVersion"], "9")
            self.assertEqual(report["semanticCoverageStatus"], "diff_ready")
            self.assertEqual(report["sourceArtifacts"], 5)
            self.assertGreater(report["rawCoverageFacts"], 0)
            self.assertTrue(graph_path.is_file())
            self.assertFalse((output / "common_fact_layer.json").exists())
            self.assertIn("unit:c001", {item["id"] for item in document["entities"]})
            self.assertIn("weapon:m001:2", {item["id"] for item in document["entities"]})
            self.assertIn("pet-level:p001:MAX:1", {item["id"] for item in document["entities"]})
            self.assertIn(
                "pet_affects_tower",
                {item["type"] for item in document["relations"]},
            )
            self.assertIn(
                "unit_gains_capture_ability",
                {item["type"] for item in document["relations"]},
            )
            self.assertTrue(
                any(
                    item["subjectId"] == "skill:c001:A001"
                    and item["fieldPath"] == "skill.comparison.damage"
                    and item.get("value") == "100"
                    for item in document["facts"]
                )
            )
            module.validate_document(document, "a" * 64)

    def test_unknown_normalized_field_is_retained_as_hidden_raw_fact(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            artifact_root = write_fixture(root)
            module.build_common_fact_layer(artifact_root, output_dir=root / "first")
            path = artifact_root / "tower_database" / "hero_towers" / "h001.json"
            payload = json.loads(path.read_text(encoding="utf-8"))
            payload["future_author_field"] = {"nested_damage": 314}
            write_json(path, payload)
            index_path = artifact_root / "tower_database" / "index.json"
            index = json.loads(index_path.read_text(encoding="utf-8"))
            index["hero_towers"][0]["sha256"] = sha256(path)
            write_json(index_path, index)

            module.build_common_fact_layer(artifact_root, output_dir=root / "second")
            document = module.read_gzip_json(root / "second" / "common_fact_layer.json.gz")
            artifact_id = next(
                item["id"]
                for item in document["sourceArtifacts"]
                if item["path"] == "tower_database/hero_towers/h001.json"
            )

            self.assertTrue(
                any(
                    item["subjectId"] == artifact_id
                    and item["fieldPath"]
                    == "artifact.raw/future_author_field/nested_damage"
                    and item.get("value") == 314
                    for item in document["facts"]
                )
            )

    def test_output_and_hashes_are_deterministic(self):
        module = load_module()
        with TemporaryDirectory() as left_dir, TemporaryDirectory() as right_dir:
            left_root = write_fixture(Path(left_dir))
            right_root = write_fixture(Path(right_dir))
            left = module.build_common_fact_layer(left_root)
            right = module.build_common_fact_layer(right_root)
            self.assertEqual(left["graphSha256"], right["graphSha256"])
            self.assertEqual(left["archiveSha256"], right["archiveSha256"])

    def test_comparable_hash_ignores_provenance_noise_but_detects_values(self):
        module = load_module()
        first = {
            "mapSha256": "a" * 64,
            "sourceLine": 10,
            "sourceFile": "old-parser-output.json",
            "audit": {"temporaryCount": 1},
            "damage": "100",
        }
        second = {
            "mapSha256": "b" * 64,
            "sourceLine": 999,
            "sourceFile": "new-parser-output.json",
            "audit": {"temporaryCount": 999},
            "damage": "100",
        }
        changed = {**second, "damage": "200"}
        self.assertEqual(module.comparable_sha256(first), module.comparable_sha256(second))
        self.assertNotEqual(module.comparable_sha256(first), module.comparable_sha256(changed))
        ordered = {
            "candidates": [
                {"unitId": "m001", "damage": "100"},
                {"unitId": "m002", "damage": "200"},
            ]
        }
        reordered = {"candidates": list(reversed(ordered["candidates"]))}
        self.assertEqual(
            module.comparable_sha256(ordered),
            module.comparable_sha256(reordered),
        )

    def test_operation_provenance_renames_do_not_duplicate_semantic_changes(self):
        module = load_module()
        first = {
            "id": "runtime:OldFunction:combat:1", "executionScope": "conditional_operation_not_total_damage",
            "conditions": ["OldCounter==1"], "operations": [{"kind": "damage", "expression": "OldDamage*2"}],
            "semantic": {"conditions": ["v1==1"], "operations": [{"kind": "damage", "expression": "v2*2"}]},
        }
        renamed = copy.deepcopy(first)
        renamed.update(id="runtime:NewFunction:combat:1", conditions=["NewCounter==1"], operations=[{"kind": "damage", "expression": "NewDamage*2"}])
        self.assertEqual(module.comparable_sha256(first), module.comparable_sha256(renamed))
        changed = copy.deepcopy(renamed)
        changed["operations"][0]["expression"] = "NewDamage*3"
        changed["semantic"]["operations"][0]["expression"] = "v2*3"
        self.assertNotEqual(module.comparable_sha256(first), module.comparable_sha256(changed))
        changed = copy.deepcopy(first)
        changed["operations"][0]["future_damage_multiplier"] = 5
        self.assertNotEqual(module.comparable_sha256(first), module.comparable_sha256(changed))

    def test_unprojected_operation_fields_and_other_conditions_remain_comparable(self):
        module = load_module()
        first = {"conditions": ["damage>1"], "operations": [{"damage": 10}]}
        changed = copy.deepcopy(first)
        changed["conditions"] = ["damage>2"]
        self.assertNotEqual(module.comparable_sha256(first), module.comparable_sha256(changed))

    def test_mechanism_changes_retain_their_producing_artifact_source(self):
        module = load_module()
        graph = module.GraphBuilder("a" * 64)
        source = graph.add_source(source_type="derived_artifact", source_file="tower_database/hero_towers/h001.json")
        payload = tower_module("a" * 64, "hero", "h001")
        record = {
            "role": "combat", "event": "EVENT_PLAYER_UNIT_ATTACKED", "abilityId": "A001", "bindingRole": "primary",
            "source_file": "raw/war3map.j", "source_line": 12,
            "semantic": {"conditions": [], "operations": [{"kind": "damage", "expression": "10"}]},
        }
        payload["skills"][0]["mechanism_contract"] = {"roles": ["combat"], "mechanisms": [record]}
        payload["tower"]["runtime_mechanisms"] = [record]
        module.add_tower_module(graph, payload, "hero", source)
        facts = graph.document()["facts"]
        for field in ("skill.mechanismRoles", "skill.mechanisms.combat", "tower.mechanisms.combat"):
            self.assertIn(source, next(value for value in facts if value["fieldPath"] == field)["sourceIds"])
        runtime = next(value for value in facts if value["fieldPath"] == "tower.mechanismSource")
        self.assertFalse(runtime["comparable"])
        self.assertEqual(runtime["value"][0]["source_line"], 12)

    def test_changed_hidden_tower_field_changes_artifact_hash_and_fact(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            artifact_root = write_fixture(root)
            first = module.build_common_fact_layer(artifact_root, output_dir=root / "first")
            path = artifact_root / "tower_database" / "classified_towers" / "c001.json"
            payload = json.loads(path.read_text(encoding="utf-8"))
            payload["skills"][0]["comparison_fields"]["value.DataA1"] = "777"
            write_json(path, payload)
            index_path = artifact_root / "tower_database" / "index.json"
            index = json.loads(index_path.read_text(encoding="utf-8"))
            index["classified_towers"][0]["sha256"] = sha256(path)
            write_json(index_path, index)
            second = module.build_common_fact_layer(artifact_root, output_dir=root / "second")
            document = module.read_gzip_json(root / "second" / "common_fact_layer.json.gz")

            self.assertNotEqual(first["graphSha256"], second["graphSha256"])
            self.assertTrue(
                any(
                    item["subjectId"] == "skill:c001:A001"
                    and item["fieldPath"] == "skill.comparison.value.DataA1"
                    and item.get("value") == "777"
                    for item in document["facts"]
                )
            )

    def test_validation_rejects_dangling_relations(self):
        module = load_module()
        with TemporaryDirectory() as temp_dir:
            artifact_root = write_fixture(Path(temp_dir))
            module.build_common_fact_layer(artifact_root)
            document = module.read_gzip_json(
                artifact_root / "common_facts" / "common_fact_layer.json.gz"
            )
            broken = copy.deepcopy(document)
            broken["relations"][0]["toEntityId"] = "unit:missing"
            with self.assertRaisesRegex(ValueError, "dangling entity"):
                module.validate_document(broken, "a" * 64)


if __name__ == "__main__":
    unittest.main()
