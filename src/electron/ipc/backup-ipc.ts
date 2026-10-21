import type { SafeIpcResult } from '../../shared/types/safe-ipc.js';
import type { BackupInventory, BackupRecord, BackupRestoreResult } from '../../modules/backup/types/backup.js';
import type { BackupService, StagedRestore } from '../../modules/backup/services/backup-service.js';
import { ipcChannels } from './channels.js';
import type { DataMaintenance, DataMaintenanceLease } from '../data-maintenance.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: Pick<BackupService, 'list' | 'create' | 'delete' | 'stageRestore' | 'applyStagedRestore'>;
  maintenance: Pick<DataMaintenance, 'acquire'>;
  settleMapDeletions: () => Promise<void>;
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

export function registerBackupIpc({ ipc, service, maintenance, settleMapDeletions, closeDatabase, restartApplication, log }: Dependencies): void {
  const register = (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };
  register(ipcChannels.backupList, () => safe<BackupInventory>('backup.list', () => service.list(), log));
  register(ipcChannels.backupCreate, () => safe<BackupRecord>('backup.create', async () => {
    const lease = await maintenance.acquire();
    try { return await service.create(); }
    finally { lease.release(); }
  }, log));
  register(ipcChannels.backupDelete, (_event, value) => safe<string>('backup.delete', async () => {
    const input = value as { backupId?: unknown; confirmed?: unknown } | null;
    if (!input || typeof input.backupId !== 'string') throw new Error('备份编号无效');
    if (input.confirmed !== true) throw new Error('删除备份需要明确确认');
    const lease = await maintenance.acquire();
    try { return await service.delete(input.backupId); }
    finally { lease.release(); }
  }, log));
  register(ipcChannels.backupRestore, async (_event, id) => {
    let staged: StagedRestore | null = null;
    let lease: DataMaintenanceLease | undefined;
    let restartRequired = false;
    try {
      const result = await safe<BackupRestoreResult>('backup.restore', async () => {
      if (typeof id !== 'string') throw new Error('备份编号无效');
      lease = await maintenance.acquire();
      // A committed deletion journal belongs to the current database epoch.
      // Finish it while this database is still live: restoring an older map row
      // first could otherwise misclassify it as an uncommitted deletion to undo.
      // Busy files abort here, before rescue/staging, service retirement or swaps.
      await settleMapDeletions();
      // Includes the rescue copy. No writer may span this consistency boundary.
      staged = await service.stageRestore(id);
      // Even a partial close can retire services. Keep admission closed until restart.
      restartRequired = true;
      await closeDatabase();
      return await service.applyStagedRestore(staged);
      }, log);
      if (restartRequired) restartApplication();
      return result;
    } finally {
      if (!restartRequired) lease?.release();
    }
  });
}
