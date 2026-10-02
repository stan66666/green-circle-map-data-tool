import json
import tempfile
import unittest
from pathlib import Path

from tools.packaging_history import HistoryError, HistoryStore


class PackagingHistoryTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.project = Path(self.temporary.name)
        self.packaging = self.project / ".packaging"
        self.packaging.mkdir()
        self.store = HistoryStore(self.project)

    def tearDown(self):
        self.temporary.cleanup()

    def write_source(self, root: str, relative: str, data: bytes) -> Path:
        path = self.packaging / root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return path

    def test_create_verify_restore_compare_and_deduplicate(self):
        payload = ("历史快照内容\n" * 12000).encode("utf-8")
        source_a = self.packaging / "history-a"
        self.write_source("history-a", "nested/事实.json", payload)
        self.write_source("history-a", "database/stage.db", b"\x00sqlite-stage-one")

        created_a = self.store.create(
            source_a, "history-a", "unit test first historical stage", keep_milestone=True
        )
        self.assertEqual(created_a["fileCount"], 2)
        self.assertTrue(self.store.verify("history-a")["valid"])

        restored_a = self.packaging / "work" / "restore-validation" / "restore-history-a"
        self.store.restore("history-a", restored_a)
        compared_a = self.store.compare("history-a", source_a, restored_a)
        self.assertTrue(compared_a["valid"])

        source_b = self.packaging / "history-b"
        self.write_source("history-b", "different-name.txt", payload)
        created_b = self.store.create(
            source_b, "history-b", "unit test repeated payload", keep_milestone=True
        )
        self.assertEqual(created_b["fileCount"], 1)
        report = self.store.report()
        self.assertEqual(report["snapshotCount"], 2)
        self.assertLess(report["uniqueLogicalBytes"], report["logicalBytes"])
        self.assertGreater(report["shaDedupSavingsBytes"], 0)
        self.assertEqual(report["objectCount"], 2)

    def test_restore_refuses_existing_or_outside_work_target(self):
        self.write_source("history", "a.txt", b"content")
        self.store.create(self.packaging / "history", "snapshot", "test", keep_milestone=True)
        existing = self.packaging / "work" / "existing"
        existing.mkdir(parents=True)
        with self.assertRaises(HistoryError):
            self.store.restore("snapshot", existing)
        with self.assertRaises(HistoryError):
            self.store.restore("snapshot", self.packaging / "outside")

    def test_manifest_path_traversal_fails_closed(self):
        self.write_source("history", "a.txt", b"content")
        self.store.create(self.packaging / "history", "snapshot", "test", keep_milestone=True)
        manifest_path = self.packaging / "snapshots" / "snapshot" / "manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["files"][0]["path"] = "../outside"
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
        with self.assertRaises(HistoryError):
            self.store.verify("snapshot")

    def test_gc_defaults_to_dry_run_and_apply_only_removes_orphans(self):
        self.write_source("history", "a.txt", b"referenced")
        self.store.create(self.packaging / "history", "snapshot", "test", keep_milestone=True)
        orphan_dir = self.packaging / "objects" / "sha256" / "ff"
        orphan_dir.mkdir(parents=True, exist_ok=True)
        orphan = orphan_dir / ("f" * 64)
        orphan.write_bytes(b"unreferenced")
        dry_run = self.store.gc()
        self.assertEqual(dry_run["mode"], "dry-run")
        self.assertEqual(dry_run["orphanObjects"], 1)
        self.assertTrue(orphan.exists())
        applied = self.store.gc(apply=True)
        self.assertEqual(applied["removedObjects"], 1)
        self.assertFalse(orphan.exists())

    def test_retire_requires_exact_double_confirmation_and_cleans_restore(self):
        source = self.packaging / "history"
        self.write_source("history", "a.txt", b"recoverable")
        self.store.create(source, "snapshot", "test historical stage", keep_milestone=True)
        restored = self.packaging / "work" / "restore"
        self.store.restore("snapshot", restored)
        with self.assertRaises(HistoryError):
            self.store.retire(
                "snapshot",
                ".packaging/history",
                ".packaging/work/restore",
                "wrong-id",
                ".packaging/history",
            )
        result = self.store.retire(
            "snapshot",
            ".packaging/history",
            ".packaging/work/restore",
            "snapshot",
            ".packaging/history",
        )
        self.assertTrue(result["restoreTemporaryCleaned"])
        self.assertFalse(source.exists())
        self.assertFalse(restored.exists())
        self.assertTrue(self.store.verify("snapshot")["valid"])

    def test_migrate_runs_the_complete_verified_retirement_sequence(self):
        source = self.packaging / "history"
        self.write_source("history", "before/资料.txt", "阶段数据\n".encode("utf-8") * 500)
        result = self.store.migrate(
            ".packaging/history",
            "history",
            "verified migration unit test",
            {"parserVersion": "test", "phase": "before"},
            retire_source=True,
            confirm_retire="history",
            confirm_source=".packaging/history",
            keep_milestone=True,
        )
        self.assertTrue(result["verification"]["valid"])
        self.assertTrue(result["comparison"]["valid"])
        self.assertTrue(result["retirement"]["restoreTemporaryCleaned"])
        self.assertFalse(source.exists())
        self.assertFalse((self.packaging / "work" / "restore-validation" / "history").exists())
        self.assertTrue(self.store.verify("history")["valid"])

    def test_resume_retire_only_removes_a_manifest_exact_residual_subset(self):
        source = self.packaging / "history"
        first = self.write_source("history", "a.txt", b"first")
        self.write_source("history", "nested/b.txt", b"second")
        self.store.create(source, "snapshot", "partial retirement recovery test", keep_milestone=True)
        restored = self.packaging / "work" / "restore-validation" / "snapshot"
        self.store.restore("snapshot", restored)

        # Simulate an interrupted directory removal that left one unchanged file.
        (source / "nested" / "b.txt").unlink()
        first.write_bytes(b"modified")
        with self.assertRaises(HistoryError):
            self.store.resume_partial_retire(
                "snapshot", ".packaging/history", ".packaging/work/restore-validation/snapshot",
                "snapshot", ".packaging/history",
            )
        self.assertTrue(first.exists())
        self.assertTrue(restored.exists())

        first.write_bytes(b"first")
        result = self.store.resume_partial_retire(
            "snapshot", ".packaging/history", ".packaging/work/restore-validation/snapshot",
            "snapshot", ".packaging/history",
        )
        self.assertEqual(result["remainingFilesVerified"], 1)
        self.assertFalse(source.exists())
        self.assertFalse(restored.exists())
        self.assertTrue(self.store.verify("snapshot")["valid"])

    def test_snapshot_creation_rejects_reserved_and_external_sources(self):
        reserved = self.packaging / "objects" / "sha256" / "aa"
        reserved.mkdir(parents=True)
        outside = self.project / "outside"
        outside.mkdir()
        with self.assertRaises(HistoryError):
            self.store.create(reserved, "reserved", "must not archive the CAS", keep_milestone=True)
        with self.assertRaises(HistoryError):
            self.store.create(outside, "outside", "must not archive outside .packaging", keep_milestone=True)

    def test_snapshot_creation_requires_explicit_milestone_opt_in(self):
        source = self.packaging / "history"
        self.write_source("history", "a.txt", b"content")
        with self.assertRaisesRegex(HistoryError, "显式确认"):
            self.store.create(source, "snapshot", "implicit retention is forbidden")


if __name__ == "__main__":
    unittest.main()
