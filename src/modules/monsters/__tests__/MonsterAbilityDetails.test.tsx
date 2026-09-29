import { render, screen } from '@testing-library/react';
import { MonsterAbilityDetails } from '../components/MonsterAbilityDetails.js';
import type { MonsterAbilityView } from '../types/monster-data.js';

const ability: MonsterAbilityView = {
  key: 'a', name: '技能', description: '原说明100点', actualEffectText: '实际200点',
  tooltipNote: '', relationText: '', nativeDamageTypeText: '', nativeDamageBehaviorText: '',
  nativeDamageSourceText: '', levelCount: 1, cooldownText: '', rangeText: '', areaText: '',
  durationText: '', targetText: '', scriptDamageEffects: [], needsManualReview: false,
};

it('默认显示实际参数，冲突的原说明放在折叠参考中', () => {
  render(<MonsterAbilityDetails abilities={[ability]} />);
  expect(screen.getByText('实际200点')).toBeVisible();
  expect(screen.getByText('原说明100点').closest('details')).not.toHaveAttribute('open');
});

it('未解析实际效果时明确标注，不把说明当作核实结果', () => {
  render(<MonsterAbilityDetails abilities={[{ ...ability, actualEffectText: '' }]} />);
  expect(screen.getByText('实际效果尚未核实，请参考原说明。')).toBeVisible();
});
