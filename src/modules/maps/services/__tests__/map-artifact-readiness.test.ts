import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import type { MapRecord } from '../../types/map.js';
import { MapArtifactService } from '../map-artifact-service.js';
import { currentSnapshotRules } from '@/modules/comparison/services/snapshot-identity.js';

describe('map artifact comparison readiness', () => {
  it('reparses a manifest cache when its comparison bundle is stale', async () => {
    const dataDirectory = await mkdtemp(path.join(os.tmpdir(), 'map-artifact-ready-'));
    try {
      const map: MapRecord = {
        id: 'map-1',
        seriesId: 'series-1',
        name: 'map',
        version: 'V1',
        filePath: 'C:\\maps\\map.w3x',
        repositoryFilePath: 'C:\\warehouse\\map.w3x',
        fileHash: 'a'.repeat(64),
        fileSize: 1,
        fileModifiedAt: '2026-01-01T00:00:00.000Z',
        dataDirectory,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        notes: '',
        deletedAt: null,
      };
      const manifest: MapArtifactManifest = {
        snapshotIdentity: { ...currentSnapshotRules(), parserVersion: '25', sourceSha256: map.fileHash },
        schemaVersion: 1,
        profileSchemaVersion: 4,
        parserVersion: '25',
        mapId: map.id,
        mapSha256: map.fileHash,
        sourceFile: 'map.w3x',
        parsedAt: '2026-01-01T01:00:00.000Z',
        status: 'ready',
        counts: { heroTowers: 0, growthTowers: 0, skills: 0 },
        completeness: { towerInventory: true, skillText: true, skillValues: true },
      };
      const artifactRoot = path.join(dataDirectory, 'artifacts');
      await mkdir(artifactRoot, { recursive: true });
      await writeFile(
        path.join(artifactRoot, 'manifest.json'),
        JSON.stringify(manifest),
        'utf8',
      );
      const validateReadyArtifact = vi
        .fn<() => Promise<void>>()
        .mockRejectedValueOnce(new Error('stale bundle'))
        .mockRejectedValueOnce(new Error('stale bundle'))
        .mockResolvedValue(undefined);
      const run = vi.fn(async () => manifest);
      const service = new MapArtifactService({
        repository: {
          listMaps: () => [map],
          getByIds: () => new Map([[map.id, map]]),
        },
        runner: { run },
        parserVersion: '25',
        profileSchemaVersion: 4,
        validateReadyArtifact,
        log: () => undefined,
      });

      await expect(service.listStatuses()).resolves.toEqual([
        expect.objectContaining({ status: 'not_parsed', cacheHit: false }),
      ]);
      await expect(service.ensureParsed(map.id)).resolves.toMatchObject({
        status: 'ready',
        cacheHit: false,
      });
      expect(run).toHaveBeenCalledTimes(1);
      expect(validateReadyArtifact).toHaveBeenCalledTimes(3);
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });
});
