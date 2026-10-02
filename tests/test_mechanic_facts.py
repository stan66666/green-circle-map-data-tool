import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from build_coverage_facts import UnknownBuilder
from jass_static_graph import build_static_graph
from build_mechanic_facts import interpret_graph, formula


def interpret(body,params='nothing',name='F',prefix=''):
    text=prefix+f'function {name} takes {params} returns nothing\n{body}\nendfunction'
    graph=build_static_graph([{'text':text,'sourceMember':'mpq:j','evidenceId':'e:script'}])
    builder=UnknownBuilder('map:one','one',{})
    builder.script('mpq:j',text,'e:script');unknown=list(builder.facts.values())
    before=copy.deepcopy(unknown)
    result=interpret_graph(graph,'map:one',unknown,{'e:script':{}})
    assert before==unknown
    return result


class MechanicModelTests(unittest.TestCase):
    def test_parameter_change_same_identity(self):
        a=interpret('call BlzSetUnitArmor(u,10)','unit u')['mechanics'][0]
        b=interpret('call BlzSetUnitArmor(u,20)','unit u')['mechanics'][0]
        self.assertEqual(a['mechanicId'],b['mechanicId']);self.assertNotEqual(a['parameters'],b['parameters'])

    def test_variant_level_target_form_slot_condition_not_merged(self):
        samples=[interpret('call BlzSetUnitAttackCooldown(u,2,0)','unit u'),
                 interpret('call BlzSetUnitAttackCooldown(u,2,1)','unit u'),
                 interpret('if GetHeroLevel(u)==2 then\ncall BlzSetUnitAttackCooldown(u,2,0)\nendif','unit u'),
                 interpret('if GetHeroLevel(u)==3 then\ncall BlzSetUnitAttackCooldown(u,2,0)\nendif','unit u'),
                 interpret('call BlzSetUnitAttackCooldown(v,2,0)','unit v'),
                 interpret("if GetUnitTypeId(u)=='h000' then\ncall BlzSetUnitAttackCooldown(u,2,0)\nendif",'unit u'),
                 interpret("if GetUnitTypeId(u)=='h001' then\ncall BlzSetUnitAttackCooldown(u,2,0)\nendif",'unit u')]
        ids=[next(m['mechanicId'] for m in s['mechanics'] if m['operations'][0]['native']=='BlzSetUnitAttackCooldown') for s in samples]
        self.assertEqual(len(set(ids)),len(ids))

    def test_missing_evidence_never_known(self):
        g=build_static_graph([{'text':'function F takes nothing returns nothing\ncall RemoveUnit(u)\nendfunction','sourceMember':'j','evidenceId':'absent'}])
        result=interpret_graph(g,'map:one',[],{})
        self.assertTrue(all(m['coverageStatus']=='unknown' for m in result['mechanics']))
        self.assertEqual(result['resolutions'],[])

    def test_lineage_coverage_dependency_all_present(self):
        result=interpret('call BlzSetUnitArmor(u,10)','unit u')
        m=result['mechanics'][0]
        self.assertTrue(m['sourceEvidenceIds'] and m['lineage']['canonicalFactIds'] and m['dependencyFactIds'])
        self.assertEqual(m['coverageStatus'],'partial');self.assertEqual(m['playerEffectState'],'partial')
        self.assertTrue(m['ruleIdentity'] and m['ruleVersion'] and m['applicability'])

    def test_formula_fail_closed(self):
        for expression in [['2'],['x','+','3','*','level'],['-','2'],['value','[','i',']']]:
            self.assertNotEqual(formula(expression)['kind'],'unknown')
        self.assertEqual(formula(['x','?','1',':','2'])['kind'],'unknown')
        self.assertEqual(formula(['2','/','0'])['direction'],'unknown')
        self.assertEqual(formula(['Mystery','(','x',')'])['supported'],False)

    def test_nested_branch_else_and_sequence_preserved(self):
        result=interpret('if x>1 then\nif y==2 then\ncall RemoveUnit(u)\nendif\nelseif x==1 then\ncall RemoveUnit(v)\nelse\ncall RemoveUnit(w)\nendif')
        removes=[m for m in result['mechanics'] if m['operations'][0]['operationType']=='unit_remove']
        self.assertEqual(len(removes[0]['conditions']),2)
        self.assertEqual(removes[-1]['conditions'][0]['branch'],'else')
        self.assertIn('not',removes[-1]['conditions'][0]['tokens'])
        self.assertEqual([m['operations'][0]['sequence'] for m in removes],sorted(m['operations'][0]['sequence'] for m in removes))

    def test_loop_and_return_never_claim_runtime_order(self):
        r=interpret('loop\ncall RemoveUnit(u)\nexitwhen done\nendloop')
        self.assertTrue(all(m['executionOrder']=='unknown' and m['playerEffectState']=='unknown' for m in r['mechanics']))

    def test_no_evidence_or_unknown_deleted_by_resolution(self):
        r=interpret('call RemoveUnit(u)\ncall Mystery(u)')
        self.assertTrue(r['resolutions'])
        self.assertTrue(all(r['originalRetained'] for r in r['reconciliation']))
        self.assertTrue(all(r['coverageStatus']=='partial' and r['proof'] for r in r['resolutions']))
        self.assertTrue(any(o['operationType']=='unknown_operation' for o in r['operationCatalogue']))


if __name__=='__main__':unittest.main()
