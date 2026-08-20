import { create } from 'zustand';

import type { PetDataClient } from '../services/pet-data-client.js';
import { petDataClient } from '../services/pet-data-client.js';
import type { PetDataView, PetMapOption, PetSourceFilter } from '../types/pet-data.js';

interface PetDataState {
  maps: PetMapOption[];
  selectedMapId: string;
  data: PetDataView | null;
  selectedPetKey: string;
  sourceFilter: PetSourceFilter;
  search: string;
  loading: boolean;
  error: string | null;
  initialize(): Promise<void>;
  selectMap(mapId: string): Promise<void>;
  selectPet(key: string): void;
  setSourceFilter(filter: PetSourceFilter): void;
  setSearch(value: string): void;
  retry(): Promise<void>;
  reset(): void;
}

const initialState = {
  maps: [] as PetMapOption[],
  selectedMapId: '',
  data: null as PetDataView | null,
  selectedPetKey: '',
  sourceFilter: 'all' as PetSourceFilter,
  search: '',
  loading: false,
  error: null as string | null,
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '宠物数据读取失败，请重试';
}

export function createPetDataStore(client: PetDataClient = petDataClient) {
  return create<PetDataState>((set, get) => ({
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
      set({ selectedMapId: mapId, data: null, selectedPetKey: '', search: '', sourceFilter: 'all', loading: true, error: null });
      if (!mapId) {
        set({ loading: false });
        return;
      }
      try {
        const data = await client.getMapData(mapId);
        set({ data, selectedPetKey: data.pets[0]?.key ?? '', loading: false });
      } catch (error) {
        set({ loading: false, error: errorMessage(error) });
      }
    },
    selectPet: (selectedPetKey) => set({ selectedPetKey }),
    setSourceFilter: (sourceFilter) => set({ sourceFilter }),
    setSearch: (search) => set({ search }),
    retry: async () => {
      const mapId = get().selectedMapId;
      if (mapId) await get().selectMap(mapId);
      else await get().initialize();
    },
    reset: () => set({ ...initialState }),
  }));
}

export const usePetDataStore = createPetDataStore();
