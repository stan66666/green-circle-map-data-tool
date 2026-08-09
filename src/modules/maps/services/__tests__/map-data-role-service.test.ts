import { DatabaseSync } from 'node:sqlite';

import { runMigrations } from '@/database/migrations/migrate.js';
import { MapRepository } from '../../repository/map-repository.js';
import { MapService } from '../map-service.js';

describe('map service data visibility', () => {
  it('hides the baseline from the library and keeps it for tower data', async () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries({
      seriesId: 'series-1',
      mapId: 'baseline-map',
      name: '绿色循环圈',
      version: 'V8.7.6',
      filePath: '内置数据基座',
      repositoryFilePath: 'C:\\app_data\\maps\\baseline-map\\source\\baseline.w3x',
      fileHash: 'baseline-hash',
      fileSize: 100,
      fileModifiedAt: '2026-08-01T08:00:00.000Z',
      dataDirectory: 'C:\\app_data\\maps\\baseline-map',
      notes: '',
      timestamp: '2026-08-01T09:00:00.000Z',
    });
    database.prepare('UPDATE maps SET data_role = ? WHERE id = ?')
      .run('baseline', 'baseline-map');
    const service = new MapService({
      repository,
      inspectFile: async () => { throw new Error('unused'); },
      createDataDirectory: async () => '',
      storeMapFile: async () => '',
      removeDataDirectory: async () => undefined,
      createId: () => 'unused',
      now: () => '2026-08-02T00:00:00.000Z',
    });

    expect(service.listMaps()).toEqual([]);
    expect(service.listArchivedMaps()).toEqual([]);
    expect(service.listDataMaps().map((map) => map.id)).toEqual(['baseline-map']);
    expect(service.getDashboardSummary()).toMatchObject({ mapCount: 0 });
    await expect(service.archiveMap('baseline-map', true))
      .rejects.toThrow('内置数据基座不能从地图库移除');
    database.close();
  });
});
