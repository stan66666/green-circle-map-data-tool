import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import build_player_tower_modules as towers
import build_pet_repository as pets


class SupplementTests(unittest.TestCase):
    def test_button_costs_keep_off_and_all_states(self):
        tip = '|cffffcc00点金|r[关闭]不消耗魔法,点金[开启]--消耗魔法6点魔法,点金[加强]--消耗魔法9点魔法,点金[超强]--消耗魔法12点魔法'
        fields = towers._actual_skill_fields(['A0NC'], {}, {'A0NC': {'tip': tip}}, {}, {})
        self.assertEqual(fields['resource_cost'], '按钮说明（各状态）：关闭：0点魔法、开启：6点魔法、加强：9点魔法、超强：12点魔法')
        self.assertEqual(towers._button_state_resource_cost('技能[等级1]需要450力量'), '')
        self.assertEqual(towers._button_state_resource_cost('技能[关闭]不消耗魔法,技能[开启]未说明'), '')

    def test_mana_level_rule_preserves_integer_arithmetic_and_evidence(self):
        rules = towers.extract_script_rule_fields('call SetUnitAbilityLevelSwapped($41303256,GetAttacker(),R2I(GetUnitStateSwap(UNIT_STATE_MANA,GetAttacker()))/40)')
        self.assertIn('整数商', rules['A02V']['effect'])
        self.assertEqual(rules['A02V']['_source_lines'], ['1'])

    def test_missing_random_branch_is_unknown_not_synthetic(self):
        branches = pets._random_branches('n08F', {}, '')
        self.assertEqual(len(branches), 2)
        self.assertTrue(all(branch['needsManualReview'] for branch in branches))
        self.assertTrue(all('未找到' in row['effect'] for branch in branches for row in branch['candyLevels']))

    def test_bash_candy_increases_attack_without_promoting_skill(self):
        script = '''if m0($6E303846,GetOwningPlayer(GetTriggerUnit()))>=1 then
if LV[GetConvertedPlayerId(GetTriggerPlayer())]==1 then
call IncUnitAbilityLevelSwapped($41305341,R2[1])
call IncUnitAbilityLevelSwapped($41305536,R2[1])
else
call SetUnitState(R2[1],ConvertUnitState(18),I2R(Kq[GetConvertedPlayerId(GetTriggerPlayer())]*200))
endif
if m0($6E303846,GetTriggerPlayer())==1 then
call IncUnitAbilityLevelSwapped($41305341,GetTriggerUnit())
endif
'''
        branch = pets._random_branches('n08F', {'A0U6': {'levels': '5', 'DataA1': '100', 'DataC1': '20', 'Dur1': '0.2'}}, script)[1]
        self.assertEqual(branch['candyAbilityLevels'], [1, 1, 1, 1])
        self.assertEqual(branch['candyLevels'][-1]['effect'], '宠物累计增加2000点攻击力；技能保持1级')
        self.assertIn('无法据此确认', branch['conditionalEffect'])


if __name__ == '__main__':
    unittest.main()
