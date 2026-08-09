import type {
  MapDeletionScope,
  MapFileInspection,
  MapRecord,
} from '../types/map.js';

interface MapSourceBackfillRepository {
  listMaps(scope: MapDeletionScope): MapRecord[];
  updateRepositoryFilePath(mapId: string, repositoryFilePath: string): void;
}

interface MapSourceBackfillDependencies {
  repository: MapSourceBackfillRepository;
  inspectFile: (filePath: string) => Promise<MapFileInspection>;
  storeMapFile: (mapId: string, file: MapFileInspection) => Promise<string>;
}

export interface MapSourceBackfillRecord {
  mapId: string;
  mapName: string;
  status: 'updated' | 'skipped' | 'failed';
  sourcePath: string | null;
  repositoryFilePath: string | null;
  fileHash: string;
  reason: string;
}

export interface MapSourceBackfillResult {
  updated: number;
  skipped: number;
  failed: number;
  records: MapSourceBackfillRecord[];
}

export class MapSourceBackfillService {
  constructor(private readonly dependencies: MapSourceBackfillDependencies) {}

  async run(
    sourceOverrides: ReadonlyMap<string, string> = new Map(),
  ): Promise<MapSourceBackfillResult> {
    const result: MapSourceBackfillResult = {
      updated: 0,
      skipped: 0,
      failed: 0,
      records: [],
    };

    for (const map of this.dependencies.repository.listMaps('withArchived')) {
      if (map.repositoryFilePath) {
        const stored = await this.inspectMatchingFile(
          map.repositoryFilePath,
          map,
        );
        if (stored) {
          result.skipped += 1;
          result.records.push({
            mapId: map.id,
            mapName: map.name,
            status: 'skipped',
            sourcePath: null,
            repositoryFilePath: map.repositoryFilePath,
            fileHash: map.fileHash,
            reason: '仓库副本已存在且哈希一致',
          });
          continue;
        }

        result.failed += 1;
        result.records.push({
          mapId: map.id,
          mapName: map.name,
          status: 'failed',
          sourcePath: null,
          repositoryFilePath: map.repositoryFilePath,
          fileHash: map.fileHash,
          reason: '已登记的仓库副本缺失或哈希不一致',
        });
        continue;
      }

      const candidates = [sourceOverrides.get(map.id), map.filePath].filter(
        (value, index, values): value is string =>
          Boolean(value) && values.indexOf(value) === index,
      );
      let source: MapFileInspection | null = null;
      for (const candidate of candidates) {
        source = await this.inspectMatchingFile(candidate, map);
        if (source) break;
      }

      if (!source) {
        result.failed += 1;
        result.records.push({
          mapId: map.id,
          mapName: map.name,
          status: 'failed',
          sourcePath: null,
          repositoryFilePath: null,
          fileHash: map.fileHash,
          reason: '未找到与登记哈希一致的地图文件',
        });
        continue;
      }

      try {
        const repositoryFilePath = await this.dependencies.storeMapFile(
          map.id,
          source,
        );
        const stored = await this.inspectMatchingFile(repositoryFilePath, map);
        if (!stored) {
          throw new Error('仓库副本写入后的哈希校验失败');
        }
        this.dependencies.repository.updateRepositoryFilePath(
          map.id,
          repositoryFilePath,
        );
        result.updated += 1;
        result.records.push({
          mapId: map.id,
          mapName: map.name,
          status: 'updated',
          sourcePath: source.filePath,
          repositoryFilePath,
          fileHash: map.fileHash,
          reason: '仓库副本已保存并通过哈希校验',
        });
      } catch (error) {
        result.failed += 1;
        result.records.push({
          mapId: map.id,
          mapName: map.name,
          status: 'failed',
          sourcePath: source.filePath,
          repositoryFilePath: null,
          fileHash: map.fileHash,
          reason: error instanceof Error ? error.message : '仓库副本保存失败',
        });
      }
    }

    return result;
  }

  private async inspectMatchingFile(
    filePath: string,
    map: MapRecord,
  ): Promise<MapFileInspection | null> {
    try {
      const inspection = await this.dependencies.inspectFile(filePath);
      return inspection.fileHash === map.fileHash &&
        inspection.fileSize === map.fileSize
        ? inspection
        : null;
    } catch {
      return null;
    }
  }
}
