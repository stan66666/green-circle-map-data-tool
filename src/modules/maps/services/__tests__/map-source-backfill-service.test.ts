import type { MapFileInspection, MapRecord } from '../../types/map.js';
import { MapSourceBackfillService } from '../map-source-backfill-service.js';

function map(
  id: string,
  fileHash: string,
  repositoryFilePath: string | null = null,
): MapRecord {
  return {
    id,
    seriesId: `series-${id}`,
    name: id,
    version: id,
    filePath: `C:\\original\\${id}.w3x`,
    repositoryFilePath,
    fileHash,
    fileSize: 100,
    fileModifiedAt: '2026-07-13T08:07:48.000Z',
    dataDirectory: `C:\\warehouse\\${id}`,
    createdAt: '2026-07-15T00:00:00.000Z',
    updatedAt: '2026-07-15T00:00:00.000Z',
    notes: '',
    deletedAt: null,
  };
}

function inspection(filePath: string, fileHash: string): MapFileInspection {
  return {
    name: 'map',
    fileName: filePath.split('\\').at(-1) ?? 'map.w3x',
    filePath,
    fileHash,
    fileSize: 100,
    fileModifiedAt: '2026-07-13T08:07:48.000Z',
  };
}

describe('历史地图仓库副本回填服务', () => {
  it('使用明确指定且哈希一致的新位置回填，已存在的正确副本直接跳过', async () => {
    const rows = [
      map('moved-map', 'hash-moved'),
      map('stored-map', 'hash-stored', 'C:\\warehouse\\stored-map\\source\\stored-map.w3x'),
    ];
    const relocatedPath = 'C:\\relocated\\moved-map.w3x';
    const updates: Array<{ mapId: string; repositoryFilePath: string }> = [];
    const storeCalls: Array<{ mapId: string; sourcePath: string }> = [];
    const service = new MapSourceBackfillService({
      repository: {
        listMaps: () => rows,
        updateRepositoryFilePath: (mapId, repositoryFilePath) => {
          updates.push({ mapId, repositoryFilePath });
        },
      },
      inspectFile: async (filePath) => {
        if (filePath === relocatedPath) return inspection(filePath, 'hash-moved');
        if (filePath === 'C:\\warehouse\\moved-map\\source\\moved-map.w3x') {
          return inspection(filePath, 'hash-moved');
        }
        if (filePath === rows[1].repositoryFilePath) {
          return inspection(filePath, 'hash-stored');
        }
        throw new Error('文件不存在');
      },
      storeMapFile: async (mapId, source) => {
        storeCalls.push({ mapId, sourcePath: source.filePath });
        return `C:\\warehouse\\${mapId}\\source\\${source.fileName}`;
      },
    });

    const result = await service.run(new Map([['moved-map', relocatedPath]]));

    expect(storeCalls).toEqual([{ mapId: 'moved-map', sourcePath: relocatedPath }]);
    expect(updates).toEqual([
      {
        mapId: 'moved-map',
        repositoryFilePath: 'C:\\warehouse\\moved-map\\source\\moved-map.w3x',
      },
    ]);
    expect(result).toMatchObject({ updated: 1, skipped: 1, failed: 0 });
  });

  it('找不到哈希一致来源时不写数据库并明确报告失败', async () => {
    const row = map('mismatch', 'registered-hash');
    const updates: unknown[] = [];
    const service = new MapSourceBackfillService({
      repository: {
        listMaps: () => [row],
        updateRepositoryFilePath: (...args) => updates.push(args),
      },
      inspectFile: async (filePath) => inspection(filePath, 'different-hash'),
      storeMapFile: async () => {
        throw new Error('不应保存');
      },
    });

    const result = await service.run();

    expect(updates).toEqual([]);
    expect(result).toMatchObject({ updated: 0, skipped: 0, failed: 1 });
    expect(result.records[0]).toMatchObject({
      mapId: 'mismatch',
      status: 'failed',
      reason: '未找到与登记哈希一致的地图文件',
    });
  });
});
