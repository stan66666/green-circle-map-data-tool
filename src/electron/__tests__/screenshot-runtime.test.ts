import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { openDatabase } from '../../database/connection/database.js';
import { MapRepository } from '../../modules/maps/repository/map-repository.js';
import { prepareScreenshotRuntime } from '../screenshot-runtime.js';

async function writeCompleteArtifacts(root: string, mapId: string): Promise<void> {
  const artifactsRoot = path.join(root, 'maps', mapId, 'artifacts');
  const files = [
    ['manifest.json', JSON.stringify({ mapId })],
    [path.join('player_profiles', 'player_profiles.json'), '{}'],
    [path.join('tower_database', 'index.json'), '{}'],
    [path.join('monsters', 'monster_repository.json'), '{}'],
    [path.join('pets', 'pet_repository.json'), '{}'],
  ] as const;
  for (const [relativePath, content] of files) {
    const filePath = path.join(artifactsRoot, relativePath);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content, 'utf8');
  }
  await mkdir(path.join(root, 'maps', mapId, 'source'), { recursive: true });
  await writeFile(path.join(root, 'maps', mapId, 'source', `${mapId}.w3x`), 'source', 'utf8');
}

describe('截图临时运行数据', () => {
  it('只复制完整地图的解析产物，并且不修改正式运行数据', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'green-circle-screenshot-runtime-'));
    const sourceRoot = path.join(root, 'source');
    const targetRoot = path.join(root, 'target');
    const sourceDatabasePath = path.join(sourceRoot, 'database', 'green-circle.db');
    const database = openDatabase(sourceDatabasePath);
    const repository = new MapRepository(database);
    try {
      for (const [index, mapId] of ['map-old', 'map-current', 'map-incomplete'].entries()) {
        const timestamp = `2026-08-${String(20 + index).padStart(2, '0')}T00:00:00.000Z`;
        repository.createNewSeries({
          seriesId: `series-${index}`,
          mapId,
          name: mapId,
          version: `8.${index}`,
          filePath: `C:\\maps\\${mapId}.w3x`,
          repositoryFilePath: `C:\\maps\\${mapId}.w3x`,
          fileHash: `hash-${index}`,
          fileSize: 100 + index,
          fileModifiedAt: timestamp,
          dataDirectory: path.join(sourceRoot, 'maps', mapId),
          notes: '正式数据',
          timestamp,
        });
      }
      database.prepare("UPDATE maps SET deleted_at = '2026-08-30T00:00:00.000Z'").run();
    } finally {
      database.close();
    }
    await writeCompleteArtifacts(sourceRoot, 'map-old');
    await writeCompleteArtifacts(sourceRoot, 'map-current');
    await mkdir(path.join(sourceRoot, 'maps', 'map-incomplete', 'artifacts'), { recursive: true });
    await writeFile(
      path.join(sourceRoot, 'maps', 'map-incomplete', 'artifacts', 'manifest.json'),
      '{}',
      'utf8',
    );

    try {
      const report = prepareScreenshotRuntime(sourceRoot, targetRoot, 2);
      expect(report.mapIds).toEqual(['map-current', 'map-old']);

      const targetDatabase = openDatabase(path.join(targetRoot, 'database', 'green-circle.db'));
      try {
        const targetMaps = new MapRepository(targetDatabase).listMaps();
        expect(targetMaps.map((map) => map.id)).toEqual(['map-current', 'map-old']);
        expect(targetMaps.every((map) => map.dataDirectory.startsWith(targetRoot))).toBe(true);
        expect(targetMaps.every((map) => map.repositoryFilePath === null)).toBe(true);
      } finally {
        targetDatabase.close();
      }

      expect(await readFile(
        path.join(targetRoot, 'maps', 'map-current', 'artifacts', 'manifest.json'),
        'utf8',
      )).toContain('map-current');
      await expect(readFile(
        path.join(targetRoot, 'maps', 'map-current', 'source', 'map-current.w3x'),
        'utf8',
      )).rejects.toThrow();

      await writeFile(
        path.join(targetRoot, 'maps', 'map-current', 'artifacts', 'manifest.json'),
        '{"isolated":true}',
        'utf8',
      );
      expect(await readFile(
        path.join(sourceRoot, 'maps', 'map-current', 'artifacts', 'manifest.json'),
        'utf8',
      )).toContain('map-current');
      const sourceDatabase = openDatabase(sourceDatabasePath);
      try {
        expect(new MapRepository(sourceDatabase).listMaps('archivedOnly')).toHaveLength(3);
      } finally {
        sourceDatabase.close();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('拒绝把正式运行目录当作截图目标', () => {
    expect(() => prepareScreenshotRuntime('C:\\data', 'C:\\data')).toThrow(
      '截图数据目录不能与正式运行目录相同',
    );
  });
});
