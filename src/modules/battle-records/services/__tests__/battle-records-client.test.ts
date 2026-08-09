import type {
  BattleRecordCreateInput,
  BattleRecordMapOption,
} from '../../types/battle-record.js';
import { BattleRecordClientError } from '../../types/battle-record-client.js';
import { battleRecordsClient } from '../battle-records-client.js';
import type { DesktopApi } from '../../../../shared/types/desktop-api.js';

const input: BattleRecordCreateInput = {
  mapId: 'map-1',
  playedAt: '2026-07-14T01:00:00.000Z',
  difficulty: 'unknown',
  result: 'unfinished',
  playerCount: null,
  durationSeconds: 0,
  notes: '',
  towerDataStatus: 'not_recorded',
  growthTowers: [],
  heroTowers: [],
};

function installBattleApi(
  battleRecords: DesktopApi['battleRecords'],
): void {
  window.desktopApi = { battleRecords } as DesktopApi;
}

describe('battleRecordsClient', () => {
  it('只通过 Desktop API 调用四个白名单方法并解包成功结果', async () => {
    const maps: BattleRecordMapOption[] = [
      { id: 'map-1', name: '绿色循环圈外传', version: '1.0' },
    ];
    const create = vi.fn(async () => ({ ok: true as const, data: { id: 'battle-1' } }));
    const listActiveMaps = vi.fn(async () => ({ ok: true as const, data: maps }));
    const listGrowthTowersByMap = vi.fn(async () => ({ ok: true as const, data: [] }));
    const listHeroTowersByMap = vi.fn(async () => ({ ok: true as const, data: [] }));
    installBattleApi({
      create,
      listActiveMaps,
      listGrowthTowersByMap,
      listHeroTowersByMap,
    });

    await expect(battleRecordsClient.create(input)).resolves.toEqual({ id: 'battle-1' });
    await expect(battleRecordsClient.listActiveMaps()).resolves.toEqual(maps);
    await battleRecordsClient.listGrowthTowersByMap('map-1');
    await battleRecordsClient.listHeroTowersByMap('map-1');
    expect(create).toHaveBeenCalledWith(input);
    expect(listGrowthTowersByMap).toHaveBeenCalledWith('map-1');
    expect(listHeroTowersByMap).toHaveBeenCalledWith('map-1');
  });

  it('把安全业务错误转换为客户端错误，不暴露 cause、SQL 或堆栈', async () => {
    installBattleApi({
      create: vi.fn(async () => ({
        ok: false as const,
        error: {
          code: 'MAP_ARCHIVED',
          message: '已归档地图不能新增对局。',
          retryable: false,
          safeContext: { mapId: 'map-1' },
        },
      })),
      listActiveMaps: vi.fn(),
      listGrowthTowersByMap: vi.fn(),
      listHeroTowersByMap: vi.fn(),
    });

    await expect(battleRecordsClient.create(input)).rejects.toMatchObject({
      code: 'MAP_ARCHIVED',
      message: '已归档地图不能新增对局。',
      retryable: false,
      safeContext: { mapId: 'map-1' },
    });
    await expect(battleRecordsClient.create(input)).rejects.not.toHaveProperty('cause');
  });
});
