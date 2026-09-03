import copy
import importlib.util
import json
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
spec = importlib.util.spec_from_file_location("audit_uncertainty_source_resolution", ROOT / "tools/audit_uncertainty_source_resolution.py")
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class SourceResolutionTests(unittest.TestCase):
    def setUp(self):
        self.cohort = json.loads(audit.COHORT.read_text(encoding="utf-8"))

    def test_every_original_signature_is_reviewed_without_changing_certainty(self):
        original = copy.deepcopy(self.cohort)
        audit.validate_cohort(self.cohort)
        self.assertEqual(original, self.cohort)
        self.assertEqual(len(audit.REVIEWS), 36)
        self.assertEqual(sum(row[1] == "unresolved" for row in audit.REVIEWS), 2)

    def test_duplicate_or_missing_signatures_cannot_silently_pass(self):
        self.cohort["groups"][0]["records"][0]["signature"] = self.cohort["groups"][1]["records"][0]["signature"]
        with self.assertRaises(ValueError):
            audit.validate_cohort(self.cohort)

    def test_changed_ownership_requires_manual_remapping(self):
        self.cohort["groups"][0]["metadata"]["ownerName"] = "其他对象"
        with self.assertRaises(ValueError):
            audit.validate_cohort(self.cohort)

    def decision_inputs(self):
        result = json.loads(audit.OUTPUT.read_text(encoding="utf-8"))
        groups = result["groups"]
        for group in groups:
            group["disposition"] = group.pop("sourceOnlyDisposition", group["disposition"])
            group["conclusion"] = group.pop("sourceOnlyConclusion", group["conclusion"])
            group.pop("reviewDecision", None)
        return groups, result["maps"], result["nativeEvidence"]

    def test_user_decisions_preserve_original_evidence_and_signatures(self):
        groups, maps, native = self.decision_inputs()
        original = copy.deepcopy(groups)
        audit.apply_user_decisions(groups, maps, native)
        for before, after in zip(original, groups):
            self.assertEqual(before["originalSignatures"], after["originalSignatures"])
            self.assertEqual(before["versions"], after["versions"])
        self.assertEqual(sum(group["recordCount"] for group in groups), 273)

    def test_group_attack_uses_object_damage_without_claiming_runtime_verification(self):
        groups, maps, native = self.decision_inputs()
        audit.apply_user_decisions(groups, maps, native)
        group = next(group for group in groups if group["id"] == "skill:h004:A0A8")
        self.assertEqual(group["sourceOnlyDisposition"], "unresolved")
        decision = group["reviewDecision"]
        self.assertEqual(decision["sourceKind"], "user_source_preference")
        self.assertFalse(decision["runtimeVerified"])
        self.assertTrue(decision["rawTooltipPreserved"])
        self.assertEqual(len(decision["versions"]), 16)
        self.assertTrue(all(item["selectedDamage"] == "额外伤害25点" for item in decision["versions"]))

    def test_later_zero_cost_does_not_rewrite_old_maps_or_guess_first_version(self):
        groups, maps, native = self.decision_inputs()
        audit.apply_user_decisions(groups, maps, native)
        group = next(group for group in groups if group["id"] == "skill:n00W:A06W")
        decision = group["reviewDecision"]
        self.assertEqual(decision["confirmedLaterCost"], 0)
        self.assertEqual(decision["firstMissingFieldVersion"], "V8.5.8")
        self.assertIsNone(decision["confirmedFromVersion"])
        self.assertTrue(decision["boundaryNeedsConfirmation"])
        self.assertFalse(decision["appliedToFormalData"])
        self.assertEqual(len(decision["declaredCostVersions"]), 3)
        self.assertEqual(len(decision["absentCostVersions"]), 13)

    def test_changed_cost_boundary_rejects_previous_confirmation_scope(self):
        groups, maps, native = self.decision_inputs()
        group = next(group for group in groups if group["id"] == "skill:n00W:A06W")
        version = next(version for version in group["versions"] if version["version"] == "V8.5.8")
        version["rawObject"]["Cost1"] = "7"
        with self.assertRaisesRegex(ValueError, "boundary changed"):
            audit.apply_user_decisions(groups, maps, native)

    def test_changed_group_attack_template_requires_new_review(self):
        groups, maps, native = self.decision_inputs()
        group = next(group for group in groups if group["id"] == "skill:h004:A0A8")
        group["versions"][-1]["rawObject"]["code"] = "AHtc"
        with self.assertRaisesRegex(ValueError, "source identity changed"):
            audit.apply_user_decisions(groups, maps, native)
