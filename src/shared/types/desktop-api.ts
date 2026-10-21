import type {
  ConfirmMapInput,
  DashboardSummary,
  MapPreparation,
  MapRecord,
} from '../../modules/maps/types/map.js';
import type { GrowthTower, GrowthTowerQuery } from '../../modules/growth-towers/types/growth-tower.js';
import type { HeroTower, HeroTowerQuery } from '../../modules/hero-towers/types/hero-tower.js';
import type { SafeIpcResult } from './safe-ipc.js';
import type {
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
} from '../../modules/tower-player-profiles/types/tower-player-profile.js';
import type { MapParseSummary } from '../../modules/maps/types/map-artifact.js';
import type {
  ComparableMapOption,
  ComparisonRequest,
  MapComparisonReport,
} from '../../modules/comparison/types/comparison.js';
import type {
  MonsterDataView,
  MonsterMapOption,
} from '../../modules/monsters/types/monster-data.js';
import type { PetDataView, PetMapOption } from '../../modules/pets/types/pet-data.js';
import type {
  ClassifiedTowerDataView,
  ClassifiedTowerMapOption,
} from '../../modules/classified-towers/types/classified-tower.js';
import type { BackupInventory, BackupRecord, BackupRestoreResult } from '../../modules/backup/types/backup.js';
import type { BeastmasterLockConfiguration, BeastmasterLockState } from '../../modules/beastmaster-skill-lock/types/beastmaster-skill-lock.js';

export interface DesktopApi {
  beastmasterSkillLock: {
    getState: () => Promise<SafeIpcResult<BeastmasterLockState>>;
    configure: (configuration: BeastmasterLockConfiguration) => Promise<SafeIpcResult<BeastmasterLockState>>;
  };
  windowControls: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
  };
  dashboard: {
    getSummary: () => Promise<DashboardSummary>;
  };
  maps: {
    list: () => Promise<MapRecord[]>;
    listData: () => Promise<MapRecord[]>;
    listArchived: () => Promise<MapRecord[]>;
    chooseAndPrepare: () => Promise<MapPreparation | null>;
    confirm: (input: ConfirmMapInput) => Promise<MapRecord>;
    archive: (mapId: string, confirmed: boolean) => Promise<MapRecord>;
    delete: (mapId: string, confirmed: boolean) => Promise<import('../../modules/maps/services/map-deletion-service.js').MapDeletionResult>;
    restore: (mapId: string) => Promise<MapRecord>;
  };
  growthTowers: {
    list: (query?: GrowthTowerQuery) => Promise<GrowthTower[]>;
  };
  heroTowers: {
    list: (query?: HeroTowerQuery) => Promise<HeroTower[]>;
  };
  towerPlayerProfiles: {
    get: (input: TowerPlayerProfileRequest) => Promise<TowerPlayerProfile | null>;
  };
  mapArtifacts: {
    cancel?:(mapId:string)=>Promise<SafeIpcResult<boolean>>;
    getTaskStatus?:(mapId:string)=>Promise<SafeIpcResult<import('./task-status.js').ComparisonTaskStatus>>;
    listStatuses: () => Promise<SafeIpcResult<MapParseSummary[]>>;
    parse: (mapId: string) => Promise<SafeIpcResult<MapParseSummary>>;
  };
  comparison: {
    getTaskStatus?:()=>Promise<SafeIpcResult<import('./task-status.js').ComparisonTaskStatus>>;
    cancel?:()=>Promise<SafeIpcResult<boolean>>;
    listMaps: () => Promise<SafeIpcResult<ComparableMapOption[]>>;
    compare: (
      input: ComparisonRequest,
    ) => Promise<SafeIpcResult<MapComparisonReport>>;
  };
  monsters: {
    listMaps: () => Promise<SafeIpcResult<MonsterMapOption[]>>;
    getMapData: (mapId: string) => Promise<SafeIpcResult<MonsterDataView>>;
  };
  pets: {
    listMaps: () => Promise<SafeIpcResult<PetMapOption[]>>;
    getMapData: (mapId: string) => Promise<SafeIpcResult<PetDataView>>;
  };
  classifiedTowers: {
    getReconstruction: (mapId:string,towerId:string) => Promise<SafeIpcResult<import('./reconstruction-tower-view.js').ReconstructionTowerView|null>>;
    listMaps: () => Promise<SafeIpcResult<ClassifiedTowerMapOption[]>>;
    getMapData: (mapId: string) => Promise<SafeIpcResult<ClassifiedTowerDataView>>;
  };
  backup: {
    list: () => Promise<SafeIpcResult<BackupInventory>>;
    create: () => Promise<SafeIpcResult<BackupRecord>>;
    delete: (backupId: string, confirmed: boolean) => Promise<SafeIpcResult<string>>;
    restore: (backupId: string) => Promise<SafeIpcResult<BackupRestoreResult>>;
  };
}

export type IpcInvoke = (channel: string, ...args: unknown[]) => Promise<unknown>;
