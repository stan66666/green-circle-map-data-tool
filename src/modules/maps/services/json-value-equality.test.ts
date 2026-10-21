import {describe,it,expect} from 'vitest';
import {equalJsonValue} from './json-value-equality.js';
describe('JSON operand equality without full serialized copies',()=>{
 it('preserves previous equality for JSON data and generated optional fields',()=>{
  const samples:unknown[]=[null,true,false,0,-0,3,'a',[],[1,null],[1,undefined],{}, {a:1,b:null},{b:null,a:1},{a:1,b:undefined},{a:1},{a:{inputs:[1,2],guard:'x'}},{a:{inputs:[1,3],guard:'x'}}];
  for(const a of samples)for(const b of samples)expect(equalJsonValue(a,b)).toBe(JSON.stringify(a)===JSON.stringify(b));
 });
 it('detects an operand mutation buried within a large shared definition',()=>{
  const a={nodes:Array.from({length:2000},(_,line)=>({line,callee:'UnitDamageTarget',arguments:['actor','target',String(line)],controlContext:[{condition:'agi > 10'}]}))};
  const b=JSON.parse(JSON.stringify(a));expect(equalJsonValue(a,b)).toBe(true);b.nodes[1999].arguments[0]='different_actor';expect(equalJsonValue(a,b)).toBe(false);
 });
});
