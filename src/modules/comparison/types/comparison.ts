export type PlayerTowerCategory = '英雄塔' | '成长塔';
export type ComparisonChangeKind = 'added' | 'removed' | 'modified' | 'uncertain';
export type PlayerChangeDirection = 'buff' | 'nerf' | 'mixed' | 'neutral';
export type TowerComparisonStatus = ComparisonChangeKind | 'unchanged';

export interface PlayerFieldChange {
  scope: '塔' | '技能';
  skillName: string | null;
  field: string;
  oldValue: string;
  newValue: string;
  kind: ComparisonChangeKind;
  direction: PlayerChangeDirection;
  note: string | null;
}

export interface PlayerTowerComparison {
  towerName: string;
  category: PlayerTowerCategory;
  status: TowerComparisonStatus;
  changes: PlayerFieldChange[];
}

export interface TowerComparisonSummary {
  total: number;
  added: number;
  removed: number;
  modified: number;
  uncertain: number;
  unchanged: number;
}

export interface TowerComparisonReport {
  baselineLabel: string;
  currentLabel: string;
  summary: TowerComparisonSummary;
  towers: PlayerTowerComparison[];
}

export type MonsterComparisonStatus = 'added' | 'removed' | 'modified' | 'unchanged';
export type MonsterDataScope = '波次怪物' | '兽王宝宝' | '伏魔宝宝';

export interface MonsterFieldChange {
  field: string;
  oldValue: string;
  newValue: string;
  kind?: 'added' | 'removed' | 'modified';
}

export interface PlayerMonsterComparison {
  key: string;
  monsterName: string;
  appearsInWaves: number[];
  dataScopes: MonsterDataScope[];
  status: MonsterComparisonStatus;
  changes: MonsterFieldChange[];
}

export interface MonsterComparisonSummary {
  baselineTotal: number;
  currentTotal: number;
  comparable: number;
  added: number;
  removed: number;
  modified: number;
  unchanged: number;
}

export interface MonsterComparisonReport {
  summary: MonsterComparisonSummary;
  monsters: PlayerMonsterComparison[];
}

export type ClassifiedTowerComparisonCategoryId =
  | 'original'
  | 'alternative'
  | 'aura'
  | 'divine'
  | 'support'
  | 'unclassified';

export interface ClassifiedTowerFieldChange {
  subjectName: string;
  field: string;
  oldValue: string;
  newValue: string;
  kind: ComparisonChangeKind;
  direction: PlayerChangeDirection;
}

export interface ClassifiedTowerComparison {
  categoryId: ClassifiedTowerComparisonCategoryId;
  categoryLabel: string;
  towerName: string;
  subgroup: string;
  status: TowerComparisonStatus;
  changes: ClassifiedTowerFieldChange[];
}

export interface ClassifiedTowerComparisonReport {
  summary: ClassifiedTowerComparisonSummary;
  towers: ClassifiedTowerComparison[];
}

export interface ClassifiedTowerComparisonSummary extends TowerComparisonSummary {
  coverageOnly: number;
}

export type AnnouncementCheckStatus =
  | 'matched'
  | 'carried_over'
  | 'mentioned_no_change'
  | 'unresolved';

export interface AnnouncementActualChange {
  entityType: PlayerTowerCategory | '怪物';
  entityName: string;
  skillName: string | null;
  field: string;
  oldValue: string;
  newValue: string;
}

export interface AnnouncementCheck {
  index: number;
  text: string;
  status: AnnouncementCheckStatus;
  mentionedEntities: string[];
  actualChanges: AnnouncementActualChange[];
}

export interface AnnouncementAudit {
  noticeFound: boolean;
  title: string | null;
  rawText: string;
  isLikelyAdjacentVersion: boolean;
  checks: AnnouncementCheck[];
  unannouncedTowerNames: string[];
  unannouncedMonsterNames: string[];
  actualComparisonPreserved: true;
}

export interface MapComparisonReport extends TowerComparisonReport {
  monsterSummary: MonsterComparisonSummary;
  monsters: PlayerMonsterComparison[];
  classifiedTowerSummary: ClassifiedTowerComparisonSummary;
  classifiedTowers: ClassifiedTowerComparison[];
  announcementAudit: AnnouncementAudit;
}

export interface ComparisonRequest {
  baselineMapId: string;
  currentMapId: string;
}

export interface ComparableMapOption {
  mapId: string;
  mapName: string;
  version: string;
  fileModifiedAt: string | null;
  isLatest: boolean;
  status: 'not_parsed' | 'parsing' | 'ready' | 'needs_review' | 'failed';
  parsedAt: string | null;
  isArchived?: boolean;
  isInternalBaseline?: boolean;
}
