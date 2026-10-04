from __future__ import annotations

import unittest
import hashlib
import os
import subprocess
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class ReleaseGateScriptTests(unittest.TestCase):
    def test_database_hash_allows_an_existing_sqlite_style_writer_handle(self):
        helper = ROOT / "scripts" / "get-shared-file-hash.ps1"
        with tempfile.TemporaryDirectory() as directory:
            fixture = Path(directory) / "database.db"
            original = b"release database fixture"
            fixture.write_bytes(original)
            result = subprocess.run(
                ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", """
$ErrorActionPreference = 'Stop'
$held = [IO.File]::Open($env:HASH_FIXTURE, [IO.FileMode]::Open,
    [IO.FileAccess]::ReadWrite, [IO.FileShare]::ReadWrite)
try {
    & $env:HASH_HELPER -LiteralPath $env:HASH_FIXTURE
    $held.Position = 0
    $held.WriteByte(88)
    $held.Flush()
    & $env:HASH_HELPER -LiteralPath $env:HASH_FIXTURE
} finally { $held.Dispose() }
"""],
                env={**os.environ, "HASH_FIXTURE": str(fixture), "HASH_HELPER": str(helper)},
                capture_output=True,
                timeout=15,
                check=False,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.decode("ascii").split(), [
                hashlib.sha256(original).hexdigest(),
                hashlib.sha256(b"X" + original[1:]).hexdigest(),
            ])

    def test_missing_database_hash_is_a_failure_not_an_empty_success(self):
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(
                ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass",
                 "-File", str(ROOT / "scripts" / "get-shared-file-hash.ps1"),
                 "-LiteralPath", str(Path(directory) / "missing.db")],
                capture_output=True,
                timeout=15,
                check=False,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            self.assertNotEqual(result.returncode, 0)

    def test_friend_package_cannot_bypass_all_three_gate_phases(self):
        script = (ROOT / "scripts" / "package-friends-release.ps1").read_text(
            encoding="utf-8-sig"
        )
        self.assertIn('-Phase PrePackage', script)
        self.assertIn('-Phase PackagedApp', script)
        self.assertIn('-Phase Archive', script)
        self.assertNotIn('-AllowKnownUnrelatedPythonFailures', script)
        self.assertIn('-StableFinalReceipt $StableFinalReceipt', script)
        archive_call = script.index('Write-FriendReleaseArchive -SourceDirectory')
        self.assertIn('function Write-FriendReleaseArchive', script)
        self.assertLess(script.index('-Phase PrePackage'), archive_call)
        self.assertGreater(script.index('-Phase Archive'), archive_call)
        self.assertLess(script.index('-Phase Archive'), script.index('archive.extractall'))
        self.assertLess(script.index('archive.extractall'), script.index('-Phase PackagedApp'))
        self.assertLess(script.index('-Phase PackagedApp'), script.index('$archiveHash = Get-FileHash'))
        self.assertIn('-PackagedRoot (Join-Path $unpackedRoot $portableName)', script)
        self.assertIn('Remove-Item -LiteralPath $archivePath -Force', script)
        self.assertIn('"关键文件SHA256.txt") -Encoding UTF8', script)
        self.assertIn('"$archivePath.sha256.txt" -Encoding UTF8', script)
        self.assertNotIn('-Encoding ASCII', script)

    def test_prepackage_gate_contains_required_quality_checks(self):
        script = (ROOT / "scripts" / "release-gate.ps1").read_text(
            encoding="utf-8-sig"
        )
        for required in (
            '"TypeScript 严格检查"',
            '"新项目全部测试"',
            'startInfo.Arguments = "-m unittest discover -s tests -p test_*.py"',
            '"版本正反向对比审计"',
            '"公共事实版本防漏审计"',
            '"audit:common-facts"',
            '"--mode", $auditModeArgument',
            '"--expected-audit-mode", $auditModeArgument',
            'tools/audit_project_data_completeness.py',
            'tools/verify_release_evidence_gate.py',
            '"高危依赖审计"',
            '"--fetch-timeout=600000"',
            '"--fetch-retries=2"',
            '"应用完整构建"',
        ):
            self.assertIn(required, script)
        self.assertEqual(script.count('"get-shared-file-hash.ps1"'), 2)
        self.assertIn('$databaseHashBefore -ne $databaseHashAfter', script)
        self.assertIn('Invoke-NativeGateStepWithRetry', script)
        self.assertIn('-MaxAttempts 3', script)
        self.assertLess(script.index('"高危依赖审计"'), script.index('"版本正反向对比审计"'))

    def test_python_gate_rejects_all_failures_and_skips(self):
        script = (ROOT / "scripts" / "release-gate.ps1").read_text(encoding="utf-8-sig")
        self.assertNotIn("acceptedKnownUnrelatedFailures", script)
        self.assertNotIn("expectedPythonTestCount", script)
        self.assertIn('$output -notmatch "skipped="', script)
        self.assertIn('throw "Python 全部测试失败', script)

    def test_release_gate_defaults_to_rolling_and_preserves_full_history_mode(self):
        script = (ROOT / "scripts" / "release-gate.ps1").read_text(
            encoding="utf-8-sig"
        )
        package = (ROOT / "package.json").read_text(encoding="utf-8")
        self.assertIn('[string]$AuditMode = "Rolling"', script)
        self.assertIn('"FullHistory"', script)
        self.assertIn('release:gate:full', package)
        self.assertIn('audit:version-data:full', package)
        self.assertIn('audit:common-facts:full', package)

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
            "knownCoverage?.runtimeArtifactCoverageComplete",
            "knownCoverage.coverageRegressions !== 0",
            "summary.unresolvedArtifacts !== 0",
            "summary.legacySemanticChanges !== 726",
            "originalMapCoverageComplete: commonFacts.coverageComplete",
            "sourceFailures !== 0 || legalEmptyMembers !== 36",
            "event.gameplayDirection !== 'unknown'",
            "parsedSourceReceipts",
        ):
            self.assertIn(required, script)
        self.assertNotIn("|| !commonFacts.coverageComplete", script)
        self.assertNotIn("|| !commonDomains.coverageComplete", script)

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
