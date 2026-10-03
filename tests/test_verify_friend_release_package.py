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
        for name in (
            "无聊的小工具.exe", "resources/parser/green-circle-parser.exe",
            "resources/parser/build-info.json", "resources/app/package.json",
            "resources/app/dist/electron/main.js", "resources/app/dist/electron/preload.cjs",
            "resources/app/dist/electron/comparison-worker.js", "resources/app/dist/renderer/index.html",
        ):
            file_path = package / name
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_bytes(b"test")
        (package / "版本信息.json").write_text(json.dumps({
            "dataBaselineIncluded": False, "seedMapCount": 0,
            "gitDirty": False, "gitCommit": "a" * 40,
        }), encoding="utf-8")
        (package / "使用说明.txt").write_text("test", encoding="utf-8")
        return package

    def test_clean_baseline_free_package_passes(self):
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
            for forbidden in (
                "resources/seed-app-data/database/private.db", "resources/app/dist/renderer/assets/private.sqlite",
                "resources/app/dist/renderer/assets/private.sqlite3", "resources/app/dist/renderer/assets/private.w3x",
                "resources/app/dist/renderer/assets/private.w3m", ".packaging/objects/private.bin",
                "backups/private.bin", "evidence/private.json", "snapshots/private.json",
                "audits/private.json", "archives/pre-cleanup-project.zip", "app_data/maps/private.bin",
            ):
                with self.subTest(forbidden=forbidden):
                    file = package / forbidden
                    file.parent.mkdir(parents=True, exist_ok=True)
                    file.write_bytes(b"map")
                    result = VERIFY.validate_directory(package)
                    self.assertFalse(result["passed"])
                    self.assertTrue(result["forbiddenMatches"])
                    file.unlink()
            disguised = package / "resources/app/dist/renderer/assets/disguised.bin"
            disguised.parent.mkdir(parents=True, exist_ok=True)
            disguised.write_bytes(b"SQLite format 3\0" + b"fixture")
            self.assertFalse(VERIFY.validate_directory(package)["passed"])

    def test_private_user_path_is_blocked(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            package = self.build_package(Path(temp_dir))
            leak = package / "resources" / "app" / "dist" / "renderer" / "assets" / "private.json"
            leak.parent.mkdir(parents=True, exist_ok=True)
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
