import { loadPrivateMapFixture } from '../../../../test/private-environment-inputs.js';
import { buildBeastmasterScriptPatch, applyBeastmasterScriptPatch } from '../jass-patch.js';
import { beastmasterConfigurationHash } from '../beastmaster-lock-service.js';
import profiles from '../../../../../config/beastmaster-verified-profiles.json' with {type:'json'};
const { source, evidence } = loadPrivateMapFixture('current');
const current=profiles.maps.find((m)=>m.name==='CURRENT_LOCAL_TEST')!;
describe('当前本机测试 Profile 与结构解析',()=>{
 it('V9.0.5 通过触发注册链定位 BQF 的两个位置，保留旧 Profile',()=>{
  const patch=buildBeastmasterScriptPatch(source,evidence);
  expect(patch.functionName).toBe('BQF');expect(patch.conditionName).toBe('BQE');expect(patch.registrationName).toBe('BQG');
  expect(patch.sites).toEqual([{site:1,sourceLine:29687},{site:2,sourceLine:29790}]);
  expect(patch.auxiliaryAbilityIds).toEqual(['A0MY','A0MZ']);expect(patch.pool).toHaveLength(18);
  expect(patch.replacementFunctionHash).toBe(current.replacementFunctionHash);
  expect(profiles.runtime.map((p)=>p.warcraftVersion)).toEqual(['1.27.0.52240','1.24.4.6387']);
  expect(profiles.runtime[1].contextMode).toBe('ESP');expect(profiles.runtime[1].stackReturnOffsets).toEqual([40,316]);
  expect(profiles.runtime[1].boolReturnType).toBe(8);expect(profiles.runtime[0].boolReturnType).toBe(0);
 });
 it('函数、结果变量与实际 rawcode 改名后仍按关系解析，不借用旧名称',()=>{
  const changed=source.toString().replaceAll('BQF','NewCaptureAction').replaceAll('BQE','NewCaptureCondition').replaceAll('BQG','NewCaptureRegistration')
   .replace(/\bIP\b/g,'FinalPetSkill').replaceAll('$6E30364E','$6E30394E').replaceAll('$6E303654','$6E303954')
   .replaceAll('$41304D4E','$4130394E').replaceAll('$4130534F','$4130394F');
  const patch=buildBeastmasterScriptPatch(Buffer.from(changed),{...evidence,beastmasterIds:['n09N','n09T'],captureAbilityId:'A09N',alchemySkillId:'A09O'});
  expect(patch.functionName).toBe('NewCaptureAction');expect(patch.resultVariable).toBe('FinalPetSkill');
  expect(patch.alchemySkillId).toBe('A09O');expect(patch.replacementFunction.toString()).toContain('GetSpellAbilityId()==$4130394E');
  expect(applyBeastmasterScriptPatch(Buffer.from(changed),patch).toString()).toContain('native BMSLGuardV1');
 });
 it('交换技能池位置后动态找到点金术的新 index',()=>{
  const changed=source.toString().replaceAll('$4130534F','$41303939').replaceAll('$41304D52','$4130534F').replaceAll('$41303939','$41304D52');
  const patch=buildBeastmasterScriptPatch(Buffer.from(changed),evidence);
  expect(patch.resultIndex).toBe(1);expect(patch.replacementFunction.toString()).toContain('set IP=1\r\nendif\r\nif IP==1 then');
 });
 it.each(['capture','pool','alchemy','auxiliary','tail','registration','duplicate'])('缺少或冲突 %s 时拒绝生成',kind=>{
  let text=source.toString();let facts={...evidence};
  if(kind==='capture') facts.captureAbilityId='A099';
  if(kind==='pool') text=text.replace('if IP==18 then','if IP==99 then');
  if(kind==='alchemy') facts.alchemySkillId='A099';
  if(kind==='auxiliary') facts.auxiliaryAbilityIds=[];
  if(kind==='tail') text=text.replace('call SetUnitOwner(GetSpellTargetUnit(),GetTriggerPlayer(),true)','call DoNothing()');
  if(kind==='registration') text=text.replace('call TriggerAddAction(eB,function BQF)','call DoNothing()');
  if(kind==='duplicate') text+='\r\n'+text.slice(text.indexOf('function BQG takes'),text.indexOf('function BQH takes')).replace('function BQG takes','function DuplicateRegistration takes');
  expect(()=>buildBeastmasterScriptPatch(Buffer.from(text),facts)).toThrow();
 });
 it('CONFIG HASH 包含每一项动态身份、schema、实体与补丁',()=>{
  const runtime=profiles.runtime[1],configuration={enabled:false,selectedSkillId:current.alchemySkillId};
  const identity={warcraftVersion:runtime.warcraftVersion,warcraftExeSha256:runtime.warcraftExeSha256,stormDllSha256:runtime.stormDllSha256,
   compatibilitySchema:2,beastmasterIds:current.beastmasterIds,captureAbilityId:current.captureAbilityId,alchemySkillId:current.alchemySkillId,
   alchemyResultIndex:current.resultIndex,patchSha256:current.replacementFunctionHash};
  const hash=(value=identity)=>beastmasterConfigurationHash('1.0.25',configuration,current.mapSha256,runtime.gameDllSha256,'native-components',value);
  for(const key of Object.keys(identity) as (keyof typeof identity)[]) {
   const next={...identity,[key]:Array.isArray(identity[key])?['n099','n098']:typeof identity[key]==='number'?99:'DIFFERENT'};
   expect(hash(next as typeof identity)).not.toBe(hash());
  }
 });
});
