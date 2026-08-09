import { BattleRecordServiceError } from '../../../modules/battle-records/types/battle-record-service-error.js';
import type { BattleRecordCreateInput } from '../../../modules/battle-records/types/battle-record.js';
import { ipcChannels } from '../channels.js';
import { registerBattleRecordIpc } from '../battle-records-ipc.js';

const validInput: BattleRecordCreateInput = {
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

function harness() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const removeHandler = vi.fn((channel: string) => handlers.delete(channel));
  const ipc = {
    handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => {
      if (handlers.has(channel)) throw new Error('duplicate handler');
      handlers.set(channel, handler);
    },
    removeHandler,
  };
  const service = {
    createBattleRecord: vi.fn(() => ({ record: { id: 'battle-1' } })),
    listActiveMapOptions: vi.fn(() => [{ id: 'map-1', name: '地图', version: '1.0' }]),
    listActiveGrowthTowerOptions: vi.fn(() => []),
    listActiveHeroTowerOptions: vi.fn(() => []),
  };
  const log = vi.fn();
  return { handlers, ipc, service, log, removeHandler };
}

describe('对局 IPC', () => {
  it('只注册创建和三类活动选项通道，重复注册不会叠加', () => {
    const value = harness();
    registerBattleRecordIpc(value);
    registerBattleRecordIpc(value);
    expect([...value.handlers.keys()].sort()).toEqual([
      ipcChannels.battleRecordsCreate,
      ipcChannels.battleRecordsListActiveMaps,
      ipcChannels.battleRecordsListGrowthTowersByMap,
      ipcChannels.battleRecordsListHeroTowersByMap,
    ].sort());
    expect(value.removeHandler).toHaveBeenCalledTimes(8);
  });

  it('创建通道运行时校验参数并调用 Service，只返回新记录 ID', async () => {
    const value = harness();
    registerBattleRecordIpc(value);
    const create = value.handlers.get(ipcChannels.battleRecordsCreate);
    await expect(create?.({}, validInput)).resolves.toEqual({
      ok: true,
      data: { id: 'battle-1' },
    });
    expect(value.service.createBattleRecord).toHaveBeenCalledWith(validInput);

    const invalid = await create?.({}, { ...validInput, growthTowers: 'fake' });
    expect(invalid).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(value.service.createBattleRecord).toHaveBeenCalledTimes(1);
  });

  it('地图 ID 参数非法时拒绝，不调用塔查询', async () => {
    const value = harness();
    registerBattleRecordIpc(value);
    const growth = value.handlers.get(
      ipcChannels.battleRecordsListGrowthTowersByMap,
    );
    expect(await growth?.({}, '   ')).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(value.service.listActiveGrowthTowerOptions).not.toHaveBeenCalled();
  });

  it('安全序列化业务错误，未知错误不向 renderer 发送 cause、SQL 或堆栈', async () => {
    const value = harness();
    value.service.createBattleRecord.mockImplementation(() => {
      throw new BattleRecordServiceError({
        code: 'MAP_ARCHIVED',
        userMessage: '已归档地图不能新增对局。',
        context: { mapId: 'map-1' },
        cause: new Error('SQL SELECT secret_path'),
      });
    });
    registerBattleRecordIpc(value);
    const create = value.handlers.get(ipcChannels.battleRecordsCreate);
    const known = await create?.({}, validInput);
    expect(known).toEqual({
      ok: false,
      error: {
        code: 'MAP_ARCHIVED',
        message: '已归档地图不能新增对局。',
        retryable: false,
        safeContext: { mapId: 'map-1' },
      },
    });
    expect(JSON.stringify(known)).not.toContain('SQL');

    value.service.createBattleRecord.mockImplementation(() => {
      throw new Error('SQLITE_CONSTRAINT secret_path');
    });
    const unknown = await create?.({}, validInput);
    expect(unknown).toEqual({
      ok: false,
      error: {
        code: 'DATABASE_OPERATION_FAILED',
        message: '操作失败，请稍后重试。',
        retryable: true,
        safeContext: {},
      },
    });
    expect(JSON.stringify(unknown)).not.toContain('SQLITE');
    expect(value.log).toHaveBeenCalled();
  });
});
