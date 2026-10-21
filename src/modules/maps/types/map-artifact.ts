import type {
  MapArtifactManifest,
  MapArtifactReviewSummary,
} from '@/modules/comparison/types/map-artifact.js';

export type MapParseState =
  | 'not_parsed'
  | 'parsing'
  | 'ready'
  | 'needs_review'
  | 'failed';

export interface MapParseCounts {
  heroTowers: number;
  growthTowers: number;
  classifiedTowers?: number;
  skills: number;
  monsters?: number;
  waves?: number;
}

export interface MapParseSummary {
  mapId: string;
  mapName: string;
  mapVersion: string;
  mapSha256: string;
  status: MapParseState;
  message: string;
  parsedAt: string | null;
  counts: MapParseCounts | null;
  review?: MapArtifactReviewSummary | null;
  cacheHit: boolean;
}

export interface MapArtifactRunInput {
  mapId: string;
  mapVersion: string;
  mapPath: string;
  outputDirectory: string;
  expectedSha256: string;
  parserVersion: string;
  profileSchemaVersion: number;
  force: boolean;
}

export interface MapArtifactRunner {
  cancel?(mapId:string):boolean;
  getTaskStatus?(mapId:string):import('../../../shared/types/task-status.js').ComparisonTaskStatus;
  ensureCoverage?(input: MapArtifactRunInput): Promise<void>;
  run(input: MapArtifactRunInput): Promise<MapArtifactManifest>;
}
