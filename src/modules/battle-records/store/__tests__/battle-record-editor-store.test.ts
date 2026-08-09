import type { BattleRecordsClient } from '../../services/battle-records-client.js';
import { BattleRecordClientError } from '../../types/battle-record-client.js';
import type {
  BattleRecordGrowthTowerOption,
  BattleRecordHeroTowerOption,
  BattleRecordMapOption,
} from '../../types/battle-record.js';
import { createBattleRecordEditorStore } from '../battle-record-editor-store.js';

const maps: BattleRecordMapOption[] = [
  { id: 'map-1', name: '地图一', version: '1.0' },
  { id: 'map-2', name: '地图二', version: '2.0' },
];
const growth: BattleRecordGrowthTowerOption = {
  id: 'growth-1', mapId: 'map-1', name: '成长塔一', internalId: 'same-id',
  identityKey: 'internal:same-id', type: '成长塔',
};
const hero: BattleRecordHeroTowerOption = {
  id: 'hero-1', mapId: 'map-1', name: '英雄塔一', internalId: 'same-id',
  identityKey: 'internal:same-id', type: '英雄塔',
};

function harness(overrides: Partial<BattleRecordsClient> = {}) {
  const client: BattleRecordsClient = {
    create: vi.fn(async () => ({ id: 'battle-1' })),
    listActiveMaps: vi.fn(async () => maps),
    listGrowthTowersByMap: vi.fn(async (mapId) => mapId === 'map-1' ? [growth] : []),
    listHeroTowersByMap: vi.fn(async (mapId) => mapId === 'map-1' ? [hero] : []),
    ...overrides,
  };
  const store = createBattleRecordEditorStore({
    client,
    now: () => new Date('2026-07-14T08:30:00+08:00'),
  });
  return { client, store };
}

describe('BattleRecordEditorStore 初始化与地图切换', () => {
  it('initialize 只加载活动地图，不擅自选择', async () => {
    const { client, store } = harness();
    await store.getState().initialize();
    expect(store.getState()).toMatchObject({ maps, mapId: '', mapsLoading: false, mapsError: null });
    expect(client.listActiveMaps).toHaveBeenCalledOnce();
  });

  it('选择地图后并行加载独立的成长塔和英雄塔选项', async () => {
    const { client, store } = harness();
    await store.getState().selectMap('map-1');
    expect(store.getState().growthOptions).toEqual([growth]);
    expect(store.getState().heroOptions).toEqual([hero]);
    expect(client.listGrowthTowersByMap).toHaveBeenCalledWith('map-1');
    expect(client.listHeroTowersByMap).toHaveBeenCalledWith('map-1');
  });

  it('有已选塔时切换地图等待确认，取消保留，确认后清空两类塔', async () => {
    const { store } = harness();
    await store.getState().selectMap('map-1');
    store.getState().addGrowthTower('growth-1');
    store.getState().addHeroTower('hero-1');
    await store.getState().selectMap('map-2');
    expect(store.getState()).toMatchObject({ mapId: 'map-1', pendingMapId: 'map-2' });
    store.getState().cancelMapChange();
    expect(store.getState()).toMatchObject({ mapId: 'map-1', pendingMapId: null });
    expect(store.getState().growthTowers).toHaveLength(1);

    await store.getState().selectMap('map-2');
    await store.getState().confirmMapChange();
    expect(store.getState()).toMatchObject({ mapId: 'map-2', pendingMapId: null });
    expect(store.getState().growthTowers).toEqual([]);
    expect(store.getState().heroTowers).toEqual([]);
  });
});

describe('BattleRecordEditorStore 塔状态与明细', () => {
  it('两类塔同文本内部 ID 可以分别添加，但同类重复被拦截', async () => {
    const { store } = harness();
    await store.getState().selectMap('map-1');
    store.getState().addGrowthTower('growth-1');
    store.getState().addHeroTower('hero-1');
    store.getState().addGrowthTower('growth-1');
    store.getState().addHeroTower('hero-1');
    expect(store.getState().growthTowers).toHaveLength(1);
    expect(store.getState().heroTowers).toHaveLength(1);
    expect(store.getState().towerDataStatus).toBe('recorded');
    expect(store.getState().formErrors.towers).toContain('重复');
  });

  it('切到 not_recorded 时有明细先确认，确认后清空两类数组', async () => {
    const { store } = harness();
    await store.getState().selectMap('map-1');
    store.getState().addGrowthTower('growth-1');
    store.getState().setTowerDataStatus('not_recorded');
    expect(store.getState().pendingTowerClear).toBe(true);
    expect(store.getState().towerDataStatus).toBe('recorded');
    store.getState().confirmTowerDataClear();
    expect(store.getState().towerDataStatus).toBe('not_recorded');
    expect(store.getState().growthTowers).toEqual([]);
    expect(store.getState().heroTowers).toEqual([]);
  });
});

describe('BattleRecordEditorStore 提交', () => {
  it('规范化日期、空值和明确 0，recorded 零明细可以提交', async () => {
    const { client, store } = harness();
    await store.getState().selectMap('map-1');
    store.getState().setDifficulty(' unknown ');
    store.getState().setResult('unfinished');
    store.getState().setPlayerCount('');
    store.getState().setDuration({ hours: '0', minutes: '', seconds: '' });
    store.getState().setTowerDataStatus('recorded');
    await store.getState().submit();
    expect(client.create).toHaveBeenCalledWith(expect.objectContaining({
      mapId: 'map-1', difficulty: 'unknown', result: 'unfinished',
      playerCount: null, durationSeconds: 0, towerDataStatus: 'recorded',
      growthTowers: [], heroTowers: [],
      playedAt: '2026-07-14T00:30:00.000Z',
    }));
    expect(store.getState().createdRecordId).toBe('battle-1');
  });

  it('塔明细空字符串转 NULL，明确 0 保持 0', async () => {
    const { client, store } = harness();
    await store.getState().selectMap('map-1');
    store.getState().setDifficulty('unknown');
    store.getState().setResult('success');
    store.getState().addGrowthTower('growth-1');
    store.getState().updateGrowthTowerDetail('growth-1', {
      finalLevel: '', totalDamage: '0', kills: '0', investment: '',
    });
    await store.getState().submit();
    expect(client.create).toHaveBeenCalledWith(expect.objectContaining({
      growthTowers: [expect.objectContaining({
        finalLevel: null, totalDamage: 0, kills: 0, investment: null,
      })],
    }));
  });

  it('客户端字段错误阻止提交并靠近字段保存', async () => {
    const { client, store } = harness();
    store.getState().setDifficulty('   ');
    store.getState().setPlayerCount('0');
    store.getState().setDuration({ hours: '', minutes: '60', seconds: '' });
    await store.getState().submit();
    expect(client.create).not.toHaveBeenCalled();
    expect(store.getState().formErrors).toMatchObject({
      mapId: expect.any(String), difficulty: expect.any(String),
      playerCount: expect.any(String), duration: expect.any(String),
    });
  });

  it('提交中禁止重复；失败保留输入并显示安全业务错误', async () => {
    let reject!: (reason: unknown) => void;
    const pending = new Promise<{ id: string }>((_resolve, rejectPromise) => {
      reject = rejectPromise;
    });
    const { client, store } = harness({ create: vi.fn(() => pending) });
    await store.getState().selectMap('map-1');
    store.getState().setDifficulty('unknown');
    store.getState().setResult('failure');
    store.getState().setNotes('必须保留');
    const first = store.getState().submit();
    const second = store.getState().submit();
    expect(client.create).toHaveBeenCalledOnce();
    reject(new BattleRecordClientError({
      code: 'MAP_ARCHIVED', message: '地图已归档。', retryable: false,
      safeContext: { mapId: 'map-1' },
    }));
    await Promise.all([first, second]);
    expect(store.getState()).toMatchObject({
      notes: '必须保留', serviceError: '地图已归档。', submitting: false,
    });
  });

  it('reset 恢复完整初始状态和新的本地日期时间', async () => {
    const { store } = harness();
    await store.getState().initialize();
    await store.getState().selectMap('map-1');
    store.getState().setNotes('内容');
    store.getState().reset();
    expect(store.getState()).toMatchObject({
      maps: [], mapId: '', notes: '', growthTowers: [], heroTowers: [],
      createdRecordId: null, serviceError: null,
    });
  });
});
