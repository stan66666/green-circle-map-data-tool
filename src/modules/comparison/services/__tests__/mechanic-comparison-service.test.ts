import type {MechanicFact,MechanicFactDocument,MechanicSnapshot} from '@/shared/types/mechanic-fact.js';
import {compareMechanics} from '../mechanic-comparison-service.js';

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
