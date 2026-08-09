import { createStore, type StoreApi } from 'zustand/vanilla';

import type { BattleRecordsClient } from '../services/battle-records-client.js';
import { battleRecordsClient } from '../services/battle-records-client.js';
import {
  BattleDurationInputError,
  parseBattleDurationParts,
  type BattleDurationParts,
} from '../services/battle-duration.js';
import type {
  BattleRecordCreateInput,
  BattleRecordGrowthTowerOption,
  BattleRecordHeroTowerOption,
  BattleRecordMapOption,
  BattleRecordResult,
  TowerDataStatus,
} from '../types/battle-record.js';

export interface TowerDetailText {
  finalLevel: string;
  totalDamage: string;
  kills: string;
  investment: string;
}

export interface SelectedGrowthTower extends TowerDetailText {
  option: BattleRecordGrowthTowerOption;
}

export interface SelectedHeroTower extends TowerDetailText {
  option: BattleRecordHeroTowerOption;
}

export type BattleRecordFormErrors = Partial<
  Record<
    | 'mapId'
    | 'playedAt'
    | 'difficulty'
    | 'result'
    | 'playerCount'
    | 'duration'
    | 'towers'
    | string,
    string
  >
>;

export interface BattleRecordEditorState {
  maps: BattleRecordMapOption[];
  mapsLoading: boolean;
  mapsError: string | null;
  mapId: string;
  pendingMapId: string | null;
  growthOptions: BattleRecordGrowthTowerOption[];
  heroOptions: BattleRecordHeroTowerOption[];
  towerOptionsLoading: boolean;
  towerOptionsError: string | null;
  playedAt: string;
  difficulty: string;
  result: BattleRecordResult | '';
  playerCount: string;
  duration: BattleDurationParts;
  notes: string;
  towerDataStatus: TowerDataStatus;
  pendingTowerClear: boolean;
  growthTowers: SelectedGrowthTower[];
  heroTowers: SelectedHeroTower[];
  submitting: boolean;
  formErrors: BattleRecordFormErrors;
  serviceError: string | null;
  createdRecordId: string | null;
  initialize(): Promise<void>;
  selectMap(mapId: string): Promise<void>;
  confirmMapChange(): Promise<void>;
  cancelMapChange(): void;
  setPlayedAt(value: string): void;
  setDifficulty(value: string): void;
  setResult(value: BattleRecordResult | ''): void;
  setPlayerCount(value: string): void;
  setDuration(value: BattleDurationParts): void;
  setNotes(value: string): void;
  setTowerDataStatus(value: TowerDataStatus): void;
  confirmTowerDataClear(): void;
  cancelTowerDataClear(): void;
  addGrowthTower(id: string): void;
  updateGrowthTowerDetail(id: string, detail: Partial<TowerDetailText>): void;
  removeGrowthTower(id: string): void;
  addHeroTower(id: string): void;
  updateHeroTowerDetail(id: string, detail: Partial<TowerDetailText>): void;
  removeHeroTower(id: string): void;
  submit(): Promise<void>;
  reset(): void;
}

interface StoreDependencies {
  client: BattleRecordsClient;
  now: () => Date;
}

const emptyDetail = (): TowerDetailText => ({
  finalLevel: '',
  totalDamage: '',
  kills: '',
  investment: '',
});

function localDateTimeInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function initialState(now: Date) {
  return {
    maps: [],
    mapsLoading: false,
    mapsError: null,
    mapId: '',
    pendingMapId: null,
    growthOptions: [],
    heroOptions: [],
    towerOptionsLoading: false,
    towerOptionsError: null,
    playedAt: localDateTimeInput(now),
    difficulty: '',
    result: '' as const,
    playerCount: '',
    duration: { hours: '', minutes: '', seconds: '' },
    notes: '',
    towerDataStatus: 'not_recorded' as const,
    pendingTowerClear: false,
    growthTowers: [],
    heroTowers: [],
    submitting: false,
    formErrors: {},
    serviceError: null,
    createdRecordId: null,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试。';
}

function parseNullableNumber(
  value: string,
  options: { integer: boolean; minimum: number; message: string },
): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  if (
    !Number.isFinite(parsed) ||
    (options.integer && !Number.isInteger(parsed)) ||
    parsed < options.minimum
  ) {
    throw new Error(options.message);
  }
  return parsed;
}

function towerNumbers(detail: TowerDetailText) {
  return {
    finalLevel: parseNullableNumber(detail.finalLevel, {
      integer: true,
      minimum: 1,
      message: '最终等级必须是正整数。',
    }),
    totalDamage: parseNullableNumber(detail.totalDamage, {
      integer: false,
      minimum: 0,
      message: '总伤害必须是非负数。',
    }),
    kills: parseNullableNumber(detail.kills, {
      integer: true,
      minimum: 0,
      message: '击杀数必须是非负整数。',
    }),
    investment: parseNullableNumber(detail.investment, {
      integer: false,
      minimum: 0,
      message: '投入金额必须是非负数。',
    }),
  };
}

export function createBattleRecordEditorStore(
  dependencies: StoreDependencies = {
    client: battleRecordsClient,
    now: () => new Date(),
  },
): StoreApi<BattleRecordEditorState> {
  return createStore<BattleRecordEditorState>((set, get) => {
    const clearError = (field: string) => {
      const errors = { ...get().formErrors };
      delete errors[field];
      set({ formErrors: errors, serviceError: null, createdRecordId: null });
    };

    const loadTowerOptions = async (mapId: string) => {
      set({
        towerOptionsLoading: true,
        towerOptionsError: null,
        growthOptions: [],
        heroOptions: [],
      });
      try {
        const [growthOptions, heroOptions] = await Promise.all([
          dependencies.client.listGrowthTowersByMap(mapId),
          dependencies.client.listHeroTowersByMap(mapId),
        ]);
        if (get().mapId !== mapId) return;
        set({ growthOptions, heroOptions, towerOptionsLoading: false });
      } catch (error) {
        if (get().mapId !== mapId) return;
        set({
          towerOptionsLoading: false,
          towerOptionsError: errorMessage(error),
        });
      }
    };

    const applyMap = async (mapId: string, clearTowers: boolean) => {
      set({
        mapId,
        pendingMapId: null,
        growthTowers: clearTowers ? [] : get().growthTowers,
        heroTowers: clearTowers ? [] : get().heroTowers,
        formErrors: { ...get().formErrors, mapId: undefined },
      });
      await loadTowerOptions(mapId);
    };

    const validateAndBuild = (): BattleRecordCreateInput | null => {
      const state = get();
      const formErrors: BattleRecordFormErrors = {};
      if (!state.mapId) formErrors.mapId = '请选择地图版本。';
      const playedAt = new Date(state.playedAt);
      if (!state.playedAt || Number.isNaN(playedAt.getTime())) {
        formErrors.playedAt = '请输入有效的对局日期和时间。';
      }
      const difficulty = state.difficulty.trim();
      if (!difficulty) formErrors.difficulty = '难度不能为空。';
      if (!state.result) formErrors.result = '请选择对局结果。';

      let playerCount: number | null = null;
      try {
        playerCount = parseNullableNumber(state.playerCount, {
          integer: true,
          minimum: 1,
          message: '玩家人数必须是正整数。',
        });
      } catch (error) {
        formErrors.playerCount = errorMessage(error);
      }
      let durationSeconds: number | null = null;
      try {
        durationSeconds = parseBattleDurationParts(state.duration);
      } catch (error) {
        formErrors.duration =
          error instanceof BattleDurationInputError
            ? error.message
            : '时长格式不正确。';
      }
      if (
        state.towerDataStatus === 'not_recorded' &&
        (state.growthTowers.length > 0 || state.heroTowers.length > 0)
      ) {
        formErrors.towers = '未记录塔信息时不能保留塔明细。';
      }

      const growthTowers: BattleRecordCreateInput['growthTowers'] = [];
      const heroTowers: BattleRecordCreateInput['heroTowers'] = [];
      for (const selected of state.growthTowers) {
        try {
          growthTowers.push({
            growthTowerId: selected.option.id,
            ...towerNumbers(selected),
            extraData: {},
          });
        } catch (error) {
          formErrors[`growth:${selected.option.id}`] = errorMessage(error);
        }
      }
      for (const selected of state.heroTowers) {
        try {
          heroTowers.push({
            heroTowerId: selected.option.id,
            ...towerNumbers(selected),
            extraData: {},
          });
        } catch (error) {
          formErrors[`hero:${selected.option.id}`] = errorMessage(error);
        }
      }
      if (Object.values(formErrors).some(Boolean)) {
        set({ formErrors });
        return null;
      }
      return {
        mapId: state.mapId,
        playedAt: playedAt.toISOString(),
        difficulty,
        result: state.result as BattleRecordResult,
        playerCount,
        durationSeconds,
        notes: state.notes.trim(),
        towerDataStatus: state.towerDataStatus,
        growthTowers,
        heroTowers,
      };
    };

    return {
      ...initialState(dependencies.now()),
      initialize: async () => {
        set({ mapsLoading: true, mapsError: null });
        try {
          set({
            maps: await dependencies.client.listActiveMaps(),
            mapsLoading: false,
          });
        } catch (error) {
          set({ mapsLoading: false, mapsError: errorMessage(error) });
        }
      },
      selectMap: async (mapId) => {
        if (mapId === get().mapId) return;
        if (get().growthTowers.length > 0 || get().heroTowers.length > 0) {
          set({ pendingMapId: mapId });
          return;
        }
        await applyMap(mapId, false);
      },
      confirmMapChange: async () => {
        const mapId = get().pendingMapId;
        if (mapId) await applyMap(mapId, true);
      },
      cancelMapChange: () => set({ pendingMapId: null }),
      setPlayedAt: (playedAt) => {
        set({ playedAt });
        clearError('playedAt');
      },
      setDifficulty: (difficulty) => {
        set({ difficulty });
        clearError('difficulty');
      },
      setResult: (result) => {
        set({ result });
        clearError('result');
      },
      setPlayerCount: (playerCount) => {
        set({ playerCount });
        clearError('playerCount');
      },
      setDuration: (duration) => {
        set({ duration });
        clearError('duration');
      },
      setNotes: (notes) => set({ notes, createdRecordId: null }),
      setTowerDataStatus: (towerDataStatus) => {
        if (
          towerDataStatus === 'not_recorded' &&
          (get().growthTowers.length > 0 || get().heroTowers.length > 0)
        ) {
          set({ pendingTowerClear: true });
          return;
        }
        set({ towerDataStatus, pendingTowerClear: false });
      },
      confirmTowerDataClear: () =>
        set({
          towerDataStatus: 'not_recorded',
          pendingTowerClear: false,
          growthTowers: [],
          heroTowers: [],
        }),
      cancelTowerDataClear: () => set({ pendingTowerClear: false }),
      addGrowthTower: (id) => {
        const option = get().growthOptions.find((item) => item.id === id);
        if (!option) return;
        if (get().growthTowers.some((item) => item.option.id === id)) {
          set({ formErrors: { ...get().formErrors, towers: '成长塔重复选择。' } });
          return;
        }
        set({
          growthTowers: [...get().growthTowers, { option, ...emptyDetail() }],
          towerDataStatus: 'recorded',
        });
      },
      updateGrowthTowerDetail: (id, detail) =>
        set({
          growthTowers: get().growthTowers.map((item) =>
            item.option.id === id ? { ...item, ...detail } : item,
          ),
        }),
      removeGrowthTower: (id) =>
        set({
          growthTowers: get().growthTowers.filter((item) => item.option.id !== id),
        }),
      addHeroTower: (id) => {
        const option = get().heroOptions.find((item) => item.id === id);
        if (!option) return;
        if (get().heroTowers.some((item) => item.option.id === id)) {
          set({ formErrors: { ...get().formErrors, towers: '英雄塔重复选择。' } });
          return;
        }
        set({
          heroTowers: [...get().heroTowers, { option, ...emptyDetail() }],
          towerDataStatus: 'recorded',
        });
      },
      updateHeroTowerDetail: (id, detail) =>
        set({
          heroTowers: get().heroTowers.map((item) =>
            item.option.id === id ? { ...item, ...detail } : item,
          ),
        }),
      removeHeroTower: (id) =>
        set({
          heroTowers: get().heroTowers.filter((item) => item.option.id !== id),
        }),
      submit: async () => {
        if (get().submitting) return;
        const input = validateAndBuild();
        if (!input) return;
        set({ submitting: true, serviceError: null, createdRecordId: null });
        try {
          const result = await dependencies.client.create(input);
          set({ submitting: false, createdRecordId: result.id });
        } catch (error) {
          set({ submitting: false, serviceError: errorMessage(error) });
        }
      },
      reset: () => set(initialState(dependencies.now())),
    };
  });
}

export const battleRecordEditorStore = createBattleRecordEditorStore();
