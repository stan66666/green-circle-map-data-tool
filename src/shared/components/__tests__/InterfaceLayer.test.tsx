import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createPortal } from 'react-dom';
import { InterfaceLayer } from '../InterfaceLayer.js';
import { PolishSelect } from '../PolishSelect.js';

function Fixture() {
  const [open, setOpen] = useState(false);
  return <><div className="app-shell"><button onClick={() => setOpen(true)}>打开档案</button><button title="完整来源说明">查看来源</button></div><InterfaceLayer />{open && createPortal(<div className="dialog-backdrop"><section role="dialog" aria-modal="true" aria-label="档案"><button aria-label="关闭详情" onClick={() => setOpen(false)}>关闭</button><PolishSelect aria-label="等级" defaultValue="1"><option value="1">1级</option><option value="2">2级</option></PolishSelect><button>最后一个操作</button></section></div>, document.body)}</>;
}
it('traps modal focus, gives Escape to the dropdown first, then restores the opener', async () => {
  render(<Fixture />); const user = userEvent.setup();
  const opener = screen.getByRole('button', { name: '打开档案' });
  await user.click(opener);
  await waitFor(() => expect(screen.getByRole('button', { name: '关闭详情' })).toHaveFocus());
  expect(document.querySelector('.app-shell')?.closest('[inert]') ?? document.querySelector('.app-shell')?.parentElement).toHaveProperty('inert', true);
  await user.tab({ shift: true }); expect(screen.getByRole('button', { name: '最后一个操作' })).toHaveFocus();
  await user.tab(); expect(screen.getByRole('button', { name: '关闭详情' })).toHaveFocus();
  await user.click(screen.getByRole('combobox')); await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(opener).toHaveFocus());
  expect(document.querySelector('.app-shell')?.parentElement).toHaveProperty('inert', false);
});
it('shows the same source tooltip for keyboard focus and removes it on blur', async () => {
  render(<Fixture />); const user = userEvent.setup();
  await user.tab(); await user.tab();
  expect(await screen.findByRole('tooltip')).toHaveTextContent('完整来源说明');
  expect(screen.getByRole('button', { name: '查看来源' })).toHaveAttribute('aria-describedby', 'interface-tooltip');
  await user.tab(); expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
});
