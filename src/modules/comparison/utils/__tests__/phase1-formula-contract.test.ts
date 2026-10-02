import { buildChangeMagnitude, classifyChangeDirection } from '../change-magnitude.js';
import { assessDataChange } from '../change-assessment.js';

describe('Phase 1 formula proof boundary', () => {
  it('does not interpret a divisor increase as a damage buff', () => {
    expect(classifyChangeDirection('伤害 = 攻击力 / 2', '伤害 = 攻击力 / 3', '实际伤害')).toBe('unknown');
    expect(buildChangeMagnitude('伤害 = 攻击力 / 2', '伤害 = 攻击力 / 3', '实际伤害')).toEqual([]);
  });
  it.each([
    ['x / 2', 'x / 3'], ['力量 * 2 + 敏捷 * 3', '力量 * 3 + 敏捷 * 2'],
    ['力量＜100时×6，否则×12', '力量＜200时×6，否则×12'],
    ['伤害 = 未解析变量 * 2', '伤害 = 未解析变量 * 3'],
  ])('fails closed without a domain proof: %s', (before, after) => {
    expect(classifyChangeDirection(before, after, '伤害')).toBe('unknown');
    expect(buildChangeMagnitude(before, after, '伤害')).toEqual([]);
  });
  it('keeps scalar direction, zero and negative values distinct from missing knowledge', () => {
    expect(classifyChangeDirection('0', '20', '伤害')).toBe('buff');
    expect(assessDataChange('0', 'unsupported')).toBe('needs_review');
    expect(assessDataChange('unknown', '20')).toBe('data_supplement');
  });
});
