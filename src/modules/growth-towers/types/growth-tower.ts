export interface GrowthTower {
  id: string;
  mapId: string;
  mapName: string;
  mapVersion: string;
  internalId: string | null;
  legacyId: string | null;
  identityKey: string;
  towerName: string;
  towerType: string;
  level: number | null;
  attack: number | null;
  attackMin: number | null;
  attackMax: number | null;
  attackSpeed: number | null;
  attackInterval: number | null;
  sourceFile: string;
  needsManualReview: boolean;
  range: number | null;
  skillData: Record<string, unknown>;
  cost: number | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type GrowthTowerDeletionScope = 'active' | 'withDeleted' | 'deletedOnly';

export interface GrowthTowerInput {
  mapId: string;
  internalId?: string | null;
  legacyId?: string | null;
  towerName: string;
  towerType: string;
  level: number | null;
  attack: number | null;
  attackMin: number | null;
  attackMax: number | null;
  attackSpeed: number | null;
  attackInterval: number | null;
  sourceFile: string;
  needsManualReview: boolean;
  range: number | null;
  skillData: unknown;
  cost: number | null;
  tags: string[];
}

export interface PersistedGrowthTowerInput extends Omit<GrowthTowerInput, 'skillData'> {
  id: string;
  identityKey: string;
  skillData: Record<string, unknown>;
  timestamp: string;
}

export type GrowthTowerSortBy =
  | 'name'
  | 'level'
  | 'attack'
  | 'attackMin'
  | 'attackMax'
  | 'attackSpeed'
  | 'attackInterval'
  | 'range'
  | 'cost'
  | 'updatedAt';

export interface GrowthTowerQuery {
  mapId?: string;
  search?: string;
  sortBy?: GrowthTowerSortBy;
  sortDirection?: 'asc' | 'desc';
  deletionScope?: GrowthTowerDeletionScope;
}
