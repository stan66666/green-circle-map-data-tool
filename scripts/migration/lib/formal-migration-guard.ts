export interface FormalMigrationPreconditions {
  expectedMapHash: string;
  actualMapHash: string;
  expectedMapId: string;
  preview: {
    fingerprint: string;
    auditedFingerprint: string;
    targetMapId: string | null;
    sourceHash: string;
    total: number;
    candidates: number;
    growth: number;
    hero: number;
    duplicates: number;
    unresolved: number;
    willAdd: number;
    willSkip: number;
  };
  audit: { fail: number; ready: boolean };
  database: { maps: number; growth: number; hero: number; batches: number };
}

export function validateFormalMigrationPreconditions(input: FormalMigrationPreconditions): void {
  if (input.actualMapHash !== input.expectedMapHash || input.preview.sourceHash !== input.expectedMapHash) throw new Error('源地图 SHA-256 不一致');
  if (input.preview.targetMapId !== input.expectedMapId) throw new Error('地图 ID 与批准值不一致');
  if (input.preview.fingerprint !== input.preview.auditedFingerprint) throw new Error('最终审计与 dry-run 指纹不一致');
  if (input.preview.total !== 52) throw new Error('原始记录必须为 52');
  if (input.preview.candidates !== 51) throw new Error('有效候选必须为 51');
  if (input.preview.growth !== 17) throw new Error('成长塔候选必须为 17');
  if (input.preview.hero !== 34) throw new Error('英雄塔候选必须为 34');
  if (input.preview.duplicates !== 1 || input.preview.willSkip !== 1) throw new Error('重复跳过必须为 1');
  if (input.preview.unresolved !== 0) throw new Error('无法分类记录必须为 0');
  if (input.preview.willAdd !== 51) throw new Error('预计新增必须为 51');
  if (input.audit.fail !== 0 || !input.audit.ready) throw new Error('最终审计未通过');
  if (input.database.maps !== 1) throw new Error('正式迁移前地图记录必须为 1');
  if (input.database.growth !== 0 || input.database.hero !== 0) throw new Error('正式塔表必须为空');
  if (input.database.batches !== 0) throw new Error('正式迁移批次必须为 0');
}
