import type {
  MapDeletionScope,
  MapFileInspection,
  MapRecord,
} from '../types/map.js';

interface BackfillRepository {
  listMaps(scope: MapDeletionScope): MapRecord[];
  updateFileModifiedAt(mapId: string, fileModifiedAt: string): void;
}

interface BackfillDependencies {
  repository: BackfillRepository;
  inspectFile: (filePath: string) => Promise<MapFileInspection>;
}

export interface MapFileTimeBackfillResult {
  updated: number;
  skipped: number;
  failed: number;
  failures: Array<{ mapName: string; reason: string }>;
}

export class MapFileTimeBackfillService {
  constructor(private readonly dependencies: BackfillDependencies) {}

  async run(): Promise<MapFileTimeBackfillResult> {
    const result: MapFileTimeBackfillResult = {
      updated: 0,
      skipped: 0,
      failed: 0,
      failures: [],
    };

    for (const map of this.dependencies.repository.listMaps('withArchived')) {
      if (map.fileModifiedAt) {
        result.skipped += 1;
        continue;
      }

      let inspection: MapFileInspection;
      try {
        inspection = await this.dependencies.inspectFile(
          map.repositoryFilePath ?? map.filePath,
        );
      } catch {
        result.failed += 1;
        result.failures.push({ mapName: map.name, reason: '地图文件无法读取' });
        continue;
      }

      if (inspection.fileHash !== map.fileHash) {
        result.failed += 1;
        result.failures.push({
          mapName: map.name,
          reason: '文件哈希与登记记录不一致',
        });
        continue;
      }

      this.dependencies.repository.updateFileModifiedAt(
        map.id,
        inspection.fileModifiedAt,
      );
      result.updated += 1;
    }

    return result;
  }
}
