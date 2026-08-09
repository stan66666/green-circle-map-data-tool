import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const projectRoot = process.cwd();
const backupFlag = process.argv.indexOf('--backup');
if (!process.argv.includes('--execute') || backupFlag < 0 || !process.argv[backupFlag + 1]) {
  throw new Error('恢复未执行。必须提供 --backup <数据库备份路径> --execute');
}
const backupPath = path.resolve(process.argv[backupFlag + 1]);
if (!existsSync(backupPath)) throw new Error('指定的数据库备份不存在');
const source = new DatabaseSync(backupPath, { readOnly: true, timeout: 5_000 });
try {
  const check = source.prepare('PRAGMA quick_check').get() as { quick_check: string };
  if (check.quick_check !== 'ok') throw new Error('备份数据库完整性检查失败');
} finally {
  source.close();
}
const databasePath = path.join(projectRoot, 'app_data', 'database', 'green-circle.db');
const safetyDirectory = path.join(projectRoot, 'app_data', 'backups');
mkdirSync(safetyDirectory, { recursive: true });
const safetyPath = path.join(safetyDirectory, `green-circle-before-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const current = new DatabaseSync(databasePath, { timeout: 5_000 });
try {
  current.exec(`VACUUM INTO '${safetyPath.replace(/'/g, "''")}'`);
} finally {
  current.close();
}
rmSync(`${databasePath}-wal`, { force: true });
rmSync(`${databasePath}-shm`, { force: true });
copyFileSync(backupPath, databasePath);
console.log(JSON.stringify({ restoredFrom: backupPath, safetyBackup: safetyPath, databasePath }, null, 2));
