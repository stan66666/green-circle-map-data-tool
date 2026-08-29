export interface BackupRecord {
  id: string;
  createdAt: string;
  databaseSha256: string;
  mapFileCount: number;
  totalBytes: number;
}

export interface BackupIssue {
  id: string;
  kind: 'incomplete' | 'deleting' | 'invalid';
  modifiedAt: string;
  totalBytes: number;
  message: string;
}

export interface BackupInventory {
  backups: BackupRecord[];
  issues: BackupIssue[];
}

export interface BackupRestoreResult {
  restoredBackupId: string;
  rescueBackupId: string;
  restartRequired: true;
}
