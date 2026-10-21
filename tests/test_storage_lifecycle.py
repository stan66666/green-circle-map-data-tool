from __future__ import annotations

import datetime as dt
import json
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import tools.storage_lifecycle as lifecycle_module
from tools.storage_lifecycle import LifecycleError, StorageLifecycle, TaskWorkspace, iso, utc_now


class StorageLifecycleTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.project = Path(self.temporary.name)
        self.manager = StorageLifecycle(self.project)
        self.packaging = self.project / ".packaging"
        self.packaging.mkdir()

    def tearDown(self):
        self.temporary.cleanup()

    def expired_workspace(self, workspace_id="expired-task"):
        info = self.manager.begin("expired fixture", workspace_id)
        payload = Path(info["path"]) / "small.txt"
        payload.write_text("fixture", encoding="utf-8")
        marker_path = Path(info["directory"]) / ".lifecycle.json"
        marker = json.loads(marker_path.read_text(encoding="utf-8"))
        marker.update(state="failed", completedAt=iso(utc_now() - dt.timedelta(days=30)),
                      expiresAt=iso(utc_now() - dt.timedelta(days=1)))
        marker_path.write_text(json.dumps(marker), encoding="utf-8")
        return Path(info["directory"])

    def test_temp_workspace_is_created_with_payload_subdirectory(self):
        workspace = TaskWorkspace(self.project, "comparison check", "temp-create")
        self.assertTrue(workspace.path.is_dir())
        self.assertEqual(workspace.path.name, "data")
        marker = json.loads((workspace.path.parent / ".lifecycle.json").read_text(encoding="utf-8"))
        self.assertEqual(marker["kind"], "TEMP")
        self.assertEqual(marker["state"], "running")
        workspace.finish(succeeded=False)

    def test_successful_context_auto_retires_workspace(self):
        with TaskWorkspace(self.project, "successful fixture", "success-task") as workspace:
            (workspace.path / "output.json").write_text("{}", encoding="utf-8")
            readonly_file = workspace.path / "readonly-map.w3x"
            readonly_file.write_bytes(b"readonly fixture")
            readonly_file.chmod(stat.S_IREAD)
            long_file = workspace.path
            for index in range(5):
                long_file /= f"segment-{index}-{'x' * 30}"
            long_file /= f"nested-{'y' * 80}.json"
            extended_file = Path(lifecycle_module._filesystem_path(long_file))
            extended_file.parent.mkdir(parents=True, exist_ok=True)
            extended_file.write_text("long-path fixture", encoding="utf-8")
            directory = workspace.path.parent
        self.assertFalse(directory.exists())

    def test_successful_workspace_remnant_can_be_retried_by_cleanup(self):
        info = self.manager.begin("retry successful cleanup", "success-remnant")
        (Path(info["path"]) / "small.txt").write_text("fixture", encoding="utf-8")
        with patch.object(lifecycle_module, "_safe_remove_tree", side_effect=LifecycleError("simulated busy file")):
            with self.assertRaises(LifecycleError):
                self.manager.finish("success-remnant", succeeded=True)
        self.assertTrue(Path(info["directory"]).exists())
        candidate = self.manager.cleanup()
        self.assertEqual(candidate["candidates"][0]["reason"], "successful-remnant")
        self.manager.cleanup(execute=True)
        self.assertFalse(Path(info["directory"]).exists())

    def test_owned_ready_review_candidate_is_not_a_stale_running_task(self):
        info = self.manager.begin("retained review candidate", "review-candidate")
        payload = Path(info["path"]) / "candidate.txt"
        payload.write_text("required for continuing validation", encoding="utf-8")
        marker_path = Path(info["directory"]) / ".lifecycle.json"
        marker = json.loads(marker_path.read_text(encoding="utf-8"))
        marker.update(state="ready", updatedAt=iso(utc_now() - dt.timedelta(days=30)),
                      expiresAt=None, owner="data-stage", reviewAfter=iso(utc_now()))
        marker_path.write_text(json.dumps(marker), encoding="utf-8")
        self.assertEqual(self.manager._read_marker(Path(info["directory"]), "TEMP")["state"], "ready")
        self.assertEqual(self.manager.cleanup(execute=True)["removed"], [])
        self.assertEqual(payload.read_text(encoding="utf-8"), "required for continuing validation")

    def test_failed_workspace_retention_is_bounded_to_three(self):
        directories = []
        for index in range(4):
            info = self.manager.begin(f"failed fixture {index}", f"failed-{index}")
            directories.append(Path(info["directory"]))
            (Path(info["path"]) / "diagnostic.txt").write_text(str(index), encoding="utf-8")
            self.manager.finish(f"failed-{index}", succeeded=False)
        self.assertFalse(directories[0].exists())
        self.assertTrue(all(path.exists() for path in directories[1:]))

    def test_milestone_and_release_are_outside_cleanup_scope(self):
        self.expired_workspace()
        milestone = self.packaging / "milestones" / "formal.json"
        release = self.packaging / "release" / "official.zip"
        milestone.parent.mkdir(parents=True)
        release.parent.mkdir(parents=True)
        milestone.write_text("{}", encoding="utf-8")
        release.write_bytes(b"release")
        result = self.manager.cleanup(execute=True)
        self.assertTrue(milestone.exists())
        self.assertTrue(release.exists())
        self.assertEqual(result["removed"], ["expired-task"])

    def test_expired_cache_can_be_cleaned(self):
        workspace = TaskWorkspace(self.project, "cache fixture", "cache-task")
        source = workspace.path / "artifacts"
        source.mkdir()
        (source / "manifest.json").write_text("{}", encoding="utf-8")
        result = self.manager.cache_store(workspace.workspace_id, "artifacts", {
            "sourceMapSha256": "a" * 64, "parserVersion": "52",
            "parserConfigVersion": "1", "factSchemaVersion": "1",
            "domainAdapterVersion": "1",
        })
        cache = Path(result["path"]).parent
        marker_path = cache / ".lifecycle.json"
        marker = json.loads(marker_path.read_text(encoding="utf-8"))
        marker["expiresAt"] = iso(utc_now() - dt.timedelta(seconds=1))
        marker_path.write_text(json.dumps(marker), encoding="utf-8")
        self.assertEqual(self.manager.cleanup()["candidateBytes"] > 0, True)
        self.assertTrue(cache.exists())
        self.manager.cleanup(execute=True)
        self.assertFalse(cache.exists())
        workspace.finish(succeeded=False)

    def test_cache_reuses_matching_identity_and_refuses_conflicting_payload(self):
        workspace = TaskWorkspace(self.project, "cache reuse fixture", "cache-reuse")
        source = workspace.path / "artifacts"
        source.mkdir()
        item = source / "manifest.json"
        item.write_text("same", encoding="utf-8")
        identity = {
            "sourceMapSha256": "a" * 64, "parserVersion": "52",
            "parserConfigVersion": "1", "factSchemaVersion": "1",
            "domainAdapterVersion": "1",
        }
        first = self.manager.cache_store(workspace.workspace_id, "artifacts", identity)
        reused = self.manager.cache_store(workspace.workspace_id, "artifacts", identity)
        self.assertFalse(first["reused"])
        self.assertTrue(reused["reused"])
        item.write_text("different", encoding="utf-8")
        with self.assertRaises(LifecycleError):
            self.manager.cache_store(workspace.workspace_id, "artifacts", identity)
        self.assertEqual((Path(first["path"]) / "manifest.json").read_text(encoding="utf-8"), "same")
        workspace.finish(succeeded=False)

    def test_cache_requires_source_and_pipeline_identity(self):
        workspace = TaskWorkspace(self.project, "invalid cache identity", "cache-invalid-identity")
        source = workspace.path / "artifacts"
        source.mkdir()
        (source / "manifest.json").write_text("{}", encoding="utf-8")
        with self.assertRaises(LifecycleError):
            self.manager.cache_store(workspace.workspace_id, "artifacts", {"parserVersion": "52"})
        workspace.finish(succeeded=False)

    def test_dry_run_does_not_remove_or_mutate_candidates(self):
        candidate = self.expired_workspace()
        before = (candidate / "data" / "small.txt").read_bytes()
        result = self.manager.cleanup(execute=False)
        self.assertEqual(result["mode"], "dry-run")
        self.assertEqual(len(result["candidates"]), 1)
        self.assertEqual((candidate / "data" / "small.txt").read_bytes(), before)
        self.assertTrue(candidate.exists())

    def test_execute_removes_only_expired_marked_workspace(self):
        candidate = self.expired_workspace()
        unmarked = self.manager.work_root / "unmarked"
        unmarked.mkdir()
        (unmarked / "user.txt").write_text("retain", encoding="utf-8")
        result = self.manager.cleanup(execute=True)
        self.assertFalse(candidate.exists())
        self.assertTrue((unmarked / "user.txt").exists())
        self.assertEqual(result["removed"], ["expired-task"])

    def test_workspace_id_rejects_path_traversal(self):
        with self.assertRaises(LifecycleError):
            self.manager.begin("unsafe", "../outside")
        with self.assertRaises(LifecycleError):
            self.manager.begin("unsafe", "C:\\outside")

    def test_reparse_inside_workspace_blocks_cleanup_without_touching_target(self):
        info = self.manager.begin("reparse fixture", "reparse-task")
        outside = self.project / "outside"
        outside.mkdir()
        protected = outside / "keep.txt"
        protected.write_text("keep", encoding="utf-8")
        link = Path(info["path"]) / "junction-like-link"
        link.write_text("simulated reparse entry", encoding="utf-8")
        real_is_reparse = lifecycle_module._is_reparse

        def simulated_reparse(path):
            candidate = Path(path)
            candidate_text = str(candidate)
            if candidate_text.startswith("\\\\?\\"):
                candidate = Path(candidate_text[4:])
            return candidate == link or real_is_reparse(Path(path))

        with patch.object(lifecycle_module, "_is_reparse", side_effect=simulated_reparse):
            with self.assertRaises(LifecycleError):
                self.manager.finish("reparse-task", succeeded=True)
        self.assertTrue(protected.exists())
        self.assertTrue(Path(info["directory"]).exists())

    def test_app_data_is_never_a_cleanup_candidate(self):
        self.expired_workspace()
        app_data = self.project / "app_data" / "database"
        app_data.mkdir(parents=True)
        database = app_data / "official.db"
        database.write_bytes(b"official")
        self.manager.cleanup(execute=True)
        self.assertEqual(database.read_bytes(), b"official")

    def test_project_root_is_never_a_cleanup_candidate(self):
        self.expired_workspace()
        sentinel = self.project / "project-sentinel.txt"
        sentinel.write_text("keep", encoding="utf-8")
        self.manager.cleanup(execute=True)
        self.assertTrue(sentinel.exists())

    def test_git_directory_is_never_a_cleanup_candidate(self):
        self.expired_workspace()
        git_file = self.project / ".git" / "config"
        git_file.parent.mkdir()
        git_file.write_text("keep", encoding="utf-8")
        self.manager.cleanup(execute=True)
        self.assertTrue(git_file.exists())

    def test_packaging_milestones_directory_is_never_a_cleanup_candidate(self):
        self.expired_workspace()
        protected = self.packaging / "milestones" / "important.json"
        protected.parent.mkdir()
        protected.write_text("{}", encoding="utf-8")
        self.manager.cleanup(execute=True)
        self.assertTrue(protected.exists())

    def test_packaging_releases_directory_is_never_a_cleanup_candidate(self):
        self.expired_workspace()
        protected = self.packaging / "release" / "share.zip"
        protected.parent.mkdir()
        protected.write_bytes(b"zip")
        self.manager.cleanup(execute=True)
        self.assertTrue(protected.exists())

    def test_status_reports_storage_threshold_and_retention(self):
        result = self.manager.status()
        self.assertIn(result["packagingThreshold"], {"normal", "caution", "warning", "high"})
        self.assertEqual(result["retention"]["failedWorkspaceLimit"], 3)
        self.assertIn("largestPackagingDirectories", result)


if __name__ == "__main__":
    unittest.main()
