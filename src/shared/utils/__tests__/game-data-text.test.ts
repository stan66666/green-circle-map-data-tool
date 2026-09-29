import { formatGameDataText } from '../game-data-text.js';

describe('游戏数据表达', () => {
  it('将口述运算转为公式并保留优先级', () => {
    expect(formatGameDataText('500加50乘（技能等级减1）')).toBe('500 + 50 × （技能等级 − 1）');
    expect(formatGameDataText('（累计攻击值加敏捷乘2）乘5')).toBe('（累计攻击值 + 敏捷 × 2） × 5');
    expect(formatGameDataText('玩家系数除以2.5')).toBe('玩家系数 ÷ 2.5');
  });
  it('保留中文效果、等级列表、分数、负数和取整含义', () => {
    const value = '增加攻击力，减少伤害；伤害100/200/300；概率1/3；攻击10-20；护甲-5；当前魔法值取整';
    expect(formatGameDataText(value)).toBe(value);
  });
  it('重复格式化不继续改变文本', () => {
    const value = formatGameDataText('智力乘30加100');
    expect(formatGameDataText(value)).toBe(value);
  });
});
