import type { ComparisonClient } from '../services/comparison-client.js';
import type { ComparableMapOption, MapComparisonReport } from '../types/comparison.js';
import { createComparisonStore } from '../store/comparison-store.js';

const readyMaps: ComparableMapOption[] = [
  { mapId: 'new', mapName: '新地图', version: '2.0', fileModifiedAt: '2026-07-13T08:07:48.000Z', isLatest: true, status: 'ready', parsedAt: null },
  { mapId: 'old', mapName: '旧地图', version: '1.0', fileModifiedAt: '2026-07-02T06:46:50.000Z', isLatest: false, status: 'ready', parsedAt: null },
];

const report: MapComparisonReport = {
  baselineLabel: '旧地图 1.0',
  currentLabel: '新地图 2.0',
  summary: { total: 2, added: 0, removed: 0, modified: 1, uncertain: 0, unchanged: 1 },
  towers: [
    { towerName: '水魔', category: '英雄塔', status: 'modified', changes: [] },
    { towerName: '剑圣', category: '成长塔', status: 'unchanged', changes: [] },
  ],
  monsterSummary: { baselineTotal: 2, currentTotal: 2, comparable: 2, added: 0, removed: 0, modified: 1, unchanged: 1 },
  monsters: [
    {
      key: 'monster-1',
      monsterName: '弓箭手',
      appearsInWaves: [20],
      dataScopes: ['波次怪物'],
      status: 'modified',
      changes: [{ field: '攻击方式一攻击力', oldValue: '2-2', newValue: '3000-3000' }],
    },
    {
      key: 'monster-2',
      monsterName: '强盗',
      appearsInWaves: [1],
      dataScopes: ['波次怪物'],
      status: 'unchanged',
      changes: [],
    },
  ],
  classifiedTowerSummary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0, coverageOnly: 0 },
  classifiedTowers: [],
  announcementAudit: {
    noticeFound: false,
    title: null,
    rawText: '',
    isLikelyAdjacentVersion: true,
    checks: [],
    unannouncedTowerNames: ['英雄一'],
    unannouncedMonsterNames: ['怪物一'],
    actualComparisonPreserved: true,
  },
};

function harness(overrides: Partial<ComparisonClient> = {}) {
  const client: ComparisonClient = {
    listMaps: vi.fn(async () => readyMaps),
    parseMap: vi.fn(async () => undefined),
    compare: vi.fn(async () => report),
    ...overrides,
  };
  return { client, store: createComparisonStore({ client }) };
}

describe('地图对比 Store', () => {
  it('keeps a completed result for unchanged selections and page return without recomparing',async()=>{
    const saved={...report,resultIdentity:'completed-old-new'},getCached=vi.fn(async()=>null as MapComparisonReport|null),{store,client}=harness({getCached,compare:vi.fn(async()=>saved)});
    await store.getState().initialize();await store.getState().compare();getCached.mockResolvedValue(saved);
    const first=store.getState().report;store.getState().selectBaseline('old');store.getState().selectCurrent('new');expect(store.getState().report).toBe(first);
    await store.getState().initialize();expect(store.getState().report).toBe(first);expect(client.compare).toHaveBeenCalledTimes(1);expect(store.getState().checkingSavedResult).toBe(false);
  });

  it('restores directed combinations separately and removes a saved result after backend invalidation',async()=>{
    const results=new Map<string,MapComparisonReport>(),key=(a:string,b:string)=>JSON.stringify([a,b]),getCached=vi.fn(async(input)=>results.get(key(input.baselineMapId,input.currentMapId))??null),compare=vi.fn(async(input)=>{const result={...report,resultIdentity:key(input.baselineMapId,input.currentMapId)};results.set(result.resultIdentity,result);return result;}),{store}=harness({getCached,compare});
    await store.getState().initialize();await store.getState().compare();const forward=store.getState().report;
    store.getState().selectBaseline('new');store.getState().selectCurrent('old');await store.getState().initialize();expect(store.getState().report).toBeNull();await store.getState().compare();expect(store.getState().report?.resultIdentity).toBe(key('new','old'));
    store.getState().selectBaseline('old');store.getState().selectCurrent('new');await store.getState().initialize();expect(store.getState().report).toBe(forward);expect(compare).toHaveBeenCalledTimes(2);
    results.delete(key('old','new'));await store.getState().initialize();expect(store.getState().report).toBeNull();expect(compare).toHaveBeenCalledTimes(2);
  });

  it('does not let an old lookup or failed comparison clear a newer selected successful result',async()=>{
    const lookups:Array<(r:MapComparisonReport|null)=>void>=[],getCached=vi.fn(()=>new Promise<MapComparisonReport|null>(resolve=>lookups.push(resolve))),{store}=harness({getCached});
    const initial=store.getState().initialize();await vi.waitFor(()=>expect(lookups).toHaveLength(1));lookups[0](null);await initial;
    await store.getState().compare();const first=store.getState().report;
    store.getState().selectBaseline('new');store.getState().selectCurrent('old');await vi.waitFor(()=>expect(lookups).toHaveLength(2));
    store.getState().selectBaseline('old');store.getState().selectCurrent('new');await vi.waitFor(()=>expect(lookups).toHaveLength(3));lookups[2](first);await vi.waitFor(()=>expect(store.getState().checkingSavedResult).toBe(false));lookups[1](null);await Promise.resolve();expect(store.getState().report).toBe(first);
  });
  it('discards a completed report if the selected maps changed during background work', async () => {
    let finish!: (value: MapComparisonReport) => void;
    const { store } = harness({ compare: () => new Promise(resolve => { finish = resolve; }) });
    await store.getState().initialize();
    const task = store.getState().compare();
    store.getState().selectBaseline('different-map');
    finish(report);
    await task;
    expect(store.getState()).toMatchObject({ baselineMapId: 'different-map', comparing: false, report: null });
  });

  it('ignores a result from before reset without clearing a newer busy state', async () => {
    const finishes: Array<(value: MapComparisonReport) => void> = [];
    const { store } = harness({ compare: () => new Promise(resolve => { finishes.push(resolve); }) });
    await store.getState().initialize();
    const oldTask = store.getState().compare();
    store.getState().reset();
    await store.getState().initialize();
    const newTask = store.getState().compare();
    finishes[0](report);
    await oldTask;
    expect(store.getState()).toMatchObject({ comparing: true, report: null });
    finishes[1](report);
    await newTask;
    expect(store.getState()).toMatchObject({ comparing: false, report });
  });

  it('coalesces overlapping list requests and preserves selections made while loading', async () => {
    let resolveMaps!: (maps: ComparableMapOption[]) => void;
    const listMaps = vi.fn(() => new Promise<ComparableMapOption[]>((resolve) => {
      resolveMaps = resolve;
    }));
    const { store } = harness({ listMaps });
    const first = store.getState().initialize();
    const second = store.getState().initialize();
    const refresh = store.getState().refreshStatuses();
    expect(listMaps).toHaveBeenCalledTimes(1);
    store.getState().selectBaseline('new');
    store.getState().selectCurrent('old');
    resolveMaps(readyMaps);
    await Promise.all([first, second, refresh]);
    expect(store.getState()).toMatchObject({ baselineMapId: 'new', currentMapId: 'old', loading: false });

    const retry = store.getState().refreshStatuses();
    expect(listMaps).toHaveBeenCalledTimes(2);
    resolveMaps(readyMaps);
    await retry;
  });

  it('allows a failed list request to be retried', async () => {
    const listMaps = vi.fn<ComparisonClient['listMaps']>()
      .mockRejectedValueOnce(new Error('list unavailable'))
      .mockResolvedValueOnce(readyMaps);
    const { store } = harness({ listMaps });
    await store.getState().initialize();
    expect(store.getState()).toMatchObject({ loading: false, error: 'list unavailable' });
    await store.getState().initialize();
    expect(store.getState()).toMatchObject({ maps: readyMaps, loading: false, error: null });
  });

  it('初始化后按修改时间自动选择最新版本和它的前一版本', async () => {
    const { store } = harness();
    await store.getState().initialize();

    expect(store.getState()).toMatchObject({
      maps: readyMaps,
      baselineMapId: 'old',
      currentMapId: 'new',
      loading: false,
      error: null,
    });
  });

  it('重新进入数据对比页面时保留仍然有效的旧地图和新地图选择', async () => {
    const middle: ComparableMapOption = {
      ...readyMaps[1],
      mapId: 'middle',
      mapName: '中间版本',
      version: '1.5',
      fileModifiedAt: '2026-07-08T06:46:50.000Z',
    };
    const listMaps = vi.fn(async () => [readyMaps[0], middle, readyMaps[1]]);
    const { store } = harness({ listMaps });

    await store.getState().initialize();
    store.getState().selectBaseline('old');
    store.getState().selectCurrent('middle');

    await store.getState().initialize();

    expect(store.getState()).toMatchObject({
      baselineMapId: 'old',
      currentMapId: 'middle',
    });
  });

  it('first friend map compares against the internal baseline without selecting it as current', async () => {
    const baseline: ComparableMapOption = {
      mapId: 'baseline',
      mapName: '内置数据基座',
      version: 'V8.7.6',
      fileModifiedAt: '2026-08-01T00:00:00.000Z',
      isLatest: false,
      isInternalBaseline: true,
      status: 'ready',
      parsedAt: null,
    };
    const friendMap: ComparableMapOption = {
      ...readyMaps[0],
      mapId: 'friend-map',
      version: 'V8.7.7',
    };
    const { store } = harness({
      listMaps: vi.fn(async () => [friendMap, baseline]),
    });

    await store.getState().initialize();

    expect(store.getState()).toMatchObject({
      currentMapId: 'friend-map',
      baselineMapId: 'baseline',
    });
  });

  it('最新一张地图已移除时默认选择下一张显示中的地图并保留历史基线', async () => {
    const archivedNewest: ComparableMapOption = {
      ...readyMaps[0],
      mapId: 'archived-newest',
      mapName: '已移除的新版本',
      isLatest: false,
      isArchived: true,
    };
    const activeCurrent: ComparableMapOption = {
      ...readyMaps[0],
      mapId: 'active-current',
      mapName: '当前显示版本',
      isLatest: true,
    };
    const { store } = harness({
      listMaps: vi.fn(async () => [archivedNewest, activeCurrent, readyMaps[1]]),
    });

    await store.getState().initialize();

    expect(store.getState()).toMatchObject({
      currentMapId: 'active-current',
      baselineMapId: 'old',
    });
    expect(store.getState().maps[0]).toMatchObject({
      mapId: 'archived-newest',
      isArchived: true,
    });
  });

  it('解析地图后刷新状态且不改变用户选择', async () => {
    const updated = readyMaps.map((map) => ({ ...map }));
    const listMaps = vi
      .fn<ComparisonClient['listMaps']>()
      .mockResolvedValueOnce([
        readyMaps[0],
        { ...readyMaps[1], status: 'not_parsed' },
      ])
      .mockResolvedValueOnce(updated);
    const { client, store } = harness({ listMaps });
    await store.getState().initialize();
    store.getState().selectBaseline('old');
    store.getState().selectCurrent('new');

    await store.getState().parseMap('new');

    expect(client.parseMap).toHaveBeenCalledWith('new');
    expect(store.getState()).toMatchObject({
      maps: updated,
      baselineMapId: 'old',
      currentMapId: 'new',
      parsingMapId: null,
    });
  });

  it('离开数据对比页面后后台解析状态仍可在重新进入时恢复', async () => {
    const notParsedMaps = readyMaps.map((map) =>
      map.mapId === 'new' ? { ...map, status: 'not_parsed' as const } : map,
    );
    const parsingMaps = readyMaps.map((map) =>
      map.mapId === 'new' ? { ...map, status: 'parsing' as const } : map,
    );
    const listMaps = vi
      .fn<ComparisonClient['listMaps']>()
      .mockResolvedValueOnce(notParsedMaps)
      .mockResolvedValueOnce(parsingMaps)
      .mockResolvedValueOnce(readyMaps);
    const { client, store } = harness({ listMaps });

    await store.getState().initialize();
    await store.getState().parseMap('new');
    expect(client.parseMap).toHaveBeenCalledWith('new');
    expect(store.getState().maps.find((map) => map.mapId === 'new')?.status).toBe('parsing');

    store.getState().reset();
    await store.getState().initialize();

    expect(store.getState().maps.find((map) => map.mapId === 'new')?.status).toBe('ready');
    expect(listMaps).toHaveBeenCalledTimes(3);
  });

  it('完成对比并按分类和只看变化筛选塔模块', async () => {
    const { client, store } = harness();
    await store.getState().initialize();
    store.getState().selectBaseline('old');
    store.getState().selectCurrent('new');

    await store.getState().compare();
    store.getState().setCategoryFilter('英雄塔');
    store.getState().setChangedOnly(true);

    expect(client.compare).toHaveBeenCalledWith({
      baselineMapId: 'old',
      currentMapId: 'new',
    });
    expect(store.getState().visibleTowers()).toEqual([report.towers[0]]);
  });

  it('默认隐藏无变化塔并在查看全部时仍将变化塔排在前面', async () => {
    const unchanged = report.towers[1];
    const modified = report.towers[0];
    const reorderedReport: MapComparisonReport = {
      ...report,
      towers: [unchanged, modified],
    };
    const { store } = harness({
      compare: vi.fn(async () => reorderedReport),
    });
    await store.getState().initialize();
    await store.getState().compare();

    expect(store.getState().changedOnly).toBe(true);
    expect(store.getState().visibleTowers()).toEqual([modified]);

    store.getState().setChangedOnly(false);
    expect(store.getState().visibleTowers()).toEqual([modified, unchanged]);
  });

  it('怪物视图只按生命、护甲和攻击力变化筛选', async () => {
    const { store } = harness();
    await store.getState().initialize();
    await store.getState().compare();

    store.getState().setViewMode('monsters');
    expect(store.getState().viewMode).toBe('monsters');
    expect(store.getState().visibleMonsters()).toEqual([report.monsters[0]]);

    store.getState().setChangedOnly(false);
    expect(store.getState().visibleMonsters()).toEqual(report.monsters);
  });

  it('分类塔视图按五类和变化状态筛选', async () => {
    const classifiedReport: MapComparisonReport = {
      ...report,
      classifiedTowerSummary: {
        total: 2,
        added: 0,
        removed: 0,
        modified: 1,
        uncertain: 0,
        unchanged: 1,
        coverageOnly: 0,
      },
      classifiedTowers: [
        {
          categoryId: 'original',
          categoryLabel: '原始塔',
          towerName: '群攻塔',
          subgroup: '主分类',
          status: 'modified',
          changes: [
            {
              subjectName: '塔本体 · 1级',
              field: '攻击',
              oldValue: '100',
              newValue: '130',
              kind: 'modified',
              direction: 'buff',
            },
          ],
        },
        {
          categoryId: 'support',
          categoryLabel: '辅助塔',
          towerName: '萨满塔',
          subgroup: '辅助塔',
          status: 'unchanged',
          changes: [],
        },
      ],
    };
    const { store } = harness({ compare: vi.fn(async () => classifiedReport) });
    await store.getState().initialize();
    await store.getState().compare();

    store.getState().setViewMode('classified');
    expect(store.getState().visibleClassifiedTowers()).toEqual([
      classifiedReport.classifiedTowers[0],
    ]);

    store.getState().setClassifiedCategoryFilter('support');
    expect(store.getState().visibleClassifiedTowers()).toEqual([]);
    store.getState().setChangedOnly(false);
    expect(store.getState().visibleClassifiedTowers()).toEqual([
      classifiedReport.classifiedTowers[1],
    ]);
  });

  it('对比失败保留两张地图选择并显示准确错误', async () => {
    const { store } = harness({
      compare: vi.fn(async () => {
        throw new Error('地图解析数据尚不完整');
      }),
    });
    await store.getState().initialize();
    store.getState().selectBaseline('old');
    store.getState().selectCurrent('new');

    await store.getState().compare();

    expect(store.getState()).toMatchObject({
      baselineMapId: 'old',
      currentMapId: 'new',
      error: '地图解析数据尚不完整',
      report: null,
    });
  });
});
