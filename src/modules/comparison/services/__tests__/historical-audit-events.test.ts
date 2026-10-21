import type {MapComparisonReport} from '../../types/comparison.js';
import {eventsOf, symmetryDifferences, duplicateAudit} from '../../../../../scripts/analysis/comparison-final-accuracy-gate.js';

function report(change: Record<string, unknown>): MapComparisonReport {
  return {towers: [{category: '英雄塔', towerName: '测试塔', status: 'uncertain', changes: [change]}],
    classifiedTowers: [], monsters: []} as unknown as MapComparisonReport;
}

function presence(reverse: boolean, overrides: Record<string, unknown> = {}) {
  return {scope: '塔', field: '塔状态', kind: 'uncertain', assessment: 'needs_review', direction: 'unknown',
    identity: {entityId: 'h001', fieldId: '__status__'},
    oldValue: reverse ? '存在' : '未找到', newValue: reverse ? '已删除' : '新增', ...overrides};
}

describe('historical audit event identity', () => {
  it('audits uncertain presence candidates symmetrically without promoting source certainty', () => {
    const forward = report(presence(false)), reverse = report(presence(true));
    const before = structuredClone(forward);
    const events = eventsOf(forward);
    expect(events).toMatchObject([{kind: 'uncertain', direction: 'unknown', valueSemantics: 'literal',
      oldValue: 'ABSENCE_CANDIDATE', newValue: 'PRESENCE_CANDIDATE'}]);
    expect(symmetryDifferences(events, eventsOf(reverse))).toEqual([]);
    expect(forward).toEqual(before);
    expect(forward.towers[0].changes[0].assessment).toBe('needs_review');
  });

  it('does not normalize uncertain literal formulas or an unrecognized missing-side label', () => {
    const literal = eventsOf(report(presence(false, {identity: {entityId: 'h001', fieldId: 'damage'}})))[0];
    expect(literal.oldValue).toBe('未找到');
    expect(literal.newValue).toBe('新增');
    const unknown = eventsOf(report(presence(false, {oldValue: '未核实，是否存在未知'})));
    expect(unknown[0].oldValue).toBe('未核实，是否存在未知');
    expect(symmetryDifferences(unknown, eventsOf(report(presence(true))))).not.toEqual([]);
  });

  it('keeps confirmed addition/removal presence semantics intact', () => {
    const forward = eventsOf(report(presence(false, {kind: 'added', assessment: 'confirmed_change'})));
    const reverse = eventsOf(report(presence(true, {kind: 'removed', assessment: 'confirmed_change'})));
    expect(forward[0]).toMatchObject({kind: 'added', oldValue: 'ABSENT', newValue: 'PRESENT', valueSemantics: 'entity-presence'});
    expect(symmetryDifferences(forward, reverse)).toEqual([]);
  });

  it('keeps two capture roles distinct even when their Chinese label and values match', () => {
    const roles = ['A0MN', 'A0NF'].map(role => ({field: '额外技能随机判定配置', oldValue: '1/3', newValue: '1/4',
      kind: 'modified', assessment: 'needs_review', identity: {entityId: 'unec', fieldId: `unit.capture:${role}:A0ML:random_condition`}}));
    const fixture = {towers: [], classifiedTowers: [], monsters: [{key: 'monster-204', monsterName: '不死族巫师', status: 'modified', changes: roles}]} as unknown as MapComparisonReport;
    const events = eventsOf(fixture);
    expect(events).toHaveLength(2);
    expect(events[0].identity).not.toEqual(events[1].identity);
    expect(duplicateAudit(fixture).duplicateCounts.monster).toBe(0);
    const reverse = structuredClone(fixture);
    for (const change of reverse.monsters[0].changes) [change.oldValue, change.newValue] = [change.newValue, change.oldValue];
    expect(symmetryDifferences(events, eventsOf(reverse))).toEqual([]);
  });

  it('still rejects repeated identical full monster identity', () => {
    const change = {field: '额外技能随机判定配置', oldValue: '1/3', newValue: '1/4', kind: 'modified',
      identity: {entityId: 'unec', fieldId: 'unit.capture:A0MN:A0ML:random_condition'}};
    const fixture = {towers: [], classifiedTowers: [], monsters: [{key: 'monster-204', status: 'modified',
      changes: [change, structuredClone(change)]}]} as unknown as MapComparisonReport;
    expect(duplicateAudit(fixture).duplicateCounts.monster).toBe(1);
  });

  it('retains the stable legacy rule-row identity fallback and missing identity checks', () => {
    const fixture = {towers: [], classifiedTowers: [], monsters: ['beastmaster', 'fumo'].map(role => ({
      key: `monster-rule-${role}`, status: 'modified', changes: [{field: '随机技能池读取状态', oldValue: '未知', newValue: '未知'}],
    }))} as unknown as MapComparisonReport;
    expect(duplicateAudit(fixture)).toMatchObject({duplicateCounts: {monster: 0}, missingIdentity: 0});
    fixture.monsters[0].key = '';
    expect(duplicateAudit(fixture).missingIdentity).toBe(1);
  });
});
