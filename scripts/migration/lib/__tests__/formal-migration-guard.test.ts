import { validateFormalMigrationPreconditions } from '../formal-migration-guard.js';

const valid = {
  expectedMapHash: 'hash-1', actualMapHash: 'hash-1', expectedMapId: 'map-1',
  preview: { fingerprint: 'preview-1', auditedFingerprint: 'preview-1', targetMapId: 'map-1', sourceHash: 'hash-1', total: 52, candidates: 51, growth: 17, hero: 34, duplicates: 1, unresolved: 0, willAdd: 51, willSkip: 1 },
  audit: { fail: 0, ready: true },
  database: { maps: 1, growth: 0, hero: 0, batches: 0 },
};

describe('正式迁移前硬门禁', () => {
  it('全部数据与最终审计一致时允许继续', () => {
    expect(() => validateFormalMigrationPreconditions(valid)).not.toThrow();
  });

  it('任一关键数量或指纹不一致时立即停止', () => {
    expect(() => validateFormalMigrationPreconditions({ ...valid, preview: { ...valid.preview, candidates: 50 } })).toThrow('有效候选必须为 51');
    expect(() => validateFormalMigrationPreconditions({ ...valid, preview: { ...valid.preview, auditedFingerprint: 'changed' } })).toThrow('最终审计与 dry-run 指纹不一致');
    expect(() => validateFormalMigrationPreconditions({ ...valid, database: { ...valid.database, growth: 1 } })).toThrow('正式塔表必须为空');
  });
});
