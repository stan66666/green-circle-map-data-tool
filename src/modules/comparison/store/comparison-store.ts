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
  checkingSavedResult:boolean;
  report: MapComparisonReport | null;
  viewMode: ComparisonViewMode;
  categoryFilter: CategoryFilter;
  classifiedCategoryFilter: ClassifiedCategoryFilter;
  changedOnly: boolean;
  initialize(): Promise<void>;
  refreshStatuses(): Promise<void>;
  selectBaseline(mapId: string): void;
  selectCurrent(mapId: string): void;
  swapMaps():void;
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
  forgetMap(mapId: string): void;
}

interface Dependencies {
  client: ComparisonClient;
  selectionStorage?:Pick<Storage,'getItem'|'setItem'>;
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
  checkingSavedResult:false,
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
  let parseSequence = 0;
  const removedMaps = new Set<string>();
  let lookupSequence=0;
  const savedReports=new Map<string,{report:MapComparisonReport;bytes:number}>();
  const pair=(a:string,b:string)=>JSON.stringify([a,b]);
  const remember=(key:string,report:MapComparisonReport)=>{
    const bytes=new TextEncoder().encode(JSON.stringify(report)).length;savedReports.delete(key);
    if(bytes>32*1024*1024)return;savedReports.set(key,{report,bytes});
    let total=[...savedReports.values()].reduce((n,r)=>n+r.bytes,0);
    while(savedReports.size>4||total>32*1024*1024){const oldest=savedReports.keys().next().value!;total-=savedReports.get(oldest)!.bytes;savedReports.delete(oldest);}
  };
  const saveSelection=(a:string,b:string)=>{try{dependencies.selectionStorage?.setItem('green-circle-comparison-selection-v1',pair(a,b));}catch{/* Selection storage is optional. */}};
  let pendingMapList: Promise<ComparableMapOption[]> | null = null;
  function listMaps(): Promise<ComparableMapOption[]> {
    if (pendingMapList) return pendingMapList;
    const request = dependencies.client.listMaps().then(maps => maps.filter(map => !removedMaps.has(map.mapId)));
    pendingMapList = request;
    const clear = () => { if (pendingMapList === request) pendingMapList = null; };
    void request.then(clear, clear);
    return request;
  }

  return createStore<ComparisonState>((set, get) => {
    const restoreSaved=async()=>{
      if(get().comparing){set({checkingSavedResult:false});return;}
      const {baselineMapId:a,currentMapId:b}=get(),key=pair(a,b),sequence=++lookupSequence;
      if(!dependencies.client.getCached||!a||!b||a===b){set({checkingSavedResult:false});return;}
      set({checkingSavedResult:true});
      try{
        const report=await dependencies.client.getCached({baselineMapId:a,currentMapId:b});
        if(sequence!==lookupSequence||get().baselineMapId!==a||get().currentMapId!==b)return;
        const previous=get().report,same=report&&previous&&report.resultIdentity&&report.resultIdentity===previous.resultIdentity;
        if(report)remember(key,same?previous:report);else savedReports.delete(key);
        set({report:report?(same?previous:report):null,checkingSavedResult:false});
      }catch(error){if(sequence===lookupSequence){savedReports.delete(key);set({report:null,checkingSavedResult:false,error:message(error)});}}
    };
    const selectPair=(baselineMapId:string,currentMapId:string)=>{
      if (removedMaps.has(baselineMapId)) baselineMapId = '';
      if (removedMaps.has(currentMapId)) currentMapId = '';
      if(get().baselineMapId===baselineMapId&&get().currentMapId===currentMapId)return;
      comparisonSequence++;lookupSequence++;saveSelection(baselineMapId,currentMapId);
      set({baselineMapId,currentMapId,report:savedReports.get(pair(baselineMapId,currentMapId))?.report??null,comparing:false,error:null});void restoreSaved();
    };
    return ({
    ...initialState,
    initialize: async () => {
      set({ loading: true, error: null,checkingSavedResult:Boolean(get().report&&dependencies.client.getCached) });
      try {
        const maps = await listMaps();
        const userMaps = maps.filter((map) => !map.isInternalBaseline);
        const previous = {...get()};
        if(!previous.baselineMapId&&!previous.currentMapId){try{const saved=JSON.parse(dependencies.selectionStorage?.getItem('green-circle-comparison-selection-v1')??'null');if(Array.isArray(saved)&&saved.length===2&&saved.every(id=>typeof id==='string'&&id.length<=80)){[previous.baselineMapId,previous.currentMapId]=saved;}}catch{/* Invalid stored selections use current defaults. */}}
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
          report:baselineMap?.mapId===get().baselineMapId&&currentMap?.mapId===get().currentMapId?get().report:savedReports.get(pair(baselineMap?.mapId??'',currentMap?.mapId??''))?.report??null,
        });
        saveSelection(baselineMap?.mapId??'',currentMap?.mapId??'');await restoreSaved();
      } catch (error) {
        set({ loading: false,checkingSavedResult:false, error: message(error) });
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
    selectBaseline:baselineMapId=>selectPair(baselineMapId,get().currentMapId),
    selectCurrent:currentMapId=>selectPair(get().baselineMapId,currentMapId),
    swapMaps:()=>selectPair(get().currentMapId,get().baselineMapId),
    parseMap: async (mapId) => {
      if (!mapId || get().parsingMapId || removedMaps.has(mapId)) return;
      const sequence = ++parseSequence;
      comparisonSequence++;lookupSequence++;
      for(const key of savedReports.keys())if((JSON.parse(key) as string[]).includes(mapId))savedReports.delete(key);
      if([get().baselineMapId,get().currentMapId].includes(mapId))set({report:null,comparing:false,checkingSavedResult:false});
      set({ parsingMapId: mapId, error: null });
      try {
        await dependencies.client.parseMap(mapId);
        if (sequence !== parseSequence || removedMaps.has(mapId)) return;
        const maps = await listMaps();
        if (sequence !== parseSequence || removedMaps.has(mapId)) return;
        set({ maps, parsingMapId: null });
      } catch (error) {
        if (sequence === parseSequence && !removedMaps.has(mapId)) set({ parsingMapId: null, error: message(error) });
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
      const previousReport=get().report;
      lookupSequence++;set({ comparing: true,checkingSavedResult:false, error: null });
      const sequence = ++comparisonSequence;
      const selectionMatches = () => get().baselineMapId === baselineMapId && get().currentMapId === currentMapId;
      try {
        const report = await dependencies.client.compare({
          baselineMapId,
          currentMapId,
        });
        if (sequence === comparisonSequence) {
          remember(pair(baselineMapId,currentMapId),report);
          set({ comparing: false, report: selectionMatches() ? report : null });
        }
      } catch (error) {
        let retained=previousReport;
        if(sequence===comparisonSequence&&selectionMatches()&&previousReport&&dependencies.client.getCached){try{const verified=await dependencies.client.getCached({baselineMapId,currentMapId});retained=verified?.resultIdentity===previousReport.resultIdentity?previousReport:verified;}catch{retained=null;}}
        if (sequence === comparisonSequence) {
          set({ comparing: false, report: selectionMatches()?retained:null, error: selectionMatches() ? message(error) : null });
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
    forgetMap: mapId => {
      removedMaps.add(mapId);
      for (const key of savedReports.keys()) {
        if ((JSON.parse(key) as string[]).includes(mapId)) savedReports.delete(key);
      }
      const state = get();
      if (state.baselineMapId === mapId || state.currentMapId === mapId) {
        comparisonSequence++; lookupSequence++;
        const baselineMapId = state.baselineMapId === mapId ? '' : state.baselineMapId;
        const currentMapId = state.currentMapId === mapId ? '' : state.currentMapId;
        saveSelection(baselineMapId, currentMapId);
        set({ baselineMapId, currentMapId, report: null, comparing: false, checkingSavedResult: false });
      }
      if (state.parsingMapId === mapId) { parseSequence++; set({ parsingMapId: null }); }
      set({ maps: get().maps.filter(map => map.mapId !== mapId) });
    },
    reset: () => {
      comparisonSequence += 1;
      parseSequence++;
      lookupSequence++;savedReports.clear();
      removedMaps.clear();
      set({ ...initialState });
    },
  });});
}

export const comparisonStore = createComparisonStore({client:comparisonClient,selectionStorage:typeof localStorage==='undefined'?undefined:localStorage});
