import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';

export const reviewedPairHashes = [
  '6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938',
  '5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417',
];

/** Source-bounded acceptance, independent of UI visibility or row folding. */
export function verifyRepairedComparison(forward, reverse) {
  const expected = {rawCandidates:468, semanticChanges:37, gameplaySemanticChanges:11,
    needsReview:20, explanationDowngrades:0, descriptionChanges:6};
  for (const report of [forward, reverse]) {
    for (const [key,value] of Object.entries(expected)) assert.equal(report.commonFactComparison.summary[key],value,key);
    assert.equal(report.commonFactComparison.knownCoverage.originalMapCoverageComplete,false);
    assert.equal(report.commonFactComparison.knownCoverage.baselineSnapshotIdentity,'verified');
    assert.equal(report.commonFactComparison.knownCoverage.currentSnapshotIdentity,'verified');
    assert(report.commonFactComparison.projections.length >= 47,'source projections retained');
    assert(report.commonFactComparison.rawChanges.length >= 374,'raw source facts retained');
    assert(report.commonFactComparison.changes.filter(c=>c.assessment==='needs_review').every(c=>c.runtimeEffectState==='unknown'));
    assert(report.towers.filter(t=>/猛犸|天神/u.test(t.towerName)).every(t=>!t.changes.length),'no renamed-variable or formula-regression changes');
  }
  const rows = report => report.towers.flatMap(t=>t.changes.filter(c=>c.evidenceKind==='source_data' && c.assessment==='confirmed_change'));
  const key = c => JSON.stringify([c.identity.entityId,c.identity.skillId,c.identity.fieldId]);
  const a=rows(forward), b=rows(reverse);
  assert.equal(a.length,11); assert.equal(new Set(a.map(key)).size,11,'no duplicate actual events');
  assert.equal(b.length,11);
  for (const change of a) {
    const swapped=b.find(c=>key(c)===key(change)); assert(swapped,'reverse identity');
    assert.equal(swapped.oldValue,change.newValue); assert.equal(swapped.newValue,change.oldValue);
    assert(!/a9|\bbl\b|msplash|missile/u.test(change.oldValue+change.newValue),'readable actual semantics');
  }
  const ice = forward.towers.find(t=>t.towerName==='冰龙塔');
  assert(ice);
  const selector=ice.changes.filter(c=>c.identity.fieldId==='cooldown' && c.identity.skillId==='A9IS');
  assert.equal(selector.length,1); assert(selector[0].skillName.startsWith('成长技能切换'));
  assert.equal(selector[0].oldValue,'冰封模式 1秒；吐息模式 1秒；狂龙模式 1秒');
  assert.equal(selector[0].newValue,'冰封模式 5秒；吐息模式 5秒；狂龙模式 5秒');
  assert(!ice.changes.some(c=>c.identity.skillId==='A9IF' && /冷却/u.test(c.field)),'freeze trigger cooldown unchanged');
  const giant=forward.towers.find(t=>t.towerName==='巨人');
  assert.equal(giant.changes.filter(c=>c.evidenceKind==='source_data').length,4);
  assert.equal(giant.changes.filter(c=>c.identity.skillId==='A0WH' && c.field==='冷却').length,1);
  assert(giant.changes.some(c=>c.identity.skillId==='A0WE' && c.oldValue.includes('基础敏捷 × 基础敏捷 ÷ 2') && c.newValue.includes('基础敏捷 × 基础敏捷 ÷ 3')));
  assert(!forward.towers.some(t=>t.changes.some(c=>c.field==='实际效果')),'tooltip projection not invented gameplay');
  return {status:'PASS',scope:'the two exact original maps',metrics:expected,
    checks:['source identities','semantic counts','actual event uniqueness','reverse values','readable proven semantics','selector versus trigger cooldown','formula regression removed','description channel','retained raw and projection evidence']};
}

// The function above is the parser-53 historical epoch. Its 468/11 gold is
// deliberately retained. Parser 55 has stricter bilateral source-proof gates:
// readable local scalars do not establish a combat body or runtime relation.
export const currentPairEpoch = 'original-pair-parser55-source-proof-20261024';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const isSha = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const json = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, ''));
const activationGates = ['inventory','mapping','sourceLineage','versionIsolation','correctionSeparation','comparison','historicalCompatibility','rollback','runtimeReaders'];
const boundaryIssue = '两侧塔事实的解释契约不同；缺少独立语义配对证明，不能将纠正或识别能力变化报告成地图变化。';
const sourceMembers = {
  'war3map.j': ['b27513c4610393554133e2346fa80cd799ca274a47950353369b1af2dbad8fcb','45da7e3836e9d07a494dee60aaa753b0be2a70497ae98356e83e9f7c714bdd30'],
  'Units\\AbilityData.slk': ['98ac217daf0930e4954d4de27fe3bfb8923bf348ccf665c5929b452c5c24737f','3a713cdfb414083508ec88b35cabbc8df63216f1b1872d0f0a995d0d96bb0bbf'],
  'Units\\UnitWeapons.slk': ['5254aaefb5f994e96f805337aab6cf23ff6757fa37fa2bf85fc742777cab0190','061ed6009f629135bd69192bab19458ecf8240d618c8990eea17f5b43497e50b'],
};
const eventKey = change => JSON.stringify([change.identity.entityId,change.identity.skillId,change.identity.fieldId]);
// Independently reviewed against each original member, not copied counts from
// a successful response. The three reviewed Ice Dragon values remain pending.
const currentEvents = [
  ['h075',null,'unit.attack_interval','2','1.6',null],
  ['h098',null,'unit.attack_interval','1.18','1.23',null],
  ['h098',null,'unit.form:H09D:attack_interval','1.16','1.21',null],
  ['h098','A0WE','damage','(基础敏捷 × 基础敏捷) ÷ 2','(基础敏捷 × 基础敏捷) ÷ 3','mechanic_formula'],
  ['h098','A0WH','cooldown','12秒','14秒','raw_attribute'],
  ['hID1',null,'unit.form:hID5:weapon_type','投射配置','溅射配置','raw_attribute'],
  ['hID1',null,'unit.weapon_type','投射配置','溅射配置','raw_attribute'],
  ['hID1','A9IB','reviewed.armor_restore','20秒计时恢复（重复命中刷新）','20秒自动恢复已移除（减甲记录在目标死亡或移除时清理）',null],
  ['hID1','A9IB','reviewed.breath_path_slow','20%（20秒）','无附加减速',null],
  ['hID1','A9IF','reviewed.ice_slow','20%','30%',null],
  ['hID1','A9IS','cooldown','1秒','5秒','raw_attribute'],
];

export function verifyCurrentSnapshotIdentity(manifest, map, frozenRules) {
  assert.equal(manifest.mapId,map.id,'manifest map ID');
  assert.equal(manifest.mapSha256,map.fileHash,'manifest original map SHA');
  assert.equal(manifest.schemaVersion,1); assert.equal(manifest.profileSchemaVersion,4);
  assert.equal(manifest.parserVersion,'55'); assert.equal(manifest.commonFactBuilderVersion,'9');
  assert(['ready','needs_review'].includes(manifest.status),'current parsed manifest');
  assert.equal(frozenRules.identitySchemaVersion,1); assert.equal(frozenRules.parserVersion,'55');
  assert.equal(frozenRules.parserConfigVersion,'4'); assert.equal(frozenRules.domainAdapterVersion,'phase1-1');
  assert.equal(frozenRules.factSchemaVersion,'1'); assert.equal(frozenRules.manualDecisionVersion,'source-scoped-1');
  assert.deepEqual(Object.keys(frozenRules).sort(),['identitySchemaVersion','parserVersion','parserBuildSha256','parserConfigVersion','configSha256','factSchemaVersion','factSchemaSha256','domainAdapterVersion','adapterSha256','manualDecisionVersion','decisionSetSha256','defaultsSha256'].sort(),'complete frozen rule contract');
  for(const [key,value] of Object.entries(frozenRules)) if(key.endsWith('Sha256')) assert(isSha(value),key);
  assert.deepEqual(manifest.snapshotIdentity,{sourceSha256:map.fileHash,...frozenRules},'complete shipped parser/rule identity, including byte identity');
}

export function verifyCurrentInputBoundary(proof) {
  assert.equal(proof.epoch,currentPairEpoch);
  assert.deepEqual(proof.maps.map(m=>m.fileHash),reviewedPairHashes,'exact original pair');
  assert(isSha(proof.frozenRulesSha256),'shipped rule file SHA');
  for(const map of proof.maps) {
    verifyCurrentSnapshotIdentity(map.manifest,map,proof.frozenRules);
    assert(isSha(map.manifestSha256),'native input manifest bytes retained');
  }
  const [baseline,current]=proof.maps;
  assert(baseline.active,'reviewed baseline reconstruction remains active');
  assert.equal(current.active,null,'current input remains native; no forced namespace pairing');
  assert.equal(baseline.active.pointer.originalMapSha256,baseline.fileHash);
  assert.equal(baseline.active.pointer.schemaVersion,1);
  assert.equal(baseline.active.pointer.snapshotDirectory,baseline.active.manifestSha256);
  assert.equal(baseline.active.pointer.manifestSha256,baseline.active.manifestSha256);
  assert(activationGates.every(key=>baseline.active.pointer.gates[key]===true),'all independent activation gates');
  const effective=baseline.active.manifest;
  assert.equal(effective.schemaVersion,1); assert.equal(effective.originalMapSha256,baseline.fileHash);
  assert.equal(effective.adapterRevision,'reconstruction-input-3');
  assert.equal(effective.inputManifestSha256,'db45ea4bb08d949fcd78c32db0a325eb772ac880fd19068220c6a86559b18290');
  assert.equal(effective.activationEligible,true); assert.equal(effective.gate,'ACTUAL_QA_RECEIPT_VERIFIED');
  assert(isSha(effective.activationReceiptSha256),'source-scoped activation receipt retained');
  assert(effective.snapshotId.startsWith(`reconstruction:${baseline.fileHash}:`));
  for(const member of ['common','mechanics','mapping','corrections','structures']) {
    const checked=baseline.active.members[member], declared=effective.files[member];
    assert.deepEqual(checked,{sha256:declared.sha256,bytes:declared.bytes},`active ${member} archive identity`);
    assert(isSha(declared.decodedSha256));
  }
  return proof;
}

/** Read only files created by the actual package parser in this QA profile. */
export async function readCurrentComparisonInputs(packagedRoot,maps) {
  const frozenBytes=await readFile(path.join(packagedRoot,'resources/parser/_internal/tools/data/snapshot-rule-identity.json'));
  const proof={epoch:currentPairEpoch,frozenRules:json(frozenBytes),frozenRulesSha256:sha(frozenBytes),maps:[]};
  for(const map of maps) {
    const manifestBytes=await readFile(path.join(map.dataDirectory,'artifacts/manifest.json'));
    const input={id:map.id,fileHash:map.fileHash,dataDirectory:map.dataDirectory,manifest:json(manifestBytes),manifestSha256:sha(manifestBytes),active:null};
    const snapshotRoot=path.join(map.dataDirectory,'fact-snapshots/reconstruction');
    let pointerBytes;
    try {pointerBytes=await readFile(path.join(snapshotRoot,'active.json'));} catch(error) {if(error.code!=='ENOENT')throw error;}
    if(pointerBytes) {
      const pointer=json(pointerBytes); assert(isSha(pointer.snapshotDirectory),'confined active snapshot');
      const base=await realpath(snapshotRoot), directory=await realpath(path.join(snapshotRoot,'snapshots',pointer.snapshotDirectory));
      assert(directory.startsWith(base+path.sep),'active snapshot path stays in owned map');
      const bytes=await readFile(path.join(directory,'snapshot-manifest.json'));
      input.active={pointer,pointerSha256:sha(pointerBytes),manifest:json(bytes),manifestSha256:sha(bytes),members:{}};
      for(const member of ['common','mechanics','mapping','corrections','structures']) {
        const file=await realpath(path.join(directory,member+'.json.gz'));
        assert(file.startsWith(directory+path.sep),'active member path stays in snapshot');
        const archive=await readFile(file);
        input.active.members[member]={sha256:sha(archive),bytes:archive.length};
      }
    }
    proof.maps.push(input);
  }
  return verifyCurrentInputBoundary(proof);
}

function expectedWitnesses(event,side,direction) {
  const [entity,skill,field,oldValue,newValue]=event;
  const value=side===0?oldValue:newValue;
  if(skill==='A0WE') return (side===0?[48866,48867,48876,48886,48908]:[49987,49988,49997,50007,50029])
    .map(line=>({member:'war3map.j',objectId:skill,field:'native_damage_operand',value,line,binding:direction===0?'Bfh→Bgz':'Bgz→Bfh'}));
  if(skill==='A0WH'||skill==='A9IS') {
    const giant=skill==='A0WH';
    return Array.from({length:giant?2:3},(_,level)=>({member:'Units\\AbilityData.slk',objectId:giant?'A0SI':skill,field:`Cool${level+1}`,value:`${parseInt(value,10)}.0`,line:(giant?16934:19208)+level,level:level+1}));
  }
  assert.equal(entity,'hID1');
  const form=field.includes('hID5');
  return [{member:'Units\\UnitWeapons.slk',objectId:form?'hID5':'hID1',field:'weapTp1',value:side===0?'missile':'msplash',line:form?(side===0?16377:16392):(side===0?16253:16256)}];
}

/** Current player contract; native raw-fact metrics are a separate audit. */
export function verifyCurrentComparisonPair(forward,reverse,inputProof) {
  verifyCurrentInputBoundary(inputProof);
  const reports=[forward,reverse];
  for(const [direction,report] of reports.entries()) {
    assert(isSha(report.resultIdentity),'actual comparison result identity');
    const source=report.sourceReconciliation, sideOrder=direction===0?[0,1]:[1,0];
    assert.equal(source.baselineSha256,reviewedPairHashes[sideOrder[0]]);
    assert.equal(source.currentSha256,reviewedPairHashes[sideOrder[1]]);
    assert.equal(source.inventoryVerified,true,'original-member inventory verified by real worker');
    assert.equal(source.fieldCoverageComplete,false); assert.equal(source.gameplayCoverageComplete,false);
    for(const [member,hashes] of Object.entries(sourceMembers)) {
      const rows=source.members.filter(m=>m.member===member); assert.equal(rows.length,1,'unambiguous original member');
      assert.equal(rows[0].oldHash,hashes[sideOrder[0]],member); assert.equal(rows[0].newHash,hashes[sideOrder[1]],member);
    }
    const common=report.commonFactComparison;
    assert.equal(common.availability,'partial','mixed effective namespaces remain fail closed');
    assert.equal(common.coverageComplete,false); assert.equal(common.knownCoverage,undefined,'no invented bilateral effective coverage');
    assert(common.issues.includes(boundaryIssue),'explicit incompatible-interpretation boundary');
    assert(Object.values(common.summary).every(value=>value===0),'no effective cross-namespace events');
    for(const key of ['changes','rawChanges','structureChanges','artifacts']) assert.deepEqual(common[key],[],key);
    const rows=report.towers.flatMap(t=>t.changes.filter(c=>c.evidenceKind==='source_data'));
    assert.equal(rows.length,11,'all eleven independently sourced candidates remain visible');
    const keyed=new Map(rows.map(c=>[eventKey(c),c])); assert.equal(keyed.size,11,'no duplicate actual candidate');
    for(const event of currentEvents) {
      const key=JSON.stringify(event.slice(0,3)), change=keyed.get(key); assert(change,`missing source candidate ${key}`);
      assert.equal(change.oldValue,event[3+direction],`baseline value ${key}`);
      assert.equal(change.newValue,event[4-direction],`current value ${key}`);
      if(event[5]===null) {
        assert.equal(change.assessment,'needs_review'); assert.equal(change.kind,'uncertain');
        assert.equal(change.direction,'unknown'); assert.equal(change.sourceProof??null,null,'no accepted bilateral relation proof');
        assert.equal(change.runtimeEffectState,'scalar_field_known','local scalar knowledge is retained without runtime certification');
        assert(change.note?.length>0,'missing proof explained to player');
      } else {
        assert.equal(change.assessment,'confirmed_change'); assert.equal(change.kind,'modified');
        assert.equal(change.sourceProof.scope,event[5]); assert.equal(change.sourceProof.runtimeEffect,'unknown');
        assert.equal(change.runtimeEffectState,event[1]==='A0WE'?'scalar_field_known':'unknown');
        if(event[2]==='cooldown') assert.equal(change.direction,direction===0?'nerf':'buff');
        if(event[1]==='A0WE') assert.equal(change.direction,'unknown');
        for(const [name,index] of [['baseline',sideOrder[0]],['current',sideOrder[1]]]) {
          const expected=expectedWitnesses(event,index,direction).map(w=>({mapSha256:reviewedPairHashes[index],memberSha256:sourceMembers[w.member][index],...w}));
          assert.deepEqual(change.sourceProof[name],expected,`${name} exact original member/field/level witness ${key}`);
        }
        if(event[2].includes('weapon_type')) {
          assert.equal(change.direction,'neutral','weapon configuration is not an attack-range verdict');
          assert(change.field.includes('武器配置')); assert(change.note?.includes('不能据此认定'));
        }
      }
    }
    assert(report.towers.filter(t=>/猛犸|天神/u.test(t.towerName)).every(t=>!t.changes.length),'no formula or renamed-variable false events');
    assert(!rows.some(c=>c.field==='实际效果'),'no invented tooltip gameplay');
    assert(!rows.some(c=>c.identity.skillId==='A9IF'&&/冷却/u.test(c.field)),'selector is distinct from freeze trigger');
  }
  assert.notEqual(forward.resultIdentity,reverse.resultIdentity,'direction is part of result identity');
  return {status:'PASS',epoch:currentPairEpoch,scope:'the two exact original maps; source config/formula proof, not full-map or runtime certification',
    sourceCandidates:11,confirmedSourceFields:5,pendingRuntimeRelations:6,originalMapCoverageComplete:false,
    effectiveCommonComparison:'partial: reconstructed/native interpretation namespaces kept separate',
    resultIdentities:reports.map(r=>r.resultIdentity),inputManifestSha256:inputProof.maps.map(m=>m.manifestSha256),
    checks:['all candidate identities retained','exact original-member witnesses','both map SHA inventories','five bounded scalar/configuration proofs','six pending relations retain local knowledge','reverse values','complete shipped rule identity','active/native input boundary']};
}
