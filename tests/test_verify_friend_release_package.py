from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "verify_friend_release_package",
    ROOT / "tools" / "verify_friend_release_package.py",
)
assert SPEC and SPEC.loader
VERIFY = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = VERIFY
SPEC.loader.exec_module(VERIFY)


class FriendReleasePackageVerifierTests(unittest.TestCase):
    def build_package(self, root: Path) -> Path:
        package = root / "无聊的小工具-v1-Windows-x64"
        seed = package / "resources" / "seed-app-data"
        artifacts = seed / "maps" / "baseline" / "artifacts"
        (package / "resources" / "app" / "dist" / "electron").mkdir(parents=True)
        (package / "resources" / "parser").mkdir(parents=True)
        (seed / "database").mkdir(parents=True)
        artifacts.mkdir(parents=True)
        for file_path in (
            package / "无聊的小工具.exe",
            package / "resources" / "parser" / "green-circle-parser.exe",
            package / "resources" / "app" / "dist" / "electron" / "main.js",
        ):
            file_path.write_bytes(b"test")
        (package / "版本信息.json").write_text("{}", encoding="utf-8")
        (package / "使用说明.txt").write_text("test", encoding="utf-8")
        (seed / "bundled-maps.json").write_text(json.dumps({
            "schemaVersion": 1,
            "baselineMapId": "baseline",
            "baselineHash": "a" * 64,
            "bundledMapIds": ["baseline"],
        }), encoding="utf-8")
        (artifacts / "manifest.json").write_text(json.dumps({
            "mapId": "baseline",
            "mapSha256": "a" * 64,
            "status": "ready",
            "counts": {"growthTowers": 0, "heroTowers": 0},
        }), encoding="utf-8")
        database = sqlite3.connect(seed / "database" / "green-circle.db")
        database.executescript("""
            CREATE TABLE schema_migrations (version INTEGER);
            INSERT INTO schema_migrations VALUES (8);
            CREATE TABLE maps (
              id TEXT, name TEXT, file_path TEXT, repository_file_path TEXT,
              data_directory TEXT, data_role TEXT, deleted_at TEXT
            );
            INSERT INTO maps VALUES (
              'baseline', '内置数据基座', '内置数据基座', NULL,
              'maps/baseline', 'baseline', NULL
            );
            CREATE TABLE growth_towers (id TEXT);
            CREATE TABLE hero_towers (id TEXT);
            CREATE TABLE battle_records (id TEXT);
            CREATE TABLE battle_record_growth_towers (id TEXT);
            CREATE TABLE battle_record_hero_towers (id TEXT);
            CREATE TABLE data_snapshots (id TEXT);
            CREATE TABLE comparison_results (id TEXT);
            CREATE TABLE migration_batches (id TEXT);
            CREATE TABLE app_settings (id TEXT);
        """)
        database.commit()
        database.close()
        return package

    def test_clean_single_baseline_package_passes(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            package = self.build_package(Path(temp_dir) / "含 空格 # 验收")
            result = VERIFY.validate_directory(package)
            self.assertTrue(result["passed"], result["failures"])
            if sys.platform == "win32":
                result = VERIFY.validate_directory(Path("\\\\?\\" + str(package)))
                self.assertTrue(result["passed"], result["failures"])

    def test_original_map_file_is_blocked(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            package = self.build_package(Path(temp_dir))
            source = package / "resources" / "seed-app-data" / "maps" / "baseline" / "source"
            source.mkdir()
            (source / "private.w3x").write_bytes(b"map")
            result = VERIFY.validate_directory(package)
            self.assertFalse(result["passed"])
            self.assertTrue(any("原始地图" in item for item in result["failures"]))

    def test_private_user_path_is_blocked(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            package = self.build_package(Path(temp_dir))
            leak = package / "resources" / "seed-app-data" / "private.json"
            leak.write_text('{"path":"C:\\\\Users\\\\FixtureUser\\\\map.w3x"}', encoding="utf-8")
            result = VERIFY.validate_directory(package)
            self.assertFalse(result["passed"])
            self.assertTrue(any("用户路径" in item for item in result["failures"]))

    def test_archive_round_trip_passes(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            package = self.build_package(root)
            archive_path = root / "release.zip"
            with zipfile.ZipFile(archive_path, "w", zipfile.ZIP_DEFLATED) as archive:
                for path in package.rglob("*"):
                    if path.is_file():
                        archive.write(path, path.relative_to(package.parent))
            workspace = root / "managed-workspace"
            workspace.mkdir()
            result = VERIFY.validate_archive(archive_path, workspace)
            self.assertTrue(result["passed"], result["failures"])
            self.assertFalse((workspace / "archive-validation").exists())

    def test_archive_path_traversal_is_blocked(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            archive_path = Path(temp_dir) / "unsafe.zip"
            with zipfile.ZipFile(archive_path, "w") as archive:
                archive.writestr("../outside.txt", "unsafe")
            result = VERIFY.validate_archive(archive_path)
            self.assertFalse(result["passed"])
            self.assertTrue(any("不安全路径" in item for item in result["failures"]))


if __name__ == "__main__":
    unittest.main()
