export type TowerCategory = 'growth' | 'hero';

export interface LegacyUnitData {
  attack?: string;
  attack_interval?: string;
  attack_range?: string;
  raw_fields?: {
    'UnitBalance.slk'?: Record<string, string>;
    [key: string]: Record<string, string> | undefined;
  };
}

export interface LegacyTowerRecord {
  version?: string;
  tower_id?: string;
  tower_name?: string;
  tower_type?: string;
  classification_label?: string;
  classification_confidence?: string;
  needs_manual_review?: boolean;
  unit_data?: LegacyUnitData;
  skills?: unknown[];
  [key: string]: unknown;
}

export interface LegacyVersionInfo {
  version: string;
  source_map: string;
  source_file: string;
  file_sha256: string;
  [key: string]: unknown;
}

export interface LegacyFileInfo {
  path: string;
  format: 'json' | 'csv' | 'python' | 'markdown' | 'html' | 'other';
  size: number;
  sha256: string;
  recordCount: number | null;
  fields: string[];
  role: string;
}

export interface FieldIssue {
  field: string;
  sourceValue: unknown;
  reason: string;
}

export interface FieldMapping {
  sourceField: string;
  targetField: string;
  rule: string;
  status: 'direct' | 'conditional' | 'not-mapped';
}

export interface MigrationTowerInput {
  mapId: string;
  internalId: string | null;
  legacyId: string | null;
  towerName: string;
  towerType: string;
  level: number | null;
  attack: number | null;
  attackMin: number | null;
  attackMax: number | null;
  attackSpeed: number | null;
  attackInterval: number | null;
  range: number | null;
  skillData: Record<string, unknown>;
  cost: number | null;
  tags: string[];
}

export interface MigrationCandidate {
  category: TowerCategory;
  sourceFile: string;
  sourceIndex: number;
  needsManualReview: boolean;
  sourceValues: Record<string, unknown>;
  fieldIssues: FieldIssue[];
  input: MigrationTowerInput;
}

export interface LegacyProblemRecord {
  category: TowerCategory | 'unknown';
  sourceFile: string;
  sourceIndex: number;
  towerId: string | null;
  towerName: string | null;
  reason: string;
}

export interface LegacyAnalysis {
  sourceVersion: string;
  sourceFileHash: string;
  sourceMap: string;
  files: LegacyFileInfo[];
  candidates: MigrationCandidate[];
  duplicates: LegacyProblemRecord[];
  unresolved: LegacyProblemRecord[];
  missingFields: LegacyProblemRecord[];
  fieldMapping: FieldMapping[];
  totalSourceRecords: number;
}

export interface MigrationPreviewItem extends MigrationCandidate {
  action: 'add' | 'skip';
  reason: string;
}

export interface MigrationSummary {
  totalSourceRecords: number;
  growthRecognized: number;
  heroRecognized: number;
  duplicates: number;
  missingFieldRecords: number;
  unresolved: number;
  willAdd: number;
  willSkip: number;
}

export interface MigrationPreview {
  previewFingerprint: string;
  sourceVersion: string;
  sourceFileHash: string;
  targetMapId: string | null;
  createdAt: string;
  fieldMapping: FieldMapping[];
  duplicates: LegacyProblemRecord[];
  unresolved: LegacyProblemRecord[];
  missingFields: LegacyProblemRecord[];
  items: MigrationPreviewItem[];
  summary: MigrationSummary;
}

export interface LoadedLegacyData {
  versionInfo: LegacyVersionInfo;
  growthTowers: LegacyTowerRecord[];
  heroTowers: LegacyTowerRecord[];
  files: LegacyFileInfo[];
}
