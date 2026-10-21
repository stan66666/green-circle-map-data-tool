import sys
import unittest
from collections import Counter
from fractions import Fraction
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools'))
from random_integer_expression import integer_random_expression, integer_random_condition, outcome_probability
import build_monster_repository as monster

class RandomIntegerExpressionTest(unittest.TestCase):
    def test_preserves_both_draws_and_exact_biased_weights(self):
        model=integer_random_expression('1+ModuloInteger(GetRandomInt(0,4)+GetRandomInt(0,4),3)')
        observed=Counter(1+(a+b)%3 for a in range(5) for b in range(5))
        self.assertEqual(model['drawCount'],2)
        self.assertEqual(model['weights'],[observed[n] for n in range(1,4)])
        self.assertEqual(outcome_probability(model,1),Fraction(observed[1],25))
        self.assertNotEqual(outcome_probability(model,1),Fraction(1,3))
        self.assertFalse(model['runtimeCertified'])

    def test_recognizes_declarations_without_renaming_variables_or_version_rules(self):
        for size,width in [(18,15300),(16,16000),(2,15300),(50,16000)]:
            model=integer_random_expression(f'1+ModuloInteger(GetRandomInt(0,{width-1})+GetRandomInt(0,{width-1}),{size})')
            self.assertTrue(all(outcome_probability(model,n)==Fraction(1,size) for n in range(1,size+1)))
            self.assertEqual(outcome_probability(model,0),0)
        for unsupported in ['2*GetRandomInt(1,18)','1+ModuloInteger(GetRandomInt(-1,4)+GetRandomInt(0,4),3)','GetRandomInt(level,18)','GetRandomInt(4,1)']:
            self.assertIsNone(integer_random_expression(unsupported))
        self.assertIsNone(integer_random_condition('if 2*GetRandomInt(1,2)==1 then'))

    def test_equivalent_pool_members_do_not_erase_rng_consumption(self):
        direct=integer_random_expression('GetRandomInt(1,18)')
        modulo=integer_random_expression('1+ModuloInteger(GetRandomInt(0,15299)+GetRandomInt(0,15299),18)')
        self.assertEqual(outcome_probability(direct,1),outcome_probability(modulo,1))
        self.assertNotEqual(direct['drawCount'],modulo['drawCount'])

    def test_unknown_random_assignment_cannot_borrow_later_branches(self):
        action={'startLine':10,'lines':['set roll=GetRandomInt(1,2)','set roll=OtherRandom()','if roll==1 then','endif','if roll==2 then','endif']}
        self.assertEqual(monster._random_roll_segments(action),[])

    def test_local_integer_initializers_preserve_complete_expression_and_provenance(self):
        for expression in ['GetRandomInt(1,2)', '1+ModuloInteger(GetRandomInt(0,4)+GetRandomInt(0,4),2)']:
            with self.subTest(expression=expression):
                statement = f'  local integer IQ = {expression} // map source'
                action = {'startLine': 40, 'lines': [statement, 'if IQ==1 then', 'endif', 'if IQ==2 then', 'endif']}
                segment, = monster._random_roll_segments(action)
                model = segment['randomModel']
                self.assertEqual(segment['variable'], 'IQ')
                self.assertEqual(segment['branchCount'], 2)
                self.assertEqual(model['expression'], expression)
                self.assertEqual(model['drawCount'], expression.count('GetRandomInt'))
                self.assertFalse(model['runtimeCertified'])
                coverage, declarations, unread = monster._capture_extraction_coverage(action, [{'roll':1},{'roll':2}], [])
                self.assertEqual(coverage['randomSkillPool']['status'], 'read')
                self.assertEqual(unread, [])
                self.assertEqual(declarations[0]['expression'], expression)
                self.assertEqual(declarations[0]['assignmentExpression'], statement.strip())
                self.assertEqual(declarations[0]['variable'], 'IQ')
                self.assertEqual(declarations[0]['sourceFile'], 'war3map.j')
                self.assertEqual(declarations[0]['sourceLine'], 40)

    def test_local_initializer_is_stopped_by_later_known_or_unknown_assignment(self):
        for overwrite in ['set roll=OtherRandom()', 'set roll=2', 'local integer roll',
                          'local integer roll=OtherRandom()', 'local integer roll=GetRandomInt(1,2)+1']:
            with self.subTest(overwrite=overwrite):
                action = {'lines':['local integer roll=GetRandomInt(1,2)', overwrite,
                                   'if roll==1 then','endif','if roll==2 then','endif']}
                self.assertEqual(monster._random_roll_segments(action), [])
        action = {'lines':['local integer roll=GetRandomInt(1,2)', 'if roll==1 then','endif',
                           'set roll=GetRandomInt(1,3)', 'if roll==2 then','endif']}
        first, second = monster._random_roll_segments(action)
        self.assertEqual((first['end'],first['upper'],first['branchCount']), (3,2,1))
        self.assertEqual((second['start'],second['upper'],second['branchCount']), (3,3,1))

    def test_local_random_roll_cannot_borrow_another_function_scope(self):
        action = {'lines':['function First takes nothing returns nothing',
                           'local integer roll=GetRandomInt(1,2)', 'endfunction',
                           'function Second takes nothing returns nothing',
                           'if roll==1 then','endif','if roll==2 then','endif','endfunction']}
        self.assertEqual(monster._random_roll_segments(action), [])
        action['lines'][2:2] = ['if roll==1 then','endif']
        first, = monster._random_roll_segments(action)
        self.assertEqual(first['branchCount'], 1)
        self.assertEqual(first['end'], 4)

    def test_local_initializer_and_branch_syntax_do_not_accept_prefixes(self):
        invalid = ['local real roll=GetRandomInt(1,2)', 'local integer array roll=GetRandomInt(1,2)',
                   'local integer roll=GetRandomInt(1,2)+1', 'local integer roll=GetRandomInt(1,2) call Other()',
                   'local integer roll=GetRandomInt(1,2) suffix', 'local integer roll=GetRandomInt(1,2)\nset other=1',
                   'call Other("local integer roll=GetRandomInt(1,2)")',
                   'local integer roll=GetRandomInt(1,2.0)', 'local integer roll=GetRandomInt(1,2e1)']
        for declaration in invalid:
            with self.subTest(declaration=declaration):
                action = {'startLine':10,'lines':[declaration,'if roll==1 then','endif','if roll==2 then','endif']}
                self.assertEqual(monster._random_roll_segments(action), [])
                coverage, declarations, unread = monster._capture_extraction_coverage(action, [], [])
                self.assertEqual(declarations, [])
                self.assertEqual(unread, [10])
                self.assertEqual(coverage['randomSkillPool']['status'], 'partial')
        for branch in ['if roll==1+1 then', 'if roll==1 and Other() then',
                       'if roll==1 then call Other()', 'call Other("if roll==1 then")', 'if roll==1 then_suffix']:
            with self.subTest(branch=branch):
                self.assertEqual(monster._random_roll_segments({'lines':['local integer roll=GetRandomInt(1,2)',branch]}), [])

    def test_upgrade_branches_bind_both_alternatives(self):
        for expression in ['GetRandomInt(1,2)','1+ModuloInteger(GetRandomInt(0,15299)+GetRandomInt(0,15299),2)']:
            action={'lines':[f'if {expression}==1 then','call SetPlayerTechResearchedSwap($52303135,1,GetTriggerPlayer())','else','call SetPlayerTechResearchedSwap($52303137,1,GetTriggerPlayer())','endif']}
            self.assertEqual(monster._upgrade_choice_pairs(action),[('R015','R017')])

    def test_complete_literal_condition_and_production_text_keep_provenance(self):
        expression = '1+ModuloInteger(GetRandomInt(0,4)+GetRandomInt(0,4),3)'
        for prefix, suffix in [('', ''), ('if ', ' then'), ('elseif ((', ')) then // source comment')]:
            condition = f'{prefix}{expression}==2{suffix}'
            model, outcome = integer_random_condition(condition)
            self.assertEqual(outcome_probability(model, outcome), Fraction(9, 25))
            self.assertEqual(model['expression'], expression)
            self.assertEqual(model['conditionExpression'], condition)
            self.assertEqual(model['drawCount'], 2)
            self.assertFalse(model['runtimeCertified'])
            self.assertEqual(monster._talent_chance_text('fumo', condition, False), '9/25（静态抽样模型）')
        self.assertEqual(monster._talent_chance_text('fumo', 'if GetRandomInt(1,2)==3 then', False), '0/1（静态抽样模型）')

    def test_rejects_complete_unsupported_rhs_instead_of_publishing_a_prefix_probability(self):
        expressions = ['GetRandomInt(1,2)', '1+ModuloInteger(GetRandomInt(0,4)+GetRandomInt(0,4),3)']
        suffixes = ['1+2', '1+1', '1-1', '1*2', '1/2', '1.0', '1e2', '1E-2', '1foo', '1==1',
                    'OtherFunction(1)', 'GetRandomInt(1,2)', '(1+1)', '(1)', '0x1', '$1', '1,2',
                    '1 and true', '1 or GetRandomInt(1,2)==2']
        for expression in expressions:
            for rhs in suffixes:
                with self.subTest(expression=expression, rhs=rhs):
                    condition = f'if {expression}=={rhs} then'
                    self.assertIsNone(integer_random_condition(condition))
                    self.assertEqual(monster._talent_chance_text('fumo', condition, False), '随机条件需要人工核对')

    def test_rejects_unsupported_lhs_boolean_functions_tokens_and_unbalanced_wrappers(self):
        conditions = [
            'if 2*GetRandomInt(1,2)==1 then', 'if 1+GetRandomInt(1,2)==1 then',
            'if not GetRandomInt(1,2)==1 then', 'if Wrapper(GetRandomInt(1,2)==1) then',
            'if true and GetRandomInt(1,2)==1 then', 'if GetRandomInt(1,2)==1 and true then',
            'if GetRandomInt(1,2)==1 or GetRandomInt(1,2)==2 then',
            'if (GetRandomInt(1,2)==1) and true then',
            'if GetRandomInt(1,2)!=1 then', 'if GetRandomInt(1,2)<=1 then',
            'if GetRandomInt(1,2)==1 then call DoOtherWork()',
            'if GetRandomInt(1,2)==1 then_suffix', 'call GetRandomInt(1,2)==1',
            'if GetRandomInt(1,2)==1', 'if (GetRandomInt(1,2)==1 then',
            'if GetRandomInt(1,2)==1) then', 'if ((GetRandomInt(1,2)==1) then',
            'if GetRandomInt(1,2)==1\nthen', 'if GetRandomInt(1,2)==١ then',
            'if GetRandomInt(1,2)==1 then // comment\ncall OtherWork()',
            'if GetRandomInt(1,2)==' + '9'*5000 + ' then',
            'if GetRandomInt(level,2)==1 then', 'if GetRandomInt(2,1)==1 then',
        ]
        for condition in conditions:
            with self.subTest(condition=condition):
                self.assertIsNone(integer_random_condition(condition))

    def test_signed_integer_and_modulo_overflow_bounds(self):
        for lower, upper, expected in [(-2147483648, -2147483648, -2147483648),
                                       (2147483647, 2147483647, 2147483647), (-2, 2, -1)]:
            model, outcome = integer_random_condition(f'if GetRandomInt({lower},{upper})=={expected} then')
            self.assertEqual(outcome_probability(model, outcome), Fraction(1, upper-lower+1))
        unsupported = [
            'GetRandomInt(-2147483649,0)', 'GetRandomInt(0,2147483648)',
            'ModuloInteger(GetRandomInt(0,2147483647)+GetRandomInt(0,1),3)',
            '2147483647+ModuloInteger(GetRandomInt(0,1)+GetRandomInt(0,1),2)',
            '-2147483649+ModuloInteger(GetRandomInt(0,1)+GetRandomInt(0,1),2)',
            'ModuloInteger(GetRandomInt(0,1)+GetRandomInt(0,1),0)',
            'ModuloInteger(GetRandomInt(0,1)+GetRandomInt(0,1),1025)',
            'ModuloInteger(GetRandomInt(-1,1)+GetRandomInt(0,1),2)',
            'ModuloInteger(GetRandomInt(2,1)+GetRandomInt(0,1),2)',
        ]
        for expression in unsupported:
            with self.subTest(expression=expression):
                self.assertIsNone(integer_random_expression(expression))
                self.assertIsNone(integer_random_condition(f'if {expression}==1 then'))
        self.assertIsNone(integer_random_condition('if GetRandomInt(1,2)==2147483648 then'))
        self.assertIsNone(integer_random_expression('GetRandomInt(0,' + '9'*5000 + ')'))

    def test_small_supported_models_equal_exhaustive_counts_at_all_outcomes(self):
        # Different minima, widths, moduli and offsets exercise biased and uniform cases.
        for a0, a1, b0, b1 in [(0, 4, 0, 4), (1, 3, 2, 5), (0, 0, 1, 1), (2, 7, 0, 2)]:
            for modulus in [1, 2, 3, 5, 8]:
                for offset in [-2, 0, 1]:
                    expression = f'{offset}+ModuloInteger(GetRandomInt({a0},{a1})+GetRandomInt({b0},{b1}),{modulus})'
                    counts = Counter(offset+(a+b)%modulus for a in range(a0, a1+1) for b in range(b0, b1+1))
                    for outcome in range(offset-1, offset+modulus+1):
                        model, right = integer_random_condition(f'if {expression}=={outcome} then')
                        self.assertEqual(outcome_probability(model, right), Fraction(counts[outcome], (a1-a0+1)*(b1-b0+1)))

    def test_unsupported_conditions_remain_reviewable_in_production_consumers(self):
        for condition in ['if GetRandomInt(1,2)==1+2 then',
                          'if 1+ModuloInteger(GetRandomInt(0,4)+GetRandomInt(0,4),3)==1+1 then',
                          'if GetRandomInt(1,2)==1 and OtherCondition() then']:
            action = {'startLine': 30, 'lines': [condition,
                      'call UnitAddAbilityBJ($41303031,GetSpellTargetUnit())',
                      'call DisplayTextToPlayer(p,0,0,"该随从拥有1级加速天赋")', 'endif']}
            with self.subTest(condition=condition):
                talent = monster._random_talents('fumo', action, {})[0]
                self.assertEqual(talent['chanceText'], '随机条件需要人工核对')
                self.assertTrue(talent['needsManualReview'])
                self.assertEqual(talent['conditionExpression'], condition)
                self.assertIsNone(talent['randomDeclaration'])
                self.assertEqual((talent['sourceFile'], talent['sourceLine']), ('war3map.j', 30))
                coverage, declarations, unread = monster._capture_extraction_coverage(action, [], [])
                self.assertEqual(declarations, [])
                self.assertEqual(unread, [30])
                self.assertEqual(coverage['randomTalents']['status'], 'partial')
                self.assertEqual(monster._upgrade_choice_pairs({'lines':[condition,
                    'call SetPlayerTechResearchedSwap($52303135,1,GetTriggerPlayer())', 'else',
                    'call SetPlayerTechResearchedSwap($52303137,1,GetTriggerPlayer())','endif']}), [])

    def test_targeted_consumer_validates_its_entire_explicit_compound_contract(self):
        condition = 'if GetRandomInt(1,3)==1 and GetUnitTypeId(GetSpellTargetUnit())==$68303758 then'
        model, expected = monster._targeted_random_condition(condition)
        self.assertEqual(outcome_probability(model, expected), Fraction(1, 3))
        self.assertEqual(model['conditionExpression'], condition)
        self.assertEqual(model['conditionScope'], 'given_literal_spell_target_unit_type')
        self.assertEqual(model['targetUnitLiteral'], '$68303758')
        self.assertEqual(model['drawCount'], 1)
        self.assertIsNone(integer_random_condition(condition))
        self.assertEqual(monster._talent_chance_text('fumo', condition, False), '随机条件需要人工核对')
        for unsupported in [condition.replace('==1 and', '==1+1 and'),
                            condition.replace('==1 and', '==1 or'),
                            condition.replace(' then', ' and true then'),
                            condition.replace(' then', ' or GetRandomInt(1,2)==1 then'),
                            condition.replace('$68303758', '$68303758+1'),
                            condition.replace('GetUnitTypeId(GetSpellTargetUnit())', 'OtherFunction()')]:
            with self.subTest(condition=unsupported):
                self.assertIsNone(monster._targeted_random_condition(unsupported))
                coverage, declarations, unread = monster._capture_extraction_coverage({'startLine':10, 'lines':[unsupported]}, [], [])
                self.assertEqual(declarations, [])
                self.assertEqual(unread, [10])

if __name__=='__main__':unittest.main()
