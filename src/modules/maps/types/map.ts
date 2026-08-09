export interface MapRecord {
  id: string;
  seriesId: string;
  name: string;
  version: string;
  filePath: string;
  repositoryFilePath: string | null;
  fileHash: string;
  fileSize: number;
  fileModifiedAt: string | null;
  dataDirectory: string;
  createdAt: string;
  updatedAt: string;
  notes: string;
  deletedAt: string | null;
  dataRole?: MapDataRole;
}

export type MapDeletionScope = 'active' | 'withArchived' | 'archivedOnly';
export type MapDataRole = 'user' | 'baseline' | 'bundled_history';

export interface MapSeriesRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface MapFileInspection {
  name: string;
  fileName: string;
  filePath: string;
  fileHash: string;
  fileSize: number;
  fileModifiedAt: string;
}

export interface DashboardSummary {
  mapCount: number;
  growthTowerCount: number;
  heroTowerCount: number;
  battleRecordCount: number;
  recentMaps: MapRecord[];
}

export type MapPreparationStatus =
  | 'new-map'
  | 'needs-choice'
  | 'duplicate'
  | 'archived-duplicate';

export interface MapPreparation {
  pendingId: string;
  status: MapPreparationStatus;
  file: MapFileInspection;
  existingMap?: MapRecord;
  existingSeriesId?: string;
  existingSeriesName?: string;
}

export interface ConfirmMapInput {
  pendingId: string;
  mode: 'new-map' | 'new-version';
  version: string;
  notes?: string;
}

export interface CreateMapInput {
  seriesId: string;
  mapId: string;
  name: string;
  version: string;
  filePath: string;
  repositoryFilePath: string;
  fileHash: string;
  fileSize: number;
  fileModifiedAt: string;
  dataDirectory: string;
  notes: string;
  timestamp: string;
}
