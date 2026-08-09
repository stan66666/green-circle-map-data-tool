import type { DatabaseSync } from 'node:sqlite';
import type { GrowthTower } from '../../growth-towers/types/growth-tower.js';
import type { HeroTower } from '../../hero-towers/types/hero-tower.js';
import type { MapRecord } from '../../maps/types/map.js';

export type BattleRecordResult = 'success' | 'failure' | 'unfinished';
export type TowerDataStatus = 'not_recorded' | 'recorded';
export type BattleRecordDeletionScope = 'active' | 'withDeleted' | 'deletedOnly';
export type BattleRecordSortField =
  | 'playedAt'
  | 'createdAt'
  | 'updatedAt'
  | 'difficulty'
  | 'result';
export type SortDirection = 'asc' | 'desc';

export interface BattleRecordSort {
  field: BattleRecordSortField;
  direction: SortDirection;
}

export interface BattleRecord {
  id: string;
  mapId: string;
  mapNameSnapshot: string;
  mapVersionSnapshot: string;
  mapFileHashSnapshot: string;
  playedAt: string;
  playerCount: number | null;
  difficulty: string;
  durationSeconds: number | null;
  result: BattleRecordResult;
  towerDataStatus: TowerDataStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface BattleRecordGrowthTower {
  id: string;
  battleRecordId: string;
  growthTowerId: string;
  towerNameSnapshot: string;
  towerInternalIdSnapshot: string | null;
  towerLegacyIdSnapshot: string | null;
  towerIdentityKeySnapshot: string;
  towerTypeSnapshot: string;
  towerUpdatedAtSnapshot: string;
  finalLevel: number | null;
  totalDamage: number | null;
  kills: number | null;
  investment: number | null;
  extraData: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BattleRecordHeroTower {
  id: string;
  battleRecordId: string;
  heroTowerId: string;
  towerNameSnapshot: string;
  towerInternalIdSnapshot: string | null;
  towerLegacyIdSnapshot: string | null;
  towerIdentityKeySnapshot: string;
  towerTypeSnapshot: string;
  towerUpdatedAtSnapshot: string;
  finalLevel: number | null;
  totalDamage: number | null;
  kills: number | null;
  investment: number | null;
  extraData: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BattleRecordCreateRow extends BattleRecord {}

export interface BattleRecordUpdateRow {
  id: string;
  expectedUpdatedAt: string;
  updatedAt: string;
  mapId?: string;
  mapNameSnapshot?: string;
  mapVersionSnapshot?: string;
  mapFileHashSnapshot?: string;
  playedAt?: string;
  playerCount?: number | null;
  difficulty?: string;
  durationSeconds?: number | null;
  result?: BattleRecordResult;
  towerDataStatus?: TowerDataStatus;
  notes?: string;
}

export interface BattleRecordGrowthTowerCreateRow
  extends BattleRecordGrowthTower {}

export interface BattleRecordHeroTowerCreateRow extends BattleRecordHeroTower {}

export interface BattleRecordGrowthTowerInput {
  growthTowerId: string;
  finalLevel: number | null;
  totalDamage: number | null;
  kills: number | null;
  investment: number | null;
  extraData: Record<string, unknown>;
}

export interface BattleRecordHeroTowerInput {
  heroTowerId: string;
  finalLevel: number | null;
  totalDamage: number | null;
  kills: number | null;
  investment: number | null;
  extraData: Record<string, unknown>;
}

export interface BattleRecordMapOption {
  id: string;
  name: string;
  version: string;
}

export interface BattleRecordGrowthTowerOption {
  id: string;
  mapId: string;
  name: string;
  internalId: string | null;
  identityKey: string;
  type: string;
}

export interface BattleRecordHeroTowerOption {
  id: string;
  mapId: string;
  name: string;
  internalId: string | null;
  identityKey: string;
  type: string;
}

export interface BattleRecordCreateResult {
  id: string;
}

export interface BattleRecordCreateInput {
  mapId: string;
  playedAt: string;
  playerCount: number | null;
  difficulty: string;
  durationSeconds: number | null;
  result: BattleRecordResult;
  towerDataStatus: TowerDataStatus;
  notes: string;
  growthTowers: BattleRecordGrowthTowerInput[];
  heroTowers: BattleRecordHeroTowerInput[];
}

export interface BattleRecordUpdateInput {
  id: string;
  expectedUpdatedAt: string;
  mapId?: string;
  playedAt?: string;
  playerCount?: number | null;
  difficulty?: string;
  durationSeconds?: number | null;
  result?: BattleRecordResult;
  towerDataStatus?: TowerDataStatus;
  notes?: string;
  confirmMapChange?: boolean;
  changeMapConfirmed?: boolean;
  growthTowers?: BattleRecordGrowthTowerInput[];
  heroTowers?: BattleRecordHeroTowerInput[];
}

export interface BattleRecordFilters {
  search?: string;
  mapId?: string;
  result?: BattleRecordResult;
  towerDataStatus?: TowerDataStatus;
  dateFrom?: string;
  dateTo?: string;
  difficulty?: string;
  deletionScope?: BattleRecordDeletionScope;
  page?: number;
  pageSize?: number;
  sort?: BattleRecordSort;
}

export interface BattleRecordListItem extends BattleRecord {
  growthTowerCount: number;
  heroTowerCount: number;
  growthKnownDamageTotal: number | null;
  heroKnownDamageTotal: number | null;
  knownDamageTotal: number | null;
}

export interface BattleRecordDetailRow {
  record: BattleRecord;
  growthTowers: BattleRecordGrowthTower[];
  heroTowers: BattleRecordHeroTower[];
}

export interface BattleRecordDetail extends BattleRecordDetailRow {
  currentMap: MapRecord | null;
  currentMapStatus: 'active' | 'archived' | 'missing';
  currentGrowthTowers: Record<string, GrowthTower | null>;
  currentGrowthTowerStatuses: Record<string, 'active' | 'deleted' | 'missing'>;
  currentHeroTowers: Record<string, HeroTower | null>;
  currentHeroTowerStatuses: Record<string, 'active' | 'deleted' | 'missing'>;
}

export type BattleRecordSummary = BattleRecordListItem;

export type BattleRecordSnapshotType =
  | 'battle_record_update'
  | 'battle_record_map_change'
  | 'battle_record_delete';

export interface BattleRecordSnapshot {
  schemaVersion: 1;
  snapshotType: BattleRecordSnapshotType;
  capturedAt: string;
  battleRecord: BattleRecord;
  growthTowers: BattleRecordGrowthTower[];
  heroTowers: BattleRecordHeroTower[];
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RepositoryTransactionContext {
  database: DatabaseSync;
}

export type PersistedBattleRecordInput = BattleRecordCreateRow;
export type PersistedBattleRecordGrowthTowerInput = BattleRecordGrowthTowerCreateRow;
export type PersistedBattleRecordHeroTowerInput = BattleRecordHeroTowerCreateRow;
