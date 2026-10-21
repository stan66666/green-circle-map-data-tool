import { useMapsStore } from './maps-store.js';
import { comparisonStore } from '@/modules/comparison/store/comparison-store.js';
import type { DesktopApi } from '@/shared/types/desktop-api.js';
import type { MapRecord } from '../types/map.js';
const map = { id: 'deleted-map' } as MapRecord;
beforeEach(() => { useMapsStore.getState().reset(); comparisonStore.getState().reset(); });
it('cannot revive an already deleted map through an older in-flight maps refresh', async () => {
  let resolveOld!: (maps: MapRecord[]) => void;
  const list = vi.fn(async () => [] as MapRecord[]).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
  window.desktopApi = { maps: { list, listArchived: async () => [], delete: async () => ({ mapId: map.id, cleanupPending: false, message: 'deleted' }) }, dashboard: { getSummary: async () => ({ mapCount: 0, growthTowerCount: 0, heroTowerCount: 0, recentMaps: [] }) } } as unknown as DesktopApi;
  useMapsStore.setState({ maps: [map] });
  const old = useMapsStore.getState().refresh();
  await useMapsStore.getState().deleteMap(map.id);
  resolveOld([map]); await old;
  expect(useMapsStore.getState().maps).toEqual([]); expect(useMapsStore.getState().changingMapId).toBeNull();
});
it('surfaces interrupted cleanup while keeping the map deleted from both current and legacy-hidden views', async () => {
  window.desktopApi = { maps: { list: async () => [], listArchived: async () => [], delete: async () => ({ mapId: map.id, cleanupPending: true, message: 'cleanup pending restart' }) }, dashboard: { getSummary: async () => ({ mapCount: 0, growthTowerCount: 0, heroTowerCount: 0, recentMaps: [] }) } } as unknown as DesktopApi;
  useMapsStore.setState({ maps: [map], archivedMaps: [map] });
  await useMapsStore.getState().deleteMap(map.id);
  expect(useMapsStore.getState()).toMatchObject({ maps: [], archivedMaps: [], error: 'cleanup pending restart', changingMapId: null });
});
