export type CommonFactStatus =
  | 'confirmed'
  | 'inferred'
  | 'conflicting'
  | 'unresolved'
  | 'unsupported';

export type CommonFactComparisonClass = 'player' | 'structural' | 'technical';
export type CommonFactDisplayPolicy = 'summary' | 'detail' | 'hidden';

export interface CommonFactSourceArtifact {
  id: string;
  kind: 'tower_module' | 'monster_repository' | 'pet_repository';
  path: string;
  sha256: string;
  comparableSha256: string;
  sourceId: string;
  rawFactCount?: number;
}

export interface CommonFactSource {
  originalMapSha256?: string;
  locator?: Record<string, unknown>;
  id: string;
  sourceType: string;
  sourceFile: string;
  sourceLine: string;
  rawField: string;
  evidenceId: string;
}

export interface CommonFactEntity {
  id: string;
  kind: string;
  nativeId: string;
  name: string;
  aliases: string[];
  roles: string[];
  status: CommonFactStatus;
  sourceIds: string[];
}

export interface CommonFactRelation {
  id: string;
  type: string;
  fromEntityId: string;
  toEntityId: string;
  qualifier: string;
  status: CommonFactStatus;
  sourceIds: string[];
}

export interface ScriptOperandProof {
  state: 'proven' | 'unknown';
  canonical?: unknown;
  reason?: string;
  rule?: string;
}
export interface CommonFactRecord {
  reconstructionOrigin?: import('./reconstruction.js').ReconstructionOrigin;
  reviewedExecution?: { mapSha256: string; sourceIds: string[] };
  semanticProof?: { ruleVersion: string; sourceSha256: string; evidenceId: string | null; scriptHash: string | null; operands: Record<string, ScriptOperandProof> };
  knowledgeState?: 'known' | 'empty' | 'unknown' | 'not_applicable';
  sourcePresence?: { state: 'present' | 'absent' | 'unknown'; evidenceId: string };
  lineage?: { semanticEventId: string; role: 'canonical' | 'projection' | 'aggregate' | 'raw'; derivedFrom: string[]; proof: string };
  id: string;
  subjectKind: 'entity' | 'relation';
  subjectId: string;
  fieldPath: string;
  valueType: 'null' | 'boolean' | 'integer' | 'number' | 'string' | 'array' | 'object' | 'multiple';
  status: CommonFactStatus;
  comparable: boolean;
  comparisonClass: CommonFactComparisonClass;
  displayPolicy: CommonFactDisplayPolicy;
  sourceIds: string[];
  reviewReasons: string[];
  value?: unknown;
  values?: unknown[];
}

export interface CommonFactCoverage {
  coverageScope?: 'normalized_runtime_artifacts';
  originalMapCoverageComplete?: false;
  uninterpretedSourceRegions?: string[];
  sourceCoverageComplete: boolean;
  semanticCoverageStatus: 'foundation' | 'diff_ready';
  sourceArtifactCount: number;
  sourceArtifactKindCounts: Record<string, number>;
  entityCount: number;
  entityKindCounts: Record<string, number>;
  relationCount: number;
  relationTypeCounts: Record<string, number>;
  factCount: number;
  factStatusCounts: Record<CommonFactStatus, number>;
  comparableFactCount: number;
  rawCoverageArtifactCount?: number;
  rawCoverageFactCount?: number;
  issues: string[];
  rules: string[];
}

export interface CommonFactLayerDocument {
  reconstructionNodeMappings?: import('./reconstruction.js').ReconstructionMappingEntry[];
  schemaVersion: 1;
  identityVersion: 1;
  builderVersion: string;
  mapSha256: string;
  generatedFrom: 'normalized_runtime_artifacts' | 'tower_reconstruction';
  reconstructionSnapshot?: {snapshotId:string; originalMapSha256:string; adapterRevision:string; inputManifestSha256:string};
  sourceArtifacts: CommonFactSourceArtifact[];
  sources: CommonFactSource[];
  entities: CommonFactEntity[];
  relations: CommonFactRelation[];
  facts: CommonFactRecord[];
  coverage: CommonFactCoverage;
}

export interface CommonFactLayerManifest {
  schemaVersion: 1;
  identityVersion: 1;
  builderVersion: string;
  mapSha256: string;
  graphFile: 'common_fact_layer.json.gz';
  graphEncoding: 'gzip+json';
  graphSha256: string;
  archiveSha256: string;
  sourceCoverageComplete: boolean;
  semanticCoverageStatus: 'foundation' | 'diff_ready';
  counts: {
    sourceArtifacts: number;
    entities: number;
    relations: number;
    facts: number;
    comparableFacts: number;
    rawCoverageFacts?: number;
  };
  factStatusCounts: Record<CommonFactStatus, number>;
  issues: string[];
}
