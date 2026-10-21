import { create } from 'zustand';
import { comparisonStore } from '@/modules/comparison/store/comparison-store.js';

import type { DashboardSummary, MapRecord } from '../types/map.js';
import { dashboardClient, mapsClient } from '../services/maps-client.js';

interface MapsState {
  summary: DashboardSummary | null;
  maps: MapRecord[];
  archivedMaps: MapRecord[];
  loading: boolean;
  changingMapId: string | null;
  error: string | null;
  refresh: () => Promise<void>;
  acceptMap: (map: MapRecord) => void;
  archiveMap: (mapId: string) => Promise<void>;
  deleteMap: (mapId: string) => Promise<void>;
  restoreMap: (mapId: string) => Promise<void>;
  reset: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
let refreshGeneration = 0;

export const useMapsStore = create<MapsState>((set, get) => ({
  summary: null,
  maps: [],
  archivedMaps: [],
  loading: false,
  changingMapId: null,
  error: null,
  refresh: async () => {
    const generation = ++refreshGeneration;
    set({ loading: true, error: null });
    try {
      const [summary, maps, archivedMaps] = await Promise.all([
        dashboardClient.getSummary(),
        mapsClient.list(),
        mapsClient.listArchived(),
      ]);
      if (generation === refreshGeneration) set({ summary, maps, archivedMaps, loading: false });
    } catch (error) {
      if (generation === refreshGeneration) set({ error: errorMessage(error), loading: false });
    }
  },
  acceptMap: (map) =>
    set((state) => ({
      maps: [map, ...state.maps.filter((item) => item.id !== map.id)].sort(
        (left, right) =>
          (right.fileModifiedAt ?? right.createdAt).localeCompare(
            left.fileModifiedAt ?? left.createdAt,
          ),
      ),
      archivedMaps: state.archivedMaps.filter((item) => item.id !== map.id),
    })),
  archiveMap: async (mapId) => {
    set({ changingMapId: mapId, error: null });
    try {
      await mapsClient.archive(mapId, true);
      await get().refresh();
    } catch (error) {
      set({ error: errorMessage(error) });
      throw error;
    } finally {
      set({ changingMapId: null });
    }
  },
  restoreMap: async (mapId) => {
    set({ changingMapId: mapId, error: null });
    try {
      await mapsClient.restore(mapId);
      await get().refresh();
    } catch (error) {
      set({ error: errorMessage(error) });
      throw error;
    } finally {
      set({ changingMapId: null });
    }
  },
  deleteMap: async (mapId) => {
    if (get().changingMapId) return;
    set({ changingMapId: mapId, error: null });
    try {
      const result = await mapsClient.delete(mapId, true);
      refreshGeneration++;
      comparisonStore.getState().forgetMap(mapId);
      // Clear the deleted row immediately even if a subsequent refresh fails.
      set(state => ({ maps: state.maps.filter(map => map.id !== mapId), archivedMaps: state.archivedMaps.filter(map => map.id !== mapId) }));
      await get().refresh();
      if (result.cleanupPending) set({ error: result.message });
    } catch (error) {
      set({ error: errorMessage(error) });
      throw error;
    } finally { set({ changingMapId: null }); }
  },
  reset: () => {
    refreshGeneration++;
    set({
      summary: null,
      maps: [],
      archivedMaps: [],
      loading: false,
      changingMapId: null,
      error: null,
    });
  },
}));
