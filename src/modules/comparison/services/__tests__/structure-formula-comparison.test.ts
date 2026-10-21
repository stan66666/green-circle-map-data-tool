import {describe,it,expect} from 'vitest';import {readableDamageFormula,applyLocatedFormulaChanges} from '../structure-formula-comparison.js';import {reconcileSourceChanges} from '../source-change-reconciliation.js';
import {createHash} from 'node:crypto';
import type {PlayerFieldChange,SourceValidationSummary} from '../../types/comparison.js';
const statement=(denominator:string)=>`call UnitDamagePointLoc ( @symbol:Hero , . 01 , 100 . , @symbol:loc , I2R ( GetHeroAgi ( @symbol:Hero , false ) ) * ( I2R ( GetHeroStatBJ ( bj_HEROSTAT_AGI , @symbol:Hero , false ) ) / ${denominator} . ) , ATTACK_TYPE_PIERCE , DAMAGE_TYPE_NORMAL )`;
describe('player formula from original source operands',()=>{
 it('renders operands independently, preserving basic versus total stats',()=>{expect(readableDamageFormula(statement('2'))).toBe('(基础敏捷 × 基础敏捷) ÷ 2');expect(readableDamageFormula(statement('3'))).toBe('(基础敏捷 × 基础敏捷) ÷ 3');});
 it('does not reassociate integer division',()=>{const raw=statement('3').replace('I2R ( GetHeroAgi ( @symbol:Hero , false ) )','GetHeroAgi ( @symbol:Hero , false )').replace('I2R ( GetHeroStatBJ ( bj_HEROSTAT_AGI , @symbol:Hero , false ) )','GetHeroStatBJ ( bj_HEROSTAT_AGI , @symbol:Hero , false )').replace('/ 3 .','/ 3');expect(readableDamageFormula(raw)).toBe('基础敏捷 × ( 基础敏捷 ÷ 3 )');});
 it('does not use tooltips or unresolved symbols as formulas',()=>{expect(readableDamageFormula('敏捷乘敏捷/3')).toBeNull();expect(readableDamageFormula(statement('2').replace('I2R ( GetHeroAgi ( @symbol:Hero , false ) )','@symbol:Unknown'))).toBeNull();});
 it('does not merge attributes from different units',()=>{expect(readableDamageFormula(statement('2').replace('bj_HEROSTAT_AGI , @symbol:Hero','bj_HEROSTAT_AGI , @symbol:Other'))).toBeNull();});
 it('requires independently located original source lines',()=>{const r=reconcileSourceChanges({mapSha256:'a',members:[]},{mapSha256:'b',members:[]});const c={assessment:'needs_review' as const,identity:{entityId:'h001',skillId:'A001',fieldId:'damage'},scope:'技能' as const,skillName:'技能',field:'伤害',oldValue:'2',newValue:'3',kind:'uncertain' as const,direction:'unknown' as const,note:null};applyLocatedFormulaChanges([{changes:[c]}],r,undefined);expect(c.assessment).toBe('needs_review');});
 it('retains a pending damage candidate when its program is equal but incoming registration changed',()=>{
  const script=(event:string)=>`function Calc takes nothing returns nothing\nlocal unit u=GetTriggerUnit()\ncall UnitDamageTarget(u,u,GetHeroAgi(u,false)*GetHeroAgi(u,false)/3.,true,false,ATTACK_TYPE_PIERCE,DAMAGE_TYPE_NORMAL,null)\nendfunction\nfunction Init takes nothing returns nothing\nlocal trigger t=CreateTrigger()\ncall TriggerRegisterAnyUnitEventBJ(t,${event})\ncall TriggerAddAction(t,function Calc)\nendfunction`;
  const inventory=(text:string,mapSha256:string)=>{const bytes=Buffer.from(text),sha=createHash('sha256').update(bytes).digest('hex');return {mapSha256,members:[{key:'j',name:'war3map.j',decodedHash:sha,storedHash:sha,bytes,readStatus:'read_ok_nonempty'}]};};
  const source=reconcileSourceChanges(inventory(script('EVENT_PLAYER_UNIT_ATTACKED'),'a'.repeat(64)),inventory(script('EVENT_PLAYER_UNIT_SPELL_EFFECT'),'b'.repeat(64)));
  expect(source.scriptLocators!.equivalentFunctions.some(f=>f.oldFunction==='Calc')).toBe(true);
  expect(source.scriptLocators!.equivalentFunctions.some(f=>f.oldFunction==='Init')).toBe(false);
  const change:PlayerFieldChange={assessment:'needs_review',identity:{entityId:'h001',skillId:'A001',fieldId:'damage',sources:['baseline','current'].map(side=>({side:side as 'baseline'|'current',abilityId:'A001',sourceFile:'war3map.j',sourceLine:'3',sourceType:'reviewed_script_calculation',rawField:'damage'}))},scope:'技能',skillName:'伤害技能',field:'实际伤害',oldValue:'基础敏捷 × 基础敏捷 ÷ 3（旧长表达）',newValue:'敏捷乘敏捷/3',kind:'uncertain',direction:'unknown',note:null};
  const tower={towerName:'测试塔',changes:[change]},validation:SourceValidationSummary={confirmed:0,pending:1,blockedCandidates:1,parserCorrections:0,corrections:[]};
  applyLocatedFormulaChanges([tower],source,validation);
  expect(tower.changes).toHaveLength(1);expect(change.assessment).toBe('needs_review');expect(validation.pending).toBe(1);expect(validation.parserCorrections).toBe(0);
  expect(change.note).toContain('触发、调用归属');
  const oneSided=structuredClone(change);oneSided.identity!.sources=oneSided.identity!.sources!.filter(s=>s.side==='baseline');oneSided.note='新版来源未定位';
  const oneSideTower={changes:[oneSided]};applyLocatedFormulaChanges([oneSideTower],source,validation);expect(oneSideTower.changes).toHaveLength(1);expect(oneSided.note).toBe('新版来源未定位');
 });
 it('keeps an independently paired literal formula change visible without certifying runtime damage',()=>{
  const script=(n:number)=>`function Calc takes unit u returns nothing\nif GetUnitTypeId(u)=='h001' then\ncall UnitDamageTarget(u,u,GetHeroAgi(u,false)*GetHeroAgi(u,false)/${n}.,true,false,ATTACK_TYPE_PIERCE,DAMAGE_TYPE_NORMAL,null)\nendif\nendfunction`;
  const inventory=(text:string,mapSha256:string)=>{const bytes=Buffer.from(text),sha=createHash('sha256').update(bytes).digest('hex');return {mapSha256,members:[{key:'j',name:'war3map.j',decodedHash:sha,storedHash:sha,bytes,readStatus:'read_ok_nonempty'}]};};
  const source=reconcileSourceChanges(inventory(script(2),'a'.repeat(64)),inventory(script(3),'b'.repeat(64)));
  const change:PlayerFieldChange={assessment:'needs_review',identity:{entityId:'h001',skillId:'A001',fieldId:'damage',sources:['baseline','current'].map(side=>({side:side as 'baseline'|'current',abilityId:'A001',sourceFile:'war3map.j',sourceLine:'3',sourceType:'reviewed_script_calculation',rawField:'damage'}))},scope:'技能',skillName:'伤害技能',field:'实际伤害',oldValue:'旧投影',newValue:'新投影',kind:'uncertain',direction:'unknown',note:null};
  const tower={changes:[change]};applyLocatedFormulaChanges([tower],source,undefined);expect(tower.changes).toHaveLength(1);expect(change.assessment).toBe('confirmed_change');expect(change.oldValue).toContain('÷ 2');expect(change.newValue).toContain('÷ 3');expect(change.sourceProof?.runtimeEffect).toBe('unknown');expect(change.direction).toBe('unknown');
 });
});
