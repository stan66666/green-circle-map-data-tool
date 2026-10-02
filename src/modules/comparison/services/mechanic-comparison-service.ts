import {createHash} from 'node:crypto';
import type {MechanicComparisonEvent,MechanicComparisonReport,MechanicFact,MechanicFactDocument,MechanicSnapshot,MechanicComparisonSnapshot} from '@/shared/types/mechanic-fact.js';

const stable=(v:unknown):string=>JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
const sha=(v:unknown)=>createHash('sha256').update(stable(v)).digest('hex');
const semanticFields=['trigger','conditions','target','operations','executionOrder','formula','parameters','dependencyFactIds','dependencyMechanicIds'] as const;
const supported=(m:MechanicFact)=>['partial','confirmed'].includes(m.coverageStatus)&&m.operations.every(o=>o.operationType!=='unknown_operation');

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
    events.push({eventId:'mechanic-event:'+sha([type,a?.snapshotId,b?.snapshotId,left?.mechanicId,right?.mechanicId,fields]).slice(0,32),type,
      oldMechanicId:left?.mechanicId??null,newMechanicId:right?.mechanicId??null,changedFields:fields,
      direction:'unknown',gameplayEffectConfirmed:Boolean(confirmed),sourceEvidenceIds:{old:left?.sourceEvidenceIds??[],current:right?.sourceEvidenceIds??[]},
      dependencyFactIds:[...new Set([...(left?.dependencyFactIds??[]),...(right?.dependencyFactIds??[]),...(left?.lineage.canonicalFactIds??[]),...(right?.lineage.canonicalFactIds??[])])].sort(),resolutionRefs:[...new Set([...(left?.resolutionRefs??[]),...(right?.resolutionRefs??[])])].sort(),
      ruleIdentities:{old:a?.ruleIdentity.ruleIdentity??null,current:b?.ruleIdentity.ruleIdentity??null},reason,sourceChanged,knowledgeChanged:type==='knowledge_gain',
      ...(confirmed?{newlyDiscoveredGameplayChange:{code:'NEWLY_DISCOVERED_GAMEPLAY_CHANGE' as const,oldBehavior:left,newBehavior:right,
        sourceProof:{baselineSha:a!.sourceSha256,currentSha:b!.sourceSha256,oldEvidence:left!.sourceEvidenceIds,currentEvidence:right!.sourceEvidenceIds},whyPreviouslyMissed:'New independent mechanic channel; legacy gold remains frozen pending review'}}:{})});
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
