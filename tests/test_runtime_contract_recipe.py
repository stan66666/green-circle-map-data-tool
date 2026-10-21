import sys,json,hashlib,tempfile,unittest,copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from runtime_contract_recipe import materialize_runtime_recipe,digest
class RuntimeRecipeTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.script='function Own takes nothing returns nothing\ncall UnitDamageTarget(u,t,70,true,false,a,d,w)\nendfunction\n';(self.root/'war3map.j').write_bytes(self.script.encode());self.sha='a'*64
  self.recipe={'schemaVersion':1,'kind':'approved_map_interpretation_recipe','originalMapSha256':self.sha,'sourceMemberSha256':hashlib.sha256(self.script.encode()).hexdigest(),'base':{},'supplement':{}}
 def tearDown(self):self.temp.cleanup()
 def run_recipe(self):return materialize_runtime_recipe(self.recipe,self.root,self.sha)
 def test_version_and_member_hash_are_mandatory(self):
  with self.assertRaisesRegex(ValueError,'cross_map'):materialize_runtime_recipe(self.recipe,self.root,'b'*64)
  (self.root/'war3map.j').write_bytes(self.script.replace('70','71').encode())
  with self.assertRaisesRegex(ValueError,'member_hash'):self.run_recipe()
 def test_operation_inputs_are_read_from_own_script_and_tamper_rejected(self):
  node={'line':2,'source':self.script.splitlines()[1],'kind':'call','callee':'UnitDamageTarget','arguments':['u','t','70','true','false','a','d','w'],'controlContext':[]}
  self.recipe['base']['operation']={'$mapSourceNode':{'line':2,'keys':list(node),'metadata':{'line':2,'kind':'call','controlContext':[]},'expectedNodeSha256':digest(node)}}
  value=self.run_recipe();self.assertEqual(value['base']['operation'],node);self.assertEqual(value['materialization']['sourceNodesVerified'],1)
  self.recipe['base']['operation']['$mapSourceNode']['expectedNodeSha256']='0'*64
  with self.assertRaisesRegex(ValueError,'node_mismatch'):self.run_recipe()
 def test_native_text_quotes_and_exact_typed_value_hash(self):
  text='[A001]\nUbertip="Own effect"\n';(self.root/'Units__AbilityStrings.txt').write_bytes(text.encode());e={'member':'Units\\AbilityStrings.txt','memberSha256':hashlib.sha256(text.encode()).hexdigest(),'section':'A001','field':'Ubertip'}
  self.recipe['base']['description']={'$mapFieldValue':{'evidence':e,'expectedValueSha256':digest('"Own effect"')}}
  self.assertEqual(self.run_recipe()['base']['description'],'"Own effect"')
  self.recipe['base']['description']['$mapFieldValue']['expectedValueSha256']=digest('Own effect')
  with self.assertRaisesRegex(ValueError,'value_mismatch'):self.run_recipe()
 def test_formula_input_mutation_cannot_become_a_confirmed_value(self):
  self.recipe['base']['operation']={'$mapSourceNode':{'line':2,'keys':['line','source','kind','callee','arguments','controlContext'],'metadata':{'line':2,'kind':'call','controlContext':[]},'expectedNodeSha256':digest({'line':2,'source':self.script.splitlines()[1],'kind':'call','callee':'UnitDamageTarget','arguments':['u','t','71','true','false','a','d','w'],'controlContext':[]})}}
  with self.assertRaisesRegex(ValueError,'node_mismatch'):self.run_recipe()
if __name__=='__main__':unittest.main()
