import { createStore } from 'zustand/vanilla';

import type { ComparisonClient } from '../services/comparison-client.js';
import { comparisonClient } from '../services/comparison-client.js';
import type {
  ClassifiedTowerComparison,
  ClassifiedTowerComparisonCategoryId,
  ComparableMapOption,
  MapComparisonReport,
  PlayerTowerCategory,
  PlayerMonsterComparison,
  PlayerTowerComparison,
} from '../types/comparison.js';

type CategoryFilter = '全部' | PlayerTowerCategory;
type ClassifiedCategoryFilter = '全部' | ClassifiedTowerComparisonCategoryId;
type ComparisonViewMode = 'towers' | 'classified' | 'monsters';

export interface ComparisonState {
  maps: ComparableMapOption[];
  loading: boolean;
  error: string | null;
  baselineMapId: string;
  currentMapId: string;
  parsingMapId: string | null;
  comparing: boolean;
  report: MapComparisonReport | null;
  viewMode: ComparisonViewMode;
  categoryFilter: CategoryFilter;
  classifiedCategoryFilter: ClassifiedCategoryFilter;
  changedOnly: boolean;
  initialize(): Promise<void>;
  refreshStatuses(): Promise<void>;
  selectBaseline(mapId: string): void;
  selectCurrent(mapId: string): void;
  parseMap(mapId: string): Promise<void>;
  compare(): Promise<void>;
  setCategoryFilter(filter: CategoryFilter): void;
  setClassifiedCategoryFilter(filter: ClassifiedCategoryFilter): void;
  setViewMode(mode: ComparisonViewMode): void;
  setChangedOnly(value: boolean): void;
  visibleTowers(): PlayerTowerComparison[];
  visibleClassifiedTowers(): ClassifiedTowerComparison[];
  visibleMonsters(): PlayerMonsterComparison[];
  reset(): void;
}

interface Dependencies {
  client: ComparisonClient;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请重试';
}

const initialState = {
  maps: [] as ComparableMapOption[],
  loading: false,
  error: null as string | null,
  baselineMapId: '',
  currentMapId: '',
  parsingMapId: null as string | null,
  comparing: false,
  report: null as MapComparisonReport | null,
  viewMode: 'towers' as ComparisonViewMode,
  categoryFilter: '全部' as CategoryFilter,
  classifiedCategoryFilter: '全部' as ClassifiedCategoryFilter,
  changedOnly: true,
};

const towerStatusPriority: Record<PlayerTowerComparison['status'], number> = {
  modified: 0,
  added: 1,
  removed: 2,
  uncertain: 3,
  unchanged: 4,
};

const monsterStatusPriority: Record<PlayerMonsterComparison['status'], number> = {
  added: 0,
  removed: 1,
  modified: 2,
  unchanged: 3,
};

export function createComparisonStore(
  dependencies: Dependencies = { client: comparisonClient },
) {
  let comparisonSequence = 0;
  let pendingMapList: Promise<ComparableMapOption[]> | null = null;
  function listMaps(): Promise<ComparableMapOption[]> {
    if (pendingMapList) return pendingMapList;
    const request = dependencies.client.listMaps();
    pendingMapList = request;
    const clear = () => { if (pendingMapList === request) pendingMapList = null; };
    void request.then(clear, clear);
    return request;
  }

  return createStore<ComparisonState>((set, get) => ({
    ...initialState,
    initialize: async () => {
      set({ loading: true, error: null });
      try {
        const maps = await listMaps();
        const userMaps = maps.filter((map) => !map.isInternalBaseline);
        const previous = get();
        const defaultCurrentIndex = userMaps.findIndex((map) => !map.isArchived);
        const defaultCurrent = defaultCurrentIndex >= 0
          ? userMaps[defaultCurrentIndex]
          : undefined;
        const currentMap = userMaps.find((map) => map.mapId === previous.currentMapId)
          ?? defaultCurrent;
        const currentIndex = currentMap
          ? userMaps.findIndex((map) => map.mapId === currentMap.mapId)
          : -1;
        const defaultBaseline = currentMap
          ? userMaps.slice(currentIndex + 1).find((map) => map.mapId !== currentMap.mapId) ??
            maps.find((map) => map.isInternalBaseline)
          : undefined;
        const baselineMap = maps.find(
          (map) => map.mapId === previous.baselineMapId && map.mapId !== currentMap?.mapId,
        ) ?? defaultBaseline;
        set({
          maps,
          baselineMapId: baselineMap?.mapId ?? '',
          currentMapId: currentMap?.mapId ?? '',
          loading: false,
        });
      } catch (error) {
        set({ loading: false, error: message(error) });
      }
    },
    refreshStatuses: async () => {
      try {
        const maps = await listMaps();
        set({ maps, error: null });
      } catch (error) {
        set({ error: message(error) });
      }
    },
    selectBaseline: (baselineMapId) =>
      set({ baselineMapId, report: null, error: null }),
    selectCurrent: (currentMapId) =>
      set({ currentMapId, report: null, error: null }),
    parseMap: async (mapId) => {
      if (!mapId || get().parsingMapId) return;
      set({ parsingMapId: mapId, error: null });
      try {
        await dependencies.client.parseMap(mapId);
        const maps = await dependencies.client.listMaps();
        set({ maps, parsingMapId: null });
      } catch (error) {
        set({ parsingMapId: null, error: message(error) });
      }
    },
    compare: async () => {
      const { baselineMapId, currentMapId, comparing } = get();
      if (comparing) return;
      if (!baselineMapId || !currentMapId) {
        set({ error: '请先选择旧地图和新地图' });
        return;
      }
      if (baselineMapId === currentMapId) {
        set({ error: '请选择两张不同的地图' });
        return;
      }
      set({ comparing: true, error: null, report: null });
      const sequence = ++comparisonSequence;
      const selectionMatches = () => get().baselineMapId === baselineMapId && get().currentMapId === currentMapId;
      try {
        const report = await dependencies.client.compare({
          baselineMapId,
          currentMapId,
        });
        if (sequence === comparisonSequence) {
          set({ comparing: false, report: selectionMatches() ? report : null });
        }
      } catch (error) {
        if (sequence === comparisonSequence) {
          set({ comparing: false, report: null, error: selectionMatches() ? message(error) : null });
        }
      }
    },
    setCategoryFilter: (categoryFilter) => set({ categoryFilter }),
    setClassifiedCategoryFilter: (classifiedCategoryFilter) =>
      set({ classifiedCategoryFilter }),
    setViewMode: (viewMode) => set({ viewMode }),
    setChangedOnly: (changedOnly) => set({ changedOnly }),
    visibleTowers: () => {
      const { report, categoryFilter, changedOnly } = get();
      if (!report) return [];
      return report.towers
        .filter(
          (tower) =>
            (categoryFilter === '全部' || tower.category === categoryFilter) &&
            (!changedOnly || tower.status !== 'unchanged'),
        )
        .sort(
          (left, right) =>
            towerStatusPriority[left.status] - towerStatusPriority[right.status],
        );
    },
    visibleMonsters: () => {
      const { report, changedOnly } = get();
      if (!report) return [];
      return report.monsters
        .filter((monster) => !changedOnly || monster.status !== 'unchanged')
        .sort((left, right) => {
          const statusOrder =
            monsterStatusPriority[left.status] - monsterStatusPriority[right.status];
          return statusOrder || left.monsterName.localeCompare(right.monsterName, 'zh-CN');
        });
    },
    visibleClassifiedTowers: () => {
      const { report, classifiedCategoryFilter, changedOnly } = get();
      if (!report) return [];
      return report.classifiedTowers
        .filter(
          (tower) =>
            (classifiedCategoryFilter === '全部' ||
              tower.categoryId === classifiedCategoryFilter) &&
            (!changedOnly || tower.status !== 'unchanged'),
        )
        .sort((left, right) => {
          const statusOrder =
            towerStatusPriority[left.status] - towerStatusPriority[right.status];
          return statusOrder || left.towerName.localeCompare(right.towerName, 'zh-CN');
        });
    },
    reset: () => {
      comparisonSequence += 1;
      set({ ...initialState });
    },
  }));
}

export const comparisonStore = createComparisonStore();
