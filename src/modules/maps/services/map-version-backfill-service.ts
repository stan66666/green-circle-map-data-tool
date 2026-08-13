import { readFile as readFileFromDisk } from 'node:fs/promises';
import path from 'node:path';

import type { MapDeletionScope, MapRecord } from '../types/map.js';

interface MapVersionBackfillRepository {
  listMaps(scope: MapDeletionScope): MapRecord[];
  updateVersion(mapId: string, version: string): void;
}

interface MapVersionBackfillDependencies {
  repository: MapVersionBackfillRepository;
  readFile?: (filePath: string) => Promise<Uint8Array>;
}

export interface MapVersionBackfillResult {
  updated: number;
  skipped: number;
  unresolved: number;
  failed: number;
  failures: Array<{ mapName: string; reason: string }>;
}

export function extractMapVersionFromW3i(data: Uint8Array): string | null {
  const text = Buffer.from(data).toString('utf8');
  const match = text.match(/V\d+(?:\.\d+){1,4}/i);
  if (!match) return null;
  return `V${match[0].slice(1)}`;
}

export function isCanonicalMapVersion(version: string): boolean {
  return /^V\d+(?:\.\d+){1,4}$/i.test(version.trim());
}

export class MapVersionBackfillService {
  private readonly readFile: (filePath: string) => Promise<Uint8Array>;

  constructor(private readonly dependencies: MapVersionBackfillDependencies) {
    this.readFile = dependencies.readFile ?? readFileFromDisk;
  }

  async run(): Promise<MapVersionBackfillResult> {
    const result: MapVersionBackfillResult = {
      updated: 0,
      skipped: 0,
      unresolved: 0,
      failed: 0,
      failures: [],
    };

    for (const map of this.dependencies.repository.listMaps('withArchived')) {
      if (isCanonicalMapVersion(map.version)) {
        result.skipped += 1;
        continue;
      }

      const sourcePath = path.join(
        map.dataDirectory,
        'artifacts',
        'raw',
        'war3map.w3i',
      );
      let data: Uint8Array;
      try {
        data = await this.readFile(sourcePath);
      } catch {
        result.failed += 1;
        result.failures.push({ mapName: map.name, reason: '地图信息文件无法读取' });
        continue;
      }

      const version = extractMapVersionFromW3i(data);
      if (!version) {
        result.unresolved += 1;
        continue;
      }
      if (map.version === version) {
        result.skipped += 1;
        continue;
      }

      this.dependencies.repository.updateVersion(map.id, version);
      result.updated += 1;
    }

    return result;
  }
}
