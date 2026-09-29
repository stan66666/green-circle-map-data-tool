import { assessDataChange } from '../change-assessment.js';
import { matchesChange } from '../comparison-filters.js';

it('separates supplemented data from a verified numerical change', () => {
  expect(assessDataChange('未提取到', '0点魔法（用户确认）')).toBe('data_supplement');
  expect(assessDataChange('玩家系数 × 10', '力量 × 10')).toBe('data_supplement');
  expect(assessDataChange('100', '120')).toBe('confirmed_change');
  expect(assessDataChange('100', '尚未核实')).toBe('needs_review');
  expect(assessDataChange('未找到', '需要确认', true)).toBe('needs_review');
  expect(assessDataChange('玩家系数 × 10', '玩家系数 × 20')).toBe('needs_review');
  expect(assessDataChange('100', '120', true)).toBe('needs_review');
});

it('never puts supplements in buff, nerf or structural filters', () => {
  const change = {field:'伤害', kind:'added', direction:'buff' as const, assessment:'data_supplement' as const};
  expect(matchesChange(change,'supplement')).toBe(true);
  for (const filter of ['buff','nerf','structural','review'] as const) expect(matchesChange(change,filter)).toBe(false);
});
