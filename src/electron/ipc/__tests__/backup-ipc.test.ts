import { ipcChannels } from '../channels.js';
import { registerBackupIpc } from '../backup-ipc.js';

function harness() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const ipc = {
    handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, listener),
    removeHandler: vi.fn((channel: string) => handlers.delete(channel)),
  };
  const backup = { id: 'full-backup-2026-07-19T03-00-00-000Z', createdAt: '2026-07-19T03:00:00.000Z', databaseSha256: 'a'.repeat(64), mapFileCount: 8, totalBytes: 1000 };
  const staged = { backup, rescueBackup: { ...backup, id: `${backup.id}-1` }, stageDirectory: 'C:\\temp\\restore' };
  const service = {
    list: vi.fn(() => [backup]),
    create: vi.fn(() => backup),
    stageRestore: vi.fn(() => staged),
    applyStagedRestore: vi.fn(() => ({ restoredBackupId: backup.id, rescueBackupId: staged.rescueBackup.id, restartRequired: true as const })),
  };
  const closeDatabase = vi.fn();
  const restartApplication = vi.fn();
  const log = vi.fn();
  return { handlers, ipc, service, closeDatabase, restartApplication, log, backup };
}

describe('备份恢复 IPC', () => {
  it('只注册固定通道并通过服务执行恢复', () => {
    const value = harness();
    registerBackupIpc(value);
    expect([...value.handlers.keys()].sort()).toEqual([ipcChannels.backupList, ipcChannels.backupCreate, ipcChannels.backupRestore].sort());
    const result = value.handlers.get(ipcChannels.backupRestore)?.({}, value.backup.id);
    expect(result).toMatchObject({ ok: true, data: { restartRequired: true } });
    expect(value.service.stageRestore).toHaveBeenCalledWith(value.backup.id);
    expect(value.closeDatabase).toHaveBeenCalledOnce();
    expect(value.restartApplication).toHaveBeenCalledOnce();
  });

  it('内部路径和异常不会发送到页面', () => {
    const value = harness();
    value.service.create.mockImplementation(() => { throw new Error('C:\\secret\\green-circle.db damaged'); });
    registerBackupIpc(value);
    const result = value.handlers.get(ipcChannels.backupCreate)?.({});
    expect(result).toMatchObject({ ok: false, error: { code: 'BACKUP_OPERATION_FAILED' } });
    expect(JSON.stringify(result)).not.toContain('green-circle.db');
    expect(value.log).toHaveBeenCalled();
  });
});
