import { create } from 'zustand';

import type { MonsterDataClient } from '../services/monster-data-client.js';
import { monsterDataClient } from '../services/monster-data-client.js';
import type {
  MonsterDataView,
  MonsterMapOption,
  MonsterViewTab,
  MonsterWaveScope,
} from '../types/monster-data.js';

interface MonsterDataState {
  maps: MonsterMapOption[];
  selectedMapId: string;
  data: MonsterDataView | null;
  activeTab: MonsterViewTab;
  search: string;
  waveFilter: string;
  waveScope: MonsterWaveScope;
  loading: boolean;
  error: string | null;
  initialize(): Promise<void>;
  selectMap(mapId: string): Promise<void>;
  setActiveTab(tab: MonsterViewTab): void;
  setSearch(value: string): void;
  setWaveFilter(value: string): void;
  setWaveScope(value: MonsterWaveScope): void;
  retry(): Promise<void>;
  reset(): void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '怪物数据读取失败，请重试';
}

const initialState = {
  maps: [] as MonsterMapOption[],
  selectedMapId: '',
  data: null as MonsterDataView | null,
  activeTab: 'waves' as MonsterViewTab,
  search: '',
  waveFilter: '',
  waveScope: 'all' as MonsterWaveScope,
  loading: false,
  error: null as string | null,
};

export function createMonsterDataStore(client: MonsterDataClient = monsterDataClient) {
  return create<MonsterDataState>((set, get) => ({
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
      set({ selectedMapId: mapId, data: null, loading: true, error: null, waveFilter: '', waveScope: 'all', search: '' });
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
    setActiveTab: (activeTab) => set({ activeTab, search: '', waveFilter: '', waveScope: 'all' }),
    setSearch: (search) => set({ search }),
    setWaveFilter: (waveFilter) => set({ waveFilter }),
    setWaveScope: (waveScope) => set({ waveScope }),
    retry: async () => {
      const mapId = get().selectedMapId;
      if (mapId) await get().selectMap(mapId);
      else await get().initialize();
    },
    reset: () => set({ ...initialState }),
  }));
}

export const useMonsterDataStore = createMonsterDataStore();
