import { DatabaseSync } from 'node:sqlite';

import { runMigrations } from '@/database/migrations/migrate.js';
import { MapRepository } from '../map-repository.js';

const baseInput = {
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
};

describe('map data roles', () => {
  it('separates user maps from internal data and falls back to the baseline', () => {
    const database = new DatabaseSync(':memory:');
    runMigrations(database);
    const repository = new MapRepository(database);
    repository.createNewSeries(baseInput);
    repository.createVersion({
      ...baseInput,
      mapId: 'user-map',
      version: 'V8.7.7',
      fileHash: 'user-hash',
      fileModifiedAt: '2026-08-02T08:00:00.000Z',
      dataDirectory: 'C:\\app_data\\maps\\user-map',
    });
    database.prepare('UPDATE maps SET data_role = ? WHERE id = ?')
      .run('baseline', 'baseline-map');

    expect(repository.listUserMaps().map((map) => map.id)).toEqual(['user-map']);
    expect(repository.listInternalMaps().map((map) => map.id)).toEqual(['baseline-map']);
    expect(repository.listDataMaps().map((map) => map.id)).toEqual(['user-map']);

    repository.archiveMap('user-map', '2026-08-02T09:00:00.000Z');
    expect(repository.listDataMaps().map((map) => map.id)).toEqual(['baseline-map']);
    expect(repository.getDashboardSummary()).toMatchObject({ mapCount: 0, recentMaps: [] });
    database.close();
  });
});
