import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import { ComparisonService } from '../comparison-service.js';

describe('comparison artifact readiness', () => {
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
