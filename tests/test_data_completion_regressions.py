import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import build_player_tower_modules as towers
import build_monster_repository as monsters


class DataCompletionRegressions(unittest.TestCase):
    def test_nested_unit_state_keeps_parentheses_balanced(self):
        formula = towers.humanize_formula('1500.+GetUnitStateSwap(UNIT_STATE_MANA,GetAttacker())+750.')
        self.assertEqual(formula, '1500加当前魔法值加750')

    def test_rounding_and_base_attribute_are_preserved(self):
        formula = towers.humanize_formula('I2R(R2I(GetUnitStateSwap(UNIT_STATE_MANA,Uc))*GetHeroInt(Uc,false))/10.')
        self.assertIn('向零取整', formula)
        self.assertIn('基础智力', formula)
        self.assertEqual(formula.count('（'), formula.count('）'))

    def test_custom_missing_fields_are_not_guessed_from_native_base(self):
        result = monsters._merge_ability_rows({'A08B': {'code': 'Ainf', 'levels': '1', 'DataA1': '1'}}, {}, {})
        self.assertNotIn('DataB1', result['A08B'])
        self.assertEqual(result['A08B']['DataA1'], '1')
        self.assertNotIn('护甲加成5点', monsters._actual_ability_effect_text(result['A08B']))
        result = towers._merge_effective_ability_rows({'A06W': {'code': 'AHtc'}}, {})
        self.assertNotIn('Cost1', result['A06W'])

    def test_constant_array_resolution_requires_all_assignments_zero(self):
        towers.extract_script_rule_fields('set Ez[BT]=0\n')
        self.assertEqual(towers.humanize_formula('Ez[1]*250.'), '0乘250')
        towers.extract_script_rule_fields('set Ez[BT]=0\nset Ez[1]=2\n')
        self.assertIn('玩家系数', towers.humanize_formula('Ez[1]*250.'))
        towers.extract_script_rule_fields('')


if __name__ == '__main__':
    unittest.main()
