import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import { MapRepository } from '../../repository/map-repository.js';
import type { MapRecord } from '../../types/map.js';
import {historicalDatabasePath} from '../../../../test/historical-inputs.js';
import {
  detectIdentityReplacementAnomalies,
  readArtifactIdentityInventory,
} from '../map-artifact-service.js';

async function readManifest(map: MapRecord): Promise<MapArtifactManifest | null> {
  try {
    return JSON.parse(await readFile(
      path.join(map.dataDirectory, 'artifacts', 'manifest.json'),
      'utf8',
    )) as MapArtifactManifest;
  } catch {
    return null;
  }
}

describe('已发布地图身份清单反向回归', () => {
  it('现有版本之间没有被误判为整体身份替换', async () => {
    const database = new DatabaseSync(
      historicalDatabasePath(),
      { readOnly: true, timeout: 5_000 },
    );
    try {
      const maps = new MapRepository(database).listMaps('withArchived');
      expect(maps.length).toBeGreaterThanOrEqual(15);
      const bySeries = new Map<string, MapRecord[]>();
      for (const map of maps) {
        const seriesMaps = bySeries.get(map.seriesId) ?? [];
        seriesMaps.push(map);
        bySeries.set(map.seriesId, seriesMaps);
      }
      const falseAlarms: Array<{ previous: string; current: string; fields: string[] }> = [];
      for (const seriesMaps of bySeries.values()) {
        const ordered = [...seriesMaps].sort((left, right) =>
          Date.parse(left.fileModifiedAt ?? left.createdAt)
          - Date.parse(right.fileModifiedAt ?? right.createdAt));
        for (let index = 1; index < ordered.length; index += 1) {
          const current = ordered[index]!;
          const previousCandidates = ordered.slice(0, index).reverse();
          let previous: MapRecord | undefined;
          for (const candidate of previousCandidates) {
            const candidateManifest = await readManifest(candidate);
            if (candidateManifest?.status === 'ready') {
              previous = candidate;
              break;
            }
          }
          if (!previous) continue;
          const [previousInventory, currentInventory] = await Promise.all([
            readArtifactIdentityInventory(previous.dataDirectory),
            readArtifactIdentityInventory(current.dataDirectory),
          ]);
          if (!previousInventory || !currentInventory) continue;
          const anomalies = detectIdentityReplacementAnomalies(
            previousInventory,
            currentInventory,
          );
          if (anomalies.length > 0) {
            falseAlarms.push({
              previous: previous.version,
              current: current.version,
              fields: anomalies.map((item) => item.label),
            });
          }
        }
      }

      expect(falseAlarms).toEqual([]);
    } finally {
      database.close();
    }
  });
});
