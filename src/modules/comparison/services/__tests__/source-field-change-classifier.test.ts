import {describe,it,expect} from 'vitest';
import {classifySourceFieldChange,applyMonsterSourceFieldValidation} from '../source-field-change-classifier.js';
import {buildMonsterComparisonReport} from '../monster-comparison-service.js';
import {parseSourceSlk,heroSourceBindings,type SourceFieldIndex,type FieldWitness} from '@/modules/maps/services/source-field-witness.js';
import {snapshotExtractionIdentityMatches,historicalSourceProjectionReadable,currentSnapshotRules,snapshotIdentityMatches} from '../snapshot-identity.js';
import {resolveStoredMapEvidence} from '@/modules/maps/services/canonical-coverage-service.js';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import {createHash} from 'node:crypto';import os from 'node:os';import path from 'node:path';
const witness=(value:string,level?:number):FieldWitness=>({mapSha256:'a'.repeat(64),member:'Units\\UnitWeapons.slk',memberSha256:'b'.repeat(64),objectId:'H001',field:'cool1',value,line:1,level});
const index=(value:string|null):SourceFieldIndex=>({unit:()=>value===null?null:{...witness(value),mapSha256:(value==='1.6'?'c':'a').repeat(64)},ability:()=>value===null?null:{...witness(value),mapSha256:(value==='1.6'?'c':'a').repeat(64)},texts:()=>[],scriptRegions:()=>[],attackTypes:()=>null});
const change={identity:{entityId:'h001',skillId:null,fieldId:'unit.attack_interval'},scope:'塔' as const,skillName:null,field:'攻击间隔',oldValue:'2',newValue:'1.6',kind:'uncertain' as const,direction:'unknown' as const,note:null};
describe('paired original source classification',()=>{
 it.each([['HP','unit.life','Units\\UnitBalance.slk'],['def','unit.armor','Units\\UnitBalance.slk'],['spd','unit.movement','Units\\UnitBalance.slk'],['rangeN1','unit.weapon:1:attack_range','Units\\UnitWeapons.slk']])('rejects time units for a non-time numeric field: %s',(field,fieldId,member)=>{
  const a=index('100'),b=index('101');a.unit=()=>({...witness('100'),field,member});b.unit=()=>({...witness('101'),field,member,mapSha256:'c'.repeat(64)});
  const row=classifySourceFieldChange({...change,identity:{...change.identity,fieldId},oldValue:'100秒',newValue:'101秒'},a,b,false).changes[0];
  expect(row.assessment).toBe('needs_review');expect(row.sourceProof).toBeUndefined();
 });
 it.each([['0','100','confirmed_change'],['UNKNOWN','100','needs_review'],['_','0','needs_review']])('keeps actual zero and missing/default markers distinct: %s / %s',(before,after,assessment)=>{
  const a=index(before),b=index(after);a.unit=()=>({...witness(before),member:'Units\\UnitBalance.slk',field:'HP'});b.unit=()=>({...witness(after),member:'Units\\UnitBalance.slk',field:'HP',mapSha256:'c'.repeat(64)});
  expect(classifySourceFieldChange({...change,identity:{...change.identity,fieldId:'unit.life'},oldValue:before,newValue:after},a,b,false).changes[0].assessment).toBe(assessment);
 });
 it('does not borrow producer associations or stale proofs from a cloned monster report',()=>{
  const repository=(health:string)=>({schemaVersion:4,generatedFrom:'fresh_map_unpack',waves:[{waveNumber:1,candidates:[{monsterId:'n001',name:'测试怪物',health}]}]});
  const report=buildMonsterComparisonReport(repository('2'),repository('1.6')),copy=structuredClone(report),old=index('2'),now=index('1.6');
  old.unit=()=>({...witness('2'),objectId:'n001',field:'HP'});now.unit=()=>({...witness('1.6'),mapSha256:'c'.repeat(64),objectId:'n001',field:'HP'});
  const summary=()=>({confirmed:0,pending:0,parserCorrections:0,blockedCandidates:0,corrections:[]});
  copy.monsters[0].changes[0].identity={entityId:'n001',fieldId:'unit.life'};
  copy.monsters[0].changes[0].sourceProof={scope:'raw_attribute',runtimeEffect:'unknown',baseline:[old.unit('n001','unit.life',false)!],current:[now.unit('n001','unit.life',false)!]};
  applyMonsterSourceFieldValidation(copy,old,now,summary());expect(copy.monsters[0].changes[0]).toMatchObject({assessment:'needs_review'});expect(copy.monsters[0].changes[0].sourceProof).toBeUndefined();expect(copy.monsters[0].changes[0].identity).toBeUndefined();
  applyMonsterSourceFieldValidation(report,old,now,summary());expect(report.monsters[0].changes[0]).toMatchObject({assessment:'confirmed_change',sourceProof:{runtimeEffect:'unknown'}});
 });
 it('confirms independent original values without engine-effect certification',()=>{const c=classifySourceFieldChange(change,index('2'),index('1.6'),true).changes[0];expect(c.assessment).toBe('confirmed_change');expect(c.sourceProof?.runtimeEffect).toBe('unknown');});
 it.each([[null,'1.6'],['2',null],[null,null]])('keeps missing side %s/%s pending, never add/remove', (a,b)=>{const c=classifySourceFieldChange(change,index(a),index(b),true).changes[0];expect(c.kind).toBe('uncertain');expect(c.note).toContain('缺少');});
 it('retains weapon configuration changes without inferring permanent area attacks',()=>{
  const a=index('2'),b=index('1.6');a.unit=()=>({...witness('missile'),field:'weapTp1'});b.unit=()=>({...witness('msplash'),mapSha256:'c'.repeat(64),field:'weapTp1'});
  const row=classifySourceFieldChange({...change,identity:{...change.identity,fieldId:'unit.attack_mode'},field:'满级攻击方式',oldValue:'单体攻击',newValue:'范围攻击'},a,b,false).changes[0];
  expect(row.field).toBe('武器配置（攻击1）');expect(row.newValue).toBe('溅射配置');expect(row.sourceProof?.runtimeEffect).toBe('unknown');expect(row.note).toContain('技能激活');
 });
 it('rejects a mismatched combat object',()=>{const b=index('1.6');b.unit=()=>({...witness('1.6'),objectId:'H002'});expect(classifySourceFieldChange(change,index('2'),b,true).changes[0].assessment).toBe('needs_review');});
 it('source-equal projection corrections are not map changes',()=>{const r=classifySourceFieldChange(change,index('2'),index('2'),true);expect(r.changes).toEqual([]);expect(r.correction).toBeTruthy();});
 it('rejects conflicting values within the same original hash',()=>{const b=index('1.6');b.unit=()=>witness('1.6');expect(classifySourceFieldChange(change,index('2'),b,true).changes[0].assessment).toBe('needs_review');});
 it('does not pair different ability levels',()=>{const a=index('2'),b=index('1.6');a.ability=()=>witness('2',1);b.ability=()=>witness('1.6',2);const r=classifySourceFieldChange({...change,identity:{...change.identity,skillId:'A001',fieldId:'cooldown'},engineBinding:{abilityId:'A001',engineFields:['Cool1']}},a,b,true);expect(r.changes[0].assessment).toBe('needs_review');});
 it('source text proves only text and is paired by level',()=>{const a=index('2'),b=index('1.6');a.texts=()=>[{...witness('damage /2',1),objectId:'A001',field:'Ubertip'}];b.texts=()=>[{...witness('damage /3',1),mapSha256:'c'.repeat(64),objectId:'A001',field:'Ubertip'}];const r=classifySourceFieldChange({...change,identity:{...change.identity,skillId:'A001',fieldId:'description'}},a,b,true).changes[0];expect(r.sourceProof?.scope).toBe('map_text');expect(r.sourceProof?.runtimeEffect).toBe('unknown');});
 it('keeps the displayed skill level aligned with the paired source level',()=>{const a=index('2'),b=index('1.6');a.texts=()=>[1,2].map(level=>({...witness('old'+level,level),objectId:'A001',field:'Ubertip'}));b.texts=()=>[1,2].map(level=>({...witness('new'+level,level),mapSha256:'c'.repeat(64),objectId:'A001',field:'Ubertip'}));const rows=classifySourceFieldChange({...change,skillName:'技能[1级]',identity:{...change.identity,skillId:'A001',fieldId:'description'}},a,b,true).changes;expect(rows).toHaveLength(1);expect('skillName' in rows[0]&&rows[0].skillName).toBe('技能');expect(rows[0].sourceProof?.baseline.map(w=>w.level)).toEqual([1,2]);expect(rows[0].oldValue).toContain('2级：old2');});
 it('does not confirm a formula from text or from missing current extraction',()=>{const r=classifySourceFieldChange({...change,identity:{...change.identity,skillId:'A001',fieldId:'damage'},oldValue:'AGI*2',newValue:'未提取到'},index('2'),index('1.6'),true);expect(r.changes[0].assessment).toBe('needs_review');expect(r.changes[0].note).toContain('新版');});
 it('parses quoted semicolons without losing source coordinates',()=>{const t=parseSourceSlk('C;X1;Y1;K"unitID"\nC;X2;K"weapTp1"\nC;X1;Y2;K"h001"\nC;X2;K"text;quoted"');expect(t.get('h001')?.get('weapTp1')).toEqual({value:'text;quoted',line:4});});
 it('does not infer a combat binding from names or multiple roots',()=>{expect(heroSourceBindings("function F takes nothing returns nothing\nif GetUnitTypeId(u)=='h001' or GetUnitTypeId(u)=='h002' then\ncall CreateUnit(p,'H001',0,0,0)\nendif\nendfunction").size).toBe(0);});
 it('adapter edits do not invalidate unchanged extraction, all extraction boundaries remain',()=>{const rules=currentSnapshotRules(),sha='a'.repeat(64),identity={...rules,sourceSha256:sha,adapterSha256:'old'};expect(snapshotIdentityMatches(identity,sha,rules)).toBe(false);expect(snapshotExtractionIdentityMatches(identity,sha,rules)).toBe(true);for(const key of ['parserBuildSha256','factSchemaSha256','defaultsSha256','decisionSetSha256'] as const)expect(snapshotExtractionIdentityMatches({...identity,[key]:'old'},sha,rules)).toBe(false);expect(snapshotExtractionIdentityMatches(identity,'c'.repeat(64),rules)).toBe(false);});
 it('resolves a user filename only by full original hash and rejects foreign bytes/traversal',async()=>{const root=await mkdtemp(path.join(os.tmpdir(),'source-proof-'));try{await mkdir(path.join(root,'source'));const bytes=Buffer.from('original-map'),sha=createHash('sha256').update(bytes).digest('hex');await writeFile(path.join(root,'source/qcloud.w3x'),bytes);expect(await resolveStoredMapEvidence(root,'source/'+sha+'.w3x',sha)).toBe(path.join(root,'source/qcloud.w3x'));await expect(resolveStoredMapEvidence(root,'source/'+('b'.repeat(64))+'.w3x','b'.repeat(64))).rejects.toThrow();await expect(resolveStoredMapEvidence(root,'../escape','b'.repeat(64))).rejects.toThrow('unsafe_evidence_path');await writeFile(path.join(root,'source/'+sha+'.w3x'),Buffer.from('wrong-map'));await expect(resolveStoredMapEvidence(root,'source/'+sha+'.w3x',sha)).rejects.toThrow('original_map_hash_mismatch');}finally{if(!path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep))throw new Error('unsafe_test_cleanup');await rm(root,{recursive:true,force:true});}});
 it('allows compatible history only as source hints, never ignores same-parser schema/default drift',()=>{const rules=currentSnapshotRules(),sha='a'.repeat(64),old={...rules,sourceSha256:sha,parserVersion:'52',parserBuildSha256:'b'.repeat(64),defaultsSha256:'c'.repeat(64)};expect(historicalSourceProjectionReadable(old,sha,rules)).toBe(true);expect(snapshotExtractionIdentityMatches(old,sha,rules)).toBe(false);expect(historicalSourceProjectionReadable({...old,parserVersion:rules.parserVersion},sha,rules)).toBe(false);expect(historicalSourceProjectionReadable({...old,sourceSha256:'d'.repeat(64)},sha,rules)).toBe(false);});

 it('generates level values from source coordinates instead of direction-dependent projection labels',()=>{const a=index('2'),b=index('1.6');a.ability=()=>({...witness('2',1),objectId:'A001',field:'Cool1'});b.ability=()=>({...witness('1.6',1),objectId:'A001',field:'Cool1',mapSha256:'c'.repeat(64)});const r=classifySourceFieldChange({...change,identity:{...change.identity,skillId:'A001',fieldId:'cooldown'},oldValue:'2秒',newValue:'1.6秒',engineBinding:{abilityId:'A001',engineFields:['Cool1']}},a,b,true);expect(r.changes[0]).toMatchObject({oldValue:'2秒',newValue:'1.6秒'});});

});

describe('declared startup consumed by construction binding',()=>{
 const script=(startup:string,body="call CreateUnit(p,'H001',0,0,0)")=>`function ConditionA takes nothing returns boolean
return GetUnitTypeId(GetConstructedStructure())=='h001'
endfunction
function ActionA takes nothing returns nothing
${body}
endfunction
function Init takes nothing returns nothing
call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_CONSTRUCT_FINISH)
call TriggerAddCondition(t,Condition(function ConditionA))
call TriggerAddAction(t,function ActionA)
endfunction
function main takes nothing returns nothing
${startup}
endfunction`;
 it('does not use an unlocated or computed initializer as a combat configuration binding',()=>{
  expect(heroSourceBindings(script('')).size).toBe(0);expect(heroSourceBindings(script('call ExecuteFunc(name)')).size).toBe(0);
 });
 it('does not choose the last created form as the default combat unit',()=>{
  const r=heroSourceBindings(script('call ExecuteFunc("Init")',"call CreateUnit(p,'H001',0,0,0)\ncall CreateUnit(p,'H002',0,0,0)"));expect(r.get('h001')?.unitId).toBeNull();
 });
 it('consumes a unique literal startup declaration without certifying runtime attribution',()=>{
  const r=heroSourceBindings(script('call ExecuteFunc("Init")'));expect(r.get('h001')).toMatchObject({unitId:'H001',scope:'declared_construction_not_runtime_binding',startupPath:[{from:'main',target:'Init',kind:'literal_execute_func'}]});
 });
});
