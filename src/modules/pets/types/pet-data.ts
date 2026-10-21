export type PetDataStatus = 'ready' | 'not_ready';
export type PetSourceFilter = 'all' | 'merchant' | 'random';

export interface PetMapOption {
  mapId: string;
  mapName: string;
  mapVersion: string;
  fileModifiedAt: string | null;
  isLatest: boolean;
  status: PetDataStatus;
  petCount: number;
}

export interface PetBodyView {
  attackEnabled: boolean;
  health: string;
  armorType: string;
  armorValue: string;
  moveSpeed: string;
  attackDamage: string;
  attackType: string;
  attackInterval: string;
  attackRange: string;
  attackTargets: string;
}

export interface PetCandyLevelView {
  level: string;
  effect: string;
}

export interface PetTowerAssociationView {
  towerName: string;
  towerCategory: '英雄塔' | '成长塔';
  direction: '宠物强化塔' | '英雄强化宠物';
  effect: string;
  activationCondition: string;
  details: PetTowerAssociationDetailView[];
  needsManualReview: boolean;
}

export interface PetTowerAssociationDetailView {
  label: string;
  effect: string;
}

export interface PetSkillReviewView {
  configurationStatus?: 'read' | 'partial';
  missingParameters?: string[];
  tooltipConflict?: boolean;
  reviewReasons?: string[];
}

export interface PetView extends PetSkillReviewView {
  skillBranches?: PetSkillBranchView[];
  key: string;
  portraitKey: string;
  name: string;
  sourceType: '宠物商店' | '随机宠物';
  body: PetBodyView;
  skillName: string;
  effectStageLabel: string;
  ordinaryTalentEffect: string;
  candyLevels: PetCandyLevelView[];
  towerAssociations: PetTowerAssociationView[];
  conditionalEffect: string;
  candyEnhancesLinkedHero: false;
  needsManualReview: boolean;
}

export interface PetSkillBranchView extends PetSkillReviewView {
  abilityId: string;
  skillName: string;
  ordinaryTalentEffect: string;
  candyLevels: PetCandyLevelView[];
  conditionalEffect: string;
  needsManualReview: boolean;
}

export interface PetCandyStageView {
  level: string;
  randomChance: string;
  pity: string;
}

export interface PetCommonRulesView {
  ordinaryTalentRequired: boolean;
  maximumLevel: number | null;
  targetDeathChanceText: string;
  extraLevelChanceText: string;
  heroEffectNote: string;
  associationActivationNote: string;
  randomCaptureAssociationNote: string;
  stages: PetCandyStageView[];
}

export interface PetDataView {
  pets: PetView[];
  commonRules: PetCommonRulesView;
  summary: {
    petCount: number;
    merchantPetCount: number;
    randomPetCount: number;
    manualReviewCount: number;
  };
}
