import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import { ComparisonService } from '../comparison-service.js';

describe('comparison artifact readiness', () => {
  it('lists published maps without loading full comparison data, but still validates before comparing', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-list-light-'));
    try {
      const maps: MapRecord[] = ['old', 'new'].map((id) => ({
        id,
        seriesId: 'series',
        name: id,
        version: id,
        filePath: `${id}.w3x`,
        repositoryFilePath: null,
        fileHash: (id === 'old' ? 'a' : 'b').repeat(64),
        fileSize: 1,
        fileModifiedAt: null,
        dataDirectory: path.join(root, id),
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        notes: '',
        deletedAt: null,
      }));
      for (const map of maps) {
        const artifactRoot = path.join(map.dataDirectory, 'artifacts');
        const files = {
          'manifest.json': JSON.stringify({
            mapId: map.id, mapSha256: map.fileHash, status: 'ready',
            parserVersion: '42', profileSchemaVersion: 4,
            parsedAt: '2026-01-01T01:00:00.000Z', counts: {},
            completeness: { towerInventory: true, factCoverage: true },
          }),
          'tower_database/index.json': JSON.stringify({
            schema_version: 2, map_sha256: map.fileHash,
            hero_towers: [], growth_towers: [],
          }),
          'player_profiles/player_profiles.json': 'invalid profile data',
          'monsters/monster_repository.json': '{}',
          'common_facts/manifest.json': '{}',
          'common_facts/common_fact_layer.json.gz': 'invalid compressed graph',
        };
        for (const [relativePath, content] of Object.entries(files)) {
          const filePath = path.join(artifactRoot, relativePath);
          await mkdir(path.dirname(filePath), { recursive: true });
          await writeFile(filePath, content);
        }
      }
      const service = new ComparisonService({
        repository: {
          listMaps: () => maps,
          getByIds: () => new Map(maps.map((map) => [map.id, map])),
        },
        expectedParserVersion: '42',
        expectedProfileSchemaVersion: 4,
      });
      const fullValidation = vi.spyOn(service, 'assertMapReadyForComparison');

      expect(await service.listComparableMaps()).toEqual([
        expect.objectContaining({ mapId: 'old', status: 'ready' }),
        expect.objectContaining({ mapId: 'new', status: 'ready' }),
      ]);
      expect(fullValidation).not.toHaveBeenCalled();
      await expect(service.compare({ baselineMapId: 'old', currentMapId: 'new' }))
        .rejects.toThrow('地图尚未完成解析');

      const incompleteManifestPath = path.join(
        maps[1].dataDirectory,
        'artifacts/manifest.json',
      );
      await writeFile(
        incompleteManifestPath,
        JSON.stringify({
          mapId: maps[1].id,
          mapSha256: maps[1].fileHash,
          status: 'needs_review',
          parserVersion: '42',
          profileSchemaVersion: 4,
          parsedAt: '2026-01-01T01:00:00.000Z',
          counts: { heroTowers: 35, growthTowers: 0, skills: 99 },
          completeness: { towerInventory: false, factCoverage: true },
        }),
      );
      await expect(service.listComparableMaps()).resolves.toEqual([
        expect.objectContaining({ mapId: 'old', status: 'ready' }),
        expect.objectContaining({ mapId: 'new', status: 'not_parsed' }),
      ]);

      await rm(path.join(maps[0].dataDirectory, 'artifacts/common_facts/common_fact_layer.json.gz'));
      expect(await service.listComparableMaps()).toEqual([
        expect.objectContaining({ mapId: 'old', status: 'not_parsed' }),
        expect.objectContaining({ mapId: 'new', status: 'not_parsed' }),
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('does not advertise a stale manifest as comparison-ready', async () => {
    const dataDirectory = await mkdtemp(path.join(os.tmpdir(), 'comparison-ready-'));
    try {
      const map: MapRecord = {
        id: 'map-old',
        seriesId: 'series-old',
        name: 'old-map',
        version: 'V1',
        filePath: 'C:\\maps\\old.w3x',
        repositoryFilePath: 'C:\\warehouse\\old.w3x',
        fileHash: 'a'.repeat(64),
        fileSize: 1,
        fileModifiedAt: '2026-01-01T00:00:00.000Z',
        dataDirectory,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        notes: '',
        deletedAt: null,
      };
      const artifactRoot = path.join(dataDirectory, 'artifacts');
      await mkdir(artifactRoot, { recursive: true });
      await writeFile(
        path.join(artifactRoot, 'manifest.json'),
        JSON.stringify({
          mapId: map.id,
          mapSha256: map.fileHash,
          status: 'ready',
          parsedAt: '2026-01-01T01:00:00.000Z',
          counts: {},
          completeness: {},
        }),
        'utf8',
      );
      const service = new ComparisonService({
        repository: {
          listMaps: () => [map],
          getByIds: () => new Map([[map.id, map]]),
        },
      });

      await expect(service.listComparableMaps()).resolves.toEqual([
        expect.objectContaining({ status: 'not_parsed', parsedAt: null }),
      ]);
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });
});
