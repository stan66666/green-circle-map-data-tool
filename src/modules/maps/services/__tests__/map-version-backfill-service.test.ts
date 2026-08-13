import type { MapRecord } from '../../types/map.js';
import {
  extractMapVersionFromW3i,
  MapVersionBackfillService,
} from '../map-version-backfill-service.js';

function mapRecord(overrides: Partial<MapRecord> = {}): MapRecord {
  return {
    id: 'map-1',
    seriesId: 'series-1',
    name: 'qcloud_20192821',
    version: 'qcloud_20192821',
    filePath: 'C:\\maps\\qcloud_20192821.w3x',
    repositoryFilePath: 'C:\\app_data\\maps\\map-1\\source\\qcloud_20192821.w3x',
    fileHash: 'a'.repeat(64),
    fileSize: 100,
    fileModifiedAt: '2026-07-18T06:16:30.000Z',
    dataDirectory: 'C:\\app_data\\maps\\map-1',
    createdAt: '2026-07-18T06:20:00.000Z',
    updatedAt: '2026-07-18T06:20:00.000Z',
    notes: '',
    deletedAt: null,
    ...overrides,
  };
}

describe('地图真实版本号补齐', () => {
  it('只从地图信息文件中的版本文本提取规范版本号', () => {
    const data = Buffer.from(
      '\u0019\u0000绿色循环圈|cff20c000外传|rV8.7.4\u0000作者\u0000|cffff0303[V8.7.4]|r',
      'utf8',
    );

    expect(extractMapVersionFromW3i(data)).toBe('V8.7.4');
    expect(extractMapVersionFromW3i(Buffer.from('没有版本号', 'utf8'))).toBeNull();
  });

  it('逐张读取已解析地图并回写真实版本号，未知内容不猜测', async () => {
    const maps = [
      mapRecord(),
      mapRecord({
        id: 'map-2',
        name: '未知地图',
        dataDirectory: 'C:\\app_data\\maps\\map-2',
      }),
    ];
    const updateVersion = vi.fn();
    const readFile = vi.fn(async (filePath: string) =>
      Buffer.from(filePath.includes('map-1') ? '地图V8.7.4' : '未写版本', 'utf8'),
    );
    const service = new MapVersionBackfillService({
      repository: {
        listMaps: () => maps,
        updateVersion,
      },
      readFile,
    });

    const result = await service.run();

    expect(updateVersion).toHaveBeenCalledWith('map-1', 'V8.7.4');
    expect(updateVersion).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ updated: 1, skipped: 0, unresolved: 1, failed: 0 });
  });

  it('规范版本已经写入时不再重复读取地图文件', async () => {
    const updateVersion = vi.fn();
    const readFile = vi.fn();
    const service = new MapVersionBackfillService({
      repository: {
        listMaps: () => [mapRecord({ version: 'V8.7.5' })],
        updateVersion,
      },
      readFile,
    });

    await expect(service.run()).resolves.toMatchObject({
      updated: 0,
      skipped: 1,
      unresolved: 0,
      failed: 0,
    });
    expect(readFile).not.toHaveBeenCalled();
    expect(updateVersion).not.toHaveBeenCalled();
  });
});
