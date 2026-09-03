import copy
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "audit_common_fact_uncertainties", ROOT / "tools/audit_common_fact_uncertainties.py"
)
audit = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(audit)


def entity(key, kind="ability"):
    return {"id": key, "name": key, "kind": kind, "sourceIds": []}


def relation(key, kind, start, end):
    return {"id": key, "type": kind, "fromEntityId": start, "toEntityId": end, "sourceIds": []}


def lineage_group(key, version, current, text="same", auxiliary="ability:AUX1"):
    return {
        "id": key, "metadata": {"kind": "skill", "ownerId": "unit:h001", "name": "Skill"},
        "history": {version: {
            "facts": [{"fieldPath": "skill.comparison.description", "value": text}],
            "objects": [
                {"type": "skill_binds_ability", "toEntityId": "ability:" + key.rsplit(":", 1)[-1]},
                {"type": "skill_binds_ability", "toEntityId": auxiliary},
            ],
        }},
        "latestPresent": current, "records": [{"signature": key}],
        "historicalRecords": 1, "mechanisms": ["damage"],
    }


class UncertaintyGroupingTests(unittest.TestCase):
    def test_ability_attachment_and_levels_use_owning_skill(self):
        graph = {
            "entities": [entity("unit:h001", "unit"), entity("skill:h001:A001", "skill"), entity("ability:A001"), entity("level:1", "skill_level")],
            "relations": [
                relation("r1", "tower_has_skill", "unit:h001", "skill:h001:A001"),
                relation("r2", "skill_binds_ability", "skill:h001:A001", "ability:A001"),
                relation("r3", "skill_has_level", "skill:h001:A001", "level:1"),
            ],
        }
        aliases, _ = audit.group_index(graph)
        for key in ("r1", "r2", "r3", "level:1", "ability:A001"):
            self.assertEqual(aliases[key], "skill:h001:A001")

    def test_shared_ability_does_not_merge_two_owners(self):
        graph = {
            "entities": [entity("skill:a:A001", "skill"), entity("skill:b:A001", "skill"), entity("ability:A001")],
            "relations": [relation("r1", "skill_binds_ability", "skill:a:A001", "ability:A001"), relation("r2", "skill_binds_ability", "skill:b:A001", "ability:A001")],
        }
        aliases, _ = audit.group_index(graph)
        self.assertEqual(aliases["ability:A001"], "ability:A001")
        self.assertNotEqual(aliases["r1"], aliases["r2"])

    def test_monster_entity_and_unique_attachment_merge(self):
        graph = {"entities": [entity("unit:n001", "unit"), entity("ability:A001")], "relations": [relation("r1", "unit_retains_ability", "unit:n001", "ability:A001")]}
        aliases, _ = audit.group_index(graph)
        self.assertEqual(aliases["ability:A001"], "r1")

    def test_field_aliases_group_without_discarding_values(self):
        fields = ("skill.actual.damage", "ability.actual.damage", "skill.comparison.ability:A001:damage", "level.damage")
        self.assertEqual({audit.mechanism(field) for field in fields}, {"damage"})
        self.assertEqual(audit.mechanism("association.activationCondition"), "association")
        self.assertEqual(audit.mechanism("relation", "structure"), "binding")

    def test_lineage_requires_owner_text_binding_and_no_coexistence(self):
        old = lineage_group("skill:h001:A001", "old", False)
        new = lineage_group("skill:h001:A002", "new", True)
        groups = {item["id"]: copy.deepcopy(item) for item in (old, new)}
        self.assertEqual(len(audit.merge_skill_lineages(groups)), 1)
        self.assertEqual(sum(item["historicalRecords"] for item in groups.values()), 2)
        for modification in ("text", "binding", "owner", "coexistence"):
            with self.subTest(modification=modification):
                changed = copy.deepcopy(new)
                if modification == "text":
                    changed["history"]["new"]["facts"][0]["value"] = "different"
                elif modification == "binding":
                    changed["history"]["new"]["objects"][1]["toEntityId"] = "ability:OTHER"
                elif modification == "owner":
                    changed["metadata"]["ownerId"] = "unit:h002"
                else:
                    changed["history"]["old"] = changed["history"]["new"]
                groups = {item["id"]: copy.deepcopy(item) for item in (old, changed)}
                self.assertEqual(audit.merge_skill_lineages(groups), [])

    def test_graph_hash_and_source_artifact_validation(self):
        with TemporaryDirectory() as directory:
            root = Path(directory) / "common_facts"
            root.mkdir()
            source = root.parent / "module.json"
            source.write_bytes(b"{}")
            graph = {"mapSha256": "a" * 64, "facts": [], "entities": [], "relations": [], "sourceArtifacts": [{"path": "module.json", "sha256": hashlib.sha256(b"{}").hexdigest()}]}
            raw = json.dumps(graph).encode()
            archive = gzip.compress(raw)
            manifest = {"graphFile": "common_fact_layer.json.gz", "archiveSha256": hashlib.sha256(archive).hexdigest(), "graphSha256": hashlib.sha256(raw).hexdigest(), "mapSha256": graph["mapSha256"], "counts": {key: len(graph[key]) for key in ("facts", "entities", "relations", "sourceArtifacts")}}
            (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            (root / manifest["graphFile"]).write_bytes(archive)
            self.assertEqual(audit.read_graph(root)[0], graph)
            source.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "Source artifact hash mismatch"):
                audit.read_graph(root)
            source.write_bytes(b"{}")
            (root / manifest["graphFile"]).write_bytes(b"corrupt")
            with self.assertRaisesRegex(ValueError, "Archive hash mismatch"):
                audit.read_graph(root)

    def test_duplicate_input_records_fail_before_reading_graphs(self):
        report = {"uncertainties": [{"signature": "same"}, {"signature": "same"}], "summary": {"uncertainChanges": 2}}
        with self.assertRaisesRegex(ValueError, "Duplicate input"):
            audit.build_audit(ROOT, report)

    def test_input_count_mismatch_fails_before_reading_graphs(self):
        report = {"uncertainties": [], "summary": {"uncertainChanges": 1}}
        with self.assertRaisesRegex(ValueError, "count mismatch"):
            audit.build_audit(ROOT, report)


if __name__ == "__main__":
    unittest.main()
