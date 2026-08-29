import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DesktopApi } from '@/shared/types/desktop-api.js';
import type { BackupRecord } from '../../types/backup.js';
import { BackupRestorePage } from '../BackupRestorePage.js';

const backup: BackupRecord = {
  id: 'full-backup-2026-07-19T03-00-00-000Z',
  createdAt: '2026-07-19T03:00:00.000Z',
  databaseSha256: 'a'.repeat(64),
  mapFileCount: 8,
  totalBytes: 1024,
};

afterEach(() => cleanup());

describe('备份恢复页面', () => {
  it('取消时保留备份，明确确认后删除并刷新列表', async () => {
    const deleteBackup = vi.fn(async () => ({ ok: true as const, data: backup.id }));
    window.desktopApi = {
      backup: {
        list: vi.fn(async () => ({ ok: true as const, data: { backups: [backup], issues: [] } })),
        create: vi.fn(),
        delete: deleteBackup,
        restore: vi.fn(),
      },
    } as unknown as DesktopApi;
    const user = userEvent.setup();

    render(<BackupRestorePage />);

    expect(await screen.findByText(backup.id)).toBeInTheDocument();
    await user.click(screen.getByTitle('删除备份'));
    expect(screen.getByRole('dialog', { name: '确认删除备份' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '取消' }));
    expect(deleteBackup).not.toHaveBeenCalled();
    expect(screen.getByText(backup.id)).toBeInTheDocument();

    await user.click(screen.getByTitle('删除备份'));
    await user.click(screen.getByRole('button', { name: '确认永久删除' }));

    await waitFor(() => expect(deleteBackup).toHaveBeenCalledWith(backup.id, true));
    expect(screen.queryByText(backup.id)).not.toBeInTheDocument();
    expect(screen.getByText(/已删除备份/u)).toBeInTheDocument();
  });

  it('删除失败时关闭确认窗并保留备份记录', async () => {
    window.desktopApi = {
      backup: {
        list: vi.fn(async () => ({ ok: true as const, data: { backups: [backup], issues: [] } })),
        create: vi.fn(),
        delete: vi.fn(async () => ({
          ok: false as const,
          error: {
            code: 'BACKUP_OPERATION_FAILED',
            message: '备份删除失败，请重试',
            retryable: true,
            safeContext: {},
          },
        })),
        restore: vi.fn(),
      },
    } as unknown as DesktopApi;
    const user = userEvent.setup();

    render(<BackupRestorePage />);
    expect(await screen.findByText(backup.id)).toBeInTheDocument();
    await user.click(screen.getByTitle('删除备份'));
    await user.click(screen.getByRole('button', { name: '确认永久删除' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('备份删除失败，请重试');
    expect(screen.queryByRole('dialog', { name: '确认删除备份' })).not.toBeInTheDocument();
    expect(screen.getByText(backup.id)).toBeInTheDocument();
  });
});
