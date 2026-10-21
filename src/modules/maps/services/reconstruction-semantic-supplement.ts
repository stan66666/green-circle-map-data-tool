import {createHash} from 'node:crypto';
import {adaptReconstruction,reconstructionSourceOperation} from './reconstruction-input-adapter.js';
import type {ReconstructionInputCase,ReconstructionAdapterOutput} from '@/shared/types/reconstruction.js';
export interface SemanticSupplementRecord {category:ReconstructionInputCase['category'];rawcode:string;pointer:string;id:string;disposition:string;reason:string;value:unknown;evidence:Array<Record<string,unknown>>;sourceOperations:Array<Record<string,unknown>>;sourceDefinitionIds:string[];missingSourceBindings:unknown[];inputCaseArtifactSha256:string}
export interface SemanticSupplement {schemaVersion:1;originalMapSha256:string;baseInputSha256:string;records:SemanticSupplementRecord[];additionalSourceDefinitions:unknown[]}
/** Exact saved source lenses; frozen case structures remain unchanged. */
export function adaptWithSemanticSupplement(cases:ReconstructionInputCase[],supplement:SemanticSupplement,options:Parameters<typeof adaptReconstruction>[1]):ReconstructionAdapterOutput {
 if(supplement.schemaVersion!==1||supplement.originalMapSha256!==options.originalMapSha256)throw new Error('semantic_supplement_cross_map');
 const roots=new Map(cases.map(c=>[c.rawcode,c]));const seen=new Set<string>();
 for(const r of supplement.records){const c=roots.get(r.rawcode);if(!c||c.category!==r.category||c.inputArtifactSha256!==r.inputCaseArtifactSha256||seen.has(r.rawcode+':'+r.id)||!r.evidence.length||r.missingSourceBindings.length)throw new Error('semantic_supplement_unproven_or_duplicate');seen.add(r.rawcode+':'+r.id);}
 const augmented=cases.map(c=>({...c,sourceRules:[...c.sourceRules,...supplement.records.filter(r=>r.rawcode===c.rawcode&&r.disposition!=='confirmed_unrelated').map(r=>({id:r.id,status:'CONFIRMED_SOURCE_BINDING',value:r.value,evidence:r.evidence,sourceOperations:r.sourceOperations,sourceDefinitionIds:r.sourceDefinitionIds,ownership:{caseRoot:c.rawcode,independentStructurePointer:r.pointer,scope:r.disposition==='shared_callback_registration'?'neutral_registration_not_private_callback_effect':'original_independent_case_scope'},factScope:r.disposition==='shared_callback_registration'?'CONDITIONAL_SOURCE_DEFINITION':undefined}))]}));
 const out=adaptReconstruction(augmented,options);out.cases=cases;
 const original=new Set(cases.flatMap(c=>c.sourceRules.map(r=>c.rawcode+':'+r.id)));
 out.common.reconstructionNodeMappings=out.mapping.filter(m=>!original.has(m.rawcode+':'+m.sourceRuleId));out.mapping=out.mapping.filter(m=>original.has(m.rawcode+':'+m.sourceRuleId));
 for(const r of supplement.records.filter(r=>r.disposition==='confirmed_unrelated')){const c=roots.get(r.rawcode)!;out.common.reconstructionNodeMappings.push({category:r.category,rawcode:r.rawcode,sourceRuleId:r.id,disposition:'shared_definition',commonFactIds:[],mechanicIds:[],reason:r.reason,origin:{originalMapSha256:options.originalMapSha256,snapshotId:out.snapshotId,parserRevision:options.parserRevision,reconstructionRevision:c.reconstructionRevision,adapterRevision:out.adapterRevision,sourceRuleId:r.id,inputArtifactSha256:c.inputArtifactSha256,evidence:r.evidence}});}
 const entityIds=new Set(out.common.entities.map(e=>e.id));const relationIds=new Set<string>();
 for(const r of supplement.records.filter(r=>r.disposition==='shared_callback_registration')){
  const entry=out.common.reconstructionNodeMappings.find(m=>m.rawcode===r.rawcode&&m.sourceRuleId===r.id)!;const fact=out.common.facts.find(f=>f.id===entry.commonFactIds[0])!;
  for(const n of r.sourceOperations){
   if(!['TriggerAddCondition','TriggerAddAction'].includes(String(n.callee)))continue;
   const args=n.arguments as string[];
   for(const target of args[1].matchAll(/function\s+(\w+)/gu)){
    const from='source-function:'+n.function,to='source-function:'+target[1];
    for(const id of [from,to])if(!entityIds.has(id)){entityIds.add(id);out.common.entities.push({id,kind:'native_source_function',nativeId:id.slice(16),name:id.slice(16),roles:['neutral_shared_function'],aliases:[],status:'confirmed',sourceIds:fact.sourceIds});}
    const key=JSON.stringify([from,to,n.callee,args[0],n.controlContext]);const id='reconstruction-callback:'+createHash('sha256').update(key).digest('hex');if(relationIds.has(id))continue;relationIds.add(id);
    out.common.relations.push({id,type:n.callee==='TriggerAddCondition'?'source_callback_condition':'source_callback_action',fromEntityId:from,toEntityId:to,qualifier:args[0],status:'confirmed',sourceIds:fact.sourceIds});
    out.common.facts.push({id:id+':binding',subjectKind:'relation',subjectId:id,fieldPath:'source.callback_binding',valueType:'object',value:{registeringFunction:n.function,callee:n.callee,triggerHandleExpression:args[0],callback:target[1],controlContext:n.controlContext,privateTowerEffectInherited:false},status:'confirmed',knowledgeState:'known',comparable:true,comparisonClass:'structural',displayPolicy:'detail',sourceIds:fact.sourceIds,reviewReasons:['Exact registration/callback link; private runtime actor is not inferred.'],reconstructionOrigin:{...fact.reconstructionOrigin!,sourceRuleId:id}});
   }
  }
 }
 // One source operation catalogue entry per original statement/guard context.
 // Overlapping independently researched lenses refer to shared evidence entries,
 // not additional private effects. Catalogue counts are not gameplay fact counts.
 const catalogue=new Map<string,typeof out.mechanics.operationCatalogue[number]>();
 for(const m of out.mechanics.mechanics){
  const references:string[]=[];
  for(const n of m.applicability.controlFlow as Array<Record<string,unknown>>){
   if(!['call','assignment','if','elseif'].includes(String(n.kind)))continue;
   const id='source-operation:'+createHash('sha256').update(JSON.stringify([out.originalMapSha256,n.function,n.line,n.source,n.controlContext])).digest('hex');references.push(id);
   const operation=reconstructionSourceOperation(n,0);const conditionId='source-guards:'+createHash('sha256').update(JSON.stringify([out.originalMapSha256,n.controlContext])).digest('hex');
   out.mechanics.conditionPool[conditionId]=n.controlContext;
   const old=catalogue.get(id);
   if(old){old.canonicalFactIds=[...new Set([...old.canonicalFactIds,...m.lineage.canonicalFactIds])];old.sourceEvidenceIds=[...new Set([...old.sourceEvidenceIds,...m.sourceEvidenceIds])];continue;}
   catalogue.set(id,{operationId:id,operationType:operation.operationType,native:operation.native,functionId:String(n.function??''),sourceEvidenceIds:m.sourceEvidenceIds,canonicalFactIds:m.lineage.canonicalFactIds,sourceLocation:{line:Number(n.line),tokenIndex:0},conditionSetId:conditionId,sequence:Number(n.line),argumentSourceRef:id});
  }
  m.applicability.sourceOperationRefs=references;
 }
 out.mechanics.operationCatalogue=[...catalogue.values()];
 out.common.coverage.entityCount=out.common.entities.length;out.common.coverage.relationCount=out.common.relations.length;out.common.coverage.factCount=out.common.facts.length;
 out.common.coverage.factStatusCounts={confirmed:0,inferred:0,conflicting:0,unresolved:0,unsupported:0};for(const f of out.common.facts)out.common.coverage.factStatusCounts[f.status]++;
 out.common.coverage.comparableFactCount=out.common.facts.filter(f=>f.comparable).length;
 return out;
}
