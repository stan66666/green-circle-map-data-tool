import {createHash} from 'node:crypto';
import type {CanonicalFactSnapshot,UnknownFact,IdentityFeature,UnknownIdentityAudit,IdentityDisposition,EquivalenceProof} from '@/shared/types/data-coverage.js';

export const IDENTITY_RULE='unknown-identity-h1';
export const FINGERPRINT_RULE='lexical-structure-h1';
function canonical(v:unknown):unknown {
  return Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)])):v??null;
}
export const stable=(v:unknown):string=>JSON.stringify(canonical(v));
export const fingerprint=(v:unknown)=>createHash('sha256').update(stable(v)).digest('hex');
const words=/^[A-Za-z_][A-Za-z0-9_]*$/;
const tokenPattern=/\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'[^'\r\n]*'|[A-Za-z_][A-Za-z0-9_]*|\$[0-9A-Fa-f]+|\d+(?:\.\d+)?|\S/g;
const dynamic=/\b(?:ExecuteFunc|Preloader|Cheat|CallByName|GetVariableByName)\b/;
export function lexicalTokens(text:string) {
  const result:string[]=[];let previous=0;
  for(const match of text.matchAll(tokenPattern)) {
    const value=match[0];if(value.startsWith('//'))continue;
    if(result.length&&/[\r\n]/.test(text.slice(previous,match.index)))result.push('\n');
    result.push(value);previous=match.index+value.length;
  }
  return result;
}
function normalizeLocal(values:string[]) {
  const names:string[]=[];const types=new Set<string>();let valid=values[0]==='function'&&values.at(-1)==='endfunction';
  const start=values.indexOf('takes'),end=values.indexOf('returns');valid=valid&&start===2&&end>start;
  const parameters=values.slice(start+1,end);
  types.add(values[end+1]);
  if(parameters.join(' ')!=='nothing')for(const group of parameters.join(' ').split(',')) {
    const pair=group.trim().split(/\s+/);if(pair.length!==2||!pair.every(x=>words.test(x)))valid=false;else {types.add(pair[0]);names.push(pair[1]);}
  }
  for(let i=0;i<values.length;i++)if(values[i]==='local') {
    types.add(values[i+1]);
    let j=i+2;if(values[j]==='array')j++;
    if(!words.test(values[j]??''))valid=false;else names.push(values[j]);
  }
  const reserved=new Set(['function','takes','returns','nothing','integer','real','boolean','string','code','handle','local','array','call','set','if','then','else','elseif','endif','loop','exitwhen','endloop','return','endfunction','globals','endglobals','constant','native','type','extends','debug','true','false','null','not','and','or']);
  if(new Set(names).size!==names.length||names.some(n=>reserved.has(n)||types.has(n)||n===values[1])||values.some((v,i)=>names.includes(v)&&(values[i+1]==='('||values[i-1]==='function')))valid=false;
  if(values.some(v=>v.startsWith('/*'))||dynamic.test(values.join(' '))||values.some(v=>v.startsWith('"')&&names.some(n=>new RegExp('\\b'+n+'\\b').test(v))))valid=false;
  const map=new Map(names.map((n,i)=>[n,'@local:'+i]));
  return {valid,arity:parameters.join(' ')==='nothing'?0:parameters.filter(v=>v===',').length+1,values:valid?values.map(v=>map.get(v)??v):values};
}
const family=(key:unknown)=>typeof key==='string'&&key.startsWith('mpq:')?key.split(':').slice(0,3).join(':'):String(key??'unlocated');

export function identityFeatures(snapshot:CanonicalFactSnapshot):Record<string,IdentityFeature> {
  const result:Record<string,IdentityFeature>={};const cache=new Map<string,{text:string;renameRisk:boolean;chars:string[]|null;outsideNames:Set<string>;allNames:Set<string>;sourceKeys:Set<string>}>();
  for(const [id,e] of Object.entries(snapshot.identityEvidence??{}))cache.set(id,{text:e.text,outsideNames:new Set(),allNames:new Set(e.text.match(/[A-Za-z_][A-Za-z0-9_]*/g)??[]),sourceKeys:new Set((snapshot.unknownLayer?.unknownFacts??[]).filter(f=>f.sourceEvidenceIds.includes(id)).map(f=>String(f.identity.sourceKey))),chars:/[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(e.text)?Array.from(e.text):null,renameRisk:dynamic.test(e.text)||e.text.includes('"')||e.text.includes('/*')});
  for(const [id,entry] of cache) {
    const ranges=(snapshot.unknownLayer?.unknownFacts??[]).filter(f=>f.factType==='unknown_script_region'&&f.identity.functionId&&f.sourceEvidenceIds.includes(id)&&Number.isSafeInteger(f.location.characterStart)&&Number.isSafeInteger(f.location.characterEnd))
      .map(f=>[Number(f.location.characterStart),Number(f.location.characterEnd)]).sort((a,b)=>a[0]-b[0]);
    const slice=(start:number,end?:number)=>entry.chars?entry.chars.slice(start,end).join(''):entry.text.slice(start,end);
    let cursor=0;const remainder:string[]=[];
    for(const [start,end] of ranges){if(start<cursor)continue;remainder.push(slice(cursor,start));cursor=end;}
    remainder.push(slice(cursor));entry.outsideNames=new Set(remainder.join(' ').match(/[A-Za-z_][A-Za-z0-9_]*/g)??[]);
  }
  for(const fact of snapshot.unknownLayer?.unknownFacts??[]) {
    const sourceFamily=family(fact.identity.sourceKey);const context=stable([fact.factType,fact.identity.sourceKey,fact.identity.objectId??null,fact.identity.nativeCall??null]);
    const feature:IdentityFeature={structuralFingerprintVersion:FINGERPRINT_RULE,sourceFamily,context,arity:null,structuralHash:fact.structureHash,exactBodyHash:null,localHash:null,lexicalHash:null,functionId:typeof fact.identity.functionId==='string'?fact.identity.functionId:null,calls:[],references:[],dynamicRisk:true,verified:false,tokenCount:0};
    const entry=fact.sourceEvidenceIds.map(id=>cache.get(id)).find(Boolean);
    const start=fact.location.characterStart,end=fact.location.characterEnd;
    if(fact.factType==='unknown_script_region'&&entry&&Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&(start as number)>=0&&(end as number)>=(start as number)) {
      const chars=entry.chars;
      const text=chars?chars.slice(start as number,end as number).join(''):entry.text.slice(start as number,end as number);
      const values=lexicalTokens(text),local=normalizeLocal(values);
      if(values[1]===feature.functionId&&values.at(-1)==='endfunction'&&fingerprint(text)===fact.contentHash) {
        feature.verified=true;feature.arity=local.arity;feature.tokenCount=values.length;
        feature.lexicalHash=fingerprint(values);feature.localHash=local.valid?fingerprint(local.values):null;
        const body=local.values.map((v,i)=>i===1?'@declaration':v);
        feature.exactBodyHash=local.valid?fingerprint(body):null;
        // Shape is only a candidate index. Constants remain exact in both shape
        // and proof; global/callee identifiers may be abstracted for blocking.
        feature.structuralHash=fingerprint(body.map(v=>words.test(v)&&!['function','takes','returns','nothing','call','set','local','return','if','then','else','endif','loop','exitwhen','endloop','endfunction','integer','real','boolean','string','code','true','false','null','and','or','not'].includes(v)?'@identifier':v));
        feature.dynamicRisk=dynamic.test(text)||text.includes('/*')||values.some(v=>v.startsWith('"'));
        const positions:number[]=[];
        for(let i=0;i<values.length-1;i++)if(words.test(values[i])&&values[i+1]==='(')positions.push(i);
        for(let i=1;i<values.length-1;i++)if(values[i]==='function'&&words.test(values[i+1]))positions.push(i+1);
        positions.sort((a,b)=>a-b);const positionSet=new Set(positions);
        const skeleton=fingerprint(body.map((v,i)=>positionSet.has(i)?'@static-reference':v));
        const referenceNames=positions.map(i=>[i,values[i]]);const targetCache=new Map<string,string>();
        for(const i of positions) {
          const target=values[i];feature.calls.push(target);
          let otherTargets=targetCache.get(target);
          if(!otherTargets){otherTargets=fingerprint(referenceNames.map(([p,name])=>[p,name===target?'@candidate':name]));targetCache.set(target,otherTargets);}
          feature.references.push({target,siteHash:fingerprint([i,skeleton,otherTargets])});
        }
        // Member-wide string/dynamic names are barriers specifically to function
        // renaming, even when a local function appears innocuous.
        if(entry.renameRisk||entry.outsideNames.has(feature.functionId!)||[...cache.values()].some(other=>other!==entry&&[...other.sourceKeys].some(key=>key!==fact.identity.sourceKey)&&other.allNames.has(feature.functionId!)))feature.context+='|rename_barrier';
      }
    }
    result[fact.unknownFactId]=feature;
  }
  const owners=new Map<string,IdentityFeature>();
  for(const fact of snapshot.unknownLayer?.unknownFacts??[])if(fact.factType==='unknown_script_region'&&result[fact.unknownFactId].verified)
    owners.set(stable([fact.identity.sourceKey,fact.identity.functionId]),result[fact.unknownFactId]);
  for(const fact of snapshot.unknownLayer?.unknownFacts??[])if(fact.factType==='unknown_binding') {
    const owner=owners.get(stable([fact.identity.sourceKey,fact.identity.functionId]));
    // Owner shape narrows inspection, never certifies the binding's behavior.
    // Every excluded binding hypothesis still belongs to the deferred pool.
    if(owner)result[fact.unknownFactId].structuralHash=fingerprint([fact.structureHash,owner.structuralHash,fact.identity.nativeCall]);
  }
  return Object.fromEntries(Object.entries(result).sort(([a],[b])=>a.localeCompare(b)));
}
export function equivalence(old:UnknownFact,now:UnknownFact,proofType:string,constraints:EquivalenceProof['constraints']):EquivalenceProof {
  return {proofType,ruleVersion:IDENTITY_RULE,oldEvidenceIds:[...old.sourceEvidenceIds].sort(),newEvidenceIds:[...now.sourceEvidenceIds].sort(),constraints,result:'proven'};
}

export function matchUnknownIdentities(a:CanonicalFactSnapshot,b:CanonicalFactSnapshot):UnknownIdentityAudit {
  const old=[...(a.unknownLayer?.unknownFacts??[])].sort((x,y)=>x.unknownFactId.localeCompare(y.unknownFactId));
  const now=[...(b.unknownLayer?.unknownFacts??[])].sort((x,y)=>x.unknownFactId.localeCompare(y.unknownFactId));
  const af=identityFeatures(a),bf=identityFeatures(b);
  const audit:UnknownIdentityAudit={ruleVersion:IDENTITY_RULE,structuralFingerprintVersion:FINGERPRINT_RULE,features:{...af,...Object.fromEntries(Object.entries(bf).map(([k,v])=>['current:'+k,v]))},dispositions:[],pools:{},baselineFactIds:old.map(f=>f.unknownFactId),currentFactIds:now.map(f=>f.unknownFactId),
    safetyRules:['observation fact type is a separate canonical domain','one-to-one exact stable identifier within unchanged variant context','byte offsets and declaration order never enter identity'],
    heuristicRules:['source family / arity / structural shape narrow active candidates only; every excluded historical hypothesis is retained in a deferred pool','no fuzzy similarity or numeric-value matching proves identity'],logicalCandidateRelations:0,activeCandidateRelations:0,deferredCandidateRelations:0,physicalCandidateIds:0};
  const oldMap=new Map(old.map(f=>[f.unknownFactId,f]));const nowMap=new Map(now.map(f=>[f.unknownFactId,f]));
  const usedOld=new Set<string>(),usedNow=new Set<string>();
  for(const f of now)if(oldMap.has(f.unknownFactId)&&f.identityStatus==='stable'&&oldMap.get(f.unknownFactId)!.identityStatus==='stable') {
    usedOld.add(f.unknownFactId);usedNow.add(f.unknownFactId);audit.dispositions.push({oldFactId:f.unknownFactId,newFactId:f.unknownFactId,matchedIdentity:f.unknownFactId,tier:'exact'});
  }
  for(const f of now)if(oldMap.has(f.unknownFactId)&&!usedNow.has(f.unknownFactId)) {
    usedOld.add(f.unknownFactId);usedNow.add(f.unknownFactId);audit.dispositions.push({oldFactId:f.unknownFactId,newFactId:f.unknownFactId,matchedIdentity:f.unknownFactId,tier:'ambiguous',ambiguityReason:'source_identity_ambiguous'});
  }
  const inbound=(facts:UnknownFact[],features:Record<string,IdentityFeature>)=>{
    const index=new Map<string,string[]>();
    for(const owner of facts.filter(f=>f.factType==='unknown_script_region'))for(const ref of features[owner.unknownFactId].references) {
      const key=stable([owner.identity.sourceKey,ref.target]);const list=index.get(key)??[];
      list.push(stable([owner.unknownFactId,ref.siteHash]));index.set(key,list);
    }
    for(const list of index.values())list.sort();return index;
  };
  const ai=inbound(old,af),bi=inbound(now,bf);
  const proofKey=(f:UnknownFact,x:IdentityFeature)=>stable([f.factType,f.identity.sourceKey,x.exactBodyHash]);
  const oldProof=new Map<string,UnknownFact[]>(),newProof=new Map<string,UnknownFact[]>();
  for(const [facts,features,index,used] of [[old,af,oldProof,usedOld],[now,bf,newProof,usedNow]] as const)for(const f of facts) {
    const x=features[f.unknownFactId];if(used.has(f.unknownFactId)||f.factType!=='unknown_script_region'||!x.verified||!x.exactBodyHash||x.dynamicRisk||x.context.includes('rename_barrier'))continue;
    const key=proofKey(f,x);const list=index.get(key)??[];list.push(f);index.set(key,list);
  }
  for(const [key,olds] of oldProof) {
    const news=newProof.get(key);if(olds.length!==1||news?.length!==1)continue;
    const x=olds[0],y=news[0];
    const incomingOld=ai.get(stable([x.identity.sourceKey,x.identity.functionId]))??[];
    const incomingNew=bi.get(stable([y.identity.sourceKey,y.identity.functionId]))??[];
    if(!incomingOld.length||stable(incomingOld)!==stable(incomingNew))continue;
    if(incomingOld.some(entry=>!usedOld.has((JSON.parse(entry) as string[])[0])))continue;
    usedOld.add(x.unknownFactId);usedNow.add(y.unknownFactId);
    audit.dispositions.push({oldFactId:x.unknownFactId,newFactId:y.unknownFactId,matchedIdentity:x.unknownFactId,tier:'relationship',proof:equivalence(x,y,'function_rename_with_static_owner',{exactBodyIncludingValues:true,identicalVariant:true,uniqueBijection:true,stableOwners:true,orderedCallerSitesEqual:true,noDynamicOrStringLookup:true,bodyHash:af[x.unknownFactId].exactBodyHash!,ownerSitesHash:fingerprint(incomingOld),ownerSites:stable(incomingOld)})});
  }
  const remainingOld=old.filter(f=>!usedOld.has(f.unknownFactId)),remainingNow=now.filter(f=>!usedNow.has(f.unknownFactId));
  const poolCache=new Map<string,string>();
  function pool(facts:UnknownFact[],key:string,reason:string,components:Record<string,string|number|boolean>) {
    if(!facts.length)return undefined;
    if(poolCache.has(key))return poolCache.get(key)!;
    const ids=facts.map(f=>f.unknownFactId).sort();const poolId='pool:'+fingerprint([key,ids]);poolCache.set(key,poolId);
    audit.pools[poolId]={poolId,factIds:ids,reason,scoreComponents:components,evidenceBasis:[...new Set(facts.flatMap(f=>f.sourceEvidenceIds))].sort()};return poolId;
  }
  // Build indexes once. No per-fact all-file scan, and no materialized cross product.
  const makeIndexes=(facts:UnknownFact[],features:Record<string,IdentityFeature>)=>{
    const broad=new Map<string,UnknownFact[]>(),narrow=new Map<string,UnknownFact[]>();
    for(const f of facts)for(const [index,key] of [[broad,f.factType],[narrow,stable([f.factType,features[f.unknownFactId].sourceFamily,features[f.unknownFactId].context,features[f.unknownFactId].arity,features[f.unknownFactId].structuralHash])]] as const) {
      const list=index.get(key)??[];list.push(f);index.set(key,list);
    }
    return {broad,narrow};
  };
  const oldIndex=makeIndexes(remainingOld,af),newIndex=makeIndexes(remainingNow,bf);
  for(const [facts,features,index,side] of [[remainingNow,bf,oldIndex,'old'],[remainingOld,af,newIndex,'new']] as const)for(const f of facts) {
    const x=features[f.unknownFactId];const narrowKey=stable([f.factType,x.sourceFamily,x.context,x.arity,x.structuralHash]);
    const active=index.narrow.get(narrowKey)??[];const broad=index.broad.get(f.factType)??[];
    const activePoolId=pool(active,side+':active:'+narrowKey,'structural_index_not_equivalence',{sameFactType:true,sameSourceFamily:true,arity:x.arity??'unknown',shapeVersion:FINGERPRINT_RULE,valuesRetained:true});
    const deferredPoolId=pool(broad,side+':deferred:'+f.factType,'heuristic_exclusions_remain_recoverable',{sameCanonicalDomain:true,notAnEquivalenceProof:true,materializedCrossProduct:false});
    audit.activeCandidateRelations+=active.length;audit.deferredCandidateRelations+=broad.length-active.length;
    audit.dispositions.push({oldFactId:side==='new'?f.unknownFactId:null,newFactId:side==='old'?f.unknownFactId:null,matchedIdentity:f.unknownFactId,tier:'ambiguous',activePoolId,deferredPoolId,excludeActiveFromDeferred:true,
      ambiguityReason:f.identityStatus==='candidate'?'source_identity_ambiguous':f.identity.functionId?'function_renamed_candidate':broad.length?'candidate_unresolved':'owner_unresolved'});
  }
  audit.logicalCandidateRelations=audit.activeCandidateRelations+audit.deferredCandidateRelations;
  audit.physicalCandidateIds=Object.values(audit.pools).reduce((n,p)=>n+p.factIds.length,0);
  audit.dispositions.sort((x,y)=>stable([x.oldFactId,x.newFactId]).localeCompare(stable([y.oldFactId,y.newFactId])));
  return audit;
}

/** Lossless on-demand expansion; heuristics never remove hypotheses. */
export function candidateIds(audit:UnknownIdentityAudit,disposition:IdentityDisposition) {
  return [...new Set([...(disposition.activePoolId?audit.pools[disposition.activePoolId].factIds:[]),...(disposition.deferredPoolId?audit.pools[disposition.deferredPoolId].factIds:[])])].sort();
}

/** Derived features are reversible from immutable Raw Evidence + versioned rule.
 * All candidates/proofs/lineage remain inline. No Top N or feature sampling.
 */
export function compactIdentityFeatures(audit:UnknownIdentityAudit,a:CanonicalFactSnapshot,b:CanonicalFactSnapshot) {
  const values=Object.values(audit.features);
  audit.featureCatalogue={representation:'reconstructable_raw_evidence_reference',sha256:featureCatalogueHash(audit.features),featureCount:values.length,
    verifiedCount:values.filter(f=>f.verified).length,referenceCount:values.reduce((n,f)=>n+f.references.length,0),ruleVersion:IDENTITY_RULE,
    baselineSnapshot:a.unknownLayer!.snapshotId,currentSnapshot:b.unknownLayer!.snapshotId};
  audit.features={};
}
function featureCatalogueHash(features:Record<string,IdentityFeature>) {
  // Same canonical SHA as fingerprint(features), with bounded serialization
  // workspace per function rather than a second full catalogue in memory.
  const digest=createHash('sha256').update('{');let first=true;
  for(const [key,value] of Object.entries(features).sort(([a],[b])=>a.localeCompare(b))) {
    if(!first)digest.update(',');first=false;digest.update(JSON.stringify(key)).update(':').update(stable(value));
  }
  return digest.update('}').digest('hex');
}
export function expandIdentityFeatures(audit:UnknownIdentityAudit,a:CanonicalFactSnapshot,b:CanonicalFactSnapshot) {
  const ref=audit.featureCatalogue;
  if(!ref)return audit.features;
  if(ref.ruleVersion!==IDENTITY_RULE||a.unknownLayer?.snapshotId!==ref.baselineSnapshot||b.unknownLayer?.snapshotId!==ref.currentSnapshot)throw new Error('feature_reference_identity_mismatch');
  const values={...identityFeatures(a),...Object.fromEntries(Object.entries(identityFeatures(b)).map(([k,v])=>['current:'+k,v]))};
  if(featureCatalogueHash(values)!==ref.sha256)throw new Error('feature_reference_integrity_failure');
  return values;
}
