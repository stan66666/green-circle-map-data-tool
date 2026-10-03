import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PolishSelect } from '../PolishSelect.js';

function Fixture() {
  const [value, setValue] = useState('first');
  return <><label>等级<PolishSelect value={value} onChange={e => setValue(e.target.value)}><option value="first">1级</option><option value="missing" disabled>未解析</option><option value="last">满级</option></PolishSelect></label><output aria-label="当前等级">{value}</output><button>外部按钮</button></>;
}
it('opens a themed portal, skips disabled options and commits the exact value through onChange', async () => {
  render(<Fixture />);
  const user = userEvent.setup();
  const trigger = screen.getByRole('combobox', { name: '等级' });
  await user.click(trigger);
  expect(screen.getByRole('listbox').closest('.polish-select-surface')?.parentElement).toBe(document.body);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await user.keyboard('{ArrowDown}{Enter}');
  expect(screen.getByLabelText('当前等级')).toHaveTextContent('last');
  expect(trigger).toHaveValue('last');
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});
it('dismisses on Escape/outside click without committing a highlighted value', async () => {
  render(<Fixture />);
  const user = userEvent.setup();
  const trigger = screen.getByRole('combobox');
  await user.click(trigger);
  await user.keyboard('{End}{Escape}');
  expect(trigger).toHaveValue('first');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: '外部按钮' }));
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});
it('keeps programmatic/native select change compatibility and pointer option selection', async () => {
  render(<Fixture />);
  const user = userEvent.setup();
  const trigger = screen.getByRole('combobox');
  fireEvent.change(trigger, { target: { value: 'last' } });
  expect(screen.getByLabelText('当前等级')).toHaveTextContent('last');
  await user.click(trigger);
  await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: '1级' }));
  expect(screen.getByLabelText('当前等级')).toHaveTextContent('first');
});
