import { DatabaseSync } from 'node:sqlite';

import { runMigrations } from '@/database/migrations/migrate.js';
import { MapRepository } from '../../repository/map-repository.js';
import type { MapFileInspection } from '../../types/map.js';
import { MapService } from '../map-service.js';

function createFixture(inspection: MapFileInspection) {
  const database = new DatabaseSync(':memory:');
  runMigrations(database);
  const repository = new MapRepository(database);
  const ids = ['pending-1', 'series-1', 'map-1', 'pending-2', 'map-2'];
  const removedDirectories: string[] = [];
  const service = new MapService({
    repository,
    inspectFile: async () => inspection,
    createDataDirectory: async (mapId) => `C:\\app_data\\maps\\${mapId}`,
    storeMapFile: async (mapId, file) =>
      `C:\\app_data\\maps\\${mapId}\\source\\${file.fileName}`,
    removeDataDirectory: async (mapId) => {
      removedDirectories.push(mapId);
    },
    createId: () => ids.shift() ?? 'fallback-id',
    now: () => '2026-07-11T10:00:00.000Z',
  });

  return { database, repository, service, removedDirectories };
}

const inspection: MapFileInspection = {
  name: '绿色循环圈外传',
  fileName: '绿色循环圈外传.w3x',
  filePath: 'C:\\maps\\绿色循环圈外传.w3x',
  fileHash: 'hash-1',
  fileSize: 1024,
  fileModifiedAt: '2026-07-13T08:07:48.000Z',
};

describe('地图添加服务', () => {
  it('新文件可以作为新地图添加', async () => {
    const { database, repository, service } = createFixture(inspection);

    const preview = await service.prepareMap(inspection.filePath);
    expect(preview.status).toBe('new-map');

    const added = await service.confirmMap({
      pendingId: preview.pendingId,
      mode: 'new-map',
      version: '1.0',
    });

    expect(added).toMatchObject({
      name: inspection.name,
      version: '1.0',
      filePath: inspection.filePath,
      repositoryFilePath: `C:\\app_data\\maps\\${added.id}\\source\\${inspection.fileName}`,
      fileModifiedAt: inspection.fileModifiedAt,
    });
    expect(repository.findByHash('hash-1')?.id).toBe(added.id);
    database.close();
  });

  it('同名不同哈希要求用户选择是否作为新版本', async () => {
    const { database, repository, service } = createFixture({
      ...inspection,
      fileHash: 'hash-2',
      filePath: 'C:\\maps\\绿色循环圈外传-2.w3x',
    });
    repository.createNewSeries({
      seriesId: 'existing-series',
      mapId: 'existing-map',
      name: inspection.name,
      version: '1.0',
      filePath: inspection.filePath,
      repositoryFilePath:
        'C:\\app_data\\maps\\existing-map\\source\\绿色循环圈外传.w3x',
      fileHash: inspection.fileHash,
      fileSize: inspection.fileSize,
      fileModifiedAt: '2026-07-02T06:46:50.000Z',
      dataDirectory: 'C:\\app_data\\maps\\existing-map',
      notes: '',
      timestamp: '2026-07-10T10:00:00.000Z',
    });

    const preview = await service.prepareMap('C:\\maps\\绿色循环圈外传-2.w3x');

    expect(preview.status).toBe('needs-choice');
    expect(preview.existingSeriesId).toBe('existing-series');

    const added = await service.confirmMap({
      pendingId: preview.pendingId,
      mode: 'new-version',
      version: '1.1',
    });
    expect(added.seriesId).toBe('existing-series');
    database.close();
  });

  it('相同哈希直接判定为重复，不创建待写入记录', async () => {
    const { database, repository, service } = createFixture(inspection);
    repository.createNewSeries({
      seriesId: 'existing-series',
      mapId: 'existing-map',
      name: inspection.name,
      version: '1.0',
      filePath: inspection.filePath,
      repositoryFilePath:
        'C:\\app_data\\maps\\existing-map\\source\\绿色循环圈外传.w3x',
      fileHash: inspection.fileHash,
      fileSize: inspection.fileSize,
      fileModifiedAt: '2026-07-02T06:46:50.000Z',
      dataDirectory: 'C:\\app_data\\maps\\existing-map',
      notes: '',
      timestamp: '2026-07-10T10:00:00.000Z',
    });

    const preview = await service.prepareMap(inspection.filePath);

    expect(preview.status).toBe('duplicate');
    expect(preview.existingMap?.id).toBe('existing-map');
    await expect(
      service.confirmMap({ pendingId: preview.pendingId, mode: 'new-map', version: '1.1' }),
    ).rejects.toThrow('不能添加重复地图');
    database.close();
  });

  it('仓库副本保存失败时不写地图记录并清理该地图目录', async () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    const removedDirectories: string[] = [];
    const ids = ['pending-1', 'map-1', 'series-1'];
    const service = new MapService({
      repository,
      inspectFile: async () => inspection,
      createDataDirectory: async (mapId) => `C:\\app_data\\maps\\${mapId}`,
      storeMapFile: async () => {
        throw new Error('仓库副本哈希校验失败');
      },
      removeDataDirectory: async (mapId) => {
        removedDirectories.push(mapId);
      },
      createId: () => ids.shift() ?? 'fallback-id',
      now: () => '2026-07-11T10:00:00.000Z',
    });
    const preview = await service.prepareMap(inspection.filePath);

    await expect(
      service.confirmMap({ pendingId: preview.pendingId, mode: 'new-map', version: '1.0' }),
    ).rejects.toThrow('仓库副本哈希');

    expect(repository.listMaps()).toEqual([]);
    expect(removedDirectories).toEqual(['map-1']);
    database.close();
  });

  it('移出地图库后保留仓库目录，并可恢复原地图记录', async () => {
    const { database, repository, service, removedDirectories } = createFixture(inspection);
    repository.createNewSeries({
      seriesId: 'existing-series',
      mapId: 'existing-map',
      name: inspection.name,
      version: '1.0',
      filePath: inspection.filePath,
      repositoryFilePath:
        'C:\\app_data\\maps\\existing-map\\source\\绿色循环圈外传.w3x',
      fileHash: inspection.fileHash,
      fileSize: inspection.fileSize,
      fileModifiedAt: inspection.fileModifiedAt,
      dataDirectory: 'C:\\app_data\\maps\\existing-map',
      notes: '',
      timestamp: '2026-07-10T10:00:00.000Z',
    });

    await expect(service.archiveMap('existing-map', false)).rejects.toThrow(
      '需要确认',
    );
    const archived = await service.archiveMap('existing-map', true);

    expect(archived.deletedAt).toBe('2026-07-11T10:00:00.000Z');
    expect(service.listMaps()).toEqual([]);
    expect(service.listArchivedMaps()).toHaveLength(1);
    expect(removedDirectories).toEqual([]);

    const restored = await service.restoreMap('existing-map');
    expect(restored.deletedAt).toBeNull();
    expect(service.listMaps()).toHaveLength(1);
    expect(removedDirectories).toEqual([]);
    database.close();
  });

  it('重新添加已移出的相同哈希地图时提示恢复原记录', async () => {
    const { database, repository, service } = createFixture(inspection);
    repository.createNewSeries({
      seriesId: 'existing-series',
      mapId: 'existing-map',
      name: inspection.name,
      version: '1.0',
      filePath: inspection.filePath,
      repositoryFilePath:
        'C:\\app_data\\maps\\existing-map\\source\\绿色循环圈外传.w3x',
      fileHash: inspection.fileHash,
      fileSize: inspection.fileSize,
      fileModifiedAt: inspection.fileModifiedAt,
      dataDirectory: 'C:\\app_data\\maps\\existing-map',
      notes: '',
      timestamp: '2026-07-10T10:00:00.000Z',
    });
    repository.archiveMap('existing-map', '2026-07-10T11:00:00.000Z');

    const preview = await service.prepareMap(inspection.filePath);

    expect(preview.status).toBe('archived-duplicate');
    expect(preview.existingMap?.id).toBe('existing-map');
    expect(preview.existingMap?.deletedAt).not.toBeNull();
    await service.restoreMap('existing-map');
    await expect(
      service.confirmMap({
        pendingId: preview.pendingId,
        mode: 'new-map',
        version: '1.0',
      }),
    ).rejects.toThrow('待添加地图已失效');
    database.close();
  });
});
