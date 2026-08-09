import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { openDatabase } from '../../src/database/connection/database.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { MapFileService } from '../../src/modules/maps/services/map-file-service.js';
import { MapService } from '../../src/modules/maps/services/map-service.js';
import type { MapRecord } from '../../src/modules/maps/types/map.js';

export const expectedCurrentMapHash = '619695781a68d987f9fd61da7d0ce7af56c3c732ba0e1cbee37b4a2c8f877996';

export interface MapRegistrationResult {
  status: 'added' | 'already-exists';
  map: MapRecord;
}

export async function registerMapThroughService(
  service: MapService,
  mapPath: string,
  expectedHash: string,
  version: string,
): Promise<MapRegistrationResult> {
  const preparation = await service.prepareMap(mapPath);
  if (preparation.file.fileHash !== expectedHash) {
    throw new Error(`地图 SHA-256 不一致：实际 ${preparation.file.fileHash}，预期 ${expectedHash}`);
  }
  if (preparation.status === 'duplicate' && preparation.existingMap) {
    return { status: 'already-exists', map: preparation.existingMap };
  }
  if (preparation.status === 'needs-choice') {
    throw new Error('发现同名不同哈希地图，安全登记命令不会自动决定版本关系');
  }
  const map = await service.confirmMap({
    pendingId: preparation.pendingId,
    mode: 'new-map',
    version,
    notes: '正式旧数据迁移前登记；源地图只读，不修改原文件',
  });
  return { status: 'added', map };
}

function createDatabaseBackup(databasePath: string, backupDirectory: string): string {
  mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDirectory, `green-circle-before-map-registration-${stamp}.db`);
  const database = new DatabaseSync(databasePath, { timeout: 5_000 });
  try {
    database.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
  } finally {
    database.close();
  }
  return backupPath;
}

async function main(): Promise<void> {
  const projectRoot = process.cwd();
  const mapPath = path.join(projectRoot, 'maps_inbox', 'qcloud_20191880.w3x');
  const runtimeRoot = path.join(projectRoot, 'app_data');
  const fileService = new MapFileService(path.join(runtimeRoot, 'maps'));

  // 先校验原图，哈希不一致时不会打开或迁移数据库。
  const inspection = await fileService.inspect(mapPath);
  if (inspection.fileHash !== expectedCurrentMapHash) {
    throw new Error(`地图 SHA-256 不一致：实际 ${inspection.fileHash}，预期 ${expectedCurrentMapHash}`);
  }

  const databasePath = path.join(runtimeRoot, 'database', 'green-circle.db');
  const backupPath = createDatabaseBackup(databasePath, path.join(runtimeRoot, 'backups'));
  const database = openDatabase(databasePath);
  try {
    const repository = new MapRepository(database);
    const service = new MapService({
      repository,
      inspectFile: (filePath) => fileService.inspect(filePath),
      createDataDirectory: (mapId) => fileService.createDataDirectory(mapId),
      storeMapFile: (mapId, file) => fileService.storeMapFile(mapId, file),
      removeDataDirectory: (mapId) => fileService.removeDataDirectory(mapId),
      createId: randomUUID,
      now: () => new Date().toISOString(),
    });
    const versionInfo = JSON.parse(readFileSync(path.join(projectRoot, 'data', 'current', 'version_info.json'), 'utf8')) as { version: string };
    const result = await registerMapThroughService(service, mapPath, expectedCurrentMapHash, versionInfo.version);
    const outputDirectory = path.join(runtimeRoot, 'map-registration');
    mkdirSync(outputDirectory, { recursive: true });
    const report = { ...result, verifiedHash: inspection.fileHash, backupPath, registeredAt: new Date().toISOString() };
    writeFileSync(path.join(outputDirectory, 'qcloud_20191880-registration.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    database.close();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
