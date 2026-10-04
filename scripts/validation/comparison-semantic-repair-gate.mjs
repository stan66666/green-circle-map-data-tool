import assert from 'node:assert/strict';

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
