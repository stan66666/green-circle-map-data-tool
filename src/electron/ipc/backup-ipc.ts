import type { SafeIpcResult } from '../../shared/types/safe-ipc.js';
import type { BackupInventory, BackupRecord, BackupRestoreResult } from '../../modules/backup/types/backup.js';
import type { BackupService, StagedRestore } from '../../modules/backup/services/backup-service.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: Pick<BackupService, 'list' | 'create' | 'delete' | 'stageRestore' | 'applyStagedRestore'>;
  closeDatabase: () => void | Promise<void>;
  restartApplication: () => void;
  log: (entry: Readonly<Record<string, unknown>>) => void;
}

async function safe<T>(operation: string, run: () => T | Promise<T>, log: Dependencies['log']): Promise<SafeIpcResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    log({ operation, errorMessage: error instanceof Error ? error.message : String(error) });
    return { ok: false, error: { code: 'BACKUP_OPERATION_FAILED', message: '备份操作失败，详情已写入 logs/backup.jsonl', retryable: true, safeContext: {} } };
  }
}

export function registerBackupIpc({ ipc, service, closeDatabase, restartApplication, log }: Dependencies): void {
  const register = (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };
  register(ipcChannels.backupList, () => safe<BackupInventory>('backup.list', () => service.list(), log));
  register(ipcChannels.backupCreate, () => safe<BackupRecord>('backup.create', () => service.create(), log));
  register(ipcChannels.backupDelete, (_event, value) => safe<string>('backup.delete', () => {
    const input = value as { backupId?: unknown; confirmed?: unknown } | null;
    if (!input || typeof input.backupId !== 'string') throw new Error('备份编号无效');
    if (input.confirmed !== true) throw new Error('删除备份需要明确确认');
    return service.delete(input.backupId);
  }, log));
  register(ipcChannels.backupRestore, async (_event, id) => {
    let staged: StagedRestore | null = null;
    let databaseClosed = false;
    const result = await safe<BackupRestoreResult>('backup.restore', async () => {
      if (typeof id !== 'string') throw new Error('备份编号无效');
      staged = await service.stageRestore(id);
      await closeDatabase();
      databaseClosed = true;
      return await service.applyStagedRestore(staged);
    }, log);
    if (result.ok || databaseClosed) restartApplication();
    return result;
  });
}
