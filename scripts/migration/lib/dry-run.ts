import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import { buildTowerIdentity } from '../../../src/shared/utils/tower-identity.js';
import type { LegacyAnalysis, MigrationPreview, MigrationPreviewItem } from './types.js';

export function calculatePreviewFingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function createMigrationPreview(databasePath: string, analysis: LegacyAnalysis): MigrationPreview {
  const database = new DatabaseSync(databasePath, { readOnly: true, timeout: 5_000 });
  try {
    const map = database.prepare('SELECT id FROM maps WHERE file_hash = ?').get(analysis.sourceFileHash) as { id: string } | undefined;
    const targetMapId = map?.id ?? null;
    const hasIdentityColumn = targetMapId
      ? (database.prepare("PRAGMA table_info('growth_towers')").all() as unknown as Array<{ name: string }>).some((column) => column.name === 'identity_key')
      : false;
    const items: MigrationPreviewItem[] = analysis.candidates.map((candidate) => {
      if (!targetMapId) return { ...candidate, action: 'skip', reason: '目标地图尚未添加到新数据库' };
      if (!hasIdentityColumn) return { ...candidate, input: { ...candidate.input, mapId: targetMapId }, action: 'skip', reason: '数据库尚未应用塔稳定身份迁移' };
      const identityKey = buildTowerIdentity({
        internalId: candidate.input.internalId,
        legacyId: candidate.input.legacyId,
        name: candidate.input.towerName,
        type: candidate.input.towerType,
        level: candidate.input.level,
      });
      const table = candidate.category === 'growth' ? 'growth_towers' : 'hero_towers';
      const existing = database.prepare(`SELECT id FROM ${table} WHERE map_id = ? AND identity_key = ?`).get(targetMapId, identityKey);
      return { ...candidate, input: { ...candidate.input, mapId: targetMapId }, action: existing ? 'skip' : 'add', reason: existing ? '同一地图版本内已存在相同稳定身份键' : '' };
    });
    const growthRecognized = analysis.candidates.filter((item) => item.category === 'growth').length;
    const heroRecognized = analysis.candidates.filter((item) => item.category === 'hero').length;
    const previewBase = {
      sourceVersion: analysis.sourceVersion,
      sourceFileHash: analysis.sourceFileHash,
      targetMapId,
      createdAt: new Date().toISOString(),
      fieldMapping: analysis.fieldMapping,
      duplicates: analysis.duplicates,
      unresolved: analysis.unresolved,
      missingFields: analysis.missingFields,
      items,
      summary: {
        totalSourceRecords: analysis.totalSourceRecords,
        growthRecognized,
        heroRecognized,
        duplicates: analysis.duplicates.length,
        missingFieldRecords: analysis.missingFields.length,
        unresolved: analysis.unresolved.length,
        willAdd: items.filter((item) => item.action === 'add').length,
        willSkip: items.filter((item) => item.action === 'skip').length + analysis.duplicates.length + analysis.unresolved.length + analysis.missingFields.length,
      },
    };
    return { previewFingerprint: calculatePreviewFingerprint(previewBase), ...previewBase };
  } finally {
    database.close();
  }
}
