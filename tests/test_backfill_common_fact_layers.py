from __future__ import annotations

import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


BACKFILL = load_module(
    "backfill_common_fact_layers",
    ROOT / "tools" / "backfill_common_fact_layers.py",
)
FIXTURES = load_module(
    "common_fact_test_fixtures",
    ROOT / "tests" / "test_build_common_fact_layer.py",
)


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


class BackfillCommonFactLayersTests(unittest.TestCase):
    def managed_workspace(self, root: Path) -> Path:
        workspace = root / "managed-workspace"
        workspace.mkdir(exist_ok=True)
        return workspace

    def make_map(
        self,
        maps_root: Path,
        map_id: str = "11111111-1111-4111-8111-111111111111",
    ) -> Path:
        map_root = maps_root / map_id
        artifact_root = FIXTURES.write_fixture(map_root)
        manifest = {
            "schemaVersion": 1,
            "profileSchemaVersion": 4,
            "parserVersion": "39",
            "mapId": map_id,
            "mapSha256": "a" * 64,
            "status": "ready",
            "counts": {},
            "completeness": {
                "towerInventory": True,
                "skillText": True,
                "skillValues": True,
                "monsterData": True,
            },
        }
        write_json(artifact_root / "manifest.json", manifest)
        write_json(
            artifact_root / "audit" / "integrity.json",
            {"completeness": {"towerInventory": True}},
        )
        write_json(
            artifact_root / "audit" / "pipeline_report.json",
            {"completeness": {}, "pipeline": {}},
        )
        return artifact_root

    def test_preview_is_read_only_and_execute_backfills_all_metadata(self):
        with TemporaryDirectory() as temp_dir:
            maps_root = Path(temp_dir) / "maps"
            artifact_root = self.make_map(maps_root)

            preview = BACKFILL.run(maps_root, set(), False)
            self.assertEqual(preview["summary"]["pendingRebuild"], 1)
            self.assertFalse((artifact_root / "common_facts").exists())
            with self.assertRaisesRegex(ValueError, "受管理 workspace"):
                BACKFILL.run(maps_root, set(), True)

            result = BACKFILL.run(maps_root, set(), True, self.managed_workspace(Path(temp_dir)))
            self.assertEqual(result["summary"]["rebuilt"], 1)
            layer = BACKFILL.validate_common_layer(artifact_root, "a" * 64)
            manifest = BACKFILL.read_json(artifact_root / "manifest.json")
            integrity = BACKFILL.read_json(artifact_root / "audit" / "integrity.json")
            pipeline = BACKFILL.read_json(artifact_root / "audit" / "pipeline_report.json")
            self.assertTrue(manifest["completeness"]["factCoverage"])
            self.assertEqual(manifest["commonFactBuilderVersion"], "9")
            self.assertEqual(manifest["counts"]["commonFacts"], layer["facts"])
            self.assertTrue(integrity["completeness"]["factCoverage"])
            self.assertTrue(pipeline["completeness"]["factCoverage"])
            self.assertEqual(pipeline["pipeline"]["commonFactLayer"]["builderVersion"], "9")

            current = BACKFILL.run(maps_root, set(), False)
            self.assertEqual(current["maps"][0]["action"], "none")

    def test_tampered_archive_is_scheduled_for_rebuild(self):
        with TemporaryDirectory() as temp_dir:
            maps_root = Path(temp_dir) / "maps"
            artifact_root = self.make_map(maps_root)
            BACKFILL.run(maps_root, set(), True, self.managed_workspace(Path(temp_dir)))
            graph = artifact_root / "common_facts" / "common_fact_layer.json.gz"
            graph.write_bytes(graph.read_bytes() + b"tampered")

            preview = BACKFILL.run(maps_root, set(), False)

            self.assertEqual(preview["maps"][0]["action"], "rebuild")
            self.assertIn("哈希", preview["maps"][0]["reason"])

    def test_map_filter_does_not_touch_unselected_maps(self):
        with TemporaryDirectory() as temp_dir:
            maps_root = Path(temp_dir) / "maps"
            selected_id = "11111111-1111-4111-8111-111111111111"
            skipped_id = "22222222-2222-4222-8222-222222222222"
            selected = self.make_map(maps_root, selected_id)
            skipped = self.make_map(maps_root, skipped_id)

            result = BACKFILL.run(maps_root, {selected_id}, True, self.managed_workspace(Path(temp_dir)))

            self.assertEqual(result["summary"]["mapCount"], 1)
            self.assertTrue((selected / "common_facts").is_dir())
            self.assertFalse((skipped / "common_facts").exists())

    def test_partial_metadata_failure_restores_original_files_and_graph(self):
        with TemporaryDirectory() as temp_dir:
            maps_root = Path(temp_dir) / "maps"
            artifact_root = self.make_map(maps_root)
            work = self.managed_workspace(Path(temp_dir))
            BACKFILL.run(maps_root, set(), True, work)
            tracked = [
                artifact_root / "manifest.json",
                artifact_root / "audit" / "integrity.json",
                artifact_root / "audit" / "pipeline_report.json",
                artifact_root / "common_facts" / "manifest.json",
                artifact_root / "common_facts" / "common_fact_layer.json.gz",
            ]
            originals = {path: path.read_bytes() for path in tracked}
            writer = BACKFILL.write_json_atomic

            def fail_pipeline(path, value):
                if path.name == "pipeline_report.json":
                    raise OSError("simulated write failure")
                writer(path, value)

            with patch.object(BACKFILL, "write_json_atomic", side_effect=fail_pipeline):
                with self.assertRaisesRegex(OSError, "simulated write failure"):
                    BACKFILL.rebuild_map(
                        artifact_root.parent.name,
                        artifact_root,
                        BACKFILL.read_json(artifact_root / "manifest.json"),
                        work,
                    )
            for path, content in originals.items():
                self.assertEqual(path.read_bytes(), content)
            self.assertFalse(list(artifact_root.glob(".common-facts-*")))

    def test_rejects_unsafe_graph_path_and_wrong_manifest_counts(self):
        with TemporaryDirectory() as temp_dir:
            maps_root = Path(temp_dir) / "maps"
            artifact_root = self.make_map(maps_root)
            BACKFILL.run(maps_root, set(), True, self.managed_workspace(Path(temp_dir)))
            manifest_path = artifact_root / "common_facts" / "manifest.json"
            manifest = BACKFILL.read_json(manifest_path)
            manifest["graphFile"] = "../outside.json.gz"
            write_json(manifest_path, manifest)
            with self.assertRaisesRegex(ValueError, "文件名无效"):
                BACKFILL.validate_common_layer(artifact_root, "a" * 64)
            manifest["graphFile"] = "common_fact_layer.json.gz"
            manifest["counts"]["facts"] += 1
            write_json(manifest_path, manifest)
            with self.assertRaisesRegex(ValueError, "计数不一致"):
                BACKFILL.validate_common_layer(artifact_root, "a" * 64)

    def test_publication_does_not_move_a_private_temporary_tree(self):
        with TemporaryDirectory() as temp_dir:
            maps_root = Path(temp_dir) / "maps"
            artifact_root = self.make_map(maps_root)
            real_replace = BACKFILL.os.replace

            def check_publication_source(source, target):
                if Path(target) == artifact_root / "common_facts":
                    self.assertEqual(Path(source).parent, artifact_root)
                    self.assertTrue(Path(source).name.startswith(".common-facts-publish-"))
                return real_replace(source, target)

            with patch.object(BACKFILL.os, "replace", side_effect=check_publication_source):
                result = BACKFILL.run(maps_root, set(), True, self.managed_workspace(Path(temp_dir)))
            self.assertEqual(result["summary"]["rebuilt"], 1)
            self.assertFalse(list(artifact_root.glob(".common-facts-*")))


if __name__ == "__main__":
    unittest.main()
