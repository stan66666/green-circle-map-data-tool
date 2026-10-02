import { describe, expect, it } from 'vitest';

import { deduplicateComparisonChanges } from '../comparison-change-deduplication.js';

describe('comparison change deduplication', () => {
  it('preserves complete before and after values so inversion is exact', () => {
    const change = {
      field: '实际效果',
      oldValue: '共享条件；旧公式 a + b',
      newValue: '共享条件；新公式 a - b',
      kind: 'modified',
    };

    expect(deduplicateComparisonChanges([change], () => 'skill:A001')).toEqual([change]);
    expect(deduplicateComparisonChanges([{
      ...change,
      oldValue: change.newValue,
      newValue: change.oldValue,
    }], () => 'skill:A001')).toEqual([{
      ...change,
      oldValue: change.newValue,
      newValue: change.oldValue,
    }]);
  });

  it('does not drop a contained change with a distinct evidence value', () => {
    const changes = [
      {
        field: '实际效果',
        oldValue: '降低30%-60%移动速度；造成100点伤害',
        newValue: '降低30%-60%移动速度；降低4点护甲；造成100点伤害',
      },
      {
        field: '实际效果',
        oldValue: '降低30%移动速度；造成100点伤害',
        newValue: '降低30%移动速度；降低4点护甲；造成100点伤害',
      },
    ];

    expect(deduplicateComparisonChanges(changes, () => 'skill:A001')).toEqual(changes);
  });

  it('collapses only byte-identical rows from the declared effect/description alias', () => {
    const changes = [
      { field: '游戏内中文说明', oldValue: '伤害100', newValue: '伤害120' },
      { field: '实际效果', oldValue: '伤害100', newValue: '伤害120' },
    ];

    expect(deduplicateComparisonChanges(changes, () => 'skill:A001')).toEqual([
      { field: '实际效果', oldValue: '伤害100', newValue: '伤害120' },
    ]);
  });
});
