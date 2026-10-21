export type MonsterDataStatus = 'ready' | 'not_ready';
export type MonsterViewTab = 'waves' | 'beastmaster' | 'fumo';
export type MonsterWaveScope = 'all' | 'special';
export type MonsterPetBasicAttackStatus = 'attacks' | 'wandering' | 'chance_wandering';

export interface MonsterPetBasicAttackView {
  status: MonsterPetBasicAttackStatus;
  label: '' | '逛街' | '概率逛街';
}

export interface MonsterMapOption {
  mapId: string;
  mapName: string;
  mapVersion: string;
  fileModifiedAt: string | null;
  isLatest: boolean;
  status: MonsterDataStatus;
  waveCount: number;
  monsterCount: number;
}

export interface MonsterAttackForm {
  key: string;
  label: string;
  damage: string;
  attackType: string;
  interval: string;
  range: string;
  targetText: string;
  weaponType: string;
  enabledState: string;
  isDisplayed: boolean;
  needsManualReview: boolean;
  notes: string;
  operationalStatus: string;
  operationalStatusText: string;
}

export interface MonsterScriptDamageEffect {
  centerText?: string;
  scalingText?: string;
  formula: string;
  levelDamageText: string;
  attackType: string;
  damageType: string;
  condition: string;
  areaText: string;
  delayText: string;
}

export interface MonsterAbilityView {
  key: string;
  name: string;
  description: string;
  actualEffectText: string;
  tooltipNote: string;
  relationText: string;
  nativeDamageTypeText: string;
  nativeDamageBehaviorText: string;
  nativeDamageSourceText: string;
  levelCount: number;
  cooldownText: string;
  rangeText: string;
  areaText: string;
  durationText: string;
  targetText: string;
  scriptDamageEffects: MonsterScriptDamageEffect[];
  needsManualReview: boolean;
  configurationKind?: 'native_upgrade_link' | 'ability_object_parameters';
  sourceRequirements?: string;
  sourceParameters?: Record<string, string>;
  reviewReasons?: string[];
}

export interface MonsterPetAttackVariant {
  key: string;
  label: string;
  chanceText: string;
  attackForms: MonsterAttackForm[];
  notes: string;
}

export interface MonsterSkillCastTiming {
  castPoint: string;
  castBackswing: string;
}

export interface MonsterPlayerStats {
  key: string;
  name: string;
  isSpecialMonster: boolean;
  level: string;
  health: string;
  armorValue: string;
  armorType: string;
  moveSpeed: string;
  attackForms: MonsterAttackForm[];
  needsManualReview: boolean;
  notes: string;
}

export interface WaveMonsterView extends MonsterPlayerStats {
  petBasicAttack: MonsterPetBasicAttackView;
  appearance: string;
  appearanceChanceText: string;
  capturable: boolean;
  captureText: string;
}

export interface MonsterWaveView {
  key: string;
  waveNumber: number;
  label: string;
  isBoss: boolean;
  scenarioLabel: string | null;
  monsters: WaveMonsterView[];
}

export interface PetMonsterView extends MonsterPlayerStats {
  petBasicAttack: MonsterPetBasicAttackView;
  appearsInWaves: number[];
  skillCastTiming: MonsterSkillCastTiming;
  retainedAbilities: MonsterAbilityView[];
  skills: MonsterPetSkillView[];
  petAttackVariants: MonsterPetAttackVariant[];
}

export type MonsterPetSkillType = 'fixed' | 'extra' | 'random' | 'pending';

export interface MonsterPetSkillView {
  key: string;
  type: MonsterPetSkillType;
  typeLabel: string;
  chanceText: string;
  effectText: string;
  distinctSkillChanceText: string;
  sourceText: string;
  confirmationText: string;
  ability: MonsterAbilityView;
  needsManualReview: boolean;
}

export interface MonsterRandomSkillView {
  key: string;
  name: string;
  chanceText: string;
  description: string;
  abilities: MonsterAbilityView[];
  needsManualReview: boolean;
}

export interface MonsterRandomTalentView {
  key: string;
  name: string;
  effect: string;
  chanceText: string;
  needsManualReview: boolean;
}

export interface MonsterConditionalBonusSkillView {
  key: string;
  targetName: string;
  targetScopeText: string;
  abilityName: string;
  chanceText: string;
  effectText: string;
  distinctSkillChanceText: string;
  ability: MonsterAbilityView;
  needsManualReview: boolean;
}

export interface MonsterCaptureRuleView {
  name: string;
  tooltip: string;
  boundTowerNames: string[];
  maximumTargetLevel: number|null;
  randomPoolRead?: boolean;
  maximumPets: number|null;
  randomSkills: MonsterRandomSkillView[];
  conditionalBonusSkills: MonsterConditionalBonusSkillView[];
  randomTalents: MonsterRandomTalentView[];
  commonTraits: string[];
  captureCostText: string;
  upkeepText: string;
  growthText: string;
  statScalingText: string;
  controlText: string;
  attackChoiceText: string;
  baseAttackNote: string;
  needsManualReview: boolean;
}

export interface MonsterDataView {
  mapSha256: string;
  waves: MonsterWaveView[];
  beastmasterPets: PetMonsterView[];
  fumoPets: PetMonsterView[];
  captureRules: {
    beastmaster: MonsterCaptureRuleView;
    fumo: MonsterCaptureRuleView;
  };
  summary: {
    waveCount: number;
    scenarioCount: number;
    waveMonsterRecordCount: number;
    uniqueMonsterCount: number;
    beastmasterPetCount: number;
    fumoPetCount: number;
    multiAttackMonsterCount: number;
    petWithRetainedAbilityCount: number;
    retainedAbilityBindingCount: number;
    randomizedPetAttackVariantCount: number;
  };
}
