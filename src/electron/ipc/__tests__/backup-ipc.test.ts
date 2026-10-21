import { ipcChannels } from '../channels.js';
import { registerBackupIpc } from '../backup-ipc.js';
import { DataMaintenance } from '../../data-maintenance.js';

function harness() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const ipc = {
    handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, listener),
    removeHandler: vi.fn((channel: string) => handlers.delete(channel)),
  };
  const backup = { id: 'full-backup-2026-07-19T03-00-00-000Z', createdAt: '2026-07-19T03:00:00.000Z', databaseSha256: 'a'.repeat(64), mapFileCount: 8, totalBytes: 1000 };
  const staged = { backup, rescueBackup: { ...backup, id: `${backup.id}-1` }, stageDirectory: 'C:\\temp\\restore' };
  const service = {
    list: vi.fn(async () => ({ backups: [backup], issues: [] })),
    create: vi.fn(async () => backup),
    delete: vi.fn(async () => backup.id),
    stageRestore: vi.fn(async () => staged),
    applyStagedRestore: vi.fn(async () => ({ restoredBackupId: backup.id, rescueBackupId: staged.rescueBackup.id, restartRequired: true as const })),
  };
  const closeDatabase = vi.fn();
  const restartApplication = vi.fn();
  const log = vi.fn();
  const maintenance = new DataMaintenance(async () => {});
  const settleMapDeletions = vi.fn(async () => {});
  return { handlers, ipc, service, closeDatabase, restartApplication, log, backup, maintenance, settleMapDeletions };
}

describe('备份恢复 IPC', () => {
  it('waits for background readers to stop before replacing the database and maps', async () => {
    const value = harness();
    let stopReaders!: () => void;
    value.closeDatabase.mockImplementation(() => new Promise<void>(resolve => { stopReaders = resolve; }));
    registerBackupIpc(value);
    const task = value.handlers.get(ipcChannels.backupRestore)?.({}, value.backup.id);
    await vi.waitFor(() => expect(value.closeDatabase).toHaveBeenCalledOnce());
    expect(value.closeDatabase).toHaveBeenCalledOnce();
    expect(value.service.applyStagedRestore).not.toHaveBeenCalled();
    stopReaders();
    await task;
    expect(value.service.applyStagedRestore).toHaveBeenCalledOnce();
  });

  it('只注册固定通道并通过服务执行恢复', async () => {
    const value = harness();
    registerBackupIpc(value);
    expect([...value.handlers.keys()].sort()).toEqual([ipcChannels.backupList, ipcChannels.backupCreate, ipcChannels.backupDelete, ipcChannels.backupRestore].sort());
    const result = await value.handlers.get(ipcChannels.backupRestore)?.({}, value.backup.id);
    expect(result).toMatchObject({ ok: true, data: { restartRequired: true } });
    expect(value.service.stageRestore).toHaveBeenCalledWith(value.backup.id);
    expect(value.closeDatabase).toHaveBeenCalledOnce();
    expect(value.restartApplication).toHaveBeenCalledOnce();
  });

  it('只有明确确认后才删除指定备份', async () => {
    const value = harness();
    registerBackupIpc(value);
    const handler = value.handlers.get(ipcChannels.backupDelete);

    await expect(handler?.({}, { backupId: value.backup.id, confirmed: false })).resolves.toMatchObject({
      ok: false,
      error: { code: 'BACKUP_OPERATION_FAILED' },
    });
    expect(value.service.delete).not.toHaveBeenCalled();

    await expect(handler?.({}, { backupId: value.backup.id, confirmed: true })).resolves.toMatchObject({
      ok: true,
      data: value.backup.id,
    });
    expect(value.service.delete).toHaveBeenCalledWith(value.backup.id);
  });

  it('内部路径和异常不会发送到页面', async () => {
    const value = harness();
    value.service.create.mockImplementation(() => { throw new Error('C:\\secret\\green-circle.db damaged'); });
    registerBackupIpc(value);
    const result = await value.handlers.get(ipcChannels.backupCreate)?.({});
    expect(result).toMatchObject({ ok: false, error: { code: 'BACKUP_OPERATION_FAILED' } });
    expect(JSON.stringify(result)).not.toContain('green-circle.db');
    expect(value.log).toHaveBeenCalled();
  });
});
