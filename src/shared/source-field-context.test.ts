import {describe,it,expect} from 'vitest';
import {sameSourceFieldValue} from './source-field-context.js';
describe('field-defined raw value equality',()=>{
 const value=(value:string,field='HP',member='Units\\UnitBalance.slk')=>({value,field,member});
 it.each([['100','100.0'],['1e2','100.00'],['0','0.0'],['+00100.0','100']])('equates numeric formatting, retaining input literals: %s / %s',(a,b)=>{
  expect(sameSourceFieldValue(value(a),value(b))).toBe(true);expect(sameSourceFieldValue(value(b),value(a))).toBe(true);
 });
 it.each([['100','101'],['100','100秒'],['100',''],['100','UNKNOWN'],['0','_'],['0','-0'],['9007199254740992','9007199254740993']])('preserves actual values, units and unknowns: %s / %s',(a,b)=>{
  expect(sameSourceFieldValue(value(a),value(b))).toBe(false);
 });
 it('never coerces text, enum or unknown-schema fields',()=>{
  for(const [field,member] of [['Name','Units\\CampaignUnitStrings.txt'],['weapTp1','Units\\UnitWeapons.slk'],['HP','Custom\\Unknown.slk'],['unknown','Units\\UnitBalance.slk'],['DataA1','Units\\AbilityData.slk']])expect(sameSourceFieldValue(value('100',field,member),value('100.0',field,member))).toBe(false);
 });
 it('preserves differing encoded float bits',()=>expect(sameSourceFieldValue({...value('100'),float32Bits:'a'},{...value('100.0'),float32Bits:'b'})).toBe(false));
});
