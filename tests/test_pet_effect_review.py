"""Regression checks for exact random-pet level values and review reasons."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import build_monster_repository as monsters
import build_pet_repository as pets


class PetEffectReviewTests(unittest.TestCase):
    def test_random_nova_does_not_reuse_lower_level_duration(self):
        row = {"levels": "6", "DataA6": "2000", "DataB6": "2000",
               "Cool6": "0.5", "Dur5": "3"}
        effect = pets.build_ability_pet(pets.RANDOM_BRANCH_SPECS["n085"][1], row,
                                        exact_levels=True)
        self.assertIn("持续未找到秒", effect["candyLevels"][-1]["effect"])
        self.assertIn("范围伤害2000点", effect["candyLevels"][-1]["effect"])

    def test_random_bloodlust_does_not_copy_level_four_to_five_or_six(self):
        row = {"levels": "6", "DataA4": "1.8", "Cool4": "10",
               "Dur5": "2", "Dur6": "2.2"}
        effect = pets.build_ability_pet(pets.RANDOM_BRANCH_SPECS["n086"][1], row,
                                        exact_levels=True)
        for candy in effect["candyLevels"][-2:]:
            self.assertIn("提高未找到%", candy["effect"])
            self.assertIn("冷却未找到秒", candy["effect"])
        self.assertIn("持续2.2秒", effect["candyLevels"][-1]["effect"])

    def test_random_rocket_missing_range_is_not_lower_level_range(self):
        row = {"levels": "5", "DataA5": "250", "Cool5": "0.1", "Area4": "800"}
        effect = pets.build_ability_pet(pets.RANDOM_BRANCH_SPECS["n08F"][0], row,
                                        exact_levels=True)
        self.assertIn("范围未找到", effect["candyLevels"][-1]["effect"])
        self.assertIn("每枚炮弹250点", effect["candyLevels"][-1]["effect"])

    def test_explicit_zero_attack_speed_is_a_value(self):
        row = {"DataA2": "0", "Dur2": "0", "Cool2": "0"}
        effect = pets.build_ability_pet(pets.RANDOM_BRANCH_SPECS["n086"][1], row,
                                        exact_levels=True)
        self.assertEqual(effect["ordinaryTalentEffect"],
                         "对象数据：提高0%攻击速度，持续0秒，冷却0秒")

    def test_exact_merge_does_not_synthesize_level_five(self):
        rows = {"A0RN": {"code": "Ablo", "levels": "6", "DataA4": "1.8", "Cool4": "10"}}
        merged = monsters._merge_ability_rows(rows, {}, {}, inherit_level_five=False)
        self.assertNotIn("DataA5", merged["A0RN"])
        self.assertNotIn("Cool5", merged["A0RN"])
        self.assertNotIn("DataA6", merged["A0RN"])

    def test_exact_merge_keeps_explicit_w3a_level_five_zero(self):
        rows = {"A0RN": {"code": "Ablo", "levels": "6", "DataA4": "1.8"}}
        mods = {"A0RN": {"Blo1": [{"level": "5", "value": "0"}]}}
        merged = monsters._merge_ability_rows(rows, {}, mods, inherit_level_five=False)
        self.assertEqual(merged["A0RN"]["DataA5"], "0")

    def test_existing_general_merge_contract_is_unchanged(self):
        rows = {"A0RN": {"code": "Ablo", "levels": "6", "DataA4": "1.8"}}
        self.assertEqual(monsters._merge_ability_rows(rows, {}, {})["A0RN"]["DataA5"], "1.8")

    def test_missing_parameters_have_exact_level_reasons(self):
        branch = pets._random_branches("n086", {"A0RN": {
            "code": "Ablo", "levels": "6", "DataA4": "1.8", "Cool4": "10",
            "Dur5": "2", "Dur6": "2.2"}}, "")[1]
        self.assertEqual(branch["configurationStatus"], "partial")
        self.assertIn("DataA6", branch["missingParameters"])
        self.assertIn("Cool6", branch["missingParameters"])
        self.assertTrue(any("逐级显式参数" in reason for reason in branch["reviewReasons"]))
        self.assertTrue(branch["needsManualReview"])

    def test_old_tooltip_conflict_is_separate_from_missing_data(self):
        row = {"code": "AUfn", "levels": "6"}
        for level in range(1, 7):
            row.update({f"DataA{level}": "300", f"DataB{level}": "300",
                        f"Dur{level}": "3", f"Cool{level}": "2"})
        branch = pets._random_branches("n085", {"A0RL": row}, "")[1]
        self.assertEqual(branch["configurationStatus"], "read")
        self.assertEqual(branch["missingParameters"], [])
        self.assertTrue(branch["tooltipConflict"])
        self.assertTrue(any("原始按钮说明" in reason for reason in branch["reviewReasons"]))

    def test_rocket_wrong_talent_target_stays_reviewable(self):
        branch = pets._random_branches("n08F", {"A0U6": {
            "levels": "5", "DataA1": "100", "DataC1": "20", "Dur1": "0.2"}}, "")[1]
        self.assertTrue(any("触发单位" in reason for reason in branch["reviewReasons"]))
        self.assertTrue(branch["needsManualReview"])

    def test_nonnumeric_or_nonfinite_fields_are_not_complete(self):
        for value in ("", "-", "_", "NaN", "Infinity", "invalid"):
            with self.subTest(value=value):
                branch = pets._random_branches("n08F", {"A0SA": {
                    "levels": "5", "DataA1": value, "Cool1": "0.3", "Area1": "800"}}, "")[0]
                self.assertIn("DataA1", branch["missingParameters"])
                self.assertEqual(branch["configurationStatus"], "partial")

    def test_upgrade_link_keeps_unit_id_and_requirements_without_claiming_runtime(self):
        for aid, target, requirement in (("Srtt", "hrtt", "Rhrt"), ("Sbsk", "otbk", "Robk")):
            with self.subTest(ability=aid):
                detail = monsters._ability_detail(aid, {aid: {
                    "code": "Acha", "levels": "1", "UnitID1": target}},
                    {aid: {"Requires": requirement}})
                self.assertEqual(detail["rawParameters"]["UnitID1"], target)
                self.assertEqual(detail["configurationKind"], "native_upgrade_link")
                self.assertEqual(detail["sourceRequirements"], requirement)
                self.assertTrue(detail["needsManualReview"])
                self.assertTrue(any("实际转换" in reason for reason in detail["reviewReasons"]))
                self.assertEqual(detail["actualEffectText"], "")

    def test_missing_custom_values_have_specific_review_reason(self):
        detail = monsters._ability_detail("A0OW", {"A0OW": {
            "code": "AOae", "levels": "1", "DataA1": "0.1"}},
            {"A0OW": {"Name": "耐久光环", "Ubertip": "旧说明"}})
        self.assertTrue(detail["needsManualReview"])
        self.assertTrue(any("继承" in reason for reason in detail["reviewReasons"]))
        self.assertNotIn("DataB1", detail["rawParameters"])

    def test_complete_parameters_do_not_get_false_missing_reason(self):
        detail = monsters._ability_detail("A123", {"A123": {
            "code": "AOae", "levels": "1", "DataA1": "0", "DataB1": "0"}},
            {"A123": {"Name": "光环", "Ubertip": "说明"}})
        self.assertEqual(detail["reviewReasons"], [])
        self.assertFalse(detail["needsManualReview"])


if __name__ == "__main__":
    unittest.main()
