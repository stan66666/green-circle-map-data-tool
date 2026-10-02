import hashlib
import importlib.util
import json
import shutil
import sys
import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "parse_registered_map.py"


def load_parser():
    spec = importlib.util.spec_from_file_location("parse_registered_map", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def write_fake_artifact(
    artifact_root: Path,
    map_hash: str,
    *,
    hero_ids: tuple[str, ...] = ("h001",),
    growth_ids: tuple[str, ...] = ("h02S",),
) -> dict[str, object]:
    for folder in (
        "raw",
        "evidence",
        "player_profiles",
        "tower_database",
        "monsters",
        "pets",
        "announcements",
        "audit",
    ):
        (artifact_root / folder).mkdir(parents=True, exist_ok=True)
    (artifact_root / "raw" / "war3map.j").write_text("// fixture", encoding="utf-8")
    profile = {
        "schema_version": 4,
        "map_sha256": map_hash,
        "hero_towers": [
            {"tower_id": tower_id, "tower_name": f"英雄{index}", "skills": []}
            for index, tower_id in enumerate(hero_ids, start=1)
        ],
        "growth_towers": [
            {"tower_id": tower_id, "tower_name": f"成长{index}", "skills": []}
            for index, tower_id in enumerate(growth_ids, start=1)
        ],
    }
    (artifact_root / "player_profiles" / "player_profiles.json").write_text(
        json.dumps(profile, ensure_ascii=False),
        encoding="utf-8",
    )
    comparison_evidence = {
        "schema_version": 1,
        "map_sha256": map_hash,
        "hero_towers": [
            {"tower_key": tower_id, "tower_name": f"英雄{index}", "fields": {}, "skills": []}
            for index, tower_id in enumerate(hero_ids, start=1)
        ],
        "growth_towers": [
            {"tower_key": tower_id, "tower_name": f"成长{index}", "fields": {}, "skills": []}
            for index, tower_id in enumerate(growth_ids, start=1)
        ],
    }
    (artifact_root / "player_profiles" / "comparison_evidence.json").write_text(
        json.dumps(comparison_evidence, ensure_ascii=False),
        encoding="utf-8",
    )
    hero_modules = []
    growth_modules = []
    for category, rows, target in (
        ("hero", comparison_evidence["hero_towers"], hero_modules),
        ("growth", comparison_evidence["growth_towers"], growth_modules),
    ):
        folder = artifact_root / "tower_database" / f"{category}_towers"
        folder.mkdir(parents=True, exist_ok=True)
        for row in rows:
            module_path = folder / f"{row['tower_key']}.json"
            payload = {
                "schema_version": 2,
                "map_sha256": map_hash,
                "category": category,
                "tower": {
                    "tower_id": row["tower_key"],
                    "tower_name": row["tower_name"],
                },
                "skills": [],
            }
            serialized = json.dumps(payload, ensure_ascii=False, sort_keys=True)
            module_path.write_text(serialized, encoding="utf-8")
            target.append(
                {
                    "tower_id": row["tower_key"],
                    "tower_name": row["tower_name"],
                    "path": module_path.relative_to(artifact_root / "tower_database").as_posix(),
                    "sha256": hashlib.sha256(serialized.encode("utf-8")).hexdigest(),
                }
            )
    (artifact_root / "tower_database" / "index.json").write_text(
        json.dumps(
            {
                "schema_version": 2,
                "map_sha256": map_hash,
                "hero_towers": hero_modules,
                "growth_towers": growth_modules,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    (artifact_root / "monsters" / "monster_repository.json").write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "mapSha256": map_hash,
                "generatedFrom": "fresh_map_unpack",
                "waves": [],
                "beastmasterPets": [],
                "fumoPets": [],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    (artifact_root / "pets" / "pet_repository.json").write_text(
        json.dumps(
            {
                "schemaVersion": 2,
                "mapSha256": map_hash,
                "generatedFrom": "fresh_map_unpack",
                "commonRules": {},
                "pets": [],
                "audit": {"petCount": 0},
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    (artifact_root / "announcements" / "update_announcement.json").write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "mapSha256": map_hash,
                "sourceFile": "war3map.w3i",
                "sourceField": "loadingScreenText",
                "sourceFileSha256": "f" * 64,
                "w3iFormatVersion": 25,
                "noticeFound": False,
                "title": None,
                "rawText": "",
                "entries": [],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    return {
        "hero_tower_count": len(hero_ids),
        "growth_tower_count": len(growth_ids),
        "skill_count": 0,
        "monster_count": 1,
        "wave_count": 1,
        "announcement_entry_count": 0,
        "completeness": {
            "towerInventory": True,
            "skillText": True,
            "skillValues": True,
            "monsterData": True,
        },
    }


class ParseRegisteredMapTests(unittest.TestCase):
    def setUp(self):
        self.parser = load_parser()

    def make_map(self, root: Path, payload: bytes = b"fixture-map") -> tuple[Path, str]:
        map_path = root / "sample.w3x"
        map_path.write_bytes(payload)
        return map_path, hashlib.sha256(payload).hexdigest()

    def test_rejects_hash_mismatch_before_pipeline_runs(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, _actual_hash = self.make_map(root)
            calls = 0

            def pipeline(_map_path: Path, _artifact_root: Path, _map_hash: str):
                nonlocal calls
                calls += 1
                return {}

            with self.assertRaisesRegex(ValueError, "SHA-256"):
                self.parser.parse_registered_map(
                    map_path,
                    root / "map-data",
                    "0" * 64,
                    "map-1",
                    pipeline=pipeline,
                )

            self.assertEqual(calls, 0)
            self.assertFalse((root / "map-data" / "artifacts" / "player_profiles").exists())
            self.assertTrue((root / "map-data" / "artifacts" / "coverage").exists())

    def test_publishes_once_and_reuses_matching_cache(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)
            calls = 0

            def pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                nonlocal calls
                calls += 1
                return write_fake_artifact(artifact_root, supplied_hash)

            first = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                parser_version="parser-1",
                profile_schema_version=2,
                pipeline=pipeline,
                now=lambda: "2026-07-15T01:00:00+08:00",
            )
            second = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                parser_version="parser-1",
                profile_schema_version=2,
                pipeline=pipeline,
                now=lambda: "2026-07-15T02:00:00+08:00",
            )

            manifest = json.loads(
                (root / "map-data" / "artifacts" / "manifest.json").read_text(
                    encoding="utf-8"
                )
            )
            self.assertFalse(first["cache_hit"])
            self.assertTrue(second["cache_hit"])
            self.assertEqual(calls, 1)
            self.assertEqual(manifest["mapId"], "map-1")
            self.assertEqual(manifest["mapSha256"], map_hash)
            self.assertEqual(manifest["status"], "ready")
            self.assertEqual(manifest["counts"]["heroTowers"], 1)
            self.assertEqual(manifest["counts"]["growthTowers"], 1)
            self.assertEqual(manifest["counts"]["announcementEntries"], 0)

    def test_manifest_accepts_new_tower_counts_without_baseline_number_limit(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)

            result = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-new-content",
                pipeline=lambda _map, artifact, supplied_hash: write_fake_artifact(
                    artifact,
                    supplied_hash,
                    hero_ids=("h001", "hNEW"),
                    growth_ids=("h02S", "nNEW"),
                ),
            )

            self.assertEqual(result["manifest"]["counts"]["heroTowers"], 2)
            self.assertEqual(result["manifest"]["counts"]["growthTowers"], 2)
            self.assertEqual(result["manifest"]["status"], "ready")

    def test_manifest_records_real_map_version_from_map_metadata(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)

            def pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                report = write_fake_artifact(artifact_root, supplied_hash)
                report["pipeline"] = {
                    "import": {"map_info": {"detected_version": "8.7.4"}}
                }
                return report

            result = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                pipeline=pipeline,
            )

            self.assertEqual(result["manifest"]["mapVersion"], "V8.7.4")

    def test_registered_map_version_takes_priority_over_embedded_metadata(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)

            def pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                report = write_fake_artifact(artifact_root, supplied_hash)
                report["pipeline"] = {
                    "import": {"map_info": {"detected_version": "8.7.9"}}
                }
                return report

            result = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                map_version="8.8.2",
                pipeline=pipeline,
            )

            self.assertEqual(result["manifest"]["mapVersion"], "V8.8.2")

    def test_force_reparse_bypasses_matching_cache(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)
            calls = 0

            def pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                nonlocal calls
                calls += 1
                return write_fake_artifact(artifact_root, supplied_hash)

            self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                pipeline=pipeline,
            )
            second = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                pipeline=pipeline,
                force=True,
            )

            self.assertEqual(calls, 2)
            self.assertFalse(second["cache_hit"])

    def test_parser_version_change_rebuilds_without_leaving_staging_directories(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)
            calls: list[str] = []

            def pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                calls.append(artifact_root.name)
                return write_fake_artifact(artifact_root, supplied_hash)

            for parser_version in ("parser-1", "parser-2"):
                self.parser.parse_registered_map(
                    map_path,
                    root / "map-data",
                    map_hash,
                    "map-1",
                    parser_version=parser_version,
                    pipeline=pipeline,
                )

            manifest = json.loads(
                (root / "map-data" / "artifacts" / "manifest.json").read_text(
                    encoding="utf-8"
                )
            )
            self.assertEqual(len(calls), 2)
            self.assertEqual(manifest["parserVersion"], "parser-2")
            self.assertEqual(list((root / "map-data").glob(".parse-*")), [])
            self.assertEqual(list((root / "map-data").glob(".artifacts-backup-*")), [])

    def test_parser_uses_short_system_temp_for_intermediate_files(self):
        with TemporaryDirectory() as tmp, TemporaryDirectory() as parser_tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)
            intermediate_roots: list[Path] = []

            def pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                intermediate_roots.append(artifact_root)
                return write_fake_artifact(artifact_root, supplied_hash)

            with patch.object(self.parser.tempfile, "gettempdir", return_value=parser_tmp):
                self.parser.parse_registered_map(
                    map_path,
                    root / "map-data-with-a-deliberately-long-name",
                    map_hash,
                    "map-1",
                    pipeline=pipeline,
                )

            self.assertEqual(len(intermediate_roots), 1)
            self.assertTrue(
                intermediate_roots[0].is_relative_to(Path(parser_tmp)),
                intermediate_roots[0],
            )
            self.assertEqual(list(Path(parser_tmp).glob("gcp-*")), [])

    def test_failed_rebuild_keeps_last_published_artifact(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)

            self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                parser_version="parser-1",
                pipeline=lambda _map, artifact, supplied_hash: write_fake_artifact(
                    artifact, supplied_hash
                ),
            )

            def failing_pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                write_fake_artifact(artifact_root, supplied_hash)
                raise RuntimeError("fixture failure")

            with self.assertRaisesRegex(RuntimeError, "fixture failure"):
                self.parser.parse_registered_map(
                    map_path,
                    root / "map-data",
                    map_hash,
                    "map-1",
                    parser_version="parser-2",
                    pipeline=failing_pipeline,
                )

            manifest = json.loads(
                (root / "map-data" / "artifacts" / "manifest.json").read_text(
                    encoding="utf-8"
                )
            )
            self.assertEqual(manifest["parserVersion"], "parser-1")
            self.assertEqual(list((root / "map-data").glob(".parse-*")), [])

    def test_initial_publish_does_not_move_the_private_temporary_directory(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            staged = root / "private-temp" / "artifacts"
            staged.mkdir(parents=True)
            (staged / "manifest.json").write_text("{}", encoding="utf-8")
            output = root / "repository"
            output.mkdir()
            real_replace = self.parser.os.replace

            def reject_private_tree_move(source, target):
                self.assertNotEqual(Path(source), staged)
                return real_replace(source, target)

            with patch.object(self.parser.os, "replace", side_effect=reject_private_tree_move):
                self.parser._publish_artifact(staged, output / "artifacts")
            self.assertEqual((output / "artifacts" / "manifest.json").read_text(), "{}")
            self.assertTrue(staged.is_dir())
            self.assertFalse(list(output.glob(".artifacts-publish-*")))

    def test_rebuild_preserves_existing_artifact_directory_instead_of_renaming_it(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)
            output = root / "map-data"

            self.parser.parse_registered_map(
                map_path,
                output,
                map_hash,
                "map-1",
                parser_version="parser-1",
                pipeline=lambda _map, artifact, supplied_hash: write_fake_artifact(
                    artifact, supplied_hash
                ),
            )
            final_artifact = output / "artifacts"
            (final_artifact / "stale.txt").write_text("old", encoding="utf-8")
            real_replace = self.parser.os.replace
            def reject_directory_rename(source, target):
                if Path(source) == final_artifact:
                    raise AssertionError("published artifact root must keep its permissions")
                return real_replace(source, target)

            with patch.object(self.parser.os, "replace", side_effect=reject_directory_rename):
                result = self.parser.parse_registered_map(
                    map_path,
                    output,
                    map_hash,
                    "map-1",
                    parser_version="parser-2",
                    pipeline=lambda _map, artifact, supplied_hash: write_fake_artifact(
                        artifact, supplied_hash
                    ),
                    force=True,
                )

            manifest = json.loads(
                (final_artifact / "manifest.json").read_text(encoding="utf-8")
            )
            self.assertFalse(result["cache_hit"])
            self.assertEqual(manifest["parserVersion"], "parser-2")
            self.assertFalse((final_artifact / "stale.txt").exists())
            self.assertEqual(list(output.glob(".artifacts-backup-*")), [])

    def test_publish_copies_when_temp_and_repository_cannot_be_renamed_across_volumes(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)
            output = root / "map-data"

            self.parser.parse_registered_map(
                map_path,
                output,
                map_hash,
                "map-1",
                parser_version="parser-1",
                pipeline=lambda _map, artifact, supplied_hash: write_fake_artifact(
                    artifact, supplied_hash
                ),
            )
            final_artifact = output / "artifacts"
            real_replace = self.parser.os.replace

            def replace_with_cross_volume_error(source, target):
                if Path(target) == final_artifact and Path(source) != final_artifact:
                    raise OSError(17, "different volume")
                return real_replace(source, target)

            with patch.object(self.parser.os, "replace", side_effect=replace_with_cross_volume_error):
                result = self.parser.parse_registered_map(
                    map_path,
                    output,
                    map_hash,
                    "map-1",
                    parser_version="parser-2",
                    pipeline=lambda _map, artifact, supplied_hash: write_fake_artifact(
                        artifact, supplied_hash
                    ),
                    force=True,
                )

            manifest = json.loads(
                (final_artifact / "manifest.json").read_text(encoding="utf-8")
            )
            self.assertFalse(result["cache_hit"])
            self.assertEqual(manifest["parserVersion"], "parser-2")
            self.assertEqual(list(output.glob(".artifacts-backup-*")), [])

    def test_runtime_artifact_copy_keeps_raw_without_generated_evidence(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            version_dir = root / "version"
            artifact_root = root / "artifacts"
            (version_dir / "raw").mkdir(parents=True)
            (version_dir / "tower_database").mkdir()
            (version_dir / "raw" / "war3map.j").write_text(
                "// source evidence", encoding="utf-8"
            )
            (version_dir / "tower_database" / "generated.json").write_text(
                "{}", encoding="utf-8"
            )

            self.parser._copy_runtime_artifacts(version_dir, artifact_root)

            self.assertEqual(
                (artifact_root / "raw" / "war3map.j").read_text(encoding="utf-8"),
                "// source evidence",
            )
            self.assertFalse((artifact_root / "evidence").exists())

    def test_artifact_audit_accepts_compact_runtime_repository(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            artifact_root = root / "artifacts"
            map_hash = "a" * 64
            report = write_fake_artifact(artifact_root, map_hash)
            shutil.rmtree(artifact_root / "evidence")

            audit = self.parser.audit_artifact(artifact_root, map_hash, report)

            self.assertEqual(audit["heroTowerCount"], 1)
            self.assertEqual(audit["growthTowerCount"], 1)
            self.assertTrue((artifact_root / "audit" / "integrity.json").is_file())

    def test_artifact_audit_validates_common_fact_layer_when_pipeline_declares_it(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            artifact_root = root / "artifacts"
            map_hash = "a" * 64
            report = write_fake_artifact(artifact_root, map_hash)
            common_tool = self.parser._load_tool("build_common_fact_layer")
            common_report = common_tool.build_common_fact_layer(
                artifact_root,
                map_hash,
                artifact_root / "common_facts",
            )
            report["pipeline"] = {"commonFactLayer": common_report}
            report["completeness"]["factCoverage"] = True

            audit = self.parser.audit_artifact(artifact_root, map_hash, report)

            self.assertTrue(audit["completeness"]["factCoverage"])

    def test_artifact_audit_rejects_tampered_common_fact_archive(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            artifact_root = root / "artifacts"
            map_hash = "a" * 64
            report = write_fake_artifact(artifact_root, map_hash)
            common_tool = self.parser._load_tool("build_common_fact_layer")
            common_report = common_tool.build_common_fact_layer(
                artifact_root,
                map_hash,
                artifact_root / "common_facts",
            )
            report["pipeline"] = {"commonFactLayer": common_report}
            graph_path = artifact_root / "common_facts" / "common_fact_layer.json.gz"
            graph_path.write_bytes(graph_path.read_bytes() + b"tampered")

            with self.assertRaisesRegex(ValueError, "公共事实层压缩图内容校验失败"):
                self.parser.audit_artifact(artifact_root, map_hash, report)

    def test_production_cache_requires_current_common_fact_builder(self):
        manifest = {
            "status": "ready",
            "mapId": "map-1",
            "mapSha256": "a" * 64,
            "parserVersion": "39",
            "profileSchemaVersion": 4,
            "commonFactBuilderVersion": "1",
        }
        self.assertFalse(
            self.parser._cache_matches(
                manifest,
                "map-1",
                "a" * 64,
                "39",
                4,
                "2",
            )
        )
        manifest["commonFactBuilderVersion"] = "2"
        self.assertTrue(
            self.parser._cache_matches(
                manifest,
                "map-1",
                "a" * 64,
                "39",
                4,
                "2",
            )
        )

    def test_artifact_audit_rejects_announcement_for_another_map(self):
        with TemporaryDirectory() as tmp:
            artifact_root = Path(tmp) / "artifacts"
            map_hash = "a" * 64
            report = write_fake_artifact(artifact_root, map_hash)
            announcement_path = (
                artifact_root / "announcements" / "update_announcement.json"
            )
            announcement = json.loads(announcement_path.read_text(encoding="utf-8"))
            announcement["mapSha256"] = "b" * 64
            announcement_path.write_text(
                json.dumps(announcement, ensure_ascii=False), encoding="utf-8"
            )

            with self.assertRaisesRegex(ValueError, "更新公告.*SHA-256"):
                self.parser.audit_artifact(artifact_root, map_hash, report)

    def test_artifact_audit_rejects_pet_repository_for_another_map(self):
        with TemporaryDirectory() as tmp:
            artifact_root = Path(tmp) / "artifacts"
            map_hash = "a" * 64
            report = write_fake_artifact(artifact_root, map_hash)
            pet_path = artifact_root / "pets" / "pet_repository.json"
            pet_data = json.loads(pet_path.read_text(encoding="utf-8"))
            pet_data["mapSha256"] = "b" * 64
            pet_path.write_text(json.dumps(pet_data), encoding="utf-8")

            with self.assertRaisesRegex(ValueError, "宠物.*SHA-256"):
                self.parser.audit_artifact(artifact_root, map_hash, report)

    def test_artifact_audit_rejects_obsolete_pet_repository_schema(self):
        with TemporaryDirectory() as tmp:
            artifact_root = Path(tmp) / "artifacts"
            map_hash = "a" * 64
            report = write_fake_artifact(artifact_root, map_hash)
            pet_path = artifact_root / "pets" / "pet_repository.json"
            pet_data = json.loads(pet_path.read_text(encoding="utf-8"))
            pet_data["schemaVersion"] = 1
            pet_path.write_text(json.dumps(pet_data), encoding="utf-8")

            with self.assertRaisesRegex(ValueError, "宠物数据仓库结构无效"):
                self.parser.audit_artifact(artifact_root, map_hash, report)

    def test_old_map_without_later_capture_rules_keeps_core_monster_data_ready(self):
        completeness = self.parser.runtime_completeness(
            {"hero_tower_count": 31, "growth_tower_count": 17},
            {
                "allWaveNumbersPresent": True,
                "captureRulesLocated": False,
                "uniqueMonsterCount": 199,
                "unknownNameMonsterIds": [],
                "missingBalanceMonsterIds": [],
                "generatedFromFreshUnpack": True,
            },
            set(self.parser.REQUIRED_RAW_FILES) | {"Units__CampaignUnitStrings.txt"},
        )

        self.assertTrue(completeness["monsterData"])

    def test_genuinely_incomplete_monster_core_still_requires_review(self):
        completeness = self.parser.runtime_completeness(
            {"hero_tower_count": 31, "growth_tower_count": 17},
            {
                "allWaveNumbersPresent": False,
                "captureRulesLocated": True,
                "uniqueMonsterCount": 199,
                "unknownNameMonsterIds": [],
                "missingBalanceMonsterIds": [],
                "generatedFromFreshUnpack": True,
            },
            set(self.parser.REQUIRED_RAW_FILES) | {"Units__CampaignUnitStrings.txt"},
        )

        self.assertFalse(completeness["monsterData"])

    def test_rejects_sword_master_in_hero_output(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)

            def invalid_pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                return write_fake_artifact(
                    artifact_root,
                    supplied_hash,
                    hero_ids=("h02S",),
                    growth_ids=("h02S",),
                )

            with self.assertRaisesRegex(ValueError, "剑圣"):
                self.parser.parse_registered_map(
                    map_path,
                    root / "map-data",
                    map_hash,
                    "map-1",
                    pipeline=invalid_pipeline,
                )

            self.assertFalse((root / "map-data" / "artifacts" / "player_profiles").exists())
            self.assertTrue((root / "map-data" / "artifacts" / "coverage").exists())

    def test_zero_growth_towers_cannot_be_marked_as_complete(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)

            result = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                pipeline=lambda _map, artifact, supplied_hash: write_fake_artifact(
                    artifact,
                    supplied_hash,
                    hero_ids=("h001",),
                    growth_ids=(),
                ),
            )

            self.assertEqual(result["manifest"]["status"], "needs_review")
            self.assertFalse(result["manifest"]["completeness"]["towerInventory"])

    def test_unknown_content_review_keeps_new_towers_monsters_and_abilities(self):
        review = self.parser.collect_unknown_content_review(
            {
                "hero_towers": [
                    {"tower_id": "h001", "tower_name": "已有英雄", "skills": []}
                ],
                "growth_towers": [],
                "classified_towers": [],
            },
            {
                "ui": {
                    "h001": {"name": "HERO_OLD"},
                    "h002": {"name": "HERO_OLD_MAX"},
                    "hNEW": {"name": "NEW_TOWER"},
                    "hN01": {"name": "NEW_HERO"},
                },
                "balance": {"hNEW": {"level": "1"}, "hN01": {"level": "1"}},
                "weapons": {"hNEW": {"dmgplus1": "100"}},
                "unit_abilities": {
                    "hNEW": {"abilList": "Anew"},
                    "hN01": {"abilList": "Ahero"},
                },
                "ability_data": {
                    "Anew": {"code": "AHbz", "DataB1": "500"},
                    "Ahero": {"code": "AUcs", "DataA1": "900"},
                },
                "ability_texts": {
                    "Anew": {"Tip": "新塔技能", "Ubertip": "造成500点伤害"},
                    "Ahero": {"Tip": "新英雄技能", "Ubertip": "造成900点伤害"},
                },
                "strings": {
                    "HERO_OLD": {"Name": "已有英雄", "Upgrade": "h002"},
                    "HERO_OLD_MAX": {"Name": "已有英雄满级"},
                    "NEW_TOWER": {"Name": "未来塔"},
                    "NEW_HERO": {"Name": "未来英雄"},
                },
                "hero_combat_units": {"h001": ["H001"], "hN01": ["HN01"]},
            },
            {
                "unknownNameMonsterIds": ["mNEW"],
                "missingBalanceMonsterIds": ["mBAD"],
                "monsterNames": {"mNEW": "未命名新怪", "mBAD": "缺属性怪物"},
            },
        )

        self.assertTrue(review["needsReview"])
        self.assertEqual(
            {item["unitId"] for item in review["potentialTowers"]},
            {"hNEW", "hN01"},
        )
        self.assertNotIn(
            "h002", {item["unitId"] for item in review["potentialTowers"]}
        )
        self.assertEqual(
            {item["abilityId"] for item in review["unresolvedAbilities"]},
            {"Anew", "Ahero"},
        )
        self.assertEqual(
            {item["monsterId"] for item in review["unresolvedMonsters"]},
            {"mNEW", "mBAD"},
        )

    def test_review_items_mark_manifest_without_discarding_known_counts(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            map_path, map_hash = self.make_map(root)

            def review_pipeline(_map_path: Path, artifact_root: Path, supplied_hash: str):
                report = write_fake_artifact(artifact_root, supplied_hash)
                review = {
                    "schemaVersion": 1,
                    "needsReview": True,
                    "summary": {
                        "potentialTowerCount": 1,
                        "unresolvedMonsterCount": 0,
                        "unresolvedAbilityCount": 1,
                    },
                    "potentialTowers": [{"unitId": "hNEW", "name": "未来塔"}],
                    "unresolvedMonsters": [],
                    "unresolvedAbilities": [{"abilityId": "Anew", "name": "新技能"}],
                }
                self.parser.write_json(
                    artifact_root / "audit" / "unknown_content.json", review
                )
                report["review"] = review
                return report

            result = self.parser.parse_registered_map(
                map_path,
                root / "map-data",
                map_hash,
                "map-1",
                pipeline=review_pipeline,
            )

            self.assertEqual(result["manifest"]["status"], "needs_review")
            self.assertTrue(result["manifest"]["completeness"]["towerInventory"])
            self.assertEqual(result["manifest"]["counts"]["heroTowers"], 1)
            self.assertEqual(result["manifest"]["review"]["potentialTowerCount"], 1)


if __name__ == "__main__":
    unittest.main()
