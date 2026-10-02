import type { CommonFactLayerDocument } from './common-fact-layer.js';
import type { SnapshotIdentity } from './snapshot-identity.js';

export type DataCoverageStatus = 'confirmed' | 'partial' | 'unsupported' | 'unknown' | 'coverage_regression';
export type UnknownFactType = 'unknown_script_region' | 'unknown_binding' | 'unknown_object_behavior' | 'opaque_source_member' | 'unsupported_structure';
export interface UnknownFact {
  unknownFactId: string;
  snapshotId: string;
  identity: Record<string, unknown>;
  identityStatus: 'stable' | 'candidate';
  factType: UnknownFactType;
  canonicalClass: 'unknown_observation';
  knowledgeState: 'known' | 'unknown';
  valueState: 'observed_bytes' | 'unobserved';
  sourcePresence: 'present' | 'unknown';
  sourceEvidenceIds: string[];
  location: Record<string, unknown>;
  reason: string;
  coverageStatus: DataCoverageStatus;
  firstSeenSnapshot: string;
  relatedGapIds: string[];
  candidateRelation: { status: 'unresolved'; candidates: string[] };
  contentHash: string;
  semanticHash: string;
  structureHash: string;
  alphaEquivalentHash: string | null;
  alphaProof: boolean;
  assertions: {sourceExists: 'confirmed' | 'unknown'; gameplayEffect: 'unknown'};
  observedValue: unknown;
  resolution?: KnowledgeResolution;
}
export interface KnowledgeResolution {
  type: 'knowledge_gain';
  snapshotId: string;
  sourceSha256: string;
  knownFactIds: string[];
  evidenceIds: string[];
  reason: string;
  recordedAt: string;
}
export interface CoverageGap {
  gapId: string;
  category: 'unread' | 'unsupported' | 'unbound' | 'unexplained' | 'parse_regression';
  description: string;
  evidenceIds: string[];
  affectedScope: string;
  firstSeenSnapshot: string;
  baselineSnapshot: string | null;
  status: 'open' | 'resolved';
  resolutionHistory: KnowledgeResolution[];
}
export interface DataCoverageFactDocument {
  schemaVersion: 1;
  builderVersion: string;
  builderIdentity: {version: string; buildSha256: string; policy: string};
  canonicalExtension: 'unknown_observations';
  snapshotId: string;
  sourceSha256: string;
  parserIdentity: SnapshotIdentity | null;
  coverageRunId: string;
  sourceStatus: 'available' | 'partial';
  unknownFacts: UnknownFact[];
  coverageGaps: CoverageGap[];
  evidenceIds: string[];
  observationScope: 'static_source_observations_not_gameplay';
  generatedAt: string;
}
export interface CanonicalFactSnapshot {
  knownLayer: CommonFactLayerDocument | null;
  unknownLayer: DataCoverageFactDocument | null;
  unknownAvailability: 'available' | 'legacy_missing' | 'source_unavailable';
  issues: string[];
  identityEvidence?: Record<string,{text:string; rawHash:string; encoding:string}>;
  decodedEvidenceHashes?: Record<string,string>;
}

export type DataCoverageEventType = 'unknown_mechanic_added' | 'unknown_observation_removed' | 'unknown_mechanic_change' | 'coverage_regression' | 'knowledge_gain' | 'source_unavailable' | 'provenance_change' | 'technical_change' | 'identity_ambiguous';
export type CoverageReasonCode = 'source_missing'|'source_read_failed'|'source_identity_ambiguous'|'candidate_unresolved'|'member_repacked'|'function_renamed_candidate'|'owner_unresolved'|'coverage_artifact_missing'|'legacy_missing'|'integrity_failure';
export interface EquivalenceProof {
  proofType:string; ruleVersion:string; oldEvidenceIds:string[]; newEvidenceIds:string[];
  constraints:Record<string,boolean|string>; result:'proven';
}
export interface IdentityFeature {
  structuralFingerprintVersion:string; sourceFamily:string; context:string; arity:number|null;
  structuralHash:string; exactBodyHash:string|null; localHash:string|null; lexicalHash:string|null;
  functionId:string|null; calls:string[]; references:Array<{target:string; siteHash:string}>;
  dynamicRisk:boolean; verified:boolean; tokenCount:number;
}
export interface CandidatePool {
  poolId:string; factIds:string[]; reason:string; evidenceBasis:string[];
  scoreComponents:Record<string,string|number|boolean>;
}
export interface IdentityDisposition {
  oldFactId:string|null; newFactId:string|null; matchedIdentity:string;
  tier:'exact'|'relationship'|'structural'|'ambiguous';
  activePoolId?:string; deferredPoolId?:string; excludeActiveFromDeferred?:boolean;
  ambiguityReason?:string; proof?:EquivalenceProof;
}
export interface UnknownIdentityAudit {
  ruleVersion:string; structuralFingerprintVersion:string;
  features:Record<string,IdentityFeature>; dispositions:IdentityDisposition[];
  pools:Record<string,CandidatePool>; baselineFactIds:string[]; currentFactIds:string[];
  safetyRules:string[]; heuristicRules:string[];
  logicalCandidateRelations:number; activeCandidateRelations:number; deferredCandidateRelations:number;
  physicalCandidateIds:number;
  featureCatalogue?:{representation:'reconstructable_raw_evidence_reference';sha256:string;featureCount:number;verifiedCount:number;referenceCount:number;ruleVersion:string;baselineSnapshot:string;currentSnapshot:string};
}
export type DataCoverageChangeClass = 'unknown_change' | 'coverage_change' | 'knowledge_change' | 'provenance_change' | 'technical_change';
export interface DataCoverageEvent {
  eventId: string;
  type: DataCoverageEventType;
  changeClass: DataCoverageChangeClass;
  gameplayDirection: 'unknown';
  gameplayEffectConfirmed: false;
  factId: string;
  baselineFactId: string | null;
  currentFactId: string | null;
  candidateRelation: string[];
  candidateSetId?: string;
  sourceEvidenceIds: string[];
  relatedGapIds: string[];
  reason: string;
  title: string;
  knowledgeScope?: 'discovery' | 'interpretation';
  reasonCode?:CoverageReasonCode;
  attentionPriority?:'critical'|'high'|'medium'|'low'|'informational';
  equivalenceProof?:EquivalenceProof;
  lineage?:{matchedIdentity:string; oldFactIds:string[]; newFactIds:string[]; matchTier:string};
  activePoolId?:string;
  deferredPoolId?:string;
  baselineContextFactIds?:string[];
}
export interface DataCoverageComparisonReport {
  schemaVersion: 1;
  baselineSnapshot: string;
  currentSnapshot: string;
  availability: 'available' | 'partial' | 'source_unavailable';
  events: DataCoverageEvent[];
  summary: {total: number; byType: Record<DataCoverageEventType,number>; gameplayChanges: 0};
  comparisonGaps: CoverageGap[];
  candidateSets?: Record<string,string[]>;
  issues: string[];
  identityAudit?:UnknownIdentityAudit;
}
