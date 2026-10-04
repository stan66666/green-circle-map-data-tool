export type TowerCategory = 'hero' | 'growth';

export interface MapArtifactCompleteness {
  towerInventory: boolean;
  skillText: boolean;
  skillValues: boolean;
  monsterData?: boolean;
  factCoverage?: boolean;
}

export interface MapArtifactReviewSummary {
  potentialTowerCount: number;
  unresolvedMonsterCount: number;
  unresolvedAbilityCount: number;
  structuralAnomalyCount?: number;
  structuralAnomalies?: MapArtifactStructuralAnomaly[];
}

export interface MapArtifactStructuralAnomaly {
  kind: 'count_drop' | 'identity_replacement';
  field: keyof MapArtifactManifest['counts'];
  label: string;
  previousCount: number;
  currentCount: number;
  decrease?: number;
  decreasePercent?: number;
  retainedCount?: number;
  retainedPercent?: number;
  removedCount?: number;
  addedCount?: number;
  removedIdentitySample?: string[];
  addedIdentitySample?: string[];
}

export interface MapArtifactManifest {
  snapshotIdentity?: import('@/shared/types/snapshot-identity.js').SnapshotIdentity;
  schemaVersion: number;
  profileSchemaVersion: number;
  parserVersion: string;
  commonFactBuilderVersion?: string;
  mapId: string;
  mapSha256: string;
  mapVersion?: string;
  versionIdentityStatus?: 'source_verified' | 'source_version_unknown' | 'registered_source_conflict';
  registeredMapVersion?: string;
  detectedMapVersion?: string;
  sourceFile: string;
  parsedAt: string;
  status: 'ready' | 'needs_review';
  counts: {
    heroTowers: number;
    growthTowers: number;
    classifiedTowers?: number;
    skills: number;
    monsters?: number;
    waves?: number;
    announcementEntries?: number;
    commonFactEntities?: number;
    commonFactRelations?: number;
    commonFacts?: number;
  };
  completeness: MapArtifactCompleteness;
  review?: MapArtifactReviewSummary;
}

export interface InternalTowerStats {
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

export interface InternalSkillProfile {
  skill_key?: string;
  name: string;
  related_names: string[];
  descriptions: string[];
  effect: string;
  damage: string;
  damage_type: string;
  cooldown: string;
  range: string;
  probability: string;
  trigger: string;
}

export interface InternalTowerProfile {
  tower_id: string;
  tower_name: string;
  tower_type: string;
  direct_only: boolean;
  direct_only_note: string;
  stats: InternalTowerStats;
  skills: InternalSkillProfile[];
}

export interface InternalPlayerProfileDocument {
  schema_version: number;
  map_sha256: string;
  hero_towers: InternalTowerProfile[];
  growth_towers: InternalTowerProfile[];
  classified_towers?: InternalTowerProfile[];
}

export interface ActualSkillEvidence {
  field_lineage?: Record<string, { abilityId: string; engineFields: string[]; proof: string }>;
  field_origins?: Record<string, string>;
  semanticProofs?: Record<string, import('@/shared/types/common-fact-layer.js').ScriptOperandProof>;
  skill_key: string;
  name: string;
  fields: Record<string, string>;
  sources?: Array<{
    ability_id: string;
    source_file: string;
    source_line: string;
    source_type: string;
    raw_field: string;
  }>;
}

export interface ActualTowerEvidence {
  tower_key: string;
  tower_name: string;
  fields: Record<string, string>;
  skills: ActualSkillEvidence[];
}

export interface ActualMapEvidenceDocument {
  schema_version: number;
  map_sha256: string;
  hero_towers: ActualTowerEvidence[];
  growth_towers: ActualTowerEvidence[];
}

export interface TowerDatabaseIndexEntry {
  tower_id: string;
  tower_name: string;
  path: string;
  sha256: string;
}

export interface TowerDatabaseIndexDocument {
  schema_version: 2;
  map_sha256: string;
  hero_towers: TowerDatabaseIndexEntry[];
  growth_towers: TowerDatabaseIndexEntry[];
}

export interface TowerDatabaseSkillDocument {
  field_lineage?: ActualSkillEvidence['field_lineage'];
  field_origins?: Record<string, string>;
  skill_id: string;
  name: string;
  comparison_fields: Record<string, string>;
  sources?: ActualSkillEvidence['sources'];
}

export interface TowerDatabaseModuleDocument {
  schema_version: 2;
  map_sha256: string;
  category: TowerCategory;
  tower: {
    tower_id: string;
    tower_name: string;
    tower_type: string;
    stats?: Record<string, string>;
    actual_fields?: Record<string, string>;
  };
  skills: TowerDatabaseSkillDocument[];
}

export interface UpdateAnnouncementEntry {
  index: number;
  text: string;
}

export interface UpdateAnnouncementDocument {
  schemaVersion: 1;
  mapSha256: string;
  sourceFile: 'war3map.w3i';
  sourceField: 'loadingScreenText';
  sourceFileSha256: string;
  w3iFormatVersion: number;
  noticeFound: boolean;
  title: string | null;
  rawText: string;
  entries: UpdateAnnouncementEntry[];
}
