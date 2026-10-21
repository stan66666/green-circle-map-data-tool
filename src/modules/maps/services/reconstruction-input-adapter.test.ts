import {describe,it,expect} from 'vitest';
import {adaptReconstruction} from './reconstruction-input-adapter.js';
import {validateReconstructionMechanics} from './reconstruction-mechanic-validation.js';
import {sourceExpression} from './reconstruction-expression.js';
import type {ReconstructionInputCase} from '@/shared/types/reconstruction.js';
import type {CanonicalFactSnapshot} from '@/shared/types/data-coverage.js';
const sha='a'.repeat(64),member='b'.repeat(64);
function fixture():ReconstructionInputCase[]{return Array.from({length:104},(_,i)=>({category:i<18?'growth':i<53?'hero':'classified',rawcode:'u'+String(i).padStart(3,'0'),name:'fixture'+i,originalMapSha256:sha,reconstructionRevision:'fixture-1',inputArtifactSha256:member,sourceRules:[{id:'rule',status:'CONFIRMED_SOURCE_RULE',value:{configuration:1},evidence:[{mapSha256:sha,member:'war3map.j',memberSha256:member,lineStart:i+1,lineEnd:i+1}],sourceOperations:[{kind:'assignment',line:i+1,source:'set x=2+3',target:'x',expression:'2+3',controlContext:[]}]}],issues:[],corrections:[],relationships:[],supplementaryNodes:{}}));}
function adapt(input=fixture()){return adaptReconstruction(input,{originalMapSha256:sha,parserRevision:'test-parser',inputManifestSha256:member});}
describe('reconstruction lineage',()=>{
 it('retains source order and formulas with real common lineage, without Unknown fabrication',()=>{const out=adapt();const canonical:CanonicalFactSnapshot={knownLayer:out.common,unknownLayer:null,unknownAvailability:'legacy_missing',issues:[]};expect(()=>validateReconstructionMechanics(out.mechanics,canonical)).not.toThrow();expect(out.mechanics.resolutions).toEqual([]);expect(out.common.coverage.originalMapCoverageComplete).toBe(false);expect(out.mechanics.mechanics.every(m=>m.playerEffectState==='partial')).toBe(true);});
 it('rejects cross-map cases, evidence and incomplete inventory',()=>{const input=fixture();input[0].originalMapSha256=member;expect(()=>adapt(input)).toThrow();input[0].originalMapSha256=sha;input[0].sourceRules[0].evidence[0].mapSha256=member;expect(()=>adapt(input)).toThrow();expect(()=>adapt(input.slice(1))).toThrow();});
 it('rejects formula, branch and native tampering',()=>{for(const mutate of [(m:any)=>m.formula={sourceExpressions:[]},(m:any)=>m.conditions=[{expression:'made up'}],(m:any)=>m.operations[0].native='UnitDamageTarget']){const out=adapt();mutate(out.mechanics.mechanics[0]);expect(()=>validateReconstructionMechanics(out.mechanics,{knownLayer:out.common,unknownLayer:null,unknownAvailability:'legacy_missing',issues:[]})).toThrow();}});
 it('does not inherit shared definitions as private hero behavior',()=>{const input=fixture();input[0].sourceRules[0].factScope='CONDITIONAL_SOURCE_DEFINITION';const out=adapt(input);expect(out.mapping[0].disposition).toBe('shared_definition');expect(out.mapping[0].mechanicIds).toEqual([]);});
 it('binds correction only to explicitly cited new rules',()=>{const input=fixture();input[0].corrections=[{old:100,new:200,facts:['rule']}];input[1].corrections=[{old:100,new:200}];const out=adapt(input);expect(out.corrections[0].newFactIds).toHaveLength(1);expect(out.corrections[1].newFactIds).toEqual([]);expect(out.corrections[1].certainty).toBe('unproven');});
});
describe('source expression structure',()=>{
 it('preserves parentheses and explicitly unresolved mixed logical order',()=>{const x=sourceExpression('a and b or (c and d)');expect(x.grouping).toBe('mixed_unresolved');expect((x.items.at(-1) as any).logicalOperators).toEqual(['and']);expect(sourceExpression('(a and b) or c').grouping).toBe('single_operator');});
 it('rejects damaged expression grouping',()=>expect(()=>sourceExpression('a and (b')).toThrow());
});
