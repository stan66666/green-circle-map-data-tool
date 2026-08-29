import type { BackupInventory, BackupRecord, BackupRestoreResult } from '../types/backup.js';

function resultError(result: { ok: false; error: { message: string } }): Error {
  return new Error(result.error.message);
}

export const backupClient = {
  async list(): Promise<BackupInventory> {
    const result = await window.desktopApi.backup.list();
    if (!result.ok) throw resultError(result);
    return result.data;
  },
  async create(): Promise<BackupRecord> {
    const result = await window.desktopApi.backup.create();
    if (!result.ok) throw resultError(result);
    return result.data;
  },
  async delete(backupId: string): Promise<string> {
    const result = await window.desktopApi.backup.delete(backupId, true);
    if (!result.ok) throw resultError(result);
    return result.data;
  },
  async restore(backupId: string): Promise<BackupRestoreResult> {
    const result = await window.desktopApi.backup.restore(backupId);
    if (!result.ok) throw resultError(result);
    return result.data;
  },
};
