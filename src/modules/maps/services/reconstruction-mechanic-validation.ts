import {createHash} from 'node:crypto';
import {reconstructionFormula} from './reconstruction-input-adapter.js';
import {equalJsonValue} from './json-value-equality.js';
import {performanceSpan} from './performance-trace.js';
import {sourceExpression} from './reconstruction-expression.js';
import {tokens} from './reconstruction-input-adapter.js';
import {collectReconstructionNodes,reconstructionSourceOperation,reconstructionOperationWitness,uniqueReconstructionNodes} from './reconstruction-input-adapter.js';
import type {CanonicalFactSnapshot} from '@/shared/types/data-coverage.js';
import type {MechanicFactDocument} from '@/shared/types/mechanic-fact.js';

/** Reconstruction has its own real Common Fact lineage. Never fabricate Unknowns. */
export function validateReconstructionMechanics(doc:MechanicFactDocument,canonical:CanonicalFactSnapshot):void {
 const endValidation=performanceSpan('mechanics.validate',{mechanics:doc.mechanics.length});const input=doc.reconstructionInput,common=canonical.knownLayer,origin=common?.reconstructionSnapshot;
 if(!input||!origin||common?.generatedFrom!=='tower_reconstruction'
  ||doc.sourceSha256!==common.mapSha256||input.originalMapSha256!==doc.sourceSha256
  ||input.snapshotId!==doc.snapshotId||origin.snapshotId!==doc.snapshotId
  ||origin.inputManifestSha256!==input.inputManifestSha256||origin.adapterRevision!==input.adapterRevision
  ||!/^reconstruction:[a-f0-9]{64}:[a-f0-9]{64}$/u.test(doc.snapshotId)
  ||!/^[a-f0-9]{64}$/u.test(input.inputManifestSha256)
  ||!/^mechanic-rule:[a-f0-9]{64}$/u.test(doc.ruleIdentity.ruleIdentity)
  ||doc.ruleIdentity.ruleVersion!==input.adapterRevision
  ||doc.observationScope!=='conditional_static_mechanics_not_runtime_simulation'
  ||doc.resolutions.length||doc.reconciliation.length||doc.unknownGraphSha256!==''||doc.coverageRunId!=='')
  throw new Error('invalid_reconstruction_mechanic_contract');
 if(!['reconstruction-input-1','reconstruction-input-2','reconstruction-input-3'].includes(input.adapterRevision))throw new Error('unsupported_reconstruction_adapter_revision');
 const legacy=input.adapterRevision!=='reconstruction-input-3';
 const facts=new Map(common.facts.filter(f=>f.reconstructionOrigin).map(f=>[f.id,f]));
 const sources=new Map(common.sources.map(s=>[s.id,s]));
 const seen=new Set<string>();const entityIds=new Set(common.entities.map(e=>e.id));const mechanicIds=new Set(doc.mechanics.map(m=>m.mechanicId));
 for(const m of doc.mechanics) {
  if(seen.has(m.mechanicId)||m.snapshotId!==doc.snapshotId||m.ruleIdentity!==doc.ruleIdentity.ruleIdentity
   ||m.ruleVersion!==input.adapterRevision||m.coverageStatus==='confirmed'||m.playerEffectState==='confirmed'
   ||!m.lineage.canonicalFactIds.length||!m.sourceEvidenceIds.length||m.resolutionRefs.length
   ||m.lineage.ruleIdentity!==doc.ruleIdentity.ruleIdentity||!entityIds.has(m.subjectId))
   throw new Error('invalid_reconstruction_mechanic_lineage');
  seen.add(m.mechanicId);
  const endMembership=performanceSpan('mechanics.membership',{id:m.mechanicId,evidence:m.sourceEvidenceIds.length});
  for(const id of m.lineage.canonicalFactIds) {
   const f=facts.get(id),p=f?.reconstructionOrigin;
   if(!p||p.snapshotId!==doc.snapshotId||p.originalMapSha256!==doc.sourceSha256
    ||p.adapterRevision!==input.adapterRevision||!p.inputArtifactSha256||!p.evidence.length
    ||f?.subjectId!==m.subjectId||m.sourceEvidenceIds.some(e=>!f.sourceIds.includes(e)))
    throw new Error('reconstruction_canonical_fact_mismatch');
  }
  endMembership();const endDerive=performanceSpan('mechanics.derive',{id:m.mechanicId});
  const sourceFact=facts.get(m.lineage.canonicalFactIds[0])!;
  const value=sourceFact.value as {sourceRuleValue:unknown;sourceOperations:Array<Record<string,unknown>>};
  const nodes=[...value.sourceOperations];collectReconstructionNodes(value.sourceRuleValue,nodes);
  const unique=uniqueReconstructionNodes(nodes);
  const expectedConditions=unique.filter(n=>n.kind==='if'||n.kind==='elseif').map((n,i)=>({conditionType:'boolean_branch',expression:{tokens:tokens(String(n.condition)),sourceExpression:n.condition,syntax:sourceExpression(String(n.condition)),controlContext:n.controlContext,line:n.line},tokens:tokens(String(n.condition)),branch:String(n.kind),nesting:Array.isArray(n.controlContext)?n.controlContext.length:0,coverageStatus:'partial',sequence:i}));
  const currentFormula=reconstructionFormula(unique);
  const expectedFormula=legacy?{sourceExpressions:currentFormula.sourceExpressions}:currentFormula;
  const expectedWitnesses=unique.map(n=>{const witness=reconstructionOperationWitness(n);if(legacy){delete witness.stateWrite;delete witness.abilityLevelWrite;if(n.callee==='UnitDamagePointLoc')for(const key of ['actor','radius','location','amount','attackType','damageType'])delete witness[key];}return witness;});
  endDerive();const endEquality=performanceSpan('mechanics.operand_equality',{id:m.mechanicId});
  if(!equalJsonValue(m.applicability.operationWitnesses,expectedWitnesses))throw new Error('reconstruction_actor_or_operand_not_source_derived');
  if(!equalJsonValue(m.conditions,expectedConditions)||!equalJsonValue(m.formula,expectedFormula)||!equalJsonValue(m.applicability.sourceRuleValue,value.sourceRuleValue))throw new Error('reconstruction_formula_or_guard_not_source_derived');
  if(!equalJsonValue(unique,m.applicability.controlFlow)
    ||!equalJsonValue(unique.filter(n=>['call','assignment','if','elseif'].includes(String(n.kind))).map(reconstructionSourceOperation),m.operations))
    throw new Error('reconstruction_operation_not_source_derived');
  endEquality();const endDependencies=performanceSpan('mechanics.dependencies',{id:m.mechanicId});
  if(m.dependencyFactIds.some(id=>!facts.has(id))||m.dependencyMechanicIds.some(id=>!mechanicIds.has(id))
   ||m.sourceEvidenceIds.some(id=>!sources.has(id)||sources.get(id)?.originalMapSha256!==doc.sourceSha256)
   ||!equalJsonValue(m.lineage.evidenceIds,m.sourceEvidenceIds)
   ||m.operations.some((o,i)=>o.sequence!==i)||!Array.isArray(m.applicability.controlFlow))
   throw new Error('reconstruction_operation_or_evidence_mismatch');
  endDependencies();
 }
 if(doc.operationCatalogue.length){
  const catalogue=new Map(doc.operationCatalogue.map(o=>[o.operationId,o]));
  if(catalogue.size!==doc.operationCatalogue.length)throw new Error('reconstruction_operation_catalogue_duplicate');
  const used=new Set<string>();
  for(const m of doc.mechanics){
   const expected:string[]=[];
   for(const n of m.applicability.controlFlow as Array<Record<string,unknown>>){
    if(!['call','assignment','if','elseif'].includes(String(n.kind)))continue;
    const id='source-operation:'+createHash('sha256').update(JSON.stringify([doc.sourceSha256,n.function,n.line,n.source,n.controlContext])).digest('hex');expected.push(id);used.add(id);
    const entry=catalogue.get(id),op=reconstructionSourceOperation(n,0);
    if(!entry||entry.argumentSourceRef!==id||entry.native!==op.native||entry.operationType!==op.operationType||entry.sourceLocation.line!==n.line||!entry.conditionSetId||!equalJsonValue(doc.conditionPool[entry.conditionSetId],n.controlContext)||m.lineage.canonicalFactIds.some(x=>!entry.canonicalFactIds.includes(x))||entry.canonicalFactIds.some(x=>!facts.has(x))||entry.sourceEvidenceIds.some(x=>!sources.has(x)))throw new Error('reconstruction_operation_catalogue_lineage');
   }
   if(!equalJsonValue(expected,m.applicability.sourceOperationRefs))throw new Error('reconstruction_operation_catalogue_reference_loss');
  }
  if(used.size!==catalogue.size)throw new Error('reconstruction_operation_catalogue_unattributed');
 }
 endValidation();
}
