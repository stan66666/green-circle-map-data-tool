from __future__ import annotations

import copy
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "verify_release_evidence_gate",
    ROOT / "tools" / "verify_release_evidence_gate.py",
)
assert SPEC and SPEC.loader
GATE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = GATE
SPEC.loader.exec_module(GATE)


class ReleaseEvidenceGateTests(unittest.TestCase):
    def baseline(self):
        return {
            "schemaVersion": 1,
            "versionGroups": {"all": ["V1"], "review": ["V1"]},
            "requiredSummaryValues": {
                "versionCount": 1,
                "latestConfirmedTowerDamageGapCount": 0,
            },
            "allowedAnomalies": [
                {
                    "versionGroup": "review",
                    "match": {"kind": "version_needs_review", "value": "needs_review"},
                }
            ],
            "exactMonsterDetailSets": [
                {
                    "path": "petCastPointMissing",
                    "versionGroup": "all",
                    "identityFields": ["monsterId", "sourceStatus"],
                    "expected": [
                        {"monsterId": "n001", "sourceStatus": "not_declared"}
                    ],
                }
            ],
        }

    def report(self):
        return {
            "schemaVersion": 1,
            "summary": {
                "versionCount": 1,
                "latestConfirmedTowerDamageGapCount": 0,
            },
            "versions": [
                {
                    "version": "V1",
                    "monsters": {
                        "details": {
                            "petCastPointMissing": [
                                {
                                    "monsterId": "n001",
                                    "monsterName": "测试怪",
                                    "sourceStatus": "not_declared",
                                }
                            ]
                        }
                    },
                    "anomalies": [
                        {
                            "severity": "REVIEW",
                            "kind": "version_needs_review",
                            "value": "needs_review",
                        }
                    ],
                }
            ],
        }

    def test_exact_known_source_gap_passes(self):
        result = GATE.verify_report(self.report(), self.baseline())
        self.assertTrue(result["passed"])
        self.assertEqual(result["failures"], [])

    def test_new_gap_is_blocked(self):
        report = self.report()
        report["versions"][0]["anomalies"].append(
            {"severity": "REVIEW", "kind": "unexpected_gap", "abilityId": "A999"}
        )
        result = GATE.verify_report(report, self.baseline())
        self.assertFalse(result["passed"])
        self.assertTrue(any("异常清单变化" in item for item in result["failures"]))

    def test_resolved_or_changed_gap_requires_baseline_review(self):
        report = copy.deepcopy(self.report())
        report["versions"][0]["monsters"]["details"]["petCastPointMissing"] = []
        result = GATE.verify_report(report, self.baseline())
        self.assertFalse(result["passed"])
        self.assertTrue(any("证据集合" in item for item in result["failures"]))

    def test_nonzero_confirmed_damage_gap_is_blocked(self):
        report = self.report()
        report["summary"]["latestConfirmedTowerDamageGapCount"] = 1
        result = GATE.verify_report(report, self.baseline())
        self.assertFalse(result["passed"])
        self.assertTrue(any("latestConfirmedTowerDamageGapCount" in item for item in result["failures"]))

    def test_version_audit_count_follows_baseline_version_group(self):
        baseline = self.baseline()
        baseline["versionGroups"]["all"] = ["V1", "V2", "V3", "V4", "V5"]
        policy = {
            "rollingWindowSize": 5,
            "regressionPairs": [
                {
                    "baselineVersion": "V1",
                    "currentVersion": "V2",
                    "reason": "固定回归",
                }
            ],
        }
        pair_labels = [
            f"V{old} → V{new}"
            for old in range(1, 5)
            for new in range(old + 1, 6)
        ]
        report = {
            "summary": {
                "failureCount": 0,
                "warningCount": 0,
                "mapVersionCount": 5,
                "comparisonMapVersionCount": 5,
                "rollingWindowVersionCount": 5,
                "rollingPairCount": 10,
                "fixedRegressionPairCount": 1,
                "pairCount": 10,
                "directedPairCount": 20,
                "entryPointPairCount": 10,
                "entryPointComparisonCount": 10,
            },
            "auditPolicy": {
                "mode": "rolling",
                "rollingWindowSize": 5,
                "rollingWindowVersions": ["V1", "V2", "V3", "V4", "V5"],
                "fixedRegressionPairs": policy["regressionPairs"],
            },
            "versions": [{"version": f"V{number}"} for number in range(1, 6)],
            "allPairs": [
                {
                    "pair": label,
                    "auditSources": [
                        "rolling-window",
                        *(["fixed-regression"] if label == "V1 → V2" else []),
                    ],
                }
                for label in pair_labels
            ],
            "strongBanditCheck": {"passed": True},
        }
        with TemporaryDirectory() as temp_dir:
            report_path = Path(temp_dir) / "version-audit.json"
            report_path.write_text(json.dumps(report), encoding="utf-8")
            failures = GATE.verify_version_audit(
                report_path,
                baseline,
                policy,
                "rolling",
            )

        self.assertEqual(failures, [])

    def test_version_audit_rejects_missing_fixed_regression_pair(self):
        baseline = self.baseline()
        policy = {
            "rollingWindowSize": 2,
            "regressionPairs": [
                {
                    "baselineVersion": "V0",
                    "currentVersion": "V1",
                    "reason": "固定回归",
                }
            ],
        }
        report = {
            "summary": {
                "failureCount": 0,
                "warningCount": 0,
                "mapVersionCount": 1,
            },
            "auditPolicy": {
                "mode": "rolling",
                "rollingWindowSize": 2,
                "rollingWindowVersions": ["V1"],
                "fixedRegressionPairs": policy["regressionPairs"],
            },
            "versions": [{"version": "V1"}],
            "allPairs": [],
            "strongBanditCheck": {"passed": True},
        }
        with TemporaryDirectory() as temp_dir:
            report_path = Path(temp_dir) / "version-audit.json"
            report_path.write_text(json.dumps(report), encoding="utf-8")
            failures = GATE.verify_version_audit(
                report_path,
                baseline,
                policy,
                "rolling",
            )
        self.assertTrue(any("缺少固定历史回归对" in item for item in failures))


if __name__ == "__main__":
    unittest.main()
