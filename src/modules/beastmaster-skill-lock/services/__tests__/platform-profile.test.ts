import { loadPrivateMapFixture } from '../../../../test/private-environment-inputs.js';
import { buildBeastmasterScriptPatch, applyBeastmasterScriptPatch, beastmasterNativeDeclaration, sha256 } from '../jass-patch.js';
import profiles from '../../../../../config/beastmaster-verified-profiles.json' with {type:'json'};
const { source, evidence } = loadPrivateMapFixture('platform');
const profile=profiles.maps.find((m)=>m.name==='CURRENT_PLATFORM_TEST')!;
describe('平台 V9.0.8 精确地图适配',()=>{
 it('实际捕获链、两个最终结果位置与旧 Profile 一并验证',()=>{
  const patch=buildBeastmasterScriptPatch(source,evidence);
  expect(patch.functionName).toBe('BQY');expect(patch.conditionName).toBe('BQX');expect(patch.registrationName).toBe('BQZ');
  expect(patch.sites).toEqual([{site:1,sourceLine:30023},{site:2,sourceLine:30126}]);
  expect(patch.beastmasterIds).toEqual(['n06N','n06T']);expect(patch.captureAbilityId).toBe('A0MN');expect(patch.alchemySkillId).toBe('A0SO');
  expect(patch.poolSize).toBe(18);expect(patch.resultIndex).toBe(16);expect(patch.auxiliaryIndex).toBe(7);expect(patch.auxiliaryAbilityIds).toEqual(['A0MY','A0MZ']);
  expect(profile.runtimeProfile).toBe('CURRENT_LOCAL_TEST');expect(patch.replacementFunctionHash).toBe(profile.replacementFunctionHash);
  expect(profiles.maps.map((m)=>m.mapVersion)).toEqual(['V9.0.1','V9.0.5','V9.0.8']);
 });
 it('保持原 RNG、临时目标和所有其它函数字节，补丁范围只有目标函数及 native 声明',()=>{
  const patch=buildBeastmasterScriptPatch(source,evidence), applied=applyBeastmasterScriptPatch(source,patch);
  const original=patch.originalFunction.toString(), replacement=patch.replacementFunction.toString();
  const rolls=original.match(/^set IP=1\+ModuloInteger\(GetRandomInt\(0,15299\)\+GetRandomInt\(0,15299\),18\)$/gm)!;
  expect(rolls).toHaveLength(2);expect(replacement.match(/^set IP=1\+ModuloInteger\(GetRandomInt\(0,15299\)\+GetRandomInt\(0,15299\),18\)$/gm)).toEqual(rolls);
  expect(replacement.match(/^set Qt=GetSpellTargetUnit\(\)$/gm)).toEqual(original.match(/^set Qt=GetSpellTargetUnit\(\)$/gm));
  const restored=applied.toString().replace(replacement,original).replace((source.includes(Buffer.from('\r\n'))?'\r\n':'\n')+beastmasterNativeDeclaration,'');
  expect(Buffer.from(restored).equals(source)).toBe(true);expect(sha256(source)).toBe(profile.scriptSha256);
 });
 it('拒绝第二个 RNG 范围或宠物状态链断裂，不放宽结构门禁',()=>{
  const text=source.toString(), roll='set IP=1+ModuloInteger(GetRandomInt(0,15299)+GetRandomInt(0,15299),18)';
  const second=text.indexOf(roll,text.indexOf(roll)+1);
  const conflict=text.slice(0,second)+text.slice(second).replace(roll,roll.replace(',18)',',19)'));
  expect(()=>buildBeastmasterScriptPatch(Buffer.from(conflict),evidence)).toThrow('RANDOM_RESULT_SITES_MISMATCH');
  expect(()=>buildBeastmasterScriptPatch(Buffer.from(text.replace('call SetUnitUserData(IX,1)','call DoNothing()')),evidence)).toThrow('CAPTURE_TRIGGER_ACTION_AND_STATE_FLOW_NOT_UNIQUE');
 });
});
