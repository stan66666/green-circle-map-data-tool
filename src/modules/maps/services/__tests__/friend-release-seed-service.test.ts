import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { runMigrations } from '@/database/migrations/migrate.js';
import { MapRepository } from '../../repository/map-repository.js';
import { prepareFriendReleaseSeed } from '../friend-release-seed-service.js';

async function writeCompleteArtifacts(
  mapsRoot: string,
  mapId: string,
  hash: string,
  status: 'ready' | 'needs_review' = 'ready',
): Promise<void> {
  const artifacts = path.join(mapsRoot, mapId, 'artifacts');
  await mkdir(path.join(artifacts, 'player_profiles'), { recursive: true });
  await mkdir(path.join(artifacts, 'tower_database'), { recursive: true });
  await mkdir(path.join(artifacts, 'monsters'), { recursive: true });
  await mkdir(path.join(artifacts, 'pets'), { recursive: true });
  await mkdir(path.join(mapsRoot, mapId, 'source'), { recursive: true });
  await writeFile(path.join(artifacts, 'manifest.json'), JSON.stringify({
    mapId,
    mapSha256: hash,
    parserVersion: 'test-parser',
    profileSchemaVersion: 4,
    status,
  }), 'utf8');
  await writeFile(path.join(artifacts, 'player_profiles', 'player_profiles.json'), '{}', 'utf8');
  await writeFile(path.join(artifacts, 'tower_database', 'index.json'), '{}', 'utf8');
  await writeFile(path.join(artifacts, 'monsters', 'monster_repository.json'), '{}', 'utf8');
  await writeFile(path.join(artifacts, 'pets', 'pet_repository.json'), '{}', 'utf8');
  await mkdir(path.join(artifacts, 'audit'), { recursive: true });
  await writeFile(path.join(artifacts, 'audit', 'pipeline_report.json'), JSON.stringify({
    sourceMap: 'C:\\Users\\developer\\private-map.w3x',
    nested: { outputFile: 'C:\\Users\\developer\\AppData\\Local\\Temp\\report.json' },
    sourceFile: 'war3map.j',
  }), 'utf8');
  await writeFile(path.join(mapsRoot, mapId, 'source', `${mapId}.w3x`), mapId, 'utf8');
}

describe('friend release seed', () => {
  it('retains only the newest complete baseline and removes private runtime state', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'friend-release-seed-'));
    const seedRoot = path.join(root, 'seed-app-data');
    const mapsRoot = path.join(seedRoot, 'maps');
    const databasePath = path.join(seedRoot, 'database', 'green-circle.db');
    const externalOldMap = path.join(root, 'old-map.w3x');
    try {
      await mkdir(path.dirname(databasePath), { recursive: true });
      await mkdir(mapsRoot, { recursive: true });
      await writeFile(externalOldMap, 'old-map', 'utf8');
      const database = new DatabaseSync(databasePath);
      database.exec('PRAGMA foreign_keys = ON;');
      database.exec('PRAGMA secure_delete = OFF;');
      runMigrations(database);
      const repository = new MapRepository(database);
      repository.createNewSeries({
        seriesId: 'series', mapId: 'old-map', name: '开发者旧地图', version: 'V1',
        filePath: 'C:\\private\\old.w3x', repositoryFilePath: externalOldMap,
        fileHash: 'old-hash', fileSize: 1, fileModifiedAt: '2026-01-01T00:00:00.000Z',
        dataDirectory: path.join(mapsRoot, 'old-map'), notes: 'private',
        timestamp: '2026-01-01T01:00:00.000Z',
      });
      repository.createVersion({
        seriesId: 'series', mapId: 'new-map', name: '开发者新地图', version: 'V2',
        filePath: 'C:\\private\\new.w3x', repositoryFilePath: 'C:\\private\\new-copy.w3x',
        fileHash: 'new-hash', fileSize: 1, fileModifiedAt: '2026-02-01T00:00:00.000Z',
        dataDirectory: path.join(mapsRoot, 'new-map'), notes: 'private',
        timestamp: '2026-02-01T01:00:00.000Z',
      });
      database.prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)')
        .run('theme', 'anime', '2026-02-01T01:00:00.000Z');
      database.close();
      await writeCompleteArtifacts(mapsRoot, 'old-map', 'old-hash');
      await writeCompleteArtifacts(mapsRoot, 'new-map', 'new-hash', 'needs_review');

      const report = await prepareFriendReleaseSeed({
        seedRoot,
        parserVersion: 'test-parser',
        profileSchemaVersion: 4,
        builtAt: '2026-08-02T00:00:00.000Z',
      });

      expect(report).toMatchObject({
        baselineMapId: 'new-map',
        retainedMapCount: 1,
        removedMapCount: 1,
        verificationMapSourcePath: externalOldMap,
      });
      expect((await readdir(mapsRoot)).sort()).toEqual(['new-map']);
      await expect(readFile(path.join(mapsRoot, 'new-map', 'source', 'new-map.w3x')))
        .rejects.toThrow();
      const sanitizedReport = JSON.parse(await readFile(
        path.join(mapsRoot, 'new-map', 'artifacts', 'audit', 'pipeline_report.json'),
        'utf8',
      )) as { sourceMap: string; nested: { outputFile: string }; sourceFile: string };
      expect(sanitizedReport).toEqual({
        sourceMap: '[分享包已移除本机路径]/private-map.w3x',
        nested: { outputFile: '[分享包已移除本机路径]/report.json' },
        sourceFile: 'war3map.j',
      });
      const verify = new DatabaseSync(databasePath, { readOnly: true });
      expect(verify.prepare(`
        SELECT id, name, file_path, repository_file_path, data_directory, data_role, notes
        FROM maps
      `).all()).toEqual([{
        id: 'new-map',
        name: '内置数据基座',
        file_path: '内置数据基座',
        repository_file_path: null,
        data_directory: 'maps/new-map',
        data_role: 'baseline',
        notes: '',
      }]);
      expect(verify.prepare('SELECT COUNT(*) AS count FROM app_settings').get())
        .toEqual({ count: 0 });
      verify.close();
      const databaseBytes = await readFile(databasePath);
      expect(databaseBytes.includes(Buffer.from('C:\\private\\'))).toBe(false);
      expect(databaseBytes.includes(Buffer.from(externalOldMap))).toBe(false);
      const manifest = JSON.parse(
        await readFile(path.join(seedRoot, 'bundled-maps.json'), 'utf8'),
      ) as { baselineMapId: string; bundledMapIds: string[] };
      expect(manifest).toEqual(expect.objectContaining({
        baselineMapId: 'new-map',
        bundledMapIds: ['new-map', 'old-map'],
      }));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
