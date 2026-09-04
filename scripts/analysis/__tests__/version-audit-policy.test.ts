import { describe, expect, it } from 'vitest';

import {
  buildVersionAuditPlan,
  latestVersionWindow,
  validateVersionAuditPolicy,
  type VersionAuditMap,
  type VersionAuditPolicy,
} from '../version-audit-policy.js';

function map(version: string, day: number, fileModifiedAt?: string): VersionAuditMap {
  return {
    id: version,
    version,
    fileModifiedAt: fileModifiedAt ?? `2026-08-${String(day).padStart(2, '0')}T00:00:00.000Z`,
    createdAt: `2026-09-${String(day).padStart(2, '0')}T00:00:00.000Z`,
  };
}

const policy: VersionAuditPolicy = {
  schemaVersion: 1,
  defaultMode: 'rolling',
  rollingWindowSize: 5,
  dateBasis: 'fileModifiedAt_then_createdAt',
  regressionPairs: [
    { baselineVersion: 'V1', currentVersion: 'V2', reason: '历史回归' },
    { baselineVersion: 'V6', currentVersion: 'V7', reason: '窗口内回归' },
  ],
};

describe('version audit policy', () => {
  it('按地图修改日期取最新五版，并在缺失时回退登记日期', () => {
    const maps = [
      map('V1', 1),
      map('V2', 2),
      map('V3', 3),
      map('V4', 4),
      map('V5', 5),
      map('V6', 6),
      map('V7', 1, ''),
    ];
    expect(latestVersionWindow(maps, 5).map((item) => item.version)).toEqual([
      'V3', 'V4', 'V5', 'V6', 'V7',
    ]);
  });

  it('滚动模式审计五版矩阵并去重窗口内固定回归对', () => {
    const maps = Array.from({ length: 7 }, (_, index) => map(`V${index + 1}`, index + 1));
    const plan = buildVersionAuditPlan(maps, policy, 'rolling');
    expect(plan.rollingWindow.map((item) => item.version)).toEqual(['V3', 'V4', 'V5', 'V6', 'V7']);
    expect(plan.pairs).toHaveLength(11);
    expect(plan.pairs.filter((pair) => pair.sources.includes('rolling-window'))).toHaveLength(10);
    expect(plan.pairs.filter((pair) => pair.sources.includes('fixed-regression'))).toHaveLength(2);
    expect(plan.pairs.find((pair) => pair.baseline.version === 'V6' && pair.current.version === 'V7')?.sources)
      .toEqual(['rolling-window', 'fixed-regression']);
  });

  it('全历史模式保留显式全组合能力', () => {
    const maps = Array.from({ length: 7 }, (_, index) => map(`V${index + 1}`, index + 1));
    const plan = buildVersionAuditPlan(maps, policy, 'full-history');
    expect(plan.pairs).toHaveLength(21);
    expect(plan.pairs.every((pair) => pair.sources.length === 1
      && pair.sources[0] === 'full-history')).toBe(true);
  });

  it('拒绝重复的固定回归对', () => {
    expect(() => validateVersionAuditPolicy({
      ...policy,
      regressionPairs: [policy.regressionPairs[0], policy.regressionPairs[0]],
    })).toThrow('重复固定回归对');
  });
});
