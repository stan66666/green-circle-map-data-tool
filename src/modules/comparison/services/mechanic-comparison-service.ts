import {createHash} from 'node:crypto';
import type {MechanicComparisonEvent,MechanicComparisonReport,MechanicFact,MechanicFactDocument,MechanicSnapshot,MechanicComparisonSnapshot} from '@/shared/types/mechanic-fact.js';
import type {CanonicalFactSnapshot} from '@/shared/types/data-coverage.js';
import type {SourceChangeReconciliation} from './source-change-reconciliation.js';

const stable=(v:unknown):string=>JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
const sha=(v:unknown)=>createHash('sha256').update(stable(v)).digest('hex');
const semanticFields=['trigger','conditions','target','operations','executionOrder','formula','parameters','dependencyFactIds','dependencyMechanicIds'] as const;
const supported=(m:MechanicFact)=>['partial','confirmed'].includes(m.coverageStatus)&&m.operations.every(o=>o.operationType!=='unknown_operation');

/** Consumer-only report detail; persisted extraction/fact schemas stay intact. */
export interface MechanicEventSourceDetail {
  sourceSha256:string;snapshotId:string;subjectId:string;sourceMember:string;
  functionName:string;sourceLocation:Record<string,number>;values:Record<string,unknown>;
  memberName?:string;memberSha256?:string;
}
export type ReviewableMechanicEvent=MechanicComparisonEvent&{
  sourceContext?:{old:MechanicEventSourceDetail|null;current:MechanicEventSourceDetail|null};
  sourceEquivalence?:{originalType:MechanicComparisonEvent['type'];originalReason:string;scope:'verified_source_closure_not_runtime_effect';oldFunction:string;newFunction:string;oldStart:number;oldEnd:number;newStart:number;newEnd:number;closureNodeCount:number;oldMechanicId:string;currentMechanicId:string;pairedAuditEventId?:string};
};

/** Reuse an existing bilateral script/closure proof, not equal fingerprints or
 * guessed variable names. Keep every physical audit event and original verdict. */
export function reconcileNativeMechanicSourceEquivalence(report:MechanicComparisonReport,old:MechanicComparisonSnapshot,current:MechanicComparisonSnapshot,sources:SourceChangeReconciliation|undefined,oldCanonical:CanonicalFactSnapshot,currentCanonical:CanonicalFactSnapshot):void {
  const proofs=sources?.scriptLocators?.equivalentFunctions;
  if(!proofs||sources?.scriptLocators?.issues.length||!sources.inventoryVerified||!old.document||!current.document
    ||sources.baselineSha256!==old.document.sourceSha256||sources.currentSha256!==current.document.sourceSha256
    ||oldCanonical.unknownAvailability!=='available'||currentCanonical.unknownAvailability!=='available'
    ||oldCanonical.unknownLayer?.sourceSha256!==old.document.sourceSha256||currentCanonical.unknownLayer?.sourceSha256!==current.document.sourceSha256
    ||stable(old.document.ruleIdentity)!==stable(current.document.ruleIdentity))return;
  const script=sources.members.filter(m=>m.member==='war3map.j');if(script.length!==1)return;
  const oldFacts=new Map(old.document.mechanics.map(m=>[m.mechanicId,m])),newFacts=new Map(current.document.mechanics.map(m=>[m.mechanicId,m]));
  const proofGroups=(side:'oldFunction'|'newFunction')=>{const map=new Map<string,typeof proofs>();for(const p of proofs){const list=map.get(p[side])??[];list.push(p);map.set(p[side],list);}return map;};
  const oldProofs=proofGroups('oldFunction'),newProofs=proofGroups('newFunction');
  const unique=(name:string,side:'oldFunction'|'newFunction')=>(side==='oldFunction'?oldProofs:newProofs).get(name)??[];
  const proofFor=(x:MechanicFact,y:MechanicFact)=>{
    const ps=unique(x.functionName,'oldFunction');if(ps.length!==1||unique(y.functionName,'newFunction').length!==1)return null;
    const p=ps[0];if(p.newFunction!==y.functionName||p.closureNodeCount<1)return null;
    const eligible=(m:MechanicFact,c:CanonicalFactSnapshot,hash:string|null,start:number,end:number)=>Boolean(hash&&m.lineage.sourceLocation.line>=start&&m.lineage.sourceLocation.line<=end
      &&m.sourceEvidenceIds.length&&m.sourceEvidenceIds.every(id=>c.identityEvidence?.[id]?.rawHash===hash));
    if(!eligible(x,oldCanonical,script[0].oldHash,p.oldStart,p.oldEnd)||!eligible(y,currentCanonical,script[0].newHash,p.newStart,p.newEnd))return null;
    // Full body equivalence preserves statement and call-token positions. An
    // incoming trigger difference is outside that closure and must stay pending.
    if(x.lineage.sourceLocation.line-p.oldStart!==y.lineage.sourceLocation.line-p.newStart
      ||x.lineage.sourceLocation.tokenIndex!==y.lineage.sourceLocation.tokenIndex
      ||stable(x.operations.map(o=>[o.native,o.sequence]))!==stable(y.operations.map(o=>[o.native,o.sequence]))
      ||stable(x.trigger)!==stable(y.trigger))return null;
    return p;
  };
  const mark=(event:ReviewableMechanicEvent,x:MechanicFact,y:MechanicFact,p:NonNullable<ReturnType<typeof proofFor>>,paired?:string)=>{
    event.sourceEquivalence={originalType:event.type,originalReason:event.reason,scope:'verified_source_closure_not_runtime_effect',...p,oldMechanicId:x.mechanicId,currentMechanicId:y.mechanicId,...(paired?{pairedAuditEventId:paired}:{})};
    event.type='provenance_change';event.reason='Verified bilateral source-symbol/local-binding closure is equivalent; raw names or interpretation identities differ. Runtime effects remain unverified.';
  };
  const events=report.events as ReviewableMechanicEvent[];
  for(const e of events.filter(e=>e.type==='mechanic_change'&&!e.gameplayEffectConfirmed)){
    const x=e.oldMechanicId?oldFacts.get(e.oldMechanicId):undefined,y=e.newMechanicId?newFacts.get(e.newMechanicId):undefined;
    if(x&&y){const p=proofFor(x,y);if(p)mark(e,x,y,p);}
  }
  const gains=events.filter(e=>e.type==='knowledge_gain'&&!e.gameplayEffectConfirmed),losses=events.filter(e=>e.type==='coverage_regression'&&!e.gameplayEffectConfirmed);
  const gainsByFunction=new Map<string,typeof gains>();for(const gain of gains){const name=newFacts.get(gain.newMechanicId??'')?.functionName;if(name){const list=gainsByFunction.get(name)??[];list.push(gain);gainsByFunction.set(name,list);}}
  const candidates=losses.flatMap(loss=>{
    const x=loss.oldMechanicId?oldFacts.get(loss.oldMechanicId):undefined;if(!x)return [];
    const ps=unique(x.functionName,'oldFunction');if(ps.length!==1)return [];
    return (gainsByFunction.get(ps[0].newFunction)??[]).flatMap(gain=>{const y=gain.newMechanicId?newFacts.get(gain.newMechanicId):undefined;if(!y||x.coverageStatus!==y.coverageStatus||x.playerEffectState!==y.playerEffectState)return [];
      const p=proofFor(x,y);return p?[{loss,gain,x,y,p}]:[];});
  });
  for(const c of candidates)if(candidates.filter(p=>p.loss.eventId===c.loss.eventId).length===1&&candidates.filter(p=>p.gain.eventId===c.gain.eventId).length===1){
    mark(c.loss,c.x,c.y,c.p,c.gain.eventId);mark(c.gain,c.x,c.y,c.p,c.loss.eventId);
  }
  report.summary={...report.summary,mechanicChanges:events.filter(e=>e.type==='mechanic_change').length,knowledgeGains:events.filter(e=>e.type==='knowledge_gain').length,coverageRegressions:events.filter(e=>e.type==='coverage_regression').length};
}

/** Add only a uniquely verified decoded member name/hash, never infer a tower
 * or ability from a function label or repeated value. */
export function attachMechanicSourceEvidence(report:MechanicComparisonReport,old:CanonicalFactSnapshot,current:CanonicalFactSnapshot,sources:SourceChangeReconciliation|undefined):void {
  for(const event of report.events as ReviewableMechanicEvent[])for(const [side,canonical] of [['old',old],['current',current]] as const){
    const context=event.sourceContext?.[side];
    if(!context||canonical.unknownAvailability!=='available'||context.sourceSha256!==canonical.unknownLayer?.sourceSha256)continue;
    const hashes=[...new Set(event.sourceEvidenceIds[side].flatMap(id=>{
      const value=canonical.identityEvidence?.[id]?.rawHash??canonical.decodedEvidenceHashes?.[id];return value&&/^[a-f0-9]{64}$/u.test(value)?[value]:[];
    }))];
    if(hashes.length!==1)continue;
    context.memberSha256=hashes[0];
    const names=[...new Set((side==='old'?sources?.baselineSha256:sources?.currentSha256)===context.sourceSha256
      ?sources?.members.filter(m=>(side==='old'?m.oldHash:m.newHash)===hashes[0]).map(m=>m.member)??[]:[])];
    if(names.length===1)context.memberName=names[0];
  }
}

/** Reference IDs are provenance. Compare proven static registration structure instead. */
export function projectMechanicRelations(doc:MechanicFactDocument):MechanicFact[] {
  const graph=doc.staticGraph;
  const functions=new Map((graph?.functions??[]).map(f=>[String(f.sourceMember)+':'+String(f.functionName),f]));
  const functionScopes=new Map((graph?.functions??[]).map(f=>[String(f.functionId),String(f.sourceMember)]));
  const relations=new Map((graph?.triggerRelations??[]).map(r=>[String(r.relationId),r]));
  const nodes=new Map<string,Record<string,unknown>>();
  for(const node of graph?.triggerNodes??[])for(const id of (node.registrations as string[]??[]))nodes.set(id,node);
  const semanticTrigger=(id:string):string=>{
    const node=nodes.get(id);if(!node)return id;
    const registrations=(node.registrations as string[]).map(ref=>{
      const r=relations.get(ref);if(!r)return {unobservedReference:ref};
      const arguments_=(r.arguments as string[][]).map(tokens=>stable(tokens)===stable(node.receiver)?['@same-syntactic-receiver']:tokens.map((token,index)=>{
        const f=tokens[index-1]==='function'?functions.get(functionScopes.get(String(r.functionId))+':'+token):undefined;
        return f?.identityStatus==='structurally_unique'?'@unique-function:'+String(f.matchingFingerprint):token;
      }));
      return {registration:r.registration,arguments:arguments_,eventKinds:r.eventKinds,executionOrder:r.executionOrder};
    }).sort((a,b)=>stable(a).localeCompare(stable(b)));
    return 'static-trigger:'+stable({registrations,scope:'syntactic_registration_only_alias_and_lifetime_unknown'});
  };
  return doc.mechanics.map(m=>({...m,trigger:m.trigger.map(semanticTrigger).sort(),
    dependencyFactIds:m.dependencyFactIds.filter(id=>!m.lineage.canonicalFactIds.includes(id))}));
}

/** Separate knowledge/mechanic channel. Never writes the Phase 1 reducer. */
export function compareMechanics(old:MechanicSnapshot|MechanicComparisonSnapshot,current:MechanicSnapshot|MechanicComparisonSnapshot):MechanicComparisonReport {
  const a=old.document,b=current.document,events:MechanicComparisonEvent[]=[];
  const sourceChanged=Boolean(a&&b&&a.sourceSha256!==b.sourceSha256);
  const sameRules=Boolean(a&&b&&stable(a.ruleIdentity)===stable(b.ruleIdentity));
  function emit(type:MechanicComparisonEvent['type'],left:MechanicFact|null,right:MechanicFact|null,fields:string[],reason:string) {
    const confirmed=type==='mechanic_change'&&sourceChanged&&sameRules&&left?.playerEffectState==='confirmed'&&right?.playerEffectState==='confirmed'&&left.coverageStatus==='confirmed'&&right.coverageStatus==='confirmed';
    const context=(document:typeof a,fact:MechanicFact|null):MechanicEventSourceDetail|null=>document&&fact?{
      sourceSha256:document.sourceSha256,snapshotId:fact.snapshotId,subjectId:fact.subjectId,sourceMember:fact.sourceMember,
      functionName:fact.functionName,sourceLocation:fact.lineage.sourceLocation,
      values:Object.fromEntries(fields.filter(field=>(semanticFields as readonly string[]).includes(field)).map(field=>[field,fact[field as typeof semanticFields[number]]])),
    }:null;
    const event:ReviewableMechanicEvent={eventId:'mechanic-event:'+sha([type,a?.snapshotId,b?.snapshotId,left?.mechanicId,right?.mechanicId,fields]).slice(0,32),type,
      oldMechanicId:left?.mechanicId??null,newMechanicId:right?.mechanicId??null,changedFields:fields,
      direction:'unknown',gameplayEffectConfirmed:Boolean(confirmed),sourceEvidenceIds:{old:left?.sourceEvidenceIds??[],current:right?.sourceEvidenceIds??[]},
      dependencyFactIds:[...new Set([...(left?.dependencyFactIds??[]),...(right?.dependencyFactIds??[]),...(left?.lineage.canonicalFactIds??[]),...(right?.lineage.canonicalFactIds??[])])].sort(),resolutionRefs:[...new Set([...(left?.resolutionRefs??[]),...(right?.resolutionRefs??[])])].sort(),
      ruleIdentities:{old:a?.ruleIdentity.ruleIdentity??null,current:b?.ruleIdentity.ruleIdentity??null},reason,sourceChanged,knowledgeChanged:type==='knowledge_gain',
      sourceContext:{old:context(a,left),current:context(b,right)},
      ...(confirmed?{newlyDiscoveredGameplayChange:{code:'NEWLY_DISCOVERED_GAMEPLAY_CHANGE' as const,oldBehavior:left,newBehavior:right,
        sourceProof:{baselineSha:a!.sourceSha256,currentSha:b!.sourceSha256,oldEvidence:left!.sourceEvidenceIds,currentEvidence:right!.sourceEvidenceIds},whyPreviouslyMissed:'New independent mechanic channel; legacy gold remains frozen pending review'}}:{})};
    events.push(event);
  }
  if(old.availability==='source_unavailable'||current.availability==='source_unavailable')emit('source_unavailable',null,null,[],'Mechanic evidence or rule integrity unavailable');
  else {
    const oldIndex=new Map<string,MechanicFact[]>(),newIndex=new Map<string,MechanicFact[]>();
    for(const [document,index] of [[a,oldIndex],[b,newIndex]] as const)for(const m of document?projectMechanicRelations(document as MechanicFactDocument):[]){const rows=index.get(m.comparisonAnchor)??[];rows.push(m);index.set(m.comparisonAnchor,rows);}
    for(const anchor of [...new Set([...oldIndex.keys(),...newIndex.keys()])].sort()) {
      const left=oldIndex.get(anchor)??[],right=newIndex.get(anchor)??[];
      if(left.length>1||right.length>1||[...left,...right].some(m=>m.identityStatus==='ambiguous')){emit('identity_ambiguous',left[0]??null,right[0]??null,[],'Structural relation has multiple candidates; no gameplay assertion');continue;}
      const x=left[0]??null,y=right[0]??null;
      if(!x&&y){emit('knowledge_gain',null,y,[],'New static interpretation; source additions remain in the existing Unknown channel');continue;}
      if(x&&!y){emit('coverage_regression',x,null,[],'Previously interpreted relation is no longer explained; source removal unproven');continue;}
      if(!x||!y)continue;
      if(supported(x)&&!supported(y)){emit('coverage_regression',x,y,[],'Known static operation became unsupported');continue;}
      if(!supported(x)&&supported(y)){emit('knowledge_gain',x,y,[],'Interpreter now explains a retained Unknown');continue;}
      const fields=semanticFields.filter(field=>stable(x[field])!==stable(y[field]));
      if(fields.length) {
        if(fields.every(f=>f==='trigger')&&[...x.trigger,...y.trigger].every(id=>id.startsWith('trigger:')))emit('provenance_change',x,y,fields,'Unresolved registration reference IDs changed; executable relation change is unproven');
        else if(!sourceChanged||!sameRules)emit('knowledge_gain',x,y,fields,'Source/rule separation: interpretation changed, not a proven map update');
        else emit('mechanic_change',x,y,fields,'Double-sided static relationship differs; runtime effect direction remains unknown');
      } else if(x.functionName!==y.functionName)emit('provenance_change',x,y,[],'Unique structure and call relationships match across function rename');
    }
  }
  events.sort((x,y)=>x.eventId.localeCompare(y.eventId));
  return {schemaVersion:1,baselineSnapshotId:a?.snapshotId??null,currentSnapshotId:b?.snapshotId??null,events,
    summary:{mechanicChanges:events.filter(e=>e.type==='mechanic_change').length,knowledgeGains:events.filter(e=>e.type==='knowledge_gain').length,
      coverageRegressions:events.filter(e=>e.type==='coverage_regression').length,unknownDirections:events.filter(e=>e.direction==='unknown').length,newlyDiscoveredGameplayChanges:events.filter(e=>e.newlyDiscoveredGameplayChange).length},
    legacyGameplayProjection:'unchanged',issues:[...old.issues,...current.issues]};
}

/** Keep native map observations and tower reconstruction in separate comparison namespaces. */
export function compareMechanicNamespaces(old:MechanicComparisonSnapshot,current:MechanicComparisonSnapshot,oldNative:MechanicComparisonSnapshot,currentNative:MechanicComparisonSnapshot,scope:{oldReconstructed:boolean;currentReconstructed:boolean}):MechanicComparisonReport&{nativeSourceComparison?:MechanicComparisonReport;interpretationScope?:'independent_tower_reconstruction';nativeInputCounts?:{baseline:number|null;current:number|null}} {
 if(!scope.oldReconstructed&&!scope.currentReconstructed)return compareMechanics(old,current);
 const absent={availability:'legacy_missing' as const,document:null,issues:[],projection:'comparison_facts_only' as const};
 return {...compareMechanics(scope.oldReconstructed?old:absent,scope.currentReconstructed?current:absent),
  nativeSourceComparison:compareMechanics(oldNative,currentNative),interpretationScope:'independent_tower_reconstruction' as const,
  nativeInputCounts:{baseline:oldNative.document?.mechanics.length??null,current:currentNative.document?.mechanics.length??null}};
}
