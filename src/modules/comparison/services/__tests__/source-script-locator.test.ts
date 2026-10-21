import {describe,it,expect} from 'vitest';import {locateScriptChanges,declaredScriptCalls} from '../source-script-locator.js';
const script=(fn:string,param:string,amount:string)=>`globals\nendglobals\nfunction ${fn} takes unit ${param} returns nothing\nif GetUnitTypeId(${param})=='h001' then\ncall UnitDamageTarget(${param},${param},${amount},true,false,ATTACK_TYPE_NORMAL,DAMAGE_TYPE_NORMAL,null)\nendif\nendfunction`;
describe('cross-version source locators',()=>{
 it('catalogs explicit zero-argument dispatch targets while keeping dynamic cases unresolved',()=>{
  const text='function Init takes nothing returns nothing\n// comment\ncall ExecuteFunc("Action")\ncall Action()\ncall ExecuteFunc(name)\ncall ExecuteFunc("Act"+"ion")\ncall ExecuteFunc("Missing")\nendfunction\nfunction Action takes nothing returns nothing\nendfunction';
  const r=declaredScriptCalls(text);expect(r.edges.map(e=>[e.from,e.target,e.line,e.kind])).toEqual([['Init','Action',3,'literal_execute_func'],['Init','Action',4,'direct_zero_argument']]);expect(r.unresolved).toHaveLength(3);expect(r.edges.every(e=>e.scope==='declared_target_not_runtime_execution')).toBe(true);
  expect(locateScriptChanges(text,text).equivalentFunctions.some(f=>f.oldFunction==='Init')).toBe(false);
 });
 it('does not resolve duplicate, escaped or parameterized literal targets',()=>{
  const target='function Action takes unit u returns nothing\nendfunction';
  expect(declaredScriptCalls('function Init takes nothing returns nothing\ncall ExecuteFunc("Action")\ncall ExecuteFunc("Act\\ion")\nendfunction\n'+target).edges).toEqual([]);
  expect(declaredScriptCalls(target+'\n'+target).issues).toEqual(['duplicate_script_symbol']);
 });
 it('binds unique source shape and locals, retains actual literal changes',()=>{const r=locateScriptChanges(script('Old','u','2'),script('New','v','3'));expect(r.changedStatements).toHaveLength(1);expect(r.changedStatements[0].changedLiterals).toEqual([{oldValue:'2',newValue:'3'}]);});
 it('local and function renames alone are not changes',()=>{expect(locateScriptChanges(script('Old','u','2'),script('New','v','2')).changedStatements).toEqual([]);});
 it('does not bind a different root literal',()=>{const r=locateScriptChanges(script('Old','u','2'),script('New','v','3').replace('h001','h002'));expect(r.changedStatements).toEqual([]);expect(r.unmatchedFunctions.baseline).toEqual(['Old']);});
 it('refuses ambiguous identical function shapes',()=>{const a=script('Old','u','2'),b=script('New','v','3')+'\n'+script('Other','v','4').split('endglobals\n')[1];expect(locateScriptChanges(a,b).changedStatements).toEqual([]);});
 it('never ignores changed operators to force a formula match',()=>{expect(locateScriptChanges(script('Old','u','2/4'),script('New','v','2*4')).changedStatements).toEqual([]);});
 it('does not certify equivalence after adding a new global input writer',()=>{const a=script('Old','u','X').replace('endglobals','real X=2.\nendglobals'),b=script('New','v','X').replace('endglobals','real X=2.\nendglobals')+'\nfunction Added takes nothing returns nothing\nset X=3.\nendfunction';const r=locateScriptChanges(a,b);expect(r.equivalentFunctions.find(f=>f.oldFunction==='Old')).toBeUndefined();});
 it('preserves actual line positions across comments and blank lines',()=>{const a=script('Old','u','2').replace('call UnitDamageTarget','// source comment\n\ncall UnitDamageTarget'),b=script('New','v','3').replace('call UnitDamageTarget','// source comment\n\ncall UnitDamageTarget');const r=locateScriptChanges(a,b);expect(r.changedStatements[0].oldLine).toBe(7);});
 it('does not guess equally typed unbound globals by declaration order',()=>{const a=script('Old','u','2').replace('endglobals','real X=1.\nreal Y=1.\nendglobals').replace('2,true','X,true'),b=script('New','v','3').replace('endglobals','real A=1.\nreal B=1.\nendglobals').replace('3,true','A,true');const r=locateScriptChanges(a,b);expect(r.changedStatements).toEqual([]);});
});
