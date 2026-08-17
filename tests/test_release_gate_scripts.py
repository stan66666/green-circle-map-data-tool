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
            'tools/audit_project_data_completeness.py',
            'tools/verify_release_evidence_gate.py',
            '"高危依赖审计"',
            '"应用完整构建"',
        ):
            self.assertIn(required, script)


if __name__ == "__main__":
    unittest.main()
