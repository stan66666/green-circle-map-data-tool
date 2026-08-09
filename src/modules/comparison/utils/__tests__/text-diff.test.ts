import { buildNewValueSegments } from '../text-diff.js';

describe('玩家中文变化片段', () => {
  it('短数值变化时将完整新值标记为变化', () => {
    expect(buildNewValueSegments('100', '120')).toEqual([
      { text: '120', changed: true },
    ]);
  });

  it('长描述中的数字变化时标记完整数字而不是单个数字', () => {
    const segments = buildNewValueSegments(
      '每次攻击造成100点伤害，并降低目标移动速度，持续三秒。',
      '每次攻击造成120点伤害，并降低目标移动速度，持续三秒。',
    );

    expect(segments).toEqual([
      { text: '每次攻击造成', changed: false },
      { text: '120', changed: true },
      { text: '点伤害，并降低目标移动速度，持续三秒。', changed: false },
    ]);
  });

  it('长描述插入新词时只标记新词', () => {
    const segments = buildNewValueSegments(
      '攻击时获得水元素保护，并提高自身的攻击范围。',
      '攻击时获得强化水元素保护，并提高自身的攻击范围。',
    );

    expect(segments).toEqual([
      { text: '攻击时获得', changed: false },
      { text: '强化', changed: true },
      { text: '水元素保护，并提高自身的攻击范围。', changed: false },
    ]);
  });

  it('相同内容不标记为变化', () => {
    expect(buildNewValueSegments('未找到', '未找到')).toEqual([
      { text: '未找到', changed: false },
    ]);
  });

  it('新增或删除等短状态整体标记为变化', () => {
    expect(buildNewValueSegments('未找到', '新增')).toEqual([
      { text: '新增', changed: true },
    ]);
    expect(buildNewValueSegments('存在', '删除')).toEqual([
      { text: '删除', changed: true },
    ]);
  });
});
