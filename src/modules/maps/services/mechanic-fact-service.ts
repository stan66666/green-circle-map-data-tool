import {readActiveReconstruction} from './reconstruction-snapshot-store.js';
import {validateReconstructionMechanics} from './reconstruction-mechanic-validation.js';
import {createHash} from 'node:crypto';
import {readFile,realpath,stat} from './coverage-storage.js';
import path from 'node:path';
import {performanceSpan} from './performance-trace.js';
import type {CanonicalFactSnapshot} from '@/shared/types/data-coverage.js';
import type {MechanicFactDocument,MechanicSnapshot,MechanicComparisonSnapshot} from '@/shared/types/mechanic-fact.js';
import {projectMechanicRelations} from '@/modules/comparison/services/mechanic-comparison-service.js';

const sha=(v:Uint8Array)=>createHash('sha256').update(v).digest('hex');
const strings=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(x=>typeof x==='string');
const statuses=['confirmed','partial','unknown','unsupported','coverage_regression'];
const operations=['damage','heal','armor_change','attack_speed_change','movement_speed_change','resource_change','unit_spawn','unit_remove','ability_add','ability_remove','status_apply','status_remove','item_grant','item_remove','variable_write','random_select','conditional_branch','unknown_operation'];
const stable=(v:unknown)=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);

export function validateMechanicDocument(doc:MechanicFactDocument,canonical:CanonicalFactSnapshot,unknownSha:string):void {
  if(doc.reconstructionInput){validateReconstructionMechanics(doc,canonical);return;}
  const unknown=canonical.unknownLayer;
  if(canonical.unknownAvailability!=='available'||!unknown||doc.schemaVersion!==1||doc.snapshotId!==unknown.snapshotId||doc.sourceSha256!==unknown.sourceSha256
    ||doc.unknownGraphSha256!==unknownSha||doc.coverageRunId!==unknown.coverageRunId||stable(doc.sourceParserIdentity)!==stable(unknown.parserIdentity)
    ||doc.observationScope!=='conditional_static_mechanics_not_runtime_simulation'||!doc.ruleIdentity?.ruleVersion
    ||!/^mechanic-rule:[a-f0-9]{64}$/u.test(doc.ruleIdentity.ruleIdentity)||!Array.isArray(doc.mechanics)||!Array.isArray(doc.resolutions)||!Array.isArray(doc.reconciliation)
    ||!strings(doc.sourceEvidenceIds)||!doc.staticGraph||!Array.isArray(doc.staticGraph.functions)||!Array.isArray(doc.staticGraph.callEdges)
    ||!Array.isArray(doc.staticGraph.unknownFacts)||!Array.isArray(doc.staticGraph.globals))throw new Error('invalid_mechanic_snapshot');
  const unknowns=new Map(unknown.unknownFacts.map(f=>[f.unknownFactId,f])),evidence=new Set(unknown.evidenceIds);
  if(doc.sourceEvidenceIds.some(id=>!evidence.has(id)))throw new Error('mechanic_evidence_not_canonical');
  const functions=new Set(doc.staticGraph.functions.map(f=>String(f.functionId))),dependencies=new Set<string>();
  for(const g of doc.staticGraph.globals)dependencies.add(String(g.factId));
  for(const f of doc.staticGraph.functions)for(const v of (f.variableDependencies??[]) as Array<{factId:string}>)dependencies.add(v.factId);
  const mechanics=new Map(doc.mechanics.map(m=>[m.mechanicId,m]));
  if(mechanics.size!==doc.mechanics.length)throw new Error('duplicate_mechanic_identity');
  if(!Array.isArray(doc.operationCatalogue)||!doc.conditionPool)throw new Error('mechanic_operation_ledger_missing');
  const operationIds=new Set<string>();
  for(const operation of doc.operationCatalogue) {
    if(operationIds.has(operation.operationId)||!operations.includes(operation.operationType)||!functions.has(operation.functionId)
      ||!strings(operation.sourceEvidenceIds)||!operation.sourceEvidenceIds.length||operation.sourceEvidenceIds.some(id=>!canonical.identityEvidence?.[id])
      ||!strings(operation.canonicalFactIds)||operation.canonicalFactIds.some(id=>!unknowns.has(id))
      ||operation.conditionSetId!==null&&!(operation.conditionSetId in doc.conditionPool)
      ||!Number.isSafeInteger(operation.sourceLocation?.line)||operation.sourceLocation.line<1)throw new Error('invalid_mechanic_operation_ledger');
    operationIds.add(operation.operationId);
  }
  for(const m of doc.mechanics) {
    if(!m.mechanicId||m.snapshotId!==doc.snapshotId||!m.subjectId||!m.comparisonAnchor||!strings(m.sourceEvidenceIds)||!m.sourceEvidenceIds.length
      ||m.sourceEvidenceIds.some(id=>!evidence.has(id)||!canonical.identityEvidence?.[id])||!strings(m.dependencyFactIds)||!m.dependencyFactIds.length
      ||!strings(m.dependencyMechanicIds)||m.dependencyMechanicIds.some(id=>!mechanics.has(id))
      ||m.dependencyFactIds.some(id=>!unknowns.has(id)&&!dependencies.has(id))
      ||!m.lineage||!strings(m.lineage.canonicalFactIds)||!m.lineage.canonicalFactIds.length||m.lineage.canonicalFactIds.some(id=>!unknowns.has(id))
      ||!strings(m.lineage.functionIds)||m.lineage.functionIds.some(id=>!functions.has(id))
      ||stable(m.lineage.evidenceIds)!==stable(m.sourceEvidenceIds)||m.lineage.ruleIdentity!==doc.ruleIdentity.ruleIdentity
      ||m.ruleIdentity!==doc.ruleIdentity.ruleIdentity||m.ruleVersion!==doc.ruleIdentity.ruleVersion
      ||!statuses.includes(m.coverageStatus)||!['confirmed','partial','unknown','not_applicable'].includes(m.playerEffectState)
      ||!m.applicability||!Array.isArray(m.operations)||!m.operations.length||m.operations.some(o=>!operations.includes(o.operationType))
      ||!Array.isArray(m.conditions)||!Array.isArray(m.parameters)||!strings(m.resolutionRefs))throw new Error('invalid_mechanic_fact_lineage');
    // The Phase 3 static builder has no runtime certification capability.
    if(m.coverageStatus==='confirmed'||m.playerEffectState==='confirmed')throw new Error('static_builder_cannot_certify_runtime_effect');
    if(m.lineage.canonicalFactIds.some(id=>m.sourceEvidenceIds.some(e=>!unknowns.get(id)!.sourceEvidenceIds.includes(e))))throw new Error('mechanic_canonical_evidence_mismatch');
  }
  const resolutionIds=new Set<string>();
  for(const r of doc.resolutions) {
    const original=unknowns.get(r.oldUnknownId),m=mechanics.get(r.newMechanicId);
    if(resolutionIds.has(r.resolutionId)||!original||!m||!r.proof||r.ruleIdentity!==doc.ruleIdentity.ruleIdentity||r.ruleVersion!==doc.ruleIdentity.ruleVersion
      ||r.coverageStatus!=='partial'||!strings(r.evidenceIds)||!r.evidenceIds.length||r.evidenceIds.some(e=>!original.sourceEvidenceIds.includes(e)||!m.sourceEvidenceIds.includes(e))
      ||!m.resolutionRefs.includes(r.resolutionId)||r.proof.canonicalFactId!==original.unknownFactId||r.proof.sourceShaScope!==doc.snapshotId
      ||stable(r.proof.sourceLocation)!==stable(m.lineage.sourceLocation)||r.proof.native!==m.operations[0].native)throw new Error('mechanic_resolution_unverifiable');
    resolutionIds.add(r.resolutionId);
  }
  if(doc.mechanics.some(m=>m.resolutionRefs.some(id=>!resolutionIds.has(id))))throw new Error('dangling_mechanic_resolution');
  const accounted=new Set<string>();
  for(const row of doc.reconciliation) {
    const original=unknowns.get(row.oldUnknownId);
    if(!original||accounted.has(row.oldUnknownId)||!row.originalRetained||row.originalContentHash!==original.contentHash
      ||!['retained_unknown','resolved_to_mechanic','partial_mechanic','identity_ambiguous','unsupported','source_unavailable'].includes(row.disposition)
      ||!strings(row.evidenceIds)||stable(row.evidenceIds)!==stable(original.sourceEvidenceIds)||!strings(row.resolutionIds)||row.resolutionIds.some(id=>!resolutionIds.has(id))
      ||row.newMechanicIds.some(id=>!mechanics.has(id))||row.disposition==='partial_mechanic'&&!row.resolutionIds.length)throw new Error('unknown_resolution_reconciliation_failed');
    accounted.add(row.oldUnknownId);
  }
  if(accounted.size!==unknowns.size)throw new Error('unknown_silently_disappeared');
}

/** Optional, integrity checked sidecar. Missing legacy artifacts never imply emptiness. */
export async function readMechanicSnapshot(directory:string,canonical:CanonicalFactSnapshot,mode:'effective'|'native'='effective'):Promise<MechanicSnapshot> {
  const unavailable=(availability:MechanicSnapshot['availability'],message:string):MechanicSnapshot=>({availability,document:null,issues:[message]});
  try {
    if(mode==='effective'&&canonical.knownLayer?.reconstructionSnapshot){const active=await readActiveReconstruction(directory,canonical.knownLayer.mapSha256,'comparison');if(!active)throw new Error('active_reconstruction_missing');validateMechanicDocument(active.mechanics,canonical,'');return {availability:'available',document:active.mechanics,issues:[]};}
    const root=path.join(directory,'artifacts/coverage/mechanics');let manifest;
    try {
      const processing=JSON.parse(await readFile(path.join(root,'processing.json'),'utf8'));
      if(processing.status!=='success')return unavailable('source_unavailable',`mechanic processing: ${processing.status==='started'?'interrupted_or_running':processing.status}`);
    } catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    try{manifest=JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8'));}
    catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return unavailable('legacy_missing','legacy_missing: no mechanic interpretation');throw e;}
    if(manifest.schemaVersion!==1||!/^\w{64}$/u.test(manifest.sha256)||typeof manifest.graphFile!=='string'
      ||path.isAbsolute(manifest.graphFile)||manifest.graphFile.includes(':')||manifest.graphFile.split(/[\\/]/u).includes('..'))throw new Error('unsafe_mechanic_manifest');
    const base=await realpath(root),file=await realpath(path.join(base,manifest.graphFile));
    // The verified historical sample contains more static unknown sites than
    // the candidates. Keep a finite bound while supporting that complete graph.
    if(!file.startsWith(base+path.sep)||(await stat(file)).size>512*1024*1024)throw new Error('mechanic_archive_bounds');
    const endGraph=performanceSpan('mechanic.graph_load',{sourceSha:manifest.sourceSha256});
    const fine=(stage:string,details:Record<string,unknown>={})=>manifest.sourceSha256===process.env.GC_MECHANIC_PROFILE_SOURCE_SHA?performanceSpan('mechanic.'+stage,{sourceSha:manifest.sourceSha256,...details}):()=>undefined;
    const bytes=await readFile(file);const endHash=fine('manifest_byte_hash',{bytes:bytes.length});if(sha(bytes)!==manifest.sha256)throw new Error('mechanic_archive_integrity_failed');endHash();
    const doc=(()=>{const endText=fine('utf8_decode');const text=bytes.toString('utf8');endText();
      const endParse=fine('json_parse',{characters:text.length});const parsed=JSON.parse(text) as MechanicFactDocument;endParse();return parsed;})();
    endGraph();
    const unknownManifest=JSON.parse(await readFile(path.join(directory,'artifacts/coverage/facts/manifest.json'),'utf8'));
    if(stable(doc.ruleIdentity)!==stable(manifest.ruleIdentity)||doc.sourceSha256!==manifest.sourceSha256||doc.snapshotId!==manifest.snapshotId
      ||manifest.unknownGraphSha256!==unknownManifest.sha256)throw new Error('mechanic_manifest_identity_mismatch');
    const endValidation=performanceSpan('mechanic.validation',{sourceSha:doc.sourceSha256,mechanics:doc.mechanics?.length});
    validateMechanicDocument(doc,canonical,unknownManifest.sha256);endValidation();
    return {availability:'available',document:doc,issues:[]};
  } catch(e){return unavailable('source_unavailable',e instanceof Error?e.message:String(e));}
}

/** Full validation precedes projection; the persisted graph/catalogue stay intact. */
export async function readMechanicComparisonSnapshot(directory:string,canonical:CanonicalFactSnapshot,mode:'effective'|'native'='effective'):Promise<MechanicComparisonSnapshot> {
  const snapshot=await readMechanicSnapshot(directory,canonical,mode),doc=snapshot.document;
  const endProjection=performanceSpan('mechanic.projection',{sourceSha:doc?.sourceSha256});
  const result:MechanicComparisonSnapshot={availability:snapshot.availability,issues:snapshot.issues,projection:'comparison_facts_only',
    document:doc?{schemaVersion:doc.schemaVersion,snapshotId:doc.snapshotId,sourceSha256:doc.sourceSha256,ruleIdentity:doc.ruleIdentity,mechanics:projectMechanicRelations(doc)}:null};
  endProjection();return result;
}
