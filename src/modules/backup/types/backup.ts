export interface BackupRecord {
  id: string;
  createdAt: string;
  databaseSha256: string;
  mapFileCount: number;
  totalBytes: number;
}

export interface BackupRestoreResult {
  restoredBackupId: string;
  rescueBackupId: string;
  restartRequired: true;
}
