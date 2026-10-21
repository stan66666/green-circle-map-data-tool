import {ownerFamilyCollision} from '../../__tests__/fixtures/source-hint-fixture.js';
import {createHash} from 'node:crypto';
import type {ActualMapEvidenceDocument} from '../../types/map-artifact.js';
import {describe,it,expect} from 'vitest';
import {reconcileSourceChanges,parseSourceCells,type SourceInventory} from '../source-change-reconciliation.js';
import type {FieldWitness} from '@/modules/maps/services/source-field-witness.js';
const slk=(value:string)=>`ID;PWXL;N;E\nC;X1;Y1;K"unitID"\nC;X2;K"cool1"\nC;X1;Y2;K"h001"\nC;X2;K"${value}"\nE`;
const inventory=(value:string,sha='a'.repeat(64)):SourceInventory=>({mapSha256:sha,members:[{key:'1:2:0:0',name:'Units\\UnitWeapons.slk',storedHash:'x',decodedHash:createHash('sha256').update(slk(value)).digest('hex'),readStatus:'read_ok',bytes:Buffer.from(slk(value))}]});
describe('original source change reconciliation',()=>{
 it.each([false,true])('retains HP numeric format evidence without reintroducing a confirmed supplement, reverse=%s',reverse=>{
  const a=inventory('100'),b=inventory('100.0','b'.repeat(64));
  for(const side of [a,b]){side.members[0].name='Units\\UnitBalance.slk';side.members[0].bytes=Buffer.from(slk(side===a?'100':'100.0').replace('cool1','HP'));}
  const r=reconcileSourceChanges(...(reverse?[b,a]:[a,b]) as [SourceInventory,SourceInventory]);
  expect(r.fields[0]).toMatchObject({field:'HP',oldValue:reverse?'100.0':'100',newValue:reverse?'100':'100.0',assessment:'technical_equivalent'});
  expect(r.summary.additionalConfirmed).toBe(0);expect(r.fields[0].baseline?.value).toBe(reverse?'100.0':'100');
 });
 it('carries declared startup targets through the production reconciliation result without certifying execution',()=>{
  const text='function Init takes nothing returns nothing\nendfunction\nfunction main takes nothing returns nothing\ncall ExecuteFunc("Init")\ncall ExecuteFunc(name)\nendfunction';
  const a=inventory('2'),b=inventory('3','b'.repeat(64));
  for(const side of [a,b]){side.members[0].name='war3map.j';side.members[0].bytes=Buffer.from(text);}
  const report=reconcileSourceChanges(a,b);
  expect(report.scriptLocators?.declaredCalls?.baseline.edges).toEqual([{from:'main',target:'Init',line:4,kind:'literal_execute_func',scope:'declared_target_not_runtime_execution'}]);
  expect(report.scriptLocators?.declaredCalls?.current.unresolved).toMatchObject([{from:'main',line:5,reason:'computed_or_escaped_dispatch_name'}]);
  expect(JSON.parse(JSON.stringify(report)).scriptLocators.declaredCalls.current.edges).toHaveLength(1);
  expect(report.summary.confirmedFields).toBe(0);expect(report.gameplayCoverageComplete).toBe(false);
  a.members.push({...a.members[0]});
  expect(reconcileSourceChanges(a,b).scriptLocators).toBeUndefined();
 });
 it('discovers a field even when no traditional candidate exists',()=>{const r=reconcileSourceChanges(inventory('2'),inventory('1.6','b'.repeat(64)));expect(r.fields).toHaveLength(1);expect(r.fields[0]).toMatchObject({field:'cool1',oldValue:'2',newValue:'1.6',assessment:'confirmed_change',alreadyDisplayed:false});expect(r.summary.additionalConfirmed).toBe(1);expect(r.gameplayCoverageComplete).toBe(false);});
 it('does not duplicate an already displayed field',()=>{const w:FieldWitness={mapSha256:'a'.repeat(64),member:'Units\\UnitWeapons.slk',memberSha256:createHash('sha256').update(slk('2')).digest('hex'),objectId:'h001',field:'cool1',value:'2',line:5};const r=reconcileSourceChanges(inventory('2'),inventory('1.6','b'.repeat(64)),[w,{...w,mapSha256:'b'.repeat(64),memberSha256:createHash('sha256').update(slk('1.6')).digest('hex'),value:'1.6'}]);expect(r.fields[0].alreadyDisplayed).toBe(true);expect(r.summary.additionalConfirmed).toBe(0);});
 it('proves explicit field presence separately from inherited effective values',()=>{const a=inventory('2'),b=inventory('3','b'.repeat(64));a.members[0].bytes=Buffer.from(slk('2').replace('C;X2;K\"2\"\n',''));const r=reconcileSourceChanges(a,b);expect(r.fields[0].assessment).toBe('confirmed_change');expect(r.fields[0].oldValue).toBe('未显式配置');expect(r.fields[0].effectiveOldValueUnknown).toBe(true);});
 it('retains one-sided members instead of asserting addition/removal',()=>{const r=reconcileSourceChanges(inventory('2'),{mapSha256:'b'.repeat(64),members:[]});expect(r.members[0].status).toBe('unresolved');expect(r.fieldCoverageComplete).toBe(false);});
 it('does not equate missing extraction to no change',()=>{const a=inventory('2'),b=inventory('2');b.members[0].bytes=null;b.members[0].issue='not decoded';const r=reconcileSourceChanges(a,b);expect(r.summary.unchangedMembers).toBe(0);expect(r.inventoryVerified).toBe(false);});
 it('retains unsupported changed script in visible pending coverage',()=>{const a=inventory('2'),b=inventory('3','b'.repeat(64));a.members[0].name=b.members[0].name='war3map.j';const r=reconcileSourceChanges(a,b);expect(r.summary.unresolvedMembers).toBe(1);expect(r.fields).toEqual([]);});
 it('rejects same-map conflicting member values',()=>{const r=reconcileSourceChanges(inventory('2'),inventory('3'));expect(r.inventoryVerified).toBe(false);expect(r.summary.confirmedFields).toBe(0);});
 it('can confirm an explicitly present blank marker changing, without claiming engine effects',()=>{const r=reconcileSourceChanges(inventory('_'),inventory('400','b'.repeat(64)));expect(r.fields[0].assessment).toBe('confirmed_change');expect(r.gameplayCoverageComplete).toBe(false);});
 it('target-set reordering is technical equivalence, not a gameplay change',()=>{const a=inventory('2'),b=inventory('3','b'.repeat(64));a.members[0].bytes=Buffer.from(slk('ground,air').replace('cool1','splashTargs1'));b.members[0].bytes=Buffer.from(slk('air,ground').replace('cool1','splashTargs1'));const r=reconcileSourceChanges(a,b);expect(r.fields[0].assessment).toBe('technical_equivalent');expect(r.summary.additionalConfirmed).toBe(0);});
 it('rejects ambiguous duplicate member identity',()=>{const a=inventory('2');a.members.push({...a.members[0]});expect(reconcileSourceChanges(a,inventory('2')).inventoryVerified).toBe(false);});
 it('rejects duplicate TXT property and duplicate SLK object rows',()=>{expect(parseSourceCells('x.txt',Buffer.from('[A001]\nName=a\nName=b'))).toBeNull();expect(parseSourceCells('x.slk',Buffer.from(slk('2').replace('\nE','\nC;X1;Y3;K"h001"\nE')))).toBeNull();});
 it('matches whole text fields without inventing comma-based skill levels',()=>{const cells=parseSourceCells('x.txt',Buffer.from('[A001]\nUbertip=a,b,c'));expect(cells).toEqual([{objectId:'A001',field:'Ubertip',value:'a,b,c',line:2}]);});
 it('retains byte changes when parsed fields are equal',()=>{const a=inventory('2'),b=inventory('3','b'.repeat(64));b.members[0].bytes=a.members[0].bytes;expect(reconcileSourceChanges(a,b).summary.unresolvedMembers).toBe(1);});
 it('source name discovery is knowledge when bilateral member identity and decoded bytes are unchanged',()=>{const a=inventory('2'),b=inventory('2','b'.repeat(64));a.members[0].name='未命名成员 1:2:0:0';const r=reconcileSourceChanges(a,b);expect(r.summary.unchangedMembers).toBe(1);expect(r.summary.unresolvedMembers).toBe(0);expect(r.fields).toEqual([]);});

});

describe('field identity across member and owner contexts',()=>{
 const witness=(side:SourceInventory,value:string):FieldWitness=>({mapSha256:side.mapSha256,member:side.members[0].name,memberSha256:side.members[0].decodedHash!,objectId:'h001',field:'cool1',value,line:5});
 it('never suppresses a change using only a baseline or foreign-map display witness',()=>{
  const a=inventory('2'),b=inventory('1.6','b'.repeat(64));
  expect(reconcileSourceChanges(a,b,[witness(a,'2')]).fields[0].alreadyDisplayed).toBe(false);
  expect(reconcileSourceChanges(a,b,[{...witness(a,'2'),mapSha256:'c'.repeat(64)},witness(b,'1.6')]).fields[0].alreadyDisplayed).toBe(false);
 });
 it('does not let a same-name field in another archive member inherit display coverage',()=>{
  const a=inventory('2'),b=inventory('1.6','b'.repeat(64)),x=inventory('20'),y=inventory('16','b'.repeat(64));
  a.members.push({...x.members[0],key:'9:2:1:0'});b.members.push({...y.members[0],key:'9:2:1:0'});
  const r=reconcileSourceChanges(a,b,[witness(a,'2'),witness(b,'1.6')]);
  expect(r.fields.find(f=>f.oldValue==='2')?.alreadyDisplayed).toBe(true);expect(r.fields.find(f=>f.oldValue==='20')?.alreadyDisplayed).toBe(false);
 });
 it.each([{ids:['h001','h002'],shift:false},{ids:['h001'],shift:true}])('requires stable unique owner IDs, not unique display names: $shift',({ids,shift})=>{
  const a=inventory('2'),b=inventory('1.6','b'.repeat(64));
  for(const side of [a,b]){side.members[0].name='Units\\AbilityData.slk';side.members[0].bytes=Buffer.from(slk(side===a?'2':'1.6').replace('h001','A001').replace('cool1','Cool1'));side.members.push({key:'strings',name:'Units\\CampaignAbilityStrings.txt',storedHash:'s',decodedHash:'s',readStatus:'read_ok',bytes:Buffer.from('[A001]\nTip=技能')});}
  const evidence=(side:SourceInventory,ids:string[])=>({schema_version:1,map_sha256:side.mapSha256,hero_towers:ids.map(id=>({tower_key:id,tower_name:'同名塔',fields:{},skills:[{skill_key:'A001',name:'技能',fields:{}}]})),growth_towers:[]}) as ActualMapEvidenceDocument;
  const oldIds=ids,newIds=shift?['h009']:ids;
  const r=reconcileSourceChanges(a,b,[],[],[{baseline:evidence(a,oldIds),current:evidence(b,newIds)}]);expect(r.fields[0].objectName).toBe('技能');
 });
});

it('keeps raw renamed object labels scoped to their own file family in both directions',()=>{
 const side=(name:string,sha:string):SourceInventory=>({mapSha256:sha,members:[{key:'unit',name:'Units\\CampaignUnitStrings.txt',storedHash:'s',decodedHash:name,readStatus:'read_ok',bytes:Buffer.from('[A001]\nName='+name)},{key:'ability',name:'Units\\AbilityData.slk',storedHash:'x',decodedHash:sha,readStatus:'read_ok',bytes:Buffer.from(slk(sha[0]==='a'?'2':'3').replace('h001','A001').replace('cool1','Cool1'))}]});
 const a=side('旧对象','a'.repeat(64)),b=side('新对象','b'.repeat(64));
 const forward=reconcileSourceChanges(a,b);expect(forward.fields.find(f=>f.field==='Name')?.objectName).toBe('新对象');expect(forward.fields.find(f=>f.field==='Cool1')?.objectName).toBe('A001');
 const reverse=reconcileSourceChanges(b,a);expect(reverse.fields.find(f=>f.field==='Name')?.objectName).toBe('旧对象');
});

it('covers a whole changed text column only when every changed segment is represented on both sides',()=>{
 const member='Units\\CampaignAbilityStrings.txt',side=(value:string,sha:string):SourceInventory=>({mapSha256:sha,members:[{key:'text',name:member,storedHash:'s',decodedHash:createHash('sha256').update('[A001]\nTip='+value).digest('hex'),readStatus:'read_ok',bytes:Buffer.from('[A001]\nTip='+value)}]});
 const a=side('a,b','a'.repeat(64)),b=side('c,d','b'.repeat(64));const w=(side:SourceInventory,value:string,level:number):FieldWitness=>({mapSha256:side.mapSha256,member,memberSha256:side.members[0].decodedHash!,objectId:'A001',field:'Tip',value,line:2,level});
 const first=[w(a,'a',1),w(b,'c',1)];expect(reconcileSourceChanges(a,b,first).fields[0].alreadyDisplayed).toBe(false);
 const all=[...first,w(a,'b',2),w(b,'d',2)];expect(reconcileSourceChanges(a,b,all).fields[0].alreadyDisplayed).toBe(true);expect(reconcileSourceChanges(b,a,all).fields[0].alreadyDisplayed).toBe(true);
});
it('retains one-sided source and effective-value uncertainty in both forward and reverse directions',()=>{
 const a=inventory('2'),b=inventory('400','b'.repeat(64));a.members[0].bytes=Buffer.from(slk('2').replace('C;X2;K"2"\n',''));
 const forward=reconcileSourceChanges(a,b).fields[0],reverse=reconcileSourceChanges(b,a).fields[0];expect(forward).toMatchObject({effectiveOldValueUnknown:true,newValue:'400'});expect(reverse).toMatchObject({effectiveNewValueUnknown:true,oldValue:'400'});
 expect(reconcileSourceChanges(a,{mapSha256:b.mapSha256,members:[]}).fieldCoverageComplete).toBe(false);expect(reconcileSourceChanges({mapSha256:b.mapSha256,members:[]},a).fieldCoverageComplete).toBe(false);
});

it.each([false,true])('isolates unit/ability/unknown owner families for a shared raw ID, reverse=%s',reverse=>{
 const {report,withoutOwner,oldValue,newValue}=ownerFamilyCollision(reverse);expect(report.inventoryVerified).toBe(true);
 expect(report.fields.find(f=>f.member==='Units\\UnitWeapons.slk')?.objectName).toBe('独立单位');
 expect(report.fields.find(f=>f.member==='Units\\AbilityData.slk')?.objectName).toBe('塔甲 · 塔甲技能');
 expect(report.fields.find(f=>f.member==='Custom\\Unknown.slk')?.objectName).toBe('A001');
 const strip=(r:typeof report)=>({...r,fields:r.fields.map(({objectName,...field})=>field)});expect(strip(report)).toEqual(strip(withoutOwner));
 expect(report.fields.every(f=>f.oldValue===oldValue&&f.newValue===newValue)).toBe(true);
});

it.each(['key','source','lineage'] as const)('scopes each ability ownership insertion path: %s',binding=>{
 const {report}=ownerFamilyCollision(false,binding);expect(report.fields.find(f=>f.member==='Units\\AbilityData.slk')?.objectName).toBe('塔甲 · 塔甲技能');expect(report.fields.find(f=>f.member==='Units\\UnitWeapons.slk')?.objectName).toBe('独立单位');expect(report.fields.find(f=>f.member==='Custom\\Unknown.slk')?.objectName).toBe('A001');
});
it('keeps a unit upgrade-chain owner in the unit family when ability ownership is independently present',()=>{
 const {report}=ownerFamilyCollision(false,'all',true);expect(report.fields.find(f=>f.member==='Units\\UnitWeapons.slk')?.objectName).toBe('塔甲 · 独立单位');expect(report.fields.find(f=>f.member==='Units\\AbilityData.slk')?.objectName).toBe('塔甲 · 塔甲技能');expect(report.fields.find(f=>f.member==='Custom\\Unknown.slk')?.objectName).toBe('A001');
});
