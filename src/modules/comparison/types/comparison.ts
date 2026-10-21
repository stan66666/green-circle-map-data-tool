import type {
  CommonFactComparisonClass,
  CommonFactDisplayPolicy,
  CommonFactStatus,
} from '@/shared/types/common-fact-layer.js';
import type { ChangeAssessment } from '../utils/change-assessment.js';

export type PlayerTowerCategory = '英雄塔' | '成长塔';
export type ComparisonChangeKind = 'added' | 'removed' | 'modified' | 'uncertain';
export type PlayerChangeDirection = 'buff' | 'nerf' | 'mixed' | 'neutral' | 'unknown';
export type TowerComparisonStatus = ComparisonChangeKind | 'unchanged';

export interface PlayerFieldIdentity {
  mechanicId?: string;
  formId?: string;
  levelId?: string;
  variantId?: string;
  entityId: string;
  skillId: string | null;
  skillIds?: string[];
  fieldId: string;
  sources?: Array<{
    side: 'baseline' | 'current';
    abilityId: string;
    sourceFile: string;
    sourceLine: string;
    sourceType: string;
    rawField: string;
  }>;
}

export interface SourceChangeProof {
 configuredUnitPresence?:{objectId:string;baseline:import('@/modules/maps/services/source-field-witness.js').UnitPresenceWitness;current:import('@/modules/maps/services/source-field-witness.js').UnitPresenceWitness;scope:'unit_object_configuration_only';runtimeCertified:false};
 captureDeclaration?:{targetUnitId:string;captureAbilityId:string;abilityId:string;scope:'declared_trigger_and_literal_branch_not_runtime';exclusiveSpellGateCertified:false;runtimeCertified:false};
 configuredMembership?:{added:string[];removed:string[];baselineNames:import('@/modules/maps/services/source-field-witness.js').FieldWitness[];currentNames:import('@/modules/maps/services/source-field-witness.js').FieldWitness[];scope:'explicit_unit_abilList_membership';runtimeCertified:false};
 configuredAbility?:{abilityId:string;baselineMembership:import('@/modules/maps/services/source-field-witness.js').FieldWitness;currentMembership:import('@/modules/maps/services/source-field-witness.js').FieldWitness;baselineLevelCount:import('@/modules/maps/services/source-field-witness.js').FieldWitness;currentLevelCount:import('@/modules/maps/services/source-field-witness.js').FieldWitness;baselineNames:import('@/modules/maps/services/source-field-witness.js').FieldWitness[];currentNames:import('@/modules/maps/services/source-field-witness.js').FieldWitness[];scope:'explicit_unit_abilList';runtimeCertified:false};
 calculation?:{kind:'configured_dice_bounds';expression:'minimum=base+dice; maximum=base+dice*sides';runtimeCertified:false};
 scope:'raw_attribute'|'map_text'|'mechanic_formula'|'script_declaration';
 baseline:import('@/modules/maps/services/source-field-witness.js').FieldWitness[];
 current:import('@/modules/maps/services/source-field-witness.js').FieldWitness[];
 runtimeEffect:'unknown';
}
export interface SourceValidationSummary {
 confirmed:number;pending:number;parserCorrections:number;blockedCandidates:number;
 corrections:Array<{identity?:PlayerFieldIdentity;towerName:string;field:string;reason:string;oldValue:string;newValue:string;baseline:import('@/modules/maps/services/source-field-witness.js').FieldWitness[];current:import('@/modules/maps/services/source-field-witness.js').FieldWitness[]}>;
}
export interface PlayerFieldChange {
 sourceProof?:SourceChangeProof;
  engineBinding?: { abilityId: string; engineFields: string[] };
  evidenceKind?: 'map_description' | 'source_data';
  sourceTextChange?: 'observed';
  runtimeEffectState?: 'unknown' | 'scalar_field_known';
  semanticEventId?: string;
  projectionOf?: string;
  assessment?: ChangeAssessment;
  identity?: PlayerFieldIdentity;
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
  semanticProjections?: PlayerFieldChange[];
  rawCandidateCount?: number;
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
  identity?: {entityId:string;fieldId:string};
  sourceProof?: PlayerFieldChange['sourceProof'];
  runtimeEffectState?: 'unknown';
  note?: string;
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
 sourceProof?:SourceChangeProof;
 note?:string|null;
  assessment?: ChangeAssessment;
  identity?: { entityId: string; fieldId: string };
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
  runtimeEffectState?: 'unknown' | 'scalar_field_known';
  semanticEventId?: string;
  lineageRole?: 'canonical' | 'projection' | 'aggregate' | 'raw';
  derivedFrom?: string[];
  assessment?: ChangeAssessment;
  evidenceAxis?: 'source_change' | 'description_change' | 'knowledge_change' | 'provenance_change' | 'unknown';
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
  rawCandidates?: number;
  needsReview?: number;
  explanationDowngrades?: number;
  descriptionChanges?: number;
  /** Compatibility metric; not a count of unique gameplay mechanisms. */
  legacySemanticChanges?: number;
  gameplaySemanticChanges?: number;
  projectionChanges?: number;
  provenanceChanges?: number;
  knowledgeEvents?: number;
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
  descriptionChanges?: CommonFactValueChange[];
  legacySummary?: CommonFactComparisonSummary;
  legacyChanges?: CommonFactValueChange[];
  projections?: CommonFactValueChange[];
  provenanceChanges?: CommonFactValueChange[];
  knowledgeEvents?: ComparisonKnowledgeEvent[];
  knownCoverage?: KnownCoverageSummary;
  availability: CommonFactComparisonAvailability;
  coverageComplete: boolean;
  summary: CommonFactComparisonSummary;
  changes: CommonFactValueChange[];
  rawChanges: CommonFactValueChange[];
  structureChanges: CommonFactStructureChange[];
  artifacts: CommonFactArtifactChange[];
  issues: string[];
}

export interface ComparisonKnowledgeEvent {
  factId: string;
  type: 'PARSER_COVERAGE_REGRESSION' | 'KNOWLEDGE_GAIN' | 'KNOWLEDGE_STATUS_CHANGE' | 'SOURCE_PRESENCE_UNPROVEN' | 'UNINTERPRETED_SOURCE_CHANGE';
  baselineState: string;
  currentState: string;
  gameplayDirection: 'unknown';
  oldValue?: unknown;
  newValue?: unknown;
}

export interface KnownCoverageSummary {
  scope: 'normalized_runtime_artifacts';
  originalMapCoverageComplete: false;
  runtimeArtifactCoverageComplete: boolean;
  baselineSnapshotIdentity: 'verified' | 'legacy_unverified';
  currentSnapshotIdentity: 'verified' | 'legacy_unverified';
  knownFacts: number;
  uncertainFacts: number;
  coverageRegressions: number;
  unknownRegions: string[];
}

export type CommonFactDomainId =
  | 'hero_tower'
  | 'growth_tower'
  | 'classified_tower'
  | 'monster'
  | 'pet'
  | 'unassigned';

export interface CommonFactDomainChange {
  sourceValidation?:{classification:'parser_correction'|'needs_review'|'confirmed_change';reason:string;originalAssessment?:ChangeAssessment;originalCertainty:CommonFactChangeCertainty};
  stableBinding?: string;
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
  /** Identity of a completed application result, not an evidence attestation. */
  resultIdentity?:string;
  hasUnresolvedMechanicDifferences?:boolean;
  sourceComparisonMode?:{reader:'original-source-1';baselineParser:string;currentParser:string;derivedFactsDisabled:true;historyPreserved:true};
  sourceReconciliation?:import('../services/source-change-reconciliation.js').SourceChangeReconciliation;
 sourceValidation?:SourceValidationSummary;
  mechanicComparison?: import('@/shared/types/mechanic-fact.js').MechanicComparisonReport & {nativeSourceComparison?:import('@/shared/types/mechanic-fact.js').MechanicComparisonReport;interpretationScope?:'independent_tower_reconstruction';nativeInputCounts?:{baseline:number|null;current:number|null}};
  dataCoverageComparison?: import('@/shared/types/data-coverage.js').DataCoverageComparisonReport;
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
