import importlib.util
from pathlib import Path
import sys
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "analyze_w3x", ROOT / "tools" / "analyze_w3x.py"
)
assert SPEC and SPEC.loader
ANALYZER = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = ANALYZER
SPEC.loader.exec_module(ANALYZER)


class AttackSlotTests(unittest.TestCase):
    def test_damage_range_accepts_missing_base_damage(self):
        weapon = {"dice2": "1", "sides2": "1"}

        self.assertEqual(ANALYZER.calc_damage_range_for_slot(weapon, 2), "1-1")

    def test_player_summary_uses_highest_damage_visible_slot(self):
        weapon = {
            "showUI1": "1",
            "atkType1": "normal",
            "dmgplus1": "149",
            "dice1": "1",
            "sides1": "1",
            "showUI2": "1",
            "atkType2": "siege",
            "dice2": "1",
            "sides2": "1",
        }

        self.assertEqual(ANALYZER.selected_attack_slot(weapon), 1)
        self.assertEqual(ANALYZER.calc_damage_range_for_slot(weapon, 1), "150-150")
        self.assertEqual(ANALYZER.calc_damage_range_for_slot(weapon, 2), "1-1")


if __name__ == "__main__":
    unittest.main()
