import {
  buildChangeMagnitude,
  classifyChangeDirection,
} from '../change-magnitude.js';

describe('中文变化幅度', () => {
  it('百分比后的分数不作为独立属性比较', () => {
    expect(buildChangeMagnitude('31.25%（5/16）', '37.5%（3/8）', '第9波出现概率')).toEqual(['增加 6.25 个百分点']);
    expect(classifyChangeDirection('31.25%（5/16）', '37.5%（3/8）', '第9波出现概率')).toBe('buff');
  });

  it('多级数值不能明确标注含义时保留原值对照', () => {
    expect(buildChangeMagnitude('100/200/300', '120/240/360', '伤害')).toEqual([]);
  });
  it('保留负号，跨零比较正确，负基数不显示相对百分比', () => {
    expect(buildChangeMagnitude('-5', '-10', '护甲')).toEqual(['降低 5']);
    expect(classifyChangeDirection('-5', '-10', '护甲')).toBe('nerf');
    expect(buildChangeMagnitude('-10', '-5', '护甲')).toEqual(['提升 5']);
    expect(classifyChangeDirection('-10', '-5', '护甲')).toBe('buff');
    expect(buildChangeMagnitude('−5', '+5', '护甲')).toEqual(['提升 10']);
    expect(buildChangeMagnitude('-5%', '-10%', '概率')).toEqual(['降低 5 个百分点']);
  });

  it('不把区间分隔符当成负号', () => {
    expect(buildChangeMagnitude('10-20', '15-30', '攻击')).toEqual(['下限：增加 5（50%）', '上限：增加 10（50%）']);
    expect(classifyChangeDirection('10-20', '15-30', '攻击')).toBe('buff');
  });
  it('计算简单伤害提升值和百分比', () => {
    expect(buildChangeMagnitude('100', '120', '实际伤害')).toEqual([
      '提升 20（20%）',
    ]);
  });

  it('攻击间隔增加时显示延长而不是加强', () => {
    expect(buildChangeMagnitude('0.8', '1.2', '攻击间隔')).toEqual([
      '延长 0.4（50%）',
    ]);
  });

  it('概率变化使用百分点并保留相对变化', () => {
    expect(buildChangeMagnitude('15%', '20%', '概率')).toEqual([
      '提升 5 个百分点',
    ]);
  });

  it('相同文字结构中的多处数字变化逐项计算并去重', () => {
    expect(
      buildChangeMagnitude(
        '每攻击8次造成50伤害，每攻击8次造成250伤害。',
        '每攻击6次造成200伤害，每攻击6次造成800伤害。',
        '游戏内中文说明',
      ),
    ).toEqual([
      '触发所需攻击次数：减少 2（25%）',
      '伤害：增加 150（300%）',
      '伤害：增加 550（220%）',
    ]);
  });

  it('文字结构不同或数值无法安全对应时不计算', () => {
    expect(
      buildChangeMagnitude(
        '攻击时获得水元素保护。',
        '攻击时获得强化水元素保护。',
        '技能描述',
      ),
    ).toEqual([]);
    expect(buildChangeMagnitude('未知', '120', '实际伤害')).toEqual([]);
  });

  it('旧值为零时只显示差值不计算无意义百分比', () => {
    expect(buildChangeMagnitude('0', '20', '实际伤害')).toEqual([
      '提升 20',
    ]);
  });

  it('根据实际字段判断加强和削弱方向', () => {
    expect(classifyChangeDirection('100', '120', '攻击')).toBe('buff');
    expect(classifyChangeDirection('0.8', '1.2', '攻击间隔')).toBe('nerf');
    expect(classifyChangeDirection('0.8', '0.6', '攻击间隔')).toBe('buff');
    expect(classifyChangeDirection('500', '400', '范围')).toBe('nerf');
  });

  it('中文说明中的触发次数和伤害可合并判断方向', () => {
    expect(
      classifyChangeDirection(
        '每攻击8次造成50伤害。',
        '每攻击6次造成200伤害。',
        '游戏内中文说明',
      ),
    ).toBe('buff');
  });

  it('同一项同时有加强和削弱时保留混合结论', () => {
    expect(
      classifyChangeDirection(
        '造成100伤害，攻击间隔0.8秒。',
        '造成120伤害，攻击间隔1秒。',
        '游戏内中文说明',
      ),
    ).toBe('mixed');
  });

  it('不能从实际数值证明方向时不武断判定', () => {
    expect(
      classifyChangeDirection(
        '攻击时获得水元素保护。',
        '攻击时获得强化水元素保护。',
        '游戏内中文说明',
      ),
    ).toBe('neutral');
  });
});
