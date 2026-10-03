import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CopyableValue } from '../CopyableValue.js';

it('copies the complete field with keyboard access and announces success', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const value = 'C:\\地图资料\\很长的版本目录\\绿色循环圈V9.0.1.w3x';
  render(<CopyableValue label="文件路径" value={value} />);
  await user.tab();
  expect(screen.getByText(value)).toHaveFocus();
  await user.tab(); await user.keyboard('{Enter}');
  expect(writeText).toHaveBeenCalledWith(value);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('文件路径已复制'));
  expect(screen.getByText(value)).toHaveTextContent(value);
});

it('keeps the source selectable and reports a clipboard error without hiding the field', async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('clipboard denied'));
  render(<CopyableValue label="SHA-256" value={'a'.repeat(64)} />);
  await user.click(screen.getByRole('button', { name: '复制完整SHA-256' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('可选择文字手动复制'));
  expect(screen.getByText('a'.repeat(64))).toHaveAttribute('title', 'a'.repeat(64));
});
