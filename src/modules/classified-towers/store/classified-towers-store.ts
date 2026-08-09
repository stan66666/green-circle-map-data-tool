import { create } from 'zustand';

import type { ClassifiedTowersClient } from '../services/classified-towers-client.js';
import { classifiedTowersClient } from '../services/classified-towers-client.js';
import type {
  ClassifiedTowerCategoryId,
  ClassifiedTowerDataView,
  ClassifiedTowerMapOption,
} from '../types/classified-tower.js';

interface ClassifiedTowersState {
  maps: ClassifiedTowerMapOption[];
  selectedMapId: string;
  selectedCategoryId: ClassifiedTowerCategoryId;
  data: ClassifiedTowerDataView | null;
  loading: boolean;
  error: string | null;
  initialize(): Promise<void>;
  selectMap(mapId: string): Promise<void>;
  selectCategory(categoryId: ClassifiedTowerCategoryId): void;
  retry(): Promise<void>;
  reset(): void;
}

const initialState = {
  maps: [] as ClassifiedTowerMapOption[],
  selectedMapId: '',
  selectedCategoryId: 'original' as ClassifiedTowerCategoryId,
  data: null as ClassifiedTowerDataView | null,
  loading: false,
  error: null as string | null,
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '分类塔数据读取失败，请重试';
}

export function createClassifiedTowersStore(
  client: ClassifiedTowersClient = classifiedTowersClient,
) {
  return create<ClassifiedTowersState>((set, get) => ({
    ...initialState,
    initialize: async () => {
      set({ loading: true, error: null });
      try {
        const maps = await client.listMaps();
        const selected = maps.find((map) => map.status === 'ready');
        set({ maps, selectedMapId: selected?.mapId ?? '', loading: false });
        if (selected) await get().selectMap(selected.mapId);
      } catch (error) {
        set({ loading: false, error: errorMessage(error) });
      }
    },
    selectMap: async (mapId) => {
      set({ selectedMapId: mapId, data: null, loading: true, error: null });
      if (!mapId) {
        set({ loading: false });
        return;
      }
      try {
        set({ data: await client.getMapData(mapId), loading: false });
      } catch (error) {
        set({ loading: false, error: errorMessage(error) });
      }
    },
    selectCategory: (selectedCategoryId) => set({ selectedCategoryId }),
    retry: async () => {
      const mapId = get().selectedMapId;
      if (mapId) await get().selectMap(mapId);
      else await get().initialize();
    },
    reset: () => set({ ...initialState }),
  }));
}

export const useClassifiedTowersStore = createClassifiedTowersStore();

