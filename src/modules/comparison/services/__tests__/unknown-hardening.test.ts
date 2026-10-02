import type {CanonicalFactSnapshot,UnknownFact,DataCoverageFactDocument} from '@/shared/types/data-coverage.js';
import {buildDataCoverageComparison,selectDataCoverageEvents} from '../data-coverage-comparison-service.js';
import {fingerprint,lexicalTokens,matchUnknownIdentities,candidateIds,expandIdentityFeatures} from '../unknown-identity-matcher.js';
import {coverageCandidateIds} from '../../utils/data-coverage-presentation.js';

const A='a'.repeat(64),B='b'.repeat(64);
const fn=(name:string,body='call Do(1)')=>`function ${name} takes nothing returns nothing\n${body}\nendfunction`;
function source(text:string,sha=A,key='mpq:a:b:0:0'):CanonicalFactSnapshot {
  const facts:UnknownFact[]=[],gaps:DataCoverageFactDocument['coverageGaps']=[];
  for(const match of text.matchAll(/function (\w+) takes[^\n]*\n[\s\S]*?endfunction/g)) {
    const identity={sourceKey:key,functionId:match[1]},id='unknown:'+fingerprint(['unknown_script_region',identity]),gapId='gap:'+id;
    facts.push({unknownFactId:id,snapshotId:'map:'+sha,identity,identityStatus:'stable',factType:'unknown_script_region',
      canonicalClass:'unknown_observation',knowledgeState:'unknown',valueState:'observed_bytes',sourcePresence:'present',sourceEvidenceIds:['raw'],
      location:{characterStart:match.index,characterEnd:match.index+match[0].length},reason:'fixture observation',coverageStatus:'unknown',firstSeenSnapshot:'map:'+sha,
      relatedGapIds:[gapId],candidateRelation:{status:'unresolved',candidates:[]},contentHash:fingerprint(match[0]),semanticHash:fingerprint(lexicalTokens(match[0])),
      structureHash:fingerprint(['function',key]),alphaEquivalentHash:null,alphaProof:false,assertions:{sourceExists:'confirmed',gameplayEffect:'unknown'},observedValue:null});
    gaps.push({gapId,category:'unexplained',description:'uninterpreted',evidenceIds:['raw'],affectedScope:id,firstSeenSnapshot:'map:'+sha,baselineSnapshot:null,status:'open',resolutionHistory:[]});
  }
  return {knownLayer:null,unknownAvailability:'available',issues:[],identityEvidence:{raw:{text,encoding:'utf-8',rawHash:fingerprint(text)}},
    unknownLayer:{schemaVersion:1,builderVersion:'fixture',builderIdentity:{version:'fixture',buildSha256:A,policy:'fixture'},canonicalExtension:'unknown_observations',snapshotId:'map:'+sha,sourceSha256:sha,
      parserIdentity:{configSha256:A,defaultsSha256:A,decisionSetSha256:A,manualDecisionVersion:'fixture',domainAdapterVersion:'fixture',adapterSha256:A} as any,
      coverageRunId:'fixture',sourceStatus:'available',unknownFacts:facts,coverageGaps:gaps,evidenceIds:['raw'],observationScope:'static_source_observations_not_gameplay',generatedAt:'fixture'}};
}
const compare=(old:CanonicalFactSnapshot,now:CanonicalFactSnapshot)=>buildDataCoverageComparison(old,now,old.unknownLayer!.sourceSha256,now.unknownLayer!.sourceSha256);
describe('Phase 2 Hardening independent gate',()=>{
  it('H-G01 local rename has an ordered exact proof',()=>{
    const old=source('function F takes integer x returns integer\nreturn x+10\nendfunction');
    const now=source('function F takes integer y returns integer\nreturn y+10\nendfunction',B);
    const r=compare(old,now);expect(r.summary.byType.technical_change).toBe(1);expect(r.summary.byType.unknown_mechanic_change).toBe(0);
    expect(r.events[0].equivalenceProof).toMatchObject({proofType:'local_alpha_rename',result:'proven',oldEvidenceIds:['raw'],newEvidenceIds:['raw']});
  });
  it('H-G02 function rename requires unique body and stable ordered caller owner',()=>{
    const r=compare(source(fn('F')+'\n'+fn('Owner','call F()')),source(fn('Q')+'\n'+fn('Owner','call Q()'),B));
    const rename=r.events.find(e=>e.equivalenceProof?.proofType==='function_rename_with_static_owner')!;
    expect(rename.type).toBe('provenance_change');expect(rename.baselineFactId).not.toBe(rename.currentFactId);
    expect(rename.lineage?.matchedIdentity).toBe(rename.baselineFactId);expect(r.summary.byType.identity_ambiguous).toBe(0);
    expect(r.summary.byType.technical_change).toBe(1);
  });
  it('H-G03 ambiguous rename never forces a merge',()=>{
    const r=compare(source(fn('F')+'\n'+fn('G')),source(fn('Q'),B));
    expect(r.events).toHaveLength(3);expect(r.events.every(e=>e.type==='identity_ambiguous'&&!e.equivalenceProof)).toBe(true);
  });
  it('H-G04 changed values, conditions, parameters and order remain unknown',()=>{
    const body='if enabled then\ncall First(1)\ncall Second(2)\nendif';
    for(const changed of [body.replace('1','3'),body.replace('enabled','other'),body.replace('First(1)','First(1,2)'),body.replace('call First(1)\ncall Second(2)','call Second(2)\ncall First(1)')]) {
      const r=compare(source(fn('F',body)),source(fn('F',changed),B));expect(r.summary.byType.unknown_mechanic_change).toBe(1);expect(r.summary.byType.technical_change).toBe(0);
    }
  });
  it('H-G05 repack requires verified identical decoded bytes',()=>{
    const old=source(fn('F')),now=source(fn('F'),B);
    for(const s of [old,now]) {const f=s.unknownLayer!.unknownFacts[0];f.factType='opaque_source_member';f.identity={sourceKey:'mpq:x:y:0:0'};s.decodedEvidenceHashes={raw:A};}
    now.unknownLayer!.unknownFacts[0].contentHash=B;
    const r=compare(old,now);expect(r.events[0]).toMatchObject({type:'technical_change',reasonCode:'member_repacked'});
    delete now.decodedEvidenceHashes;expect(compare(old,now).events[0].type).toBe('unknown_mechanic_change');
  });
  it('H-G06 actual member read failure is unavailable, never technical',()=>{
    const old=source(fn('F')),now=source(fn('F'),B);now.unknownLayer!.coverageGaps[0].category='unread';
    const r=compare(old,now);expect(r.events[0]).toMatchObject({type:'source_unavailable',reasonCode:'source_read_failed'});expect(r.summary.byType.technical_change).toBe(0);
  });
  it('H-G07 proven new object is unknown added without asserting gameplay',()=>{
    const r=compare(source(fn('Existing')),source(fn('Existing')+'\n'+fn('New'),B));
    expect(r.summary.byType.unknown_mechanic_added).toBe(1);expect(r.events[0].gameplayEffectConfirmed).toBe(false);
  });
  it('H-G08 uncertain addition or rename remains ambiguous',()=>{
    const r=compare(source(fn('F')),source(fn('Q','call Do(99)'),B));expect(r.summary.byType.unknown_mechanic_added).toBe(0);
    expect(r.events.every(e=>e.type==='identity_ambiguous'&&e.deferredPoolId)).toBe(true);
  });
  it('H-G09 one fact with multiple evidence produces one event and keeps all evidence',()=>{
    const old=source(fn('F')),now=source(fn('F','call Do(2)'),B);
    old.unknownLayer!.evidenceIds.push('old-second');old.unknownLayer!.unknownFacts[0].sourceEvidenceIds.push('old-second');
    now.unknownLayer!.evidenceIds.push('new-second');now.unknownLayer!.unknownFacts[0].sourceEvidenceIds.push('new-second');
    const r=compare(old,now);expect(r.events).toHaveLength(1);expect(r.events[0].sourceEvidenceIds).toEqual(['new-second','old-second','raw']);
  });
  it('H-G10 similar but distinct functions cannot prove equivalence',()=>{
    const r=compare(source(fn('F','call Do(1)')+'\n'+fn('Owner','call F()')),source(fn('Q','call Do(2)')+'\n'+fn('Owner','call Q()'),B));
    expect(r.identityAudit!.dispositions.some(d=>d.tier==='relationship')).toBe(false);expect(r.events.some(e=>e.type==='identity_ambiguous')).toBe(true);
  });
  it('H-G11 shared blocking plus deferred pools equals exhaustive safe baseline',()=>{
    const make=(prefix:string)=>Array.from({length:120},(_,i)=>fn(prefix+i,`call Do(${i})`)).join('\n');
    const old=source(make('Old')),now=source(make('New'),B),audit=matchUnknownIdentities(old,now);
    expect(audit.logicalCandidateRelations).toBe(2*120*120);expect(audit.physicalCandidateIds).toBeLessThan(audit.logicalCandidateRelations);
    for(const d of audit.dispositions)expect(candidateIds(audit,d)).toEqual((d.oldFactId?audit.currentFactIds:audit.baselineFactIds).slice().sort());
    expect(audit.activeCandidateRelations).toBe(240);expect(audit.deferredCandidateRelations).toBe(28560);
  });
  it('H-G12 panel off does not alter facts gaps events or pools',()=>{
    const old=source(fn('F')),now=source(fn('Q'),B),r=compare(old,now),saved=JSON.stringify([old,now,r]);
    expect(selectDataCoverageEvents(r,{enabled:false})).toEqual([]);expect(JSON.stringify([old,now,r])).toBe(saved);
    expect(coverageCandidateIds(r,r.events[0])).toHaveLength(1);
  });
  it('H-G13 transport preserves complete identity pools proof and lineage',()=>{
    const r=compare(source(fn('F')+'\n'+fn('Owner','call F()')+'\n'+fn('Old','call Do(3)')),source(fn('Q')+'\n'+fn('Owner','call Q()')+'\n'+fn('New','call Do(2)'),B));
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);expect(expandIdentityFeatures(JSON.parse(JSON.stringify(r.identityAudit)),source(fn('F')+'\n'+fn('Owner','call F()')+'\n'+fn('Old','call Do(3)')),source(fn('Q')+'\n'+fn('Owner','call Q()')+'\n'+fn('New','call Do(2)'),B))).toBeDefined();expect(r.events.some(e=>e.equivalenceProof)).toBe(true);expect(Object.keys(r.identityAudit!.pools).length).toBeGreaterThan(0);
  });
  it('H-G14 repeat inputs keep graph and event identities deterministic',()=>{
    const old=source(fn('F')),now=source(fn('Q'),B);expect(compare(old,now)).toEqual(compare(structuredClone(old),structuredClone(now)));
  });
  it('H-G15 source loader enumeration order cannot change identity or candidates',()=>{
    const old=source(fn('A')+'\n'+fn('B')),now=source(fn('C')+'\n'+fn('D'),B),r=compare(old,now);
    old.unknownLayer!.unknownFacts.reverse();now.unknownLayer!.unknownFacts.reverse();old.unknownLayer!.coverageGaps.reverse();now.unknownLayer!.coverageGaps.reverse();
    expect(JSON.stringify(compare(old,now))).toBe(JSON.stringify(r));
  });
  it('dynamic/string lookup and changed whole caller prevent rename proofs',()=>{
    for(const extra of ['call ExecuteFunc("F")','call Log("F")','call Second(2)']) {
      const old=source(fn('F')+'\n'+fn('Owner','call F()'));
      const now=source(fn('Q')+'\n'+fn('Owner',`call Q()\n${extra}`),B);
      expect(compare(old,now).identityAudit!.dispositions.some(d=>d.tier==='relationship')).toBe(false);
    }
  });
  it('global initializer references prohibit a partial caller proof',()=>{
    const old=source('globals\ninteger init=F()\nendglobals\n'+fn('F')+'\n'+fn('Owner','call F()'));
    const now=source('globals\ninteger init=F()\nendglobals\n'+fn('Q')+'\n'+fn('Owner','call Q()'),B);
    expect(compare(old,now).identityAudit!.dispositions.some(d=>d.tier==='relationship')).toBe(false);
  });
  it('variant context never proves a rename across locale/platform',()=>{
    const old=source(fn('F')+'\n'+fn('Owner','call F()')),now=source(fn('Q')+'\n'+fn('Owner','call Q()'),B,'mpq:a:b:1033:0');
    expect(compare(old,now).identityAudit!.dispositions.some(d=>d.tier==='relationship')).toBe(false);
  });
  it('arity/context heuristics defer rather than destroy hypotheses',()=>{
    const old=source(fn('F')),now=source('function Q takes integer x returns nothing\ncall Do(x)\nendfunction',B,'mpq:a:b:1033:0');
    const audit=compare(old,now).identityAudit!;expect(audit.activeCandidateRelations).toBe(0);expect(audit.deferredCandidateRelations).toBe(2);
    expect(audit.dispositions.every(d=>candidateIds(audit,d).length===1)).toBe(true);
  });
  it('a newly readable baseline member cannot masquerade as a new mechanic',()=>{
    const old=source(fn('Opaque')),now=source(fn('F'),B),f=old.unknownLayer!.unknownFacts[0];
    f.factType='opaque_source_member';f.identity={sourceKey:'mpq:a:b:0:0'};f.coverageStatus='unsupported';old.unknownLayer!.coverageGaps[0].category='unread';
    const r=compare(old,now);expect(r.summary.byType.unknown_mechanic_added).toBe(0);
    const discovered=r.events.find(e=>e.currentFactId===now.unknownLayer!.unknownFacts[0].unknownFactId)!;
    expect(discovered.type).toBe('identity_ambiguous');expect(discovered.baselineContextFactIds).toContain(f.unknownFactId);
  });
  it('incomplete baseline archive discovery never proves a newly added source',()=>{
    const old=source(''),now=source(fn('F'),B,'mpq:new:member:0:0');old.unknownLayer!.sourceStatus='partial';
    const r=compare(old,now);expect(r.summary.byType.unknown_mechanic_added).toBe(0);expect(r.events[0].type).toBe('identity_ambiguous');
  });
  it('derived feature references fail closed when raw source or catalogue changes',()=>{
    const old=source(fn('F')),now=source(fn('Q'),B),audit=compare(old,now).identityAudit!;
    audit.featureCatalogue!.sha256=A;expect(()=>expandIdentityFeatures(audit,old,now)).toThrow('feature_reference_integrity_failure');
    audit.featureCatalogue!.currentSnapshot='map:'+A;expect(()=>expandIdentityFeatures(audit,old,now)).toThrow('feature_reference_identity_mismatch');
  });
  it('local normalization never erases native types or named callback targets',()=>{
    for(const [before,after] of [
      ['function F takes unit unit returns unit\nreturn unit\nendfunction','function F takes timer timer returns timer\nreturn timer\nendfunction'],
      ['function F takes code x returns code\nreturn function x\nendfunction','function F takes code y returns code\nreturn function y\nendfunction'],
    ]) {
      const r=compare(source(before),source(after,B));expect(r.summary.byType.technical_change).toBe(0);expect(r.summary.byType.unknown_mechanic_change).toBe(1);
    }
  });
  it('unsupported stored bytes cannot prove relocation without decoded evidence',()=>{
    const old=source(fn('F')),now=source(fn('F'),B);
    for(const s of [old,now]){const f=s.unknownLayer!.unknownFacts[0];f.factType='unsupported_structure';f.identity={sourceKey:'mpq:a:b:0:0'};f.coverageStatus='unsupported';}
    now.unknownLayer!.unknownFacts[0].location={offset:200};
    const r=compare(old,now);expect(r.summary.byType.provenance_change).toBe(0);expect(r.summary.byType.unknown_mechanic_change).toBe(1);
  });
  it('unicode code-point offsets are verified against original content',()=>{
    const old=source('// 😀\n'+fn('F')),now=source('// 😀\n'+fn('F','call Do(2)'),B);
    for(const s of [old,now]){s.unknownLayer!.unknownFacts[0].location.characterStart=5;s.unknownLayer!.unknownFacts[0].location.characterEnd=(s.unknownLayer!.unknownFacts[0].location.characterEnd as number)-1;}
    const r=compare(old,now);expect(Object.values(expandIdentityFeatures(r.identityAudit!,old,now)).every(f=>f.verified)).toBe(true);
  });
});
