export type ClassifiedTowerCategoryId =
  | 'original'
  | 'alternative'
  | 'aura'
  | 'divine'
  | 'support'
  | 'unclassified';

export type ClassifiedTowerDataStatus = 'ready' | 'not_ready';

export interface ClassifiedTowerMapOption {
  mapId: string;
  mapName: string;
  mapVersion: string;
  fileModifiedAt: string | null;
  isLatest: boolean;
  status: ClassifiedTowerDataStatus;
}

export interface ClassifiedTowerBodyLevel {
  level: string;
  attack: string;
  attackType: string;
  attackInterval: string;
  range: string;
  cost: string;
}

export interface ClassifiedTowerSkill {
  sourceDetails?: string;
  key: string;
  name: string;
  scope: string;
  effect: string;
  levelOne: string;
  maximum: string;
  talents: string;
  damage: string;
  damageType: string;
  cooldown: string;
  range: string;
  probability: string;
  trigger: string;
  restrictions: string;
}

export interface ClassifiedTower {
  reconstruction?:import('@/shared/types/reconstruction-tower-view.js').ReconstructionTowerView;
  key: string;
  internalId?: string;
  name: string;
  subgroup: string;
  bodyLevels: ClassifiedTowerBodyLevel[];
  skills: ClassifiedTowerSkill[];
}

export interface ClassifiedTowerInteraction {
  key: string;
  name: string;
  requirements: string[];
  result: string;
  effect: string;
}

export interface ClassifiedTowerCategory {
  id: ClassifiedTowerCategoryId;
  label: string;
  towerCount: number;
  towers: ClassifiedTower[];
  interactions: ClassifiedTowerInteraction[];
}

export interface ClassifiedTowerDataView {
  mapSha256: string;
  sourceMode: 'verified_audit' | 'parsed_profile';
  inventory?: {
    isComplete: boolean;
    parserVersion: string;
    profileSchemaVersion: number;
    declaredTowerCount: number;
    actualTowerCount: number;
  };
  categories: ClassifiedTowerCategory[];
  summary: {
    primaryTowerCount: number;
    displayTowerCount: number;
    categoryCount: number;
  };
}
