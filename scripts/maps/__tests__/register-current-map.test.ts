import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { openDatabase } from '../../../src/database/connection/database.js';
import { MapRepository } from '../../../src/modules/maps/repository/map-repository.js';
import { MapFileService } from '../../../src/modules/maps/services/map-file-service.js';
import { MapService } from '../../../src/modules/maps/services/map-service.js';
import { registerMapThroughService } from '../register-current-map.js';

function fixture() {
  const directory = mkdtempSync(path.join(tmpdir(), 'green-circle-register-map-'));
  const mapPath = path.join(directory, 'qcloud_20191880.w3x');
  writeFileSync(mapPath, 'real-map-fixture');
  const database = openDatabase(path.join(directory, 'test.db'));
  const repository = new MapRepository(database);
  const fileService = new MapFileService(path.join(directory, 'maps'));
  const ids = ['pending-1', 'map-1', 'series-1'];
  const service = new MapService({
    repository,
    inspectFile: (filePath) => fileService.inspect(filePath),
    createDataDirectory: (mapId) => fileService.createDataDirectory(mapId),
    storeMapFile: (mapId, file) => fileService.storeMapFile(mapId, file),
    removeDataDirectory: (mapId) => fileService.removeDataDirectory(mapId),
    createId: () => ids.shift() ?? 'fallback',
    now: () => '2026-07-12T00:00:00.000Z',
  });
  return { directory, mapPath, database, repository, service };
}

describe('真实地图安全登记入口', () => {
  it('哈希不一致时立即停止且不产生地图记录', async () => {
    const { directory, mapPath, database, repository, service } = fixture();
    await expect(registerMapThroughService(service, mapPath, 'wrong-hash', 'v1')).rejects.toThrow('地图 SHA-256 不一致');
    expect(repository.listMaps()).toHaveLength(0);
    database.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('哈希一致时通过 MapService 登记且重复运行不重复写入', async () => {
    const { directory, mapPath, database, repository, service } = fixture();
    const expectedHash = createHash('sha256').update('real-map-fixture').digest('hex');
    const first = await registerMapThroughService(service, mapPath, expectedHash, 'v1');
    const second = await registerMapThroughService(service, mapPath, expectedHash, 'v1');
    expect(first.status).toBe('added');
    expect(first.map.repositoryFilePath).toContain(
      path.join('maps', first.map.id, 'source', 'qcloud_20191880.w3x'),
    );
    expect(second.status).toBe('already-exists');
    expect(repository.listMaps()).toHaveLength(1);
    database.close();
    rmSync(directory, { recursive: true, force: true });
  });
});
