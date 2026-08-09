import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { runMigrations } from '@/database/migrations/migrate.js';
import { MapRepository } from '../../repository/map-repository.js';
import {
  applyPackagedMapRoles,
  synchronizePackagedBaseline,
} from '../packaged-map-role-service.js';

describe('packaged map roles', () => {
  const baselineHash = 'b'.repeat(64);

  it('hides old bundled history while preserving maps added by the friend', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'packaged-map-roles-'));
    try {
      const database = new DatabaseSync(':memory:');
      runMigrations(database);
      const repository = new MapRepository(database);
      const common = {
        seriesId: 'series', name: 'map', fileSize: 1, notes: '',
        repositoryFilePath: 'C:\\maps\\map.w3x', timestamp: '2026-01-01T00:00:00.000Z',
      };
      repository.createNewSeries({ ...common, mapId: 'old-seed', version: 'V1',
        filePath: 'old', fileHash: 'old', fileModifiedAt: '2026-01-01T00:00:00.000Z',
        dataDirectory: 'old' });
      repository.createVersion({ ...common, mapId: 'baseline', version: 'V2',
        filePath: 'base', fileHash: 'base', fileModifiedAt: '2026-02-01T00:00:00.000Z',
        dataDirectory: 'base' });
      repository.createVersion({ ...common, mapId: 'friend-map', version: 'V3',
        filePath: 'friend', fileHash: 'friend', fileModifiedAt: '2026-03-01T00:00:00.000Z',
        dataDirectory: 'friend' });
      const manifestPath = path.join(root, 'bundled-maps.json');
      await writeFile(manifestPath, JSON.stringify({
        schemaVersion: 1,
        baselineMapId: 'baseline',
        baselineHash,
        bundledMapIds: ['old-seed', 'baseline'],
      }), 'utf8');

      await applyPackagedMapRoles(repository, manifestPath);

      expect(repository.listUserMaps().map((map) => map.id)).toEqual(['friend-map']);
      expect(repository.listInternalMaps().map((map) => [map.id, map.dataRole]))
        .toEqual([['baseline', 'baseline'], ['old-seed', 'bundled_history']]);
      database.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('installs a newer packaged baseline into an existing friend database', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'packaged-baseline-sync-'));
    const seedRoot = path.join(root, 'seed-app-data');
    const runtimeRoot = path.join(root, 'runtime');
    try {
      await mkdir(path.join(seedRoot, 'database'), { recursive: true });
      await mkdir(path.join(seedRoot, 'maps', 'new-baseline', 'artifacts'), { recursive: true });
      await writeFile(
        path.join(seedRoot, 'maps', 'new-baseline', 'artifacts', 'marker.txt'),
        'baseline-artifacts',
        'utf8',
      );
      await writeFile(path.join(seedRoot, 'bundled-maps.json'), JSON.stringify({
        schemaVersion: 1,
        baselineMapId: 'new-baseline',
        baselineHash,
        bundledMapIds: ['old-seed', 'new-baseline'],
      }), 'utf8');

      const seedDatabase = new DatabaseSync(
        path.join(seedRoot, 'database', 'green-circle.db'),
      );
      seedDatabase.exec('PRAGMA foreign_keys = ON;');
      runMigrations(seedDatabase);
      const seedRepository = new MapRepository(seedDatabase);
      seedRepository.createNewSeries({
        seriesId: 'seed-series', mapId: 'new-baseline', name: '内置数据基座', version: 'V2',
        filePath: '内置数据基座', repositoryFilePath: 'C:\\seed\\baseline.w3x',
        fileHash: baselineHash, fileSize: 1, fileModifiedAt: '2026-02-01T00:00:00.000Z',
        dataDirectory: 'seed-map', notes: '', timestamp: '2026-02-01T00:00:00.000Z',
      });
      seedDatabase.prepare('UPDATE maps SET data_role = ? WHERE id = ?')
        .run('baseline', 'new-baseline');
      seedDatabase.close();

      await mkdir(path.join(runtimeRoot, 'database'), { recursive: true });
      const runtimeDatabase = new DatabaseSync(
        path.join(runtimeRoot, 'database', 'green-circle.db'),
      );
      runtimeDatabase.exec('PRAGMA foreign_keys = ON;');
      runMigrations(runtimeDatabase);
      const runtimeRepository = new MapRepository(runtimeDatabase);
      runtimeRepository.createNewSeries({
        seriesId: 'friend-series', mapId: 'friend-map', name: '朋友地图', version: 'V3',
        filePath: 'D:\\friend.w3x', repositoryFilePath: 'D:\\friend-copy.w3x',
        fileHash: 'friend-hash', fileSize: 1, fileModifiedAt: '2026-03-01T00:00:00.000Z',
        dataDirectory: 'friend-map', notes: '', timestamp: '2026-03-01T00:00:00.000Z',
      });
      runtimeRepository.createNewSeries({
        seriesId: 'old-series', mapId: 'old-seed', name: '旧内置地图', version: 'V1',
        filePath: 'C:\\developer\\old.w3x', repositoryFilePath: 'C:\\developer\\old-copy.w3x',
        fileHash: 'old-seed-hash', fileSize: 1, fileModifiedAt: '2026-01-01T00:00:00.000Z',
        dataDirectory: 'old-seed', notes: '', timestamp: '2026-01-01T00:00:00.000Z',
      });
      await mkdir(path.join(runtimeRoot, 'maps', 'old-seed'), { recursive: true });
      await writeFile(
        path.join(runtimeRoot, 'maps', 'old-seed', 'marker.txt'),
        'old-bundled-map',
        'utf8',
      );

      await synchronizePackagedBaseline({
        database: runtimeDatabase,
        repository: runtimeRepository,
        runtimeRoot,
        seedRoot,
      });

      expect(runtimeRepository.listUserMaps().map((map) => map.id)).toEqual(['friend-map']);
      expect(runtimeRepository.listInternalMaps().map((map) => [map.id, map.dataRole]))
        .toEqual([['new-baseline', 'baseline']]);
      expect(runtimeRepository.getById('old-seed', 'withArchived')).toBeNull();
      expect(runtimeRepository.findByHash('old-seed-hash', 'withArchived')).toBeNull();
      expect(runtimeRepository.getById('new-baseline')?.filePath).toBe('内置数据基座');
      expect(runtimeRepository.getById('new-baseline')?.repositoryFilePath).toBeNull();
      expect(runtimeRepository.getById('new-baseline')?.dataDirectory).toBe(
        path.join(runtimeRoot, 'maps', 'new-baseline'),
      );
      expect((await readdir(path.join(runtimeRoot, 'backups')))
        .some((name) => name.startsWith('full-backup-'))).toBe(true);
      await expect(readFile(path.join(runtimeRoot, 'maps', 'old-seed', 'marker.txt')))
        .rejects.toThrow();
      expect(await readFile(
        path.join(runtimeRoot, 'maps', 'new-baseline', 'artifacts', 'marker.txt'),
        'utf8',
      )).toBe('baseline-artifacts');
      expect(runtimeDatabase.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      runtimeDatabase.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps an active friend map when it has the same hash as the packaged baseline', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'packaged-baseline-hash-'));
    const seedRoot = path.join(root, 'seed-app-data');
    const runtimeRoot = path.join(root, 'runtime');
    try {
      await mkdir(path.join(seedRoot, 'database'), { recursive: true });
      await mkdir(path.join(seedRoot, 'maps', 'seed-baseline', 'artifacts'), { recursive: true });
      await writeFile(path.join(seedRoot, 'bundled-maps.json'), JSON.stringify({
        schemaVersion: 1,
        baselineMapId: 'seed-baseline',
        baselineHash,
        bundledMapIds: ['old-seed', 'seed-baseline'],
      }), 'utf8');

      const seedDatabase = new DatabaseSync(
        path.join(seedRoot, 'database', 'green-circle.db'),
      );
      seedDatabase.exec('PRAGMA foreign_keys = ON;');
      runMigrations(seedDatabase);
      const seedRepository = new MapRepository(seedDatabase);
      seedRepository.createNewSeries({
        seriesId: 'seed-series', mapId: 'seed-baseline', name: '内置数据基座', version: 'V2',
        filePath: '内置数据基座', repositoryFilePath: 'C:\\seed\\baseline.w3x',
        fileHash: baselineHash, fileSize: 1, fileModifiedAt: '2026-02-01T00:00:00.000Z',
        dataDirectory: 'seed-map', notes: '', timestamp: '2026-02-01T00:00:00.000Z',
      });
      seedDatabase.close();

      await mkdir(path.join(runtimeRoot, 'database'), { recursive: true });
      const runtimeDatabase = new DatabaseSync(
        path.join(runtimeRoot, 'database', 'green-circle.db'),
      );
      runtimeDatabase.exec('PRAGMA foreign_keys = ON;');
      runMigrations(runtimeDatabase);
      const runtimeRepository = new MapRepository(runtimeDatabase);
      runtimeRepository.createNewSeries({
        seriesId: 'friend-series', mapId: 'friend-equivalent', name: '朋友添加的地图', version: 'V2',
        filePath: 'D:\\friend.w3x', repositoryFilePath: 'D:\\friend-copy.w3x',
        fileHash: baselineHash, fileSize: 1, fileModifiedAt: '2026-03-01T00:00:00.000Z',
        dataDirectory: 'friend-map', notes: '朋友数据', timestamp: '2026-03-01T00:00:00.000Z',
      });
      runtimeRepository.createNewSeries({
        seriesId: 'old-series', mapId: 'old-seed', name: '旧内置地图', version: 'V1',
        filePath: 'old', repositoryFilePath: 'C:\\seed\\old.w3x',
        fileHash: 'old-seed-hash', fileSize: 1, fileModifiedAt: '2026-01-01T00:00:00.000Z',
        dataDirectory: 'old-map', notes: '', timestamp: '2026-01-01T00:00:00.000Z',
      });

      await synchronizePackagedBaseline({
        database: runtimeDatabase,
        repository: runtimeRepository,
        runtimeRoot,
        seedRoot,
      });

      expect(runtimeRepository.listUserMaps().map((map) => map.id))
        .toEqual(['friend-equivalent']);
      expect(runtimeRepository.listInternalMaps()).toEqual([]);
      expect(runtimeRepository.findByHash(baselineHash)?.id).toBe('friend-equivalent');
      expect(runtimeRepository.getById('seed-baseline', 'withArchived')).toBeNull();
      expect(runtimeRepository.getById('old-seed', 'withArchived')).toBeNull();
      expect(runtimeDatabase.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      runtimeDatabase.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
