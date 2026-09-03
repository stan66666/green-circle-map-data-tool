from __future__ import annotations

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class ReleaseGateScriptTests(unittest.TestCase):
    def test_friend_package_cannot_bypass_all_three_gate_phases(self):
        script = (ROOT / "scripts" / "package-friends-release.ps1").read_text(
            encoding="utf-8-sig"
        )
        self.assertIn('-Phase PrePackage', script)
        self.assertIn('-Phase PackagedApp', script)
        self.assertIn('-Phase Archive', script)
        self.assertLess(script.index('-Phase PrePackage'), script.index('Compress-Archive'))
        self.assertLess(script.index('-Phase PackagedApp'), script.index('Compress-Archive'))
        self.assertGreater(script.index('-Phase Archive'), script.index('Compress-Archive'))

    def test_prepackage_gate_contains_required_quality_checks(self):
        script = (ROOT / "scripts" / "release-gate.ps1").read_text(
            encoding="utf-8-sig"
        )
        for required in (
            '"TypeScript 严格检查"',
            '"新项目全部测试"',
            'unittest", "discover"',
            '"全版本正反向对比审计"',
            '"公共事实全版本防漏审计"',
            '"audit:common-facts"',
            'tools/audit_project_data_completeness.py',
            'tools/verify_release_evidence_gate.py',
            '"高危依赖审计"',
            '"应用完整构建"',
        ):
            self.assertIn(required, script)

    def test_packaged_gate_exercises_complete_backup_lifecycle(self):
        script = (
            ROOT / "scripts" / "analysis" / "verify-packaged-add-and-compare.ts"
        ).read_text(encoding="utf-8")
        for required in (
            "new BackupService",
            "backupService.create()",
            "backupService.delete(disposableBackup.id)",
            "backupService.stageRestore(restoreBackup.id)",
            "backupService.applyStagedRestore(stagedRestore)",
            "PRAGMA integrity_check",
            "restoredComparison.compare",
            "commonFactComparison",
            "commonFactDomainCoverage",
            "unexplainedArtifacts",
        ):
            self.assertIn(required, script)

    def test_version_audit_preserves_timestamp_when_content_is_unchanged(self):
        script = (
            ROOT / "scripts" / "analysis" / "audit-version-data-integrity.ts"
        ).read_text(encoding="utf-8")
        self.assertIn("existingGeneratedAt", script)
        self.assertIn("JSON.stringify(existingBody) === JSON.stringify(reportBody)", script)

    def test_parser_bundle_includes_mechanism_and_adjudication_sources(self):
        script = (ROOT / "scripts/build-map-parser.ps1").read_text(encoding="utf-8-sig")
        self.assertIn('"skill_mechanisms"', script)
        self.assertIn('"skill_source_decisions"', script)
        self.assertIn('$sourceFiles["$runtimeToolName.py"]', script)

    def test_version_audit_can_use_staged_database_without_changing_defaults(self):
        script = (ROOT / "scripts/analysis/audit-version-data-integrity.ts").read_text(encoding="utf-8")
        self.assertIn("auditArgument('database', 'app_data/database/green-circle.db')", script)
        self.assertIn("auditArgument('output-directory', 'docs/audits')", script)
        self.assertIn("readOnly: true", script)


if __name__ == "__main__":
    unittest.main()
