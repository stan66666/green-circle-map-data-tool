import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from jass_static_graph import build_static_graph


def graph(text, source='mpq:j'):
    return build_static_graph([{'text':text,'sourceMember':source,'evidenceId':'e:j'}])


class StaticGraphTests(unittest.TestCase):
    def test_direct_call(self):
        g=graph('function A takes nothing returns nothing\ncall B()\nendfunction\nfunction B takes nothing returns nothing\nendfunction')
        self.assertTrue(any(e['kind']=='direct' and e['targetId'] for e in g['callEdges']))

    def test_callback_trigger_condition_action_timer(self):
        for native,expression in [('TriggerAddAction','t,function B'),('TriggerAddCondition','t,Condition(function B)'),('TimerStart','t,1.,true,function B'),('ForGroup','g,function B')]:
            with self.subTest(native=native):
                g=graph(f'function A takes nothing returns nothing\ncall {native}({expression})\nendfunction\nfunction B takes nothing returns boolean\nreturn true\nendfunction')
                self.assertTrue(any(e['kind']=='callback' for e in g['callEdges']))
                self.assertEqual(g['runtimeExecutionOrder'],'unknown')

    def test_dynamic_string_and_unknown(self):
        g=graph('function A takes nothing returns nothing\ncall ExecuteFunc("Secret")\ncall Unavailable()\ncall TimerStart(t,1.,true,cb)\nendfunction')
        self.assertGreaterEqual(len(g['unknownFacts']),3)
        self.assertEqual(g['coverageStatus'],'partial')

    def test_local_shadow_does_not_merge_global(self):
        g=graph('globals\ninteger x\nendglobals\nfunction A takes nothing returns nothing\nlocal integer x=1\nset x=x+1\nendfunction')
        f=g['functions'][0]
        self.assertEqual(f['globalReads'],[]);self.assertEqual(f['globalWrites'],[])
        self.assertTrue(all(d['scope']==f['functionId'] for d in f['variableDependencies']))

    def test_rename_with_same_structure_relationship(self):
        a=graph('function A takes nothing returns nothing\ncall B()\nendfunction\nfunction B takes nothing returns nothing\ncall RemoveUnit(u)\nendfunction')
        b=graph('function Z takes nothing returns nothing\ncall Y()\nendfunction\nfunction Y takes nothing returns nothing\ncall RemoveUnit(u)\nendfunction')
        self.assertEqual([f['matchingFingerprint'] for f in a['functions']],[f['matchingFingerprint'] for f in b['functions']])
        self.assertNotEqual(a['functions'][0]['functionId'],b['functions'][0]['functionId'])

    def test_changed_calls_and_cycles(self):
        a=graph('function A takes nothing returns nothing\ncall A()\nendfunction')
        b=graph('function A takes nothing returns nothing\ncall RemoveUnit(u)\nendfunction')
        self.assertNotEqual(a['functions'][0]['matchingFingerprint'],b['functions'][0]['matchingFingerprint'])
        self.assertEqual(a['callEdges'][0]['targetId'],a['functions'][0]['functionId'])

    def test_duplicate_scope_and_unterminated_preserved(self):
        source='function A takes nothing returns nothing\ncall A()\nendfunction\nfunction A takes nothing returns nothing\nendfunction'
        g=graph(source);self.assertTrue(g['unknownFacts']);self.assertEqual(len(g['functions']),2)
        self.assertTrue(graph('function Truncated takes nothing returns nothing')['unknownFacts'])
        g=build_static_graph([{'text':'function A takes nothing returns nothing\nendfunction','sourceMember':s,'evidenceId':s} for s in ['one','two']])
        self.assertNotEqual(*[f['functionId'] for f in g['functions']])

    def test_variables_arrays_constants_rawcodes_and_literals(self):
        g=graph('globals\nconstant integer CAP=10\ninteger array count\nendglobals\nfunction A takes integer i returns nothing\nset count[i]=CAP\ncall UnitAddAbility(u,\'A000\')\ncall ExecuteFunc("Hidden")\nendfunction')
        f=g['functions'][0];self.assertEqual(f['objectReferences'],['A000'])
        self.assertTrue(any(d['array'] for d in f['variableDependencies']))
        self.assertTrue(any(v['constant'] for v in g['globals']))
        self.assertIn('ExecuteFunc_string_dispatch',f['dynamicRisks'])

    def test_comment_string_not_executable(self):
        g=graph('globals\nstring x="function Fake takes nothing returns nothing"\nendglobals\n// call Secret()')
        self.assertEqual(g['functions'],[])


if __name__=='__main__':unittest.main()
