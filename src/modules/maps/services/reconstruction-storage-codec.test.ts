import {createHash} from 'node:crypto';
import {encodeReconstructionStorage,decodeReconstructionStorage,jsonSemanticHash} from './reconstruction-storage-codec.js';
describe('immutable reconstruction storage references',()=>{
 it('preserves complete JSON semantics and shares identical large values',()=>{
  const evidence={mapSha256:'a'.repeat(64),source:'x'.repeat(1000),formula:{actor:'GetAttacker()',input:'mana+C2[player]*15',guards:['ability>=1','heroId=h00Z']}};
  const source={UNKNOWN:[{reason:'engine branch unresolved'}],facts:[{value:evidence},{value:evidence}],NEEDS_REVIEW:{candidate:evidence}};
  const encoded=encodeReconstructionStorage(source);const restored=decodeReconstructionStorage(encoded) as typeof source;
  expect(restored).toEqual(source);expect(jsonSemanticHash(restored)).toBe(jsonSemanticHash(source));expect(restored.facts[0].value).toBe(restored.facts[1].value);
  expect(JSON.stringify(encoded).length).toBeLessThan(JSON.stringify(source).length);
 });
 it('rejects modified definitions and dangling references rather than silently losing evidence',()=>{
  const encoded=encodeReconstructionStorage({a:'x'.repeat(2000)}) as {root:unknown;definitions:Record<string,unknown>};
  const key=Object.keys(encoded.definitions)[0];encoded.definitions[key]={changed:true};expect(()=>decodeReconstructionStorage(encoded)).toThrow('definition_integrity');
  expect(()=>decodeReconstructionStorage({format:'reconstruction-json-ref-v1',root:{$reconstructionRef:'b'.repeat(64)},definitions:{}})).toThrow('reference_invalid');
 });
 it('retains the semantic hash of JSON key order and distinguishes an operand mutation',()=>{
  expect(jsonSemanticHash({b:2,a:1})).not.toBe(jsonSemanticHash({a:1,b:2}));expect(jsonSemanticHash({amount:'mana+15'})).not.toBe(jsonSemanticHash({amount:'mana+16'}));
 });
 it('shared subtree caching preserves exact ordinary JSON SHA including order and unknown evidence',()=>{
  const evidence={source:'x'.repeat(8000),inputs:[1,null,true,'敏捷',undefined],conditions:{enabled:false,unknown:'NEEDS_REVIEW'}};
  const doc={first:evidence,second:evidence,nested:Array.from({length:500},()=>({evidence,unknown:null}))};
  expect(jsonSemanticHash(doc)).toBe(createHash('sha256').update(JSON.stringify(doc)).digest('hex'));
  evidence.inputs[0]=2;expect(jsonSemanticHash(doc)).toBe(createHash('sha256').update(JSON.stringify(doc)).digest('hex'));
 });

});
