import type { DataCoverageStatus } from './data-coverage.js';
import type { SnapshotIdentity } from './snapshot-identity.js';

export type MechanicOperationType = 'damage'|'heal'|'armor_change'|'attack_speed_change'|'movement_speed_change'|'resource_change'|'unit_spawn'|'unit_remove'|'ability_add'|'ability_remove'|'status_apply'|'status_remove'|'item_grant'|'item_remove'|'variable_write'|'random_select'|'conditional_branch'|'unknown_operation';
export type MechanicConditionType = 'unit_type'|'owner_player'|'hero_tower_monster'|'level'|'ability_level'|'probability'|'hp_threshold'|'distance_range'|'status_presence'|'wave'|'difficulty'|'resource_threshold'|'boolean_branch'|'unknown_condition';
export interface MechanicRuleIdentity {ruleIdentity:string;ruleVersion:string;policy:string}
export interface MechanicResolution {
  resolutionId:string;oldUnknownId:string;newMechanicId:string;evidenceIds:string[];
  ruleIdentity:string;ruleVersion:string;coverageStatus:DataCoverageStatus;proof:Record<string,unknown>;
}
export interface MechanicFact {
  mechanicId:string;snapshotId:string;subjectId:string;mechanicType:string;
  trigger:string[];conditions:Array<{conditionType:MechanicConditionType;expression:unknown;tokens:string[];branch:string;nesting:number;coverageStatus:DataCoverageStatus}>;
  target:string[];operations:Array<{operationType:MechanicOperationType;native:string;arguments:string[][];sequence:number}>;
  executionOrder:'unknown'|'partial'|'confirmed';formula:unknown;parameters:unknown[];
  dependencyFactIds:string[];dependencyMechanicIds:string[];sourceEvidenceIds:string[];
  lineage:{canonicalFactIds:string[];functionIds:string[];ruleIdentity:string;evidenceIds:string[];sourceLocation:Record<string,number>};
  coverageStatus:DataCoverageStatus;confidence:string;playerEffectState:'confirmed'|'partial'|'unknown'|'not_applicable';
  resolutionRefs:string[];ruleIdentity:string;ruleVersion:string;applicability:Record<string,unknown>;
  identityStatus:'structurally_unique'|'ambiguous';comparisonAnchor:string;structuralContext:string;functionName:string;sourceMember:string;
}
export interface MechanicFactDocument {
  reconstructionInput?: {snapshotId:string;originalMapSha256:string;inputManifestSha256:string;adapterRevision:string};
  schemaVersion:1;snapshotId:string;sourceSha256:string;sourceParserIdentity:SnapshotIdentity|null;
  ruleIdentity:MechanicRuleIdentity;unknownGraphSha256:string;coverageRunId:string;sourceEvidenceIds:string[];
  staticGraph:{functions:Array<Record<string,unknown>>;callEdges:Array<Record<string,unknown>>;triggerRelations:Array<Record<string,unknown>>;triggerNodes:Array<Record<string,unknown>>;globals:Array<Record<string,unknown>>;unknownFacts:Array<Record<string,unknown>>;[key:string]:unknown};
  mechanics:MechanicFact[];resolutions:MechanicResolution[];
  operationCatalogue:Array<{operationId:string;operationType:MechanicOperationType;native:string;functionId:string;sourceEvidenceIds:string[];canonicalFactIds:string[];sourceLocation:{line:number;tokenIndex:number};conditionSetId:string|null;sequence:number;argumentSourceRef:string}>;
  conditionPool:Record<string,unknown>;
  reconciliation:Array<{oldUnknownId:string;disposition:'retained_unknown'|'resolved_to_mechanic'|'partial_mechanic'|'identity_ambiguous'|'unsupported'|'source_unavailable';resolutionIds:string[];newMechanicIds:string[];evidenceIds:string[];relatedGapIds:string[];originalRetained:true;originalContentHash:string}>;
  domains:Record<string,Array<Record<string,unknown>>>;coverageStatus:DataCoverageStatus;
  observationScope:'conditional_static_mechanics_not_runtime_simulation';metrics:Record<string,number>;
}
export interface MechanicSnapshot {availability:'available'|'legacy_missing'|'source_unavailable';document:MechanicFactDocument|null;issues:string[]}
export interface MechanicComparisonSnapshot {
  availability:MechanicSnapshot['availability'];
  document:Pick<MechanicFactDocument,'schemaVersion'|'snapshotId'|'sourceSha256'|'ruleIdentity'|'mechanics'>|null;
  issues:string[];projection:'comparison_facts_only';
}
export interface MechanicComparisonEvent {
  eventId:string;type:'mechanic_change'|'knowledge_gain'|'coverage_regression'|'source_unavailable'|'identity_ambiguous'|'provenance_change';
  oldMechanicId:string|null;newMechanicId:string|null;changedFields:string[];
  direction:'unknown'|'buff'|'nerf';gameplayEffectConfirmed:boolean;
  sourceEvidenceIds:{old:string[];current:string[]};dependencyFactIds:string[];resolutionRefs:string[];
  ruleIdentities:{old:string|null;current:string|null};reason:string;
  sourceChanged:boolean;knowledgeChanged:boolean;
  newlyDiscoveredGameplayChange?:{code:'NEWLY_DISCOVERED_GAMEPLAY_CHANGE';oldBehavior:unknown;newBehavior:unknown;sourceProof:unknown;whyPreviouslyMissed:string};
}
export interface MechanicComparisonReport {
  schemaVersion:1;baselineSnapshotId:string|null;currentSnapshotId:string|null;events:MechanicComparisonEvent[];
  summary:{mechanicChanges:number;knowledgeGains:number;coverageRegressions:number;unknownDirections:number;newlyDiscoveredGameplayChanges:number};
  legacyGameplayProjection:'unchanged';issues:string[];
}
