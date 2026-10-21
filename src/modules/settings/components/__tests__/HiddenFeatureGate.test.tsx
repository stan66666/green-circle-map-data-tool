import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HiddenFeatureGate, useHiddenFeatureSession } from '../HiddenFeatureGate.js';

beforeEach(() => useHiddenFeatureSession.setState({ unlocked: false }));
afterEach(cleanup);
const mount = () => render(<HiddenFeatureGate><p>隐藏功能区</p></HiddenFeatureGate>);
const clickHundred = () => { for (let i = 0; i < 100; i++) fireEvent.click(screen.getByRole('button', { name: '你想获得禁忌的力量吗？' })); };

it('第一百次点击才弹窗，暗语正确才显示功能', () => {
  mount();
  const button = screen.getByRole('button', { name: '你想获得禁忌的力量吗？' });
  for (let i = 0; i < 99; i++) fireEvent.click(button);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByText('隐藏功能区')).not.toBeInTheDocument();
  fireEvent.click(button);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('暗语'), { target: { value: '哈哈哈，道爷我成啦' } });
  fireEvent.click(screen.getByRole('button', { name: '解锁' }));
  expect(screen.getByRole('alert')).toHaveTextContent('暗语不正确');
  expect(screen.queryByText('隐藏功能区')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('暗语'), { target: { value: '哈哈哈,道爷我成啦' } });
  fireEvent.click(screen.getByRole('button', { name: '解锁' }));
  expect(screen.getByText('隐藏功能区')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('取消清空计数，解锁状态在本次会话内保留', () => {
  const view = mount(); clickHundred();
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  fireEvent.click(screen.getByRole('button', { name: '你想获得禁忌的力量吗？' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  useHiddenFeatureSession.getState().unlock();
  view.unmount(); mount();
  expect(screen.getByText('隐藏功能区')).toBeInTheDocument();
});