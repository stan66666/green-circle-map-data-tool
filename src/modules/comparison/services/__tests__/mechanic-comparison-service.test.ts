import type {MechanicFact,MechanicFactDocument,MechanicSnapshot} from '@/shared/types/mechanic-fact.js';
import {compareMechanics,compareMechanicNamespaces,attachMechanicSourceEvidence,reconcileNativeMechanicSourceEquivalence,type ReviewableMechanicEvent} from '../mechanic-comparison-service.js';
import {locateScriptChanges} from '../source-script-locator.js';
import type {CanonicalFactSnapshot} from '@/shared/types/data-coverage.js';
import type {SourceChangeReconciliation} from '../source-change-reconciliation.js';

const a='a'.repeat(64),b='b'.repeat(64);
function fact(n=10):MechanicFact {
  return {mechanicId:'mechanic:armor',snapshotId:'map:'+a,subjectId:'script:owner',mechanicType:'status',trigger:['trigger:t'],conditions:[],target:['u'],
    operations:[{operationType:'armor_change',native:'BlzSetUnitArmor',arguments:[['u'],[String(n)]],sequence:0}],executionOrder:'partial',formula:{kind:'scalar',value:n},parameters:[{kind:'scalar',value:n}],
    dependencyFactIds:['unknown:F'],dependencyMechanicIds:[],sourceEvidenceIds:['e:raw'],lineage:{canonicalFactIds:['unknown:F'],functionIds:['function:F'],ruleIdentity:'rule:one',evidenceIds:['e:raw'],sourceLocation:{line:2}},
    coverageStatus:'partial',confidence:'static_conditional',playerEffectState:'partial',resolutionRefs:['resolution:one'],ruleIdentity:'rule:one',ruleVersion:'one',applicability:{invocationRequired:true},
    identityStatus:'structurally_unique',comparisonAnchor:'same-anchor',structuralContext:'same-shape',functionName:'F',sourceMember:'mpq:j'};
}
function snapshot(sha=a,n=10):MechanicSnapshot {
  return {availability:'available',issues:[],document:{schemaVersion:1,snapshotId:'map:'+sha,sourceSha256:sha,
    ruleIdentity:{ruleIdentity:'rule:one',ruleVersion:'one',policy:'static'},mechanics:[{...fact(n),snapshotId:'map:'+sha}]} as MechanicFactDocument};
}
describe('Phase 3D knowledge and mechanics are separate from legacy gameplay',()=>{
  it('same map new interpretation produces knowledge gain',()=>{
    const old:MechanicSnapshot={availability:'legacy_missing',document:null,issues:['legacy_missing']};
    const r=compareMechanics(old,snapshot());expect(r.events[0].type).toBe('knowledge_gain');expect(r.events[0].gameplayEffectConfirmed).toBe(false);
    expect(r.legacyGameplayProjection).toBe('unchanged');
  });
  it('both understood parameter changes are mechanic changes with unknown direction',()=>{
    const r=compareMechanics(snapshot(),snapshot(b,20));expect(r.summary.mechanicChanges).toBe(1);expect(r.events[0].direction).toBe('unknown');
  });
  it('preserves actual old/current values and source locators without upgrading static effects',()=>{
    const old=snapshot(),now=snapshot(b,20),forward=compareMechanics(old,now),reverse=compareMechanics(now,old);
    const f=forward.events[0] as ReviewableMechanicEvent,r=reverse.events[0] as ReviewableMechanicEvent;
    expect(f.sourceContext?.old).toMatchObject({sourceSha256:a,functionName:'F',sourceLocation:{line:2},values:{formula:{kind:'scalar',value:10}}});
    expect(f.sourceContext?.current).toMatchObject({sourceSha256:b,values:{formula:{kind:'scalar',value:20}}});
    expect(r.sourceContext?.old?.values).toEqual(f.sourceContext?.current?.values);
    expect(r.sourceContext?.current?.values).toEqual(f.sourceContext?.old?.values);
    expect(forward.summary.newlyDiscoveredGameplayChanges).toBe(0);expect(old.document!.mechanics[0]).toEqual(fact());
  });
  it('keeps absent interpretation sides null, not zero or skill addition/removal',()=>{
    const empty=snapshot();empty.document!.mechanics=[];
    const added=compareMechanics(empty,snapshot(b)).events[0] as ReviewableMechanicEvent;
    const removed=compareMechanics(snapshot(),empty).events[0] as ReviewableMechanicEvent;
    expect(added.type).toBe('knowledge_gain');expect(added.sourceContext?.old).toBeNull();
    expect(removed.type).toBe('coverage_regression');expect(removed.sourceContext?.current).toBeNull();
    expect(added.gameplayEffectConfirmed).toBe(false);expect(removed.gameplayEffectConfirmed).toBe(false);
  });
  it('reclassifies only proven source-equivalent renames and preserves numeric/trigger changes',()=>{
    const make=(n:number)=>`function F takes unit u returns nothing\ncall BlzSetUnitArmor(u,${n})\nendfunction`;
    const old=snapshot(),now=snapshot(b);now.document!.mechanics[0].functionName='G';now.document!.mechanics[0].target=['v'];now.document!.mechanics[0].operations[0].arguments[0]=['v'];
    for(const s of [old,now])s.document!.mechanics[0].lineage.sourceLocation={line:2,tokenIndex:0};
    const canonical=(sourceSha256:string,rawHash:string)=>({unknownAvailability:'available',unknownLayer:{sourceSha256},identityEvidence:{'e:raw':{rawHash}}}) as unknown as CanonicalFactSnapshot;
    const c=canonical(a,'c'.repeat(64)),d=canonical(b,'d'.repeat(64));
    const sources={inventoryVerified:true,baselineSha256:a,currentSha256:b,members:[{member:'war3map.j',oldHash:'c'.repeat(64),newHash:'d'.repeat(64)}],scriptLocators:locateScriptChanges(make(10),make(10).replace(/\bF\b/g,'G').replace(/\bu\b/g,'v'))} as SourceChangeReconciliation;
    const p=(s:MechanicSnapshot)=>({...s,projection:'comparison_facts_only' as const});
    const r=compareMechanics(old,now),id=r.events[0].eventId;
    reconcileNativeMechanicSourceEquivalence(r,p(old),p(now),sources,c,d);
    expect(r.events[0].type).toBe('provenance_change');expect(r.events[0].eventId).toBe(id);expect(r.summary.mechanicChanges).toBe(0);
    expect((r.events[0] as ReviewableMechanicEvent).sourceEquivalence?.originalType).toBe('mechanic_change');expect(r.events[0].gameplayEffectConfirmed).toBe(false);
    const changed=snapshot(b,20);changed.document!.mechanics[0].functionName='G';changed.document!.mechanics[0].lineage.sourceLocation={line:2,tokenIndex:0};
    sources.scriptLocators=locateScriptChanges(make(10),make(20).replace(/\bF\b/g,'G'));
    const different=compareMechanics(old,changed);reconcileNativeMechanicSourceEquivalence(different,p(old),p(changed),sources,c,d);expect(different.summary.mechanicChanges).toBe(1);
    sources.scriptLocators=locateScriptChanges(make(10),make(10).replace(/\bF\b/g,'G').replace(/\bu\b/g,'v'));now.document!.mechanics[0].trigger=['different-trigger'];
    const trigger=compareMechanics(old,now);reconcileNativeMechanicSourceEquivalence(trigger,p(old),p(now),sources,c,d);expect(trigger.summary.mechanicChanges).toBe(1);
  });
  it('pairs only unique bilateral rename records and rejects identity, evidence and coverage mismatches',()=>{
    const script='function F takes unit u returns nothing\ncall BlzSetUnitArmor(u,10)\nendfunction';
    const old=snapshot(),now=snapshot(b);
    now.document!.mechanics[0]={...now.document!.mechanics[0],mechanicId:'mechanic:new',comparisonAnchor:'new-anchor',functionName:'G',target:['v']};
    const canonical=(sourceSha256:string,rawHash:string)=>({unknownAvailability:'available',unknownLayer:{sourceSha256},identityEvidence:{'e:raw':{rawHash}}}) as unknown as CanonicalFactSnapshot;
    const c=canonical(a,'c'.repeat(64)),d=canonical(b,'d'.repeat(64));
    const sources={inventoryVerified:true,baselineSha256:a,currentSha256:b,members:[{member:'war3map.j',oldHash:'c'.repeat(64),newHash:'d'.repeat(64)}],scriptLocators:locateScriptChanges(script,script.replace(/\bF\b/g,'G').replace(/\bu\b/g,'v'))} as SourceChangeReconciliation;
    const p=(s:MechanicSnapshot)=>({...s,projection:'comparison_facts_only' as const});
    const run=(s=now,source=sources,currentCanonical=d)=>{const r=compareMechanics(old,s);reconcileNativeMechanicSourceEquivalence(r,p(old),p(s),source,c,currentCanonical);return r;};
    const original=compareMechanics(old,now),r=run();
    expect(r.events.map(e=>e.eventId)).toEqual(original.events.map(e=>e.eventId));
    expect(r.events.map(e=>e.type)).toEqual(['provenance_change','provenance_change']);
    expect(r.summary).toMatchObject({knowledgeGains:0,coverageRegressions:0,newlyDiscoveredGameplayChanges:0});
    for(const e of r.events as ReviewableMechanicEvent[])expect(e.sourceEquivalence?.pairedAuditEventId).toBe(r.events.find(x=>x!==e)!.eventId);
    expect(run(now,{...sources,currentSha256:a}).events.map(e=>e.type)).toEqual(original.events.map(e=>e.type));
    expect(run(now,sources,canonical(b,'f'.repeat(64))).summary.knowledgeGains).toBe(1);
    const reduced=structuredClone(now);reduced.document!.mechanics[0].coverageStatus='unknown';expect(run(reduced).summary.coverageRegressions).toBe(1);
    const ambiguous=structuredClone(now);ambiguous.document!.mechanics.push({...ambiguous.document!.mechanics[0],mechanicId:'mechanic:other',comparisonAnchor:'another-anchor'});
    expect(run(ambiguous).events.some(e=>(e as ReviewableMechanicEvent).sourceEquivalence)).toBe(false);
    const reverse=compareMechanics(now,old);const reverseSources={...sources,baselineSha256:b,currentSha256:a,members:[{member:'war3map.j',oldHash:'d'.repeat(64),newHash:'c'.repeat(64)}],scriptLocators:locateScriptChanges(script.replace(/\bF\b/g,'G').replace(/\bu\b/g,'v'),script)} as SourceChangeReconciliation;
    reconcileNativeMechanicSourceEquivalence(reverse,p(now),p(old),reverseSources,d,c);expect(reverse.events.every(e=>e.type==='provenance_change')).toBe(true);
  });
  it('names a source member only from unique validated bytes, without assigning a tower',()=>{
    const report=compareMechanics(snapshot(),snapshot(b,20));
    const canonical=(sha:string,hash:string)=>({unknownAvailability:'available',unknownLayer:{sourceSha256:sha},identityEvidence:{'e:raw':{rawHash:hash}}}) as unknown as CanonicalFactSnapshot;
    const oldHash='c'.repeat(64),newHash='d'.repeat(64);
    const sources={baselineSha256:a,currentSha256:b,members:[{member:'war3map.j',oldHash,newHash}]} as SourceChangeReconciliation;
    attachMechanicSourceEvidence(report,canonical(a,oldHash),canonical(b,newHash),sources);
    const event=report.events[0] as ReviewableMechanicEvent;
    expect(event.sourceContext?.old).toMatchObject({memberName:'war3map.j',memberSha256:oldHash,subjectId:'script:owner'});
    const other=compareMechanics(snapshot(),snapshot(b,20));sources.members.push({...sources.members[0],member:'ambiguous.j'});
    attachMechanicSourceEvidence(other,canonical(a,oldHash),canonical(b,newHash),sources);
    expect((other.events[0] as ReviewableMechanicEvent).sourceContext?.old?.memberName).toBeUndefined();
  });
  it('previously known now unsupported is a coverage regression',()=>{
    const now=snapshot(b);now.document!.mechanics[0].coverageStatus='unsupported';
    expect(compareMechanics(snapshot(),now).events[0].type).toBe('coverage_regression');
  });
  it('equal values newly explained do not manufacture gameplay',()=>{
    const old=snapshot();old.document!.mechanics[0].coverageStatus='unknown';
    const r=compareMechanics(old,snapshot());expect(r.events[0].type).toBe('knowledge_gain');expect(r.summary.newlyDiscoveredGameplayChanges).toBe(0);
  });
  it('source and explanation rule changes cannot be conflated',()=>{
    const now=snapshot(b,20);now.document!.ruleIdentity.ruleIdentity='rule:two';
    expect(compareMechanics(snapshot(),now).events[0].type).toBe('knowledge_gain');
  });
  it('dual runtime certification goes to separate discovery record, never gold',()=>{
    const old=snapshot(),now=snapshot(b,20);
    for(const s of [old,now]){s.document!.mechanics[0].coverageStatus='confirmed';s.document!.mechanics[0].playerEffectState='confirmed';}
    const r=compareMechanics(old,now);expect(r.events[0].newlyDiscoveredGameplayChange?.code).toBe('NEWLY_DISCOVERED_GAMEPLAY_CHANGE');
    expect(r.summary.newlyDiscoveredGameplayChanges).toBe(1);expect(r.legacyGameplayProjection).toBe('unchanged');
  });
  it('trigger condition target operation formula dependency and execution changes retain fields',()=>{
    for(const field of ['trigger','conditions','target','operations','formula','parameters','dependencyFactIds','executionOrder'] as const) {
      const now=snapshot(b);(now.document!.mechanics[0] as unknown as Record<string,unknown>)[field]=field==='executionOrder'?'unknown':['different'];
      if(field==='operations')now.document!.mechanics[0].operations=[{operationType:'damage',native:'UnitDamageTarget',arguments:[],sequence:0}];
      expect(compareMechanics(snapshot(),now).events[0].changedFields).toContain(field);
    }
  });
  it('identity ambiguity retains candidates instead of asserting an effect',()=>{
    const now=snapshot(b);now.document!.mechanics.push({...now.document!.mechanics[0],mechanicId:'mechanic:duplicate'});
    expect(compareMechanics(snapshot(),now).events[0].type).toBe('identity_ambiguous');
  });
  it('missing evidence is source unavailable, empty legal graph is not failure',()=>{
    const absent:MechanicSnapshot={availability:'source_unavailable',document:null,issues:['bad hash']};
    expect(compareMechanics(snapshot(),absent).events[0].type).toBe('source_unavailable');
    const empty=snapshot();empty.document!.mechanics=[];expect(compareMechanics(empty,empty).events).toEqual([]);
  });
  it('deterministic JSON worker transport preserves proof and independent totals',()=>{
    const r=compareMechanics(snapshot(),snapshot(b,20));expect(JSON.parse(JSON.stringify(r))).toEqual(r);
    expect(compareMechanics(snapshot(),snapshot(b,20))).toEqual(r);
  });
  it('retained Unknown provenance IDs do not manufacture a mechanic change',()=>{
    const old=snapshot(),now=snapshot(b);
    now.document!.mechanics[0].dependencyFactIds=['unknown:renamed'];now.document!.mechanics[0].lineage.canonicalFactIds=['unknown:renamed'];
    now.document!.mechanics[0].functionName='Renamed';
    const r=compareMechanics(old,now);expect(r.summary.mechanicChanges).toBe(0);expect(r.events[0].type).toBe('provenance_change');
    expect(r.events[0].dependencyFactIds).toEqual(['unknown:F','unknown:renamed']);
  });
  it('unique callback renames preserve registration structure, actual timer changes differ',()=>{
    const make=(sha:string,name:string,id:string,interval:string):MechanicSnapshot=>{
      const s=snapshot(sha);s.document!.mechanics[0].trigger=[id];
      s.document!.staticGraph={functions:[{functionId:'registration',functionName:'Init',sourceMember:'mpq:j'},
        {functionId:'callback',functionName:name,sourceMember:'mpq:j',identityStatus:'structurally_unique',matchingFingerprint:'unique-shape'}],
        triggerRelations:[{relationId:id,functionId:'registration',registration:'TimerStart',arguments:[['timer'],[interval],['true'],['function',name]],eventKinds:['periodic'],executionOrder:'unknown'}],
        triggerNodes:[{registrations:[id],receiver:['timer']}],callEdges:[],globals:[],unknownFacts:[]};return s;
    };
    const old=make(a,'F','trigger:old','1.0');const renamed=make(b,'Renamed','trigger:new','1.0');
    expect(compareMechanics(old,renamed).summary.mechanicChanges).toBe(0);
    const changed=make(b,'Renamed','trigger:new','2.0');expect(compareMechanics(old,changed).events[0].changedFields).toContain('trigger');
    expect(old.document!.mechanics[0].trigger).toEqual(['trigger:old']);
  });
});

it('keeps native relations when reconstruction adds a same-anchor private interpretation',()=>{
 const nativeOld=snapshot(),nativeCurrent=snapshot(b,20),rebuilt=snapshot(b,99);
 const projection=(v:MechanicSnapshot)=>({...v,projection:'comparison_facts_only' as const});
 const r=compareMechanicNamespaces(projection(nativeOld),projection(rebuilt),projection(nativeOld),projection(nativeCurrent),{oldReconstructed:false,currentReconstructed:true});
 expect(r.events).toHaveLength(1);expect(r.events[0]).toMatchObject({type:'knowledge_gain',sourceChanged:false,gameplayEffectConfirmed:false});expect(r.summary.coverageRegressions).toBe(0);
 expect('nativeSourceComparison' in r&&r.nativeSourceComparison?.events[0]).toMatchObject({type:'mechanic_change',sourceChanged:true,gameplayEffectConfirmed:false});expect('nativeInputCounts' in r&&r.nativeInputCounts).toEqual({baseline:1,current:1});
});
it('retains unavailable native evidence as unresolved rather than hiding it under reconstruction',()=>{
 const p=(v:MechanicSnapshot)=>({...v,projection:'comparison_facts_only' as const});const missing=p({availability:'source_unavailable',document:null,issues:['source_missing']});
 const r=compareMechanicNamespaces(p(snapshot()),p(snapshot(b)),p(snapshot()),missing,{oldReconstructed:false,currentReconstructed:true});
 expect('nativeSourceComparison' in r&&r.nativeSourceComparison?.issues).toEqual(['source_missing']);expect('nativeSourceComparison' in r&&r.nativeSourceComparison?.events[0].type).toBe('source_unavailable');
});
