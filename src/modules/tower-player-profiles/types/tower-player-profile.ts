export type TowerPlayerCategory = 'hero' | 'growth';

export interface TowerPlayerProfileRequest {
  mapHash: string;
  category: TowerPlayerCategory;
  towerId: string;
}

export interface TowerPlayerStats {
  type: string;
  level: string;
  cost: string;
  life: string;
  armor: string;
  attack: string;
  attackType: string;
  attackInterval: string;
  range: string;
  description: string;
}

export interface TowerPlayerSkill {
  reviewedCalculationRows?: TowerPlayerSkillDetailRow[];
  mapDataRows?: TowerPlayerSkillDetailRow[];
  mapData?: TowerPlayerSkillMapData;
  reviewNotes?: string[];
  name: string;
  relatedNames: string[];
  summaryLines: string[];
  detailRows?: TowerPlayerSkillDetailRow[];
  descriptions: string[];
  effect: string;
  damage: string;
  damageType: string;
  cooldown: string;
  range: string;
  probability: string;
  trigger: string;
  levels: TowerPlayerSkillLevel[];
  fiveElementBranches?: TowerPlayerFiveElementBranch[];
}

export type TowerPlayerFiveElement = '金' | '木' | '水' | '火' | '土';

export interface TowerPlayerFiveElementBranch {
  element: TowerPlayerFiveElement;
  name: string;
  levels: TowerPlayerSkillLevel[];
}

export interface TowerPlayerSkillDetailRow {
  label: string;
  value: string;
}

export interface TowerPlayerSkillLevelMapData {
  key: string;
  label: string;
  rows: TowerPlayerSkillDetailRow[];
}

export interface TowerPlayerSkillMapData {
  perLevel: TowerPlayerSkillLevelMapData[];
  shared: TowerPlayerSkillDetailRow[];
  allLevelOverview: TowerPlayerSkillDetailRow[];
}

export interface TowerPlayerSkillLevel {
  key: string;
  label: string;
  summaryLines: string[];
  descriptions: string[];
  effect: string;
  damage: string;
  damageType: string;
  cooldown: string;
  range: string;
  probability: string;
  trigger: string;
}

export interface TowerPlayerProfile {
  reconstruction?:import('@/shared/types/reconstruction-tower-view.js').ReconstructionTowerView;
  towerName: string;
  towerType: string;
  directOnly: boolean;
  directOnlyNote: string;
  stats: TowerPlayerStats;
  skills: TowerPlayerSkill[];
}
