import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommandMenu } from '../CommandMenu.js';
it('moves through commands with the keyboard and executes only the chosen existing action', async () => {
  const first = vi.fn(), second = vi.fn(); const user = userEvent.setup();
  render(<CommandMenu label="更多地图操作" items={[{ label: '地图管理', action: first }, { label: '解析检查', action: second }]} />);
  await user.click(screen.getByRole('button'));
  expect(screen.getByRole('menu')).toBeVisible();
  await user.keyboard('{End}{Enter}');
  expect(first).not.toHaveBeenCalled(); expect(second).toHaveBeenCalledOnce();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(screen.getByRole('button')).toHaveFocus();
});
