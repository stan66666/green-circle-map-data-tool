export interface HeroTower {
  id: string;
  mapId: string;
  mapName: string;
  mapVersion: string;
  internalId: string | null;
  legacyId: string | null;
  identityKey: string;
  heroName: string;
  heroType: string;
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

export type HeroTowerDeletionScope = 'active' | 'withDeleted' | 'deletedOnly';

export interface HeroTowerInput {
  mapId: string;
  internalId?: string | null;
  legacyId?: string | null;
  heroName: string;
  heroType: string;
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

export interface PersistedHeroTowerInput extends Omit<HeroTowerInput, 'skillData'> {
  id: string;
  identityKey: string;
  skillData: Record<string, unknown>;
  timestamp: string;
}

export type HeroTowerSortBy =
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

export interface HeroTowerQuery {
  mapId?: string;
  search?: string;
  sortBy?: HeroTowerSortBy;
  sortDirection?: 'asc' | 'desc';
  deletionScope?: HeroTowerDeletionScope;
}
