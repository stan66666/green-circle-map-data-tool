import type { MapFileInspection, MapRecord } from '../../types/map.js';
import { MapFileTimeBackfillService } from '../map-file-time-backfill-service.js';

function map(
  id: string,
  fileHash: string,
  fileModifiedAt: string | null = null,
): MapRecord {
  return {
    id,
    seriesId: `series-${id}`,
    name: id,
    version: id,
    filePath: `C:\\maps\\${id}.w3x`,
    repositoryFilePath: null,
    fileHash,
    fileSize: 100,
    fileModifiedAt,
    dataDirectory: `C:\\data\\${id}`,
    createdAt: '2026-07-15T00:00:00.000Z',
    updatedAt: '2026-07-15T00:00:00.000Z',
    notes: '',
    deletedAt: null,
  };
}

describe('历史地图修改时间补齐服务', () => {
  it('只补齐哈希一致的文件，哈希冲突和缺失文件不写入', async () => {
    const rows = [
      map('matching', 'hash-ok'),
      map('mismatch', 'hash-db'),
      map('missing', 'hash-missing'),
      map('already-set', 'hash-existing', '2026-07-01T00:00:00.000Z'),
    ];
    const updates: Array<{ mapId: string; fileModifiedAt: string }> = [];
    const inspections: Record<string, MapFileInspection> = {
      matching: {
        name: 'matching',
        fileName: 'matching.w3x',
        filePath: rows[0].filePath,
        fileHash: 'hash-ok',
        fileSize: 100,
        fileModifiedAt: '2026-07-13T08:07:48.000Z',
      },
      mismatch: {
        name: 'mismatch',
        fileName: 'mismatch.w3x',
        filePath: rows[1].filePath,
        fileHash: 'hash-file',
        fileSize: 100,
        fileModifiedAt: '2026-07-12T08:07:48.000Z',
      },
    };
    const service = new MapFileTimeBackfillService({
      repository: {
        listMaps: () => rows,
        updateFileModifiedAt: (mapId, fileModifiedAt) => {
          updates.push({ mapId, fileModifiedAt });
        },
      },
      inspectFile: async (filePath) => {
        const id = rows.find((row) => row.filePath === filePath)?.id;
        if (!id || id === 'missing') throw new Error('文件不存在');
        return inspections[id];
      },
    });

    const result = await service.run();

    expect(updates).toEqual([
      { mapId: 'matching', fileModifiedAt: '2026-07-13T08:07:48.000Z' },
    ]);
    expect(result).toEqual({
      updated: 1,
      skipped: 1,
      failed: 2,
      failures: [
        { mapName: 'mismatch', reason: '文件哈希与登记记录不一致' },
        { mapName: 'missing', reason: '地图文件无法读取' },
      ],
    });
  });
});
