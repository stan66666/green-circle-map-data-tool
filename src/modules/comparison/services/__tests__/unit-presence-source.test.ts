import {describe,it,expect} from 'vitest';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {readCanonicalFactSnapshot} from '@/modules/maps/services/canonical-coverage-service.js';
import {readSourceFieldIndex} from '@/modules/maps/services/source-field-witness.js';
import {classifySourceFieldChange,applySourceFieldValidation,sourceValidatedTowerStatus} from '../source-field-change-classifier.js';
import {sourceHintFixture,withHintSources} from '../../__tests__/fixtures/source-hint-fixture.js';
import type {PlayerFieldChange,TowerComparisonReport} from '../../types/comparison.js';

const families=[['Units\\UnitUI.slk','unitUIID'],['Units\\UnitBalance.slk','unitBalanceID'],['Units\\UnitWeapons.slk','unitWeapID'],['Units\\UnitAbilities.slk','unitAbilID']] as const;
function table(header:string,ids:string[]):Buffer {return Buffer.from(['ID;PWXL;N;E',`B;X2;Y${ids.length+1};D0`,`C;X1;Y1;K"${header}"`,'C;X2;Y1;K"Name"',...ids.flatMap((id,i)=>[`C;X1;Y${i+2};K"${id}"`,`C;X2;Y${i+2};K"单位${i}"`]),'E'].join('\n'));}
type Member={name:string;bytes:Buffer};
async function fixture(root:string,side:string,present:boolean,mutate?:(members:Member[])=>void){
 const members:Member[]=families.map(([name,header])=>({name,bytes:table(header,['n000',...(present?['h001']:[])])}));
 mutate?.(members);const f=await sourceHintFixture(root,side,{marker:side},false,'Custom\\Marker.slk',{members});
 const canonical=await readCanonicalFactSnapshot(f.directory,f.mapSha);
 return {...f,index:await readSourceFieldIndex(f.directory,f.mapSha,canonical)};
}
const status=(kind:'added'|'removed'='added'):PlayerFieldChange=>({identity:{entityId:'h001',skillId:null,fieldId:'__status__'},scope:'塔',skillName:null,field:'塔状态',oldValue:kind==='added'?'未提取到':'存在',newValue:kind==='added'?'新增':'已删除',kind,direction:'neutral',note:null});

describe('source bounded unit object presence',()=>{
 it.each([false,true])('confirms forward/reverse object configuration with four byte-pinned tables, reverse=%s',async(reverse)=>withHintSources(async root=>{
  const a=await fixture(root,'old',false),b=await fixture(root,'new',true),old=reverse?b:a,now=reverse?a:b,kind=reverse?'removed':'added';
  const row=classifySourceFieldChange(status(kind),old.index,now.index,true).changes[0];
  expect(row).toMatchObject({kind,assessment:'confirmed_change',sourceProof:{runtimeEffect:'unknown',configuredUnitPresence:{scope:'unit_object_configuration_only',runtimeCertified:false,baseline:{present:reverse},current:{present:!reverse}}}});
  expect(row.sourceProof?.baseline).toHaveLength(4);expect(row.sourceProof?.current).toHaveLength(4);
  for(const witness of [...row.sourceProof!.baseline,...row.sourceProof!.current]){expect(witness.memberSha256).toMatch(/^[a-f0-9]{64}$/u);expect(witness.line).toBeGreaterThan(0);}
  const report:TowerComparisonReport={baselineLabel:'旧',currentLabel:'新',summary:{total:1,added:0,removed:0,modified:0,uncertain:1,unchanged:0},towers:[{towerName:'测试塔',category:'英雄塔',status:'uncertain',changes:[status(kind)]}]};
  const result=applySourceFieldValidation([report],old.index,now.index);expect(result.confirmed).toBe(1);expect(report.summary[kind]).toBe(1);expect(report.towers[0].status).toBe(kind);
  // Same resolver is consumed again after formula/source reconciliation.
  expect(sourceValidatedTowerStatus(report.towers[0].changes)).toBe(kind);
  const classified=classifySourceFieldChange({subjectName:'塔本体',field:'塔状态',oldValue:'旧版本不存在',newValue:'新版本新增',kind,direction:'neutral',identity:{entityId:'id:h001',fieldId:'__status__'}},old.index,now.index,false).changes[0];expect(classified.kind).toBe(kind);expect(classified.assessment).toBe('confirmed_change');
 }));
 const malformed:Array<[string,(members:Member[])=>void]>=[
  ['missing table',m=>m.splice(1,1)],
  ['duplicate member',m=>m.push({...m[0]})],
  ['case duplicate member',m=>m.push({...m[0],name:m[0].name.toLowerCase()})],
  ['wrong ID header',m=>{m[0].bytes=table('unitID',['n000','h001']);}],
  ['wrong SYLK signature',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('ID;PWXL;N;E','ID;garbage'));}],
  ['missing bounds',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace(/^B;.*\n/mu,''));}],
  ['duplicate bounds',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('B;X2;Y3;D0','B;X2;Y3;D0\nB;X2;Y3;D0'));}],
  ['ambiguous bounds coordinate',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('B;X2;Y3;D0','B;X2;X2;Y3;D0'));}],
  ...['Y999','X200','BROKEN'].map(token=>['invalid bounds suffix '+token,(m:Member[])=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('B;X2;Y3;D0','B;X2;Y3;D0;'+token));}] as [string,(members:Member[])=>void]),
  ['missing end',m=>{m[0].bytes=m[0].bytes.subarray(0,m[0].bytes.length-1);}],
  ['truncated row',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('C;X1;Y3;K"h001"\n',''));}],
  ['duplicate cell',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('\nE','\nC;X1;Y3;K"h001"\nE'));}],
  ['ambiguous cell coordinate',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('C;X1;Y3;K"h001"','C;X1;X1;Y3;K"h001"'));}],
  ['duplicate header',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('K"Name"','K"unitUIID"'));}],
  ['duplicate object ID',m=>{m[0].bytes=table('unitUIID',['h001','h001']);}],
  ['conflicting tables',m=>{m[0].bytes=table('unitUIID',['n000']);}],
  ['out of bounds cell',m=>{m[0].bytes=Buffer.from(m[0].bytes.toString().replace('\nE','\nC;X3;Y3;K"bad"\nE'));}],
  ['unit override',m=>m.push({name:'war3map.w3u',bytes:Buffer.from('unit override unsupported')})],
  ['unnamed archive member',m=>m.push({name:'未命名成员 99:2:0:0',bytes:Buffer.from('unknown family')})],
 ];
 it.each(malformed)('keeps %s pending in either direction',(label,mutate)=>withHintSources(async root=>{
  const a=await fixture(root,'old',false),b=await fixture(root,'new',true,mutate);
  expect(b.index.unitPresence?.('h001')).toBeNull();
  for(const reverse of [false,true]){const row=classifySourceFieldChange(status(reverse?'removed':'added'),reverse?b.index:a.index,reverse?a.index:b.index,true).changes[0];expect(row.assessment).toBe('needs_review');expect(row.sourceProof).toBeUndefined();expect(sourceValidatedTowerStatus([row])).toBe('uncertain');}
 }));
 it.each([false,true])('projection-only absence does not change same unit membership, present=%s',async present=>withHintSources(async root=>{
  const a=await fixture(root,'old',present),b=await fixture(root,'new',present);expect(classifySourceFieldChange(status(),a.index,b.index,true).changes[0].assessment).toBe('needs_review');
 }));
 it('rejects same original, opposite direction, skill status and stale candidate proof',async()=>withHintSources(async root=>{
  const a=await fixture(root,'old',false),b=await fixture(root,'new',true);
  for(const [candidate,old,now] of [[status(),b.index,b.index],[status('removed'),a.index,b.index],[{...status(),scope:'技能',identity:{...status().identity!,skillId:'A001'}},a.index,b.index]] as const){expect(classifySourceFieldChange(candidate,old,now,true).changes[0].assessment).toBe('needs_review');}
  const confirmed=classifySourceFieldChange(status(),a.index,b.index,true).changes[0],pending=classifySourceFieldChange(confirmed,b.index,b.index,true).changes[0];expect(pending.sourceProof).toBeUndefined();expect(sourceValidatedTowerStatus([pending])).toBe('uncertain');
 }));
 it('does not borrow TXT/ability/derived objects when unit tables are missing',async()=>withHintSources(async root=>{
  const a=await fixture(root,'old',false),b=await fixture(root,'new',true,m=>m.splice(0,m.length,{name:'Units\\CampaignUnitStrings.txt',bytes:Buffer.from('[h001]\nName=单位')},{name:'Units\\AbilityData.slk',bytes:table('alias',['h001'])}));
  expect(classifySourceFieldChange(status(),a.index,b.index,true).changes[0].assessment).toBe('needs_review');
 }));
 it('rejects changed member bytes and a missing source ledger instead of trusting ready projections',async()=>withHintSources(async root=>{
  const f=await fixture(root,'new',true),file=path.join(f.directory,'source/member-3.bin'),bytes=await readFile(file);bytes[0]^=1;await writeFile(file,bytes);
  let canonical=await readCanonicalFactSnapshot(f.directory,f.mapSha),index=await readSourceFieldIndex(f.directory,f.mapSha,canonical);expect(index.unitPresence?.('h001')??null).toBeNull();
  await writeFile(path.join(f.directory,'artifacts/coverage/runs/hint-contract/source_inventory.json'),'{}');canonical=await readCanonicalFactSnapshot(f.directory,f.mapSha);index=await readSourceFieldIndex(f.directory,f.mapSha,canonical);expect(index.unitPresence?.('h001')??null).toBeNull();
 }));
});
