import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from script_semantics import ScriptIndex,operand_proofs,strip_comment


def proof(body, expression, scope='Test', prefix=''):
    script=prefix+'function '+scope+' takes nothing returns nothing\n'+body+'\nendfunction'
    index=ScriptIndex(script)
    line=next(i for i,s in enumerate(script.splitlines(),1) if s.startswith('call UnitDamageTarget'))
    return index.prove(expression,scope,line)


class ScriptSemanticsTests(unittest.TestCase):
    def alias(self,name,value):
        return proof(f'local attacktype {name} = {value}\ncall UnitDamageTarget(GetTriggerUnit(),GetSpellTargetUnit(),1.,true,false,{name},DAMAGE_TYPE_NORMAL,null)',name)
    def test_rename_same_constant(self):
        a=self.alias('first','ATTACK_TYPE_CHAOS');b=self.alias('second','ATTACK_TYPE_CHAOS')
        self.assertEqual(a['state'],'proven');self.assertEqual(a['canonical'],b['canonical'])
    def test_rename_different_constant(self):
        self.assertNotEqual(self.alias('first','ATTACK_TYPE_CHAOS')['canonical'],self.alias('second','ATTACK_TYPE_MAGIC')['canonical'])
    def test_center_same_binding(self):
        values=[]
        for name in ['first','second']:
            values.append(proof(f'local unit {name}=GetSpellTargetUnit()\ncall UnitDamageTarget(GetTriggerUnit(),{name},1.,true,false,ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL,null)',name)['canonical'])
        self.assertEqual(*values)
    def test_center_changed(self):
        a=proof('local unit center=GetSpellTargetUnit()\ncall UnitDamageTarget(center,center,1.,true,false,ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL,null)','center')
        b=proof('local unit center=GetTriggerUnit()\ncall UnitDamageTarget(center,center,1.,true,false,ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL,null)','center')
        self.assertNotEqual(a['canonical'],b['canonical'])
    def test_formula_ordered_ast_same(self):
        a=proof('local real amount=4.\ncall UnitDamageTarget(GetTriggerUnit(),GetSpellTargetUnit(),amount*2.,true,false,ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL,null)','amount*2.')
        b=proof('local real renamed=4.0\ncall UnitDamageTarget(GetTriggerUnit(),GetSpellTargetUnit(),(renamed * 2.0),true,false,ATTACK_TYPE_CHAOS,DAMAGE_TYPE_NORMAL,null)','(renamed * 2.0)')
        self.assertEqual(a['state'],'proven');self.assertEqual(a['canonical'],b['canonical'])
    def test_formula_different_ast(self):
        self.assertNotEqual(proof('call UnitDamageTarget(1.+2.)','1.+2.')['canonical'],proof('call UnitDamageTarget(1.-2.)','1.-2.')['canonical'])
    def test_unbound(self):
        self.assertEqual(proof('call UnitDamageTarget(missing)','missing')['state'],'unknown')
    def test_multiple_writes(self):
        self.assertEqual(proof('local real amount=1.\nset amount=2.\ncall UnitDamageTarget(amount)','amount')['state'],'unknown')
    def test_dynamic_write(self):
        self.assertEqual(proof('local real amount=GetRandomReal(0.,1.)\ncall ExecuteFunc("mutate")\ncall UnitDamageTarget(amount)','amount')['state'],'unknown')
    def test_scopes_do_not_merge(self):
        script='function One takes nothing returns nothing\nlocal real x=1.\ncall UnitDamageTarget(x)\nendfunction\nfunction Two takes nothing returns nothing\nlocal real x=2.\ncall UnitDamageTarget(x)\nendfunction'
        index=ScriptIndex(script)
        self.assertNotEqual(index.prove('x','One',3)['canonical'],index.prove('x','Two',7)['canonical'])
        self.assertEqual(index.prove('x')['state'],'unknown')
    def test_global_constant_and_runtime_mutation(self):
        prefix='globals\nattacktype choice=ATTACK_TYPE_CHAOS\nendglobals\n'
        self.assertEqual(proof('call UnitDamageTarget(choice)','choice',prefix=prefix)['state'],'proven')
        prefix+='function Mutate takes nothing returns nothing\nset choice=ATTACK_TYPE_MAGIC\nendfunction\n'
        self.assertEqual(proof('call UnitDamageTarget(choice)','choice',prefix=prefix)['state'],'unknown')
    def test_branch_array_cycle_callback_refused(self):
        for body in ['local real x\nif true then\nset x=1.\nendif','local real array x\nset x[1]=2.','local real x=y\nlocal real y=x','local real x=1.\ncall Mystery()']:
            with self.subTest(body=body):self.assertEqual(proof(body+'\ncall UnitDamageTarget(x)','x')['state'],'unknown')
    def test_use_before_write_and_invalid_location(self):
        index=ScriptIndex('function One takes nothing returns nothing\nlocal real x\ncall UnitDamageTarget(x)\nset x=1.\nendfunction')
        self.assertEqual(index.prove('x','One',3)['state'],'unknown')
        self.assertEqual(index.prove('x','One',999)['state'],'unknown')
    def test_raw_objects_are_not_modified(self):
        row={'sourceFunction':'One','sourceLine':3,'rawFormula':'x+2','formula':'label'}
        before=row.copy();self.assertEqual(operand_proofs(row,None)['$.rawFormula']['state'],'unknown');self.assertEqual(before,row)
    def test_comments_literals_and_non_algebraic_folding(self):
        self.assertEqual(strip_comment('call Mystery("// text") // comment'),'call Mystery("// text")')
        index=ScriptIndex('')
        self.assertNotEqual(index.expression('1.+2.','',1),index.expression('2.+1.','',1))
    def test_native_enum_name_shadowing_obeys_scope(self):
        value=proof('local attacktype ATTACK_TYPE_CHAOS=ATTACK_TYPE_MAGIC\ncall UnitDamageTarget(ATTACK_TYPE_CHAOS)','ATTACK_TYPE_CHAOS')
        self.assertEqual(value['canonical'],['literal','ATTACK_TYPE_MAGIC'])
    def test_native_function_name_shadowing_is_unknown(self):
        prefix='function GetTriggerUnit takes nothing returns unit\nreturn null\nendfunction\n'
        self.assertEqual(proof('call UnitDamageTarget(GetTriggerUnit())','GetTriggerUnit()',prefix=prefix)['state'],'unknown')
    def test_variable_substring_is_not_source_evidence(self):
        self.assertEqual(proof('local real x=1.\nlocal real xnext=2.\ncall UnitDamageTarget(xnext)','x')['state'],'unknown')
    def test_runtime_initializer_is_not_a_global_constant(self):
        self.assertEqual(proof('call UnitDamageTarget(choice)','choice',prefix='globals\nunit choice=GetTriggerUnit()\nendglobals\n')['state'],'unknown')
    def test_another_source_cannot_borrow_a_script_symbol(self):
        index=ScriptIndex('function One takes nothing returns nothing\nlocal real x=1.\ncall UnitDamageTarget(x)\nendfunction')
        row={'sourceFile':'war3map.w3u','sourceFunction':'One','sourceLine':3,'rawTarget':'x'}
        self.assertEqual(operand_proofs(row,index)['$.rawTarget']['state'],'unknown')
    def test_integer_and_real_division_have_distinct_canonical_asts(self):
        self.assertNotEqual(proof('call UnitDamageTarget(1/2)','1/2')['canonical'],proof('call UnitDamageTarget(1./2.)','1./2.')['canonical'])
    def test_implicit_numeric_coercion_and_radix_are_unknown(self):
        for body in ['local real x=1','local integer x=1.','local integer x=010','local real x=1.0000000001']:
            self.assertEqual(proof(body+'\ncall UnitDamageTarget(x)','x')['state'],'unknown')
    def test_native_signature_not_invented(self):
        self.assertEqual(proof('local unit x=GetTriggerUnit(1.)\ncall UnitDamageTarget(x)','x')['state'],'unknown')
    def test_rawcode_hex_and_constant_alias_are_equal(self):
        a=proof("local integer x='A001'\ncall UnitDamageTarget(x)",'x')
        b=proof('local integer x=$41303031\ncall UnitDamageTarget(x)','x')
        self.assertEqual(a['state'],'proven');self.assertEqual(a['canonical'],b['canonical'])
    def test_invalid_or_implicitly_promoted_expression_is_unknown(self):
        for expression in ['true+1','1 and true','1+1.','not 1']:
            self.assertEqual(proof('call UnitDamageTarget('+expression+')',expression)['state'],'unknown')

if __name__=='__main__':unittest.main()
