import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

function escapeSqlString(value: string): string {
  return value.replaceAll("'", "''");
}

export function createMigrationBackup(
  database: DatabaseSync,
  databasePath: string,
  targetVersion: number,
  now = new Date(),
): string {
  const backupDirectory = path.resolve(path.dirname(databasePath), '..', 'backups');
  mkdirSync(backupDirectory, { recursive: true });

  const timestamp = now.toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(
    backupDirectory,
    `green-circle-before-schema-v${targetVersion}-${timestamp}.db`,
  );

  // VACUUM INTO 会把 WAL 中已提交的数据一并写入一致性备份。
  database.exec(`VACUUM INTO '${escapeSqlString(backupPath)}'`);
  return backupPath;
}
