import type { SafeIpcResult } from '../../modules/battle-records/types/battle-record-client.js';
import type { BackupRecord, BackupRestoreResult } from '../../modules/backup/types/backup.js';
import type { BackupService, StagedRestore } from '../../modules/backup/services/backup-service.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: Pick<BackupService, 'list' | 'create' | 'stageRestore' | 'applyStagedRestore'>;
  closeDatabase: () => void;
  restartApplication: () => void;
  log: (entry: Readonly<Record<string, unknown>>) => void;
}

function safe<T>(operation: string, run: () => T, log: Dependencies['log']): SafeIpcResult<T> {
  try {
    return { ok: true, data: run() };
  } catch (error) {
    log({ operation, errorMessage: error instanceof Error ? error.message : String(error) });
    return { ok: false, error: { code: 'BACKUP_OPERATION_FAILED', message: '备份操作失败，请检查日志后重试', retryable: true, safeContext: {} } };
  }
}

export function registerBackupIpc({ ipc, service, closeDatabase, restartApplication, log }: Dependencies): void {
  const register = (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };
  register(ipcChannels.backupList, () => safe<BackupRecord[]>('backup.list', () => service.list(), log));
  register(ipcChannels.backupCreate, () => safe<BackupRecord>('backup.create', () => service.create(), log));
  register(ipcChannels.backupRestore, (_event, id) => {
    let staged: StagedRestore | null = null;
    let databaseClosed = false;
    const result = safe<BackupRestoreResult>('backup.restore', () => {
      if (typeof id !== 'string') throw new Error('备份编号无效');
      staged = service.stageRestore(id);
      closeDatabase();
      databaseClosed = true;
      return service.applyStagedRestore(staged);
    }, log);
    if (result.ok || databaseClosed) restartApplication();
    return result;
  });
}
