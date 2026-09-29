import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const [sourceDatabase, outputDatabase, baselineMapId, currentMapId, currentDataDirectory,
  currentVersion, currentHash, currentSourceFile, baselineDataDirectory] = process.argv.slice(2);

if (!sourceDatabase || !outputDatabase || !baselineMapId || !currentMapId
  || !currentDataDirectory || !currentVersion || !currentHash || !currentSourceFile) {
  throw new Error('缺少隔离对比库参数');
}

const source = path.resolve(sourceDatabase);
const output = path.resolve(outputDatabase);
mkdirSync(path.dirname(output), { recursive: true });
copyFileSync(source, output);

const database = new DatabaseSync(output);
try {
  const baseline = database.prepare('SELECT * FROM maps WHERE id = ?').get(baselineMapId) as Record<string, unknown> | undefined;
  if (!baseline) throw new Error(`基准地图不存在：${baselineMapId}`);
  if (baselineDataDirectory) {
    database.prepare('UPDATE maps SET data_directory = ? WHERE id = ?')
      .run(path.resolve(baselineDataDirectory), baselineMapId);
  }
  const columns = database.prepare('PRAGMA table_info(maps)').all() as Array<{ name: string }>;
  const row: Record<string, unknown> = { ...baseline };
  const absoluteDataDirectory = path.resolve(currentDataDirectory);
  const absoluteSourceFile = path.resolve(currentSourceFile);
  const timestamp = new Date().toISOString();
  Object.assign(row, {
    id: currentMapId,
    name: path.basename(absoluteSourceFile, path.extname(absoluteSourceFile)),
    version: currentVersion,
    file_path: absoluteSourceFile,
    repository_file_path: absoluteSourceFile,
    file_hash: currentHash,
    file_size: statSync(absoluteSourceFile).size,
    file_modified_at: timestamp,
    data_directory: absoluteDataDirectory,
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    data_role: 'user',
    notes: '隔离根因验证库',
  });
  const names = columns.map(({ name }) => name);
  const existing = database.prepare('SELECT id FROM maps WHERE id = ?').get(currentMapId);
  if (existing) {
    const mutableNames = names.filter((name) => name !== 'id');
    database.prepare(`UPDATE maps SET ${mutableNames.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`)
      .run(...mutableNames.map((name) => row[name] ?? null), currentMapId);
  } else {
    database.prepare(`INSERT INTO maps (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...names.map((name) => row[name] ?? null));
  }
  console.log(JSON.stringify({
    output,
    baselineMapId,
    currentMapId,
    currentDataDirectory: absoluteDataDirectory,
    baselineDataDirectory: baselineDataDirectory ? path.resolve(baselineDataDirectory) : null,
  }, null, 2));
} finally {
  database.close();
}
