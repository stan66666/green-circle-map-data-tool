import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { TowerModelCard } from './TowerModelCard.js';
import { TowerManagementPage, type TowerDisplayRecord } from './TowerManagementPage.js';

afterEach(() => {
  cleanup();
  useInterfaceSettingsStore.setState({ theme: 'technology' });
});

it.each([
  ['growth', 'n03I', '五行塔', '成长塔'],
  ['hero', 'h08O', '地狱火', '英雄塔'],
] as const)('uses one whole-card button for %s towers', async (category, towerId, name, categoryLabel) => {
  const open = vi.fn();
  const user = userEvent.setup();
  const { container } = render(<TowerModelCard category={category} towerId={towerId} name={name} disabled={false} onOpen={open} />);
  const button = screen.getByRole('button', { name: `查看中文技能 ${name}` });
  expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  expect(within(button).getByText(categoryLabel)).toBeInTheDocument();
  expect(within(button).getAllByRole('img')).toHaveLength(1);
  expect(container.querySelector('.tower-model-art')?.firstElementChild).toHaveTextContent(name);
  expect(container.querySelector('.card-bottom, .tower-catalog-avatar')).toBeNull();
  await user.click(screen.getByRole('img', { name: `${name}模型展示图` }));
  expect(open).toHaveBeenCalledTimes(1);
  button.focus();
  await user.keyboard('{Enter}');
  expect(open).toHaveBeenCalledTimes(2);
});

it('retains disabled behavior while map data is unavailable', async () => {
  const open = vi.fn();
  render(<TowerModelCard category="hero" towerId="h08O" name="地狱火" disabled onOpen={open} />);
  const button = screen.getByRole('button');
  expect(button).toBeDisabled();
  await userEvent.setup().click(button);
  expect(open).not.toHaveBeenCalled();
});

it('keeps unknown and failed images readable and clickable', async () => {
  const open = vi.fn();
  const { rerender } = render(<TowerModelCard category="hero" towerId="future" name="新塔" disabled={false} onOpen={open} />);
  expect(screen.getByText('模型图未收录')).toBeInTheDocument();
  rerender(<TowerModelCard category="hero" towerId="h08O" name="地狱火" disabled={false} onOpen={open} />);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.getByText('模型图未收录')).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button'));
  expect(open).toHaveBeenCalledOnce();
});

it.each([
  ['technology', '成长塔', true],
  ['technology', '英雄塔', true],
  ['anime', '成长塔', false],
  ['anime', '英雄塔', false],
  ['minimal', '成长塔', false],
  ['minimal', '英雄塔', false],
] as const)('limits model cards to %s/%s: %s', (theme, categoryLabel, expected) => {
  useInterfaceSettingsStore.setState({ theme });
  const isHero = categoryLabel === '英雄塔';
  const tower = { id: 'tower-1', internalId: isHero ? 'h08O' : 'n03I', name: isHero ? '地狱火' : '五行塔', mapHash: 'hash' } as TowerDisplayRecord;
  const { container } = render(<TowerManagementPage categoryLabel={categoryLabel} towers={[tower]} maps={[]} loading={false} error={null} onLoad={vi.fn(async () => undefined)} loadPlayerProfile={vi.fn(async () => null)} />);
  expect(Boolean(container.querySelector('.tower-model-card'))).toBe(expected);
  expect(Boolean(container.querySelector('.tower-profile-button'))).toBe(!expected);
});
