import { createComparisonStore } from '../store/comparison-store.js';
import type { ComparableMapOption, MapComparisonReport } from '../types/comparison.js';
const options = ['new', 'old', 'other'].map((mapId, index) => ({ mapId, mapName: mapId, version: mapId, fileModifiedAt: null, isLatest: index === 0, status: 'ready', parsedAt: null })) as ComparableMapOption[];
const report: MapComparisonReport = {
  resultIdentity: 'fixture', baselineLabel: 'old', currentLabel: 'new', towers: [], classifiedTowers: [], monsters: [],
  summary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0 },
  monsterSummary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 },
  classifiedTowerSummary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0, coverageOnly: 0 },
  announcementAudit: { noticeFound: false, title: null, rawText: '', isLikelyAdjacentVersion: true, checks: [], unannouncedTowerNames: [], unannouncedMonsterNames: [], actualComparisonPreserved: true },
};
it('removes the target selection and ignores an already returned comparison after deletion', async () => {
  let finish!: (report: MapComparisonReport) => void;
  const store = createComparisonStore({ client: { listMaps: async () => options, parseMap: async () => {}, compare: () => new Promise(resolve => { finish = resolve; }) } });
  await store.getState().initialize();
  const task = store.getState().compare(); store.getState().forgetMap('old'); finish(report); await task;
  expect(store.getState().maps.map(map => map.mapId)).toEqual(['new', 'other']);
  expect(store.getState()).toMatchObject({ baselineMapId: '', report: null, comparing: false });
  store.getState().selectBaseline('old'); expect(store.getState().baselineMapId).toBe('');
});
it('preserves an unrelated result and filters late map-list replies so deleted data cannot return', async () => {
  let finishList!: (maps: ComparableMapOption[]) => void;
  const client = { listMaps: vi.fn(async () => options), parseMap: async () => {}, compare: async () => report };
  const store = createComparisonStore({ client }); await store.getState().initialize(); await store.getState().compare();
  const saved = store.getState().report;
  client.listMaps.mockImplementationOnce(() => new Promise(resolve => { finishList = resolve; }));
  const loading = store.getState().refreshStatuses(); store.getState().forgetMap('other'); finishList(options); await loading;
  expect(store.getState().report).toBe(saved); expect(store.getState().maps.some(map => map.mapId === 'other')).toBe(false);
  store.getState().forgetMap('old'); expect(store.getState().report).toBeNull();
  await store.getState().initialize(); expect(store.getState().maps.map(map => map.mapId)).toEqual(['new']);
});
it.each(['parse', 'list'] as const)('invalidates late %s completion without reviving a deleted map or clearing a newer parse', async phase => {
  let finishParse!: () => void, finishList!: (maps: ComparableMapOption[]) => void, finishOther!: () => void;
  const listMaps = vi.fn(async () => options);
  const parseMap = vi.fn((mapId: string) => new Promise<void>(resolve => { if (mapId === 'old') finishParse = resolve; else finishOther = resolve; }));
  const store = createComparisonStore({ client: { listMaps, parseMap, compare: async () => report } });
  await store.getState().initialize();
  if (phase === 'list') listMaps.mockImplementationOnce(() => new Promise(resolve => { finishList = resolve; }));
  const stale = store.getState().parseMap('old');
  if (phase === 'list') { finishParse(); await vi.waitFor(() => expect(finishList).toBeTypeOf('function')); }
  store.getState().forgetMap('old');
  const newer = store.getState().parseMap('other');
  if (phase === 'parse') finishParse(); else finishList(options);
  await stale;
  expect(store.getState().parsingMapId).toBe('other');
  expect(store.getState().maps.some(map => map.mapId === 'old')).toBe(false);
  finishOther(); await newer;
  expect(store.getState().parsingMapId).toBeNull();
  expect(store.getState().maps.some(map => map.mapId === 'old')).toBe(false);
});
