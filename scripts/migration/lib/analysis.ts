import { fieldMapping, mapLegacyData } from './legacy-mapper.js';
import type { LegacyAnalysis, LoadedLegacyData, TowerCategory } from './types.js';

export function analyzeLegacyData(data: LoadedLegacyData, classificationOverrides: Record<string, TowerCategory> = {}): LegacyAnalysis {
  const mapped = mapLegacyData(data.growthTowers, data.heroTowers, { classificationOverrides });
  return {
    sourceVersion: data.versionInfo.version,
    sourceFileHash: data.versionInfo.file_sha256,
    sourceMap: data.versionInfo.source_map,
    files: data.files,
    ...mapped,
    fieldMapping,
    totalSourceRecords: data.growthTowers.length + data.heroTowers.length,
  };
}
