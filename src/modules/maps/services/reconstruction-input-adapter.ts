import {sourceExpression} from './reconstruction-expression.js';
import {createHash} from 'node:crypto';
import type {CommonFactRecord,CommonFactLayerDocument,CommonFactStatus} from '@/shared/types/common-fact-layer.js';
import type {MechanicFact,MechanicFactDocument} from '@/shared/types/mechanic-fact.js';
import type {ReconstructionInputCase,ReconstructionOrigin,ReconstructionAdapterOutput} from '@/shared/types/reconstruction.js';

export const RECONSTRUCTION_ADAPTER_REVISION='reconstruction-input-3';
const stable=(v:unknown):string=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const hash=(v:unknown)=>createHash('sha256').update(stable(v)).digest('hex');
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const array=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
export const tokens=(v:string):string[]=>v.match(/"(?:\\.|[^"\\])*"|\$[\da-fA-F]+|'[^']*'|\d+(?:\.\d*)?|[A-Za-z_]\w*|==|!=|<=|>=|[^\s]/gu)??[];
export function collectReconstructionNodes(v:unknown,out:Array<Record<string,unknown>>):void {
 if(Array.isArray(v))for(const x of v)collectReconstructionNodes(x,out);
 else if(object(v)){
  if(Number.isSafeInteger(v.line)&&typeof v.kind==='string'&&typeof v.source==='string')out.push(v);
  else for(const x of Object.values(v))collectReconstructionNodes(x,out);
 }
}
export function reconstructionSourceOperation(n:Record<string,unknown>,sequence:number):MechanicFact['operations'][number] {
 const native=String(n.callee??(n.kind==='assignment'?'set':'source_branch'));
 const kind:MechanicFact['operations'][number]['operationType']=n.kind==='assignment'?'variable_write':
 /^(UnitDamage)/u.test(native)?'damage':/^(CreateNUnits|CreateUnit)/u.test(native)?'unit_spawn':
 native==='RemoveUnit'?'unit_remove':/^(UnitAddAbility)/u.test(native)?'ability_add':
 /^(UnitRemoveAbility)/u.test(native)?'ability_remove':/^(SetPlayerState|AdjustPlayerState)/u.test(native)?'resource_change':
 n.kind==='if'||n.kind==='elseif'?'conditional_branch':'unknown_operation';
 return {operationType:kind,native,arguments:array(n.arguments).map(x=>tokens(String(x))),sequence};
}
export function uniqueReconstructionNodes(nodes:Array<Record<string,unknown>>):Array<Record<string,unknown>>{
 const seen=new Set<string>();return nodes.filter(n=>{const key=String(n.line)+':'+String(n.source);if(seen.has(key))return false;seen.add(key);return true;});
}
/** Exact symbolic witnesses retain actors/targets as source expressions, never
 * replacing a dynamic actor with the tower merely because it owns the rule. */
export function reconstructionOperationWitness(n:Record<string,unknown>):Record<string,unknown>{
 const args=array(n.arguments).map(x=>String(x));const native=String(n.callee??'');
 return {line:n.line,function:n.function??null,kind:n.kind,controlContext:n.controlContext??[],
  callee:n.callee??null,sourceStatement:n.source,arguments:args.map((expression,position)=>({position,expression,syntax:sourceExpression(expression)})),
  ...(['assignment','local_declaration'].includes(String(n.kind))&&n.expression!==null?{writeTarget:{expression:n.target,syntax:sourceExpression(String(n.target))},input:{expression:n.expression,syntax:sourceExpression(String(n.expression))}}:{}),
  ...(native==='UnitDamageTarget'&&args.length===8?{actor:{expression:args[0],syntax:sourceExpression(args[0]),binding:'native argument 0; dynamic identity not certified'},target:{expression:args[1],syntax:sourceExpression(args[1]),binding:'native argument 1; dynamic identity not certified'},amount:{expression:args[2],syntax:sourceExpression(args[2])}}:{}),
  ...(native==='UnitDamagePointLoc'&&args.length===7?{actor:{expression:args[0],syntax:sourceExpression(args[0]),binding:'BJ argument 0; dynamic actor retained'},radius:{expression:args[2],syntax:sourceExpression(args[2])},location:{expression:args[3],syntax:sourceExpression(args[3])},amount:{expression:args[4],syntax:sourceExpression(args[4])},attackType:{expression:args[5],syntax:sourceExpression(args[5])},damageType:{expression:args[6],syntax:sourceExpression(args[6])}}:{}),
  ...(native==='SetUnitUserData'&&args.length===2?{stateWrite:{unit:sourceExpression(args[0]),field:'unitUserData',input:sourceExpression(args[1])}}:{}),
  ...(native==='SetUnitAbilityLevelSwapped'&&args.length===3?{abilityLevelWrite:{ability:sourceExpression(args[0]),unit:sourceExpression(args[1]),level:sourceExpression(args[2])}}:{}),
  ...(n.kind==='return'?{returnedInput:{expression:n.expression,syntax:sourceExpression(String(n.expression))}}:{}),
  ...(n.kind==='exitwhen'?{exitCondition:{expression:n.condition,syntax:sourceExpression(String(n.condition))}}:{}),
  runtimeIdentityCertified:false};
}
export function reconstructionFormula(nodes:Array<Record<string,unknown>>){return {sourceExpressions:nodes.filter(n=>n.kind==='assignment').map(n=>({target:n.target,tokens:tokens(String(n.expression)),sourceExpression:n.expression,syntax:sourceExpression(String(n.expression)),line:n.line,controlContext:n.controlContext})),operationInputs:nodes.filter(n=>n.kind==='call').map(reconstructionOperationWitness)};}
/** Format-directed adapter. No tower-name/rawcode-specific gameplay code. */
export function adaptReconstruction(input:ReconstructionInputCase[],options:{
 originalMapSha256:string;parserRevision:string;inputManifestSha256:string;
}):ReconstructionAdapterOutput {
 const sha=options.originalMapSha256;
 if(!/^[a-f0-9]{64}$/u.test(sha)||!options.parserRevision||!/^[a-f0-9]{64}$/u.test(options.inputManifestSha256))throw new Error('invalid_reconstruction_identity');
 if(input.length!==104||new Set(input.map(c=>c.category+':'+c.rawcode)).size!==104)throw new Error('reconstruction_inventory_incomplete');
 for(const [category,count] of [['growth',18],['hero',35],['classified',51]] as const)
  if(input.filter(c=>c.category===category).length!==count)throw new Error('reconstruction_category_incomplete');
 const snapshotId='reconstruction:'+sha+':'+hash([options.parserRevision,RECONSTRUCTION_ADAPTER_REVISION,options.inputManifestSha256]);
 const sources:CommonFactLayerDocument['sources']=[],entities:CommonFactLayerDocument['entities']=[],facts:CommonFactRecord[]=[];
 const mechanics:MechanicFact[]=[],mapping:ReconstructionAdapterOutput['mapping']=[],corrections:ReconstructionAdapterOutput['corrections']=[];
 const seen=new Set<string>();const ruleIdentity='mechanic-rule:'+hash([RECONSTRUCTION_ADAPTER_REVISION,'verified_reconstruction_lineage']);
 for(const c of input) {
  if(c.originalMapSha256!==sha||!c.reconstructionRevision||!/^[a-f0-9]{64}$/u.test(c.inputArtifactSha256))throw new Error('reconstruction_cross_map_or_revision');
  const subjectId='unit:'+c.rawcode;
  entities.push({id:subjectId,kind:'unit',nativeId:c.rawcode,name:c.name,aliases:[],roles:['tower','tower:'+c.category],status:'confirmed',sourceIds:[]});
  for(const f of c.sourceRules) {
   if(!f.id||!f.evidence?.length||seen.has(subjectId+':'+f.id))throw new Error('reconstruction_rule_unproven_or_duplicate');
   seen.add(subjectId+':'+f.id);
   for(const e of f.evidence)if(e.mapSha256!==undefined&&e.mapSha256!==sha||e.originalMapSha256!==undefined&&e.originalMapSha256!==sha)throw new Error('reconstruction_evidence_cross_map');
   const origin:ReconstructionOrigin={originalMapSha256:sha,snapshotId,parserRevision:options.parserRevision,reconstructionRevision:c.reconstructionRevision,adapterRevision:RECONSTRUCTION_ADAPTER_REVISION,sourceRuleId:f.id,inputArtifactSha256:c.inputArtifactSha256,evidence:f.evidence};
   const id='reconstruction-fact:'+subjectId+':'+f.id;
   const sourceIds=f.evidence.map((e,i)=>{
    const sourceId=id+':evidence:'+i;
    sources.push({id:sourceId,sourceType:'verified_reconstruction',sourceFile:String(e.member??e.projectFile??e.file??''),sourceLine:String(e.lineStart??e.pointer??''),rawField:String(e.field??''),evidenceId:sourceId,originalMapSha256:sha,locator:e});
    return sourceId;
   });
   facts.push({id,subjectKind:'entity',subjectId,fieldPath:'reconstruction.sourceRule.'+f.id,valueType:'object',value:{sourceRuleValue:f.value,sourceOperations:f.sourceOperations??[],sourceDefinitionIds:f.sourceDefinitionIds??[]},status:'confirmed',knowledgeState:'known',comparable:false,comparisonClass:'technical',displayPolicy:'detail',sourceIds,reviewReasons:['Source rule, not observed final gameplay effect.'],reconstructionOrigin:origin});
   const nodes:Array<Record<string,unknown>>=[...(f.sourceOperations??[])];collectReconstructionNodes(f.value,nodes);
   const unique=uniqueReconstructionNodes(nodes);
   const shared=f.factScope==='CONDITIONAL_SOURCE_DEFINITION';
   const operations=unique.filter(n=>['call','assignment','if','elseif'].includes(String(n.kind)));
   const mechanicIds:string[]=[];
   // Shared whole-function definitions remain evidence. Their condition-bearing
   // application nodes stay in the source fact; never manufacture private effects.
   if(operations.length&&!shared) {
    const mechanicId='reconstruction-mechanic:'+subjectId+':'+f.id;mechanicIds.push(mechanicId);
    const conditions=unique.filter(n=>n.kind==='if'||n.kind==='elseif').map((n,i)=>({conditionType:'boolean_branch' as const,expression:{tokens:tokens(String(n.condition)),sourceExpression:n.condition,syntax:sourceExpression(String(n.condition)),controlContext:n.controlContext,line:n.line},tokens:tokens(String(n.condition)),branch:String(n.kind),nesting:array(n.controlContext).length,coverageStatus:'partial' as const,sequence:i}));
    mechanics.push({mechanicId,snapshotId,subjectId,mechanicType:'reconstructed_case_source_program',trigger:[],conditions,target:[],operations:operations.map(reconstructionSourceOperation),executionOrder:'partial',formula:reconstructionFormula(unique),parameters:[],dependencyFactIds:[id],dependencyMechanicIds:[],sourceEvidenceIds:sourceIds,lineage:{canonicalFactIds:[id],functionIds:[],ruleIdentity,evidenceIds:sourceIds,sourceLocation:{line:Number(unique[0]?.line??1)}},coverageStatus:'partial',confidence:'verified_source_not_runtime',playerEffectState:'partial',resolutionRefs:[],ruleIdentity,ruleVersion:RECONSTRUCTION_ADAPTER_REVISION,applicability:{subjectRole:'investigated_case_root_not_necessarily_operation_actor',ownership:f.ownership??f.relationshipTrail,sourceRuleValue:f.value,controlFlow:unique,operationWitnesses:unique.map(reconstructionOperationWitness),sourceDefinitionIds:f.sourceDefinitionIds??[],guardOrderPreserved:true,finalRuntimeOutcomeObserved:false},identityStatus:'structurally_unique',comparisonAnchor:subjectId+':reconstruction-rule:'+f.id,structuralContext:'format_contract_not_shared_effect_inheritance',functionName:'',sourceMember:'war3map.j'});
   }
   mapping.push({category:c.category,rawcode:c.rawcode,sourceRuleId:f.id,disposition:shared?'shared_definition':'mapped_source_fact',commonFactIds:[id],mechanicIds,reason:shared?'Shared guarded definition retained; private effect application unasserted.':'Typed source fact and exact source operations when machine nodes are present. No JSON-string comparison.',origin});
  }
  c.issues.forEach((issue,i)=>facts.push({id:'reconstruction-issue:'+subjectId+':'+i,subjectKind:'entity',subjectId,fieldPath:'reconstruction.unresolved.'+i,valueType:'object',value:issue,status:object(issue)&&issue.status==='NEEDS_REVIEW'?'conflicting':'unresolved',knowledgeState:'unknown',comparable:false,comparisonClass:'technical',displayPolicy:'detail',sourceIds:[],reviewReasons:['Original uncertainty retained verbatim, not resolved by the adapter.']}));
  c.corrections.forEach((correction,i)=>{
   const record=object(correction)?correction:{};
   const refs=array(record.facts).filter((x):x is string=>typeof x==='string');
   if(typeof record.newSourceRuleId==='string')refs.push(record.newSourceRuleId);
   const targets=facts.filter(f=>f.subjectId===subjectId&&f.reconstructionOrigin&&refs.includes(f.reconstructionOrigin.sourceRuleId));
   const evidence=[...array(record.evidence),...targets.flatMap(f=>f.reconstructionOrigin!.evidence)];
   corrections.push({id:snapshotId+':correction:'+subjectId+':'+i,originalMapSha256:sha,snapshotId,revision:c.reconstructionRevision,originalReference:record.old??correction,newFactIds:targets.map(f=>f.id),reason:String(record.reason??record.new??record.kind??'Recorded reconstruction correction'),evidence,certainty:targets.length&&evidence.length?'source_correction':'unproven',replacement:record.new??correction,originalRetained:true});
  });
 }
 const statusCounts={confirmed:0,inferred:0,conflicting:0,unresolved:0,unsupported:0} as Record<CommonFactStatus,number>;for(const f of facts)statusCounts[f.status]++;
 const common:CommonFactLayerDocument={schemaVersion:1,identityVersion:1,builderVersion:RECONSTRUCTION_ADAPTER_REVISION,mapSha256:sha,generatedFrom:'tower_reconstruction',sourceArtifacts:[],sources,entities,relations:[],facts,coverage:{coverageScope:'normalized_runtime_artifacts',originalMapCoverageComplete:false,sourceCoverageComplete:false,semanticCoverageStatus:'foundation',sourceArtifactCount:0,sourceArtifactKindCounts:{},entityCount:entities.length,entityKindCounts:{unit:entities.length},relationCount:0,relationTypeCounts:{},factCount:facts.length,factStatusCounts:statusCounts,comparableFactCount:0,issues:['Reconstruction source rules are not full native runtime certification.'],rules:[RECONSTRUCTION_ADAPTER_REVISION]},reconstructionSnapshot:{snapshotId,originalMapSha256:sha,adapterRevision:RECONSTRUCTION_ADAPTER_REVISION,inputManifestSha256:options.inputManifestSha256}};
 const doc:MechanicFactDocument={schemaVersion:1,snapshotId,sourceSha256:sha,sourceParserIdentity:null,ruleIdentity:{ruleIdentity,ruleVersion:RECONSTRUCTION_ADAPTER_REVISION,policy:'verified reconstruction source; no fake Unknown resolution'},unknownGraphSha256:'',coverageRunId:'',sourceEvidenceIds:sources.map(s=>s.id),staticGraph:{functions:[],callEdges:[],triggerRelations:[],triggerNodes:[],globals:[],unknownFacts:[]},mechanics,resolutions:[],operationCatalogue:[],conditionPool:{},reconciliation:[],domains:{},coverageStatus:'partial',observationScope:'conditional_static_mechanics_not_runtime_simulation',metrics:{sourceRules:mapping.length,mechanics:mechanics.length},reconstructionInput:{snapshotId,originalMapSha256:sha,inputManifestSha256:options.inputManifestSha256,adapterRevision:RECONSTRUCTION_ADAPTER_REVISION}};
 return {common,mechanics:doc,mapping,corrections,cases:input,snapshotId,originalMapSha256:sha,adapterRevision:RECONSTRUCTION_ADAPTER_REVISION,inputManifestSha256:options.inputManifestSha256};
}
