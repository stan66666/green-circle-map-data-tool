import { create } from 'zustand';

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
  restoreMap: (mapId: string) => Promise<void>;
  reset: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const useMapsStore = create<MapsState>((set, get) => ({
  summary: null,
  maps: [],
  archivedMaps: [],
  loading: false,
  changingMapId: null,
  error: null,
  refresh: async () => {
    set({ loading: true, error: null });
    try {
      const [summary, maps, archivedMaps] = await Promise.all([
        dashboardClient.getSummary(),
        mapsClient.list(),
        mapsClient.listArchived(),
      ]);
      set({ summary, maps, archivedMaps, loading: false });
    } catch (error) {
      set({ error: errorMessage(error), loading: false });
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
  reset: () =>
    set({
      summary: null,
      maps: [],
      archivedMaps: [],
      loading: false,
      changingMapId: null,
      error: null,
    }),
}));
