import type {
  CommonFactComparisonClass,
  CommonFactDisplayPolicy,
  CommonFactStatus,
} from '@/shared/types/common-fact-layer.js';
import type { ChangeAssessment } from '../utils/change-assessment.js';

export type PlayerTowerCategory = '英雄塔' | '成长塔';
export type ComparisonChangeKind = 'added' | 'removed' | 'modified' | 'uncertain';
export type PlayerChangeDirection = 'buff' | 'nerf' | 'mixed' | 'neutral';
export type TowerComparisonStatus = ComparisonChangeKind | 'unchanged';

export interface PlayerFieldChange {
  assessment?: ChangeAssessment;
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
  assessment?: ChangeAssessment;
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
  ruleModified?: number;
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
  assessment?: ChangeAssessment;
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
  | 'partially_matched'
  | 'carried_over'
  | 'mentioned_no_change'
  | 'unresolved';

export interface AnnouncementActualChange {
  entityType: PlayerTowerCategory | '分类塔' | '怪物' | '系统规则';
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

export type CommonFactComparisonAvailability = 'complete' | 'partial' | 'legacy';
export type CommonFactChangeKind = 'added' | 'removed' | 'modified';
export type CommonFactChangeCertainty = 'confirmed' | 'uncertain';

export interface CommonFactValueChange {
  factId: string;
  subjectKind: 'entity' | 'relation';
  subjectId: string;
  subjectType: string;
  subjectName: string;
  fieldPath: string;
  kind: CommonFactChangeKind;
  certainty: CommonFactChangeCertainty;
  comparisonClass: CommonFactComparisonClass;
  displayPolicy: CommonFactDisplayPolicy;
  baselineStatus: CommonFactStatus | null;
  currentStatus: CommonFactStatus | null;
  oldValue?: unknown;
  newValue?: unknown;
  sourceArtifactIds: string[];
}

export interface CommonFactStructureChange {
  recordType: 'entity' | 'relation';
  recordId: string;
  kind: CommonFactChangeKind;
  certainty: CommonFactChangeCertainty;
  oldValue?: unknown;
  newValue?: unknown;
  sourceArtifactIds: string[];
}

export type CommonFactArtifactCoverageStatus =
  | 'unchanged'
  | 'covered'
  | 'unresolved';

export interface CommonFactArtifactChange {
  artifactId: string;
  path: string;
  kind: CommonFactChangeKind | 'unchanged';
  coverageStatus: CommonFactArtifactCoverageStatus;
  rawChangeCount: number;
  semanticChangeCount: number;
}

export interface CommonFactComparisonSummary {
  comparableFacts: number;
  added: number;
  removed: number;
  modified: number;
  uncertain: number;
  rawChanges: number;
  semanticChanges: number;
  structureChanges: number;
  changedArtifacts: number;
  unresolvedArtifacts: number;
}

export interface CommonFactComparisonReport {
  availability: CommonFactComparisonAvailability;
  coverageComplete: boolean;
  summary: CommonFactComparisonSummary;
  changes: CommonFactValueChange[];
  rawChanges: CommonFactValueChange[];
  structureChanges: CommonFactStructureChange[];
  artifacts: CommonFactArtifactChange[];
  issues: string[];
}

export type CommonFactDomainId =
  | 'hero_tower'
  | 'growth_tower'
  | 'classified_tower'
  | 'monster'
  | 'pet'
  | 'unassigned';

export interface CommonFactDomainChange {
  assessment?: ChangeAssessment;
  id: string;
  domain: CommonFactDomainId;
  ownerId: string;
  ownerName: string;
  subjectName: string;
  field: string;
  sourceFieldPath: string;
  oldValue: string;
  newValue: string;
  kind: CommonFactChangeKind;
  certainty: CommonFactChangeCertainty;
}

export interface CommonFactDomainGroup {
  domain: CommonFactDomainId;
  ownerId: string;
  ownerName: string;
  changes: CommonFactDomainChange[];
}

export interface CommonFactDomainCoverageSummary {
  translated: number;
  alreadyDisplayed: number;
  supplemental: number;
  uncertain: number;
  unassigned: number;
  rawChanges: number;
  byDomain: Record<CommonFactDomainId, number>;
}

export interface CommonFactDomainCoverageReport {
  availability: CommonFactComparisonAvailability;
  coverageComplete: boolean;
  summary: CommonFactDomainCoverageSummary;
  groups: CommonFactDomainGroup[];
  issues: string[];
}

export interface MapComparisonReport extends TowerComparisonReport {
  monsterSummary: MonsterComparisonSummary;
  monsters: PlayerMonsterComparison[];
  classifiedTowerSummary: ClassifiedTowerComparisonSummary;
  classifiedTowers: ClassifiedTowerComparison[];
  announcementAudit: AnnouncementAudit;
  commonFactComparison?: CommonFactComparisonReport;
  commonFactDomainCoverage?: CommonFactDomainCoverageReport;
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
