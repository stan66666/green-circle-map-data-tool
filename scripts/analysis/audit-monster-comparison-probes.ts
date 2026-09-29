import { readFileSync, writeFileSync } from 'node:fs';
import { buildMonsterComparisonReport } from '../../src/modules/comparison/services/monster-comparison-service.js';

// In-memory mutations only; do not alter registered map artifacts.
const original = JSON.parse(readFileSync('app_data/maps/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/monsters/monster_repository.json', 'utf8'));
const probes = ['damage', 'interval', 'attackType', 'range', 'moveSpeed', 'cooldownText', 'scriptDamageEffects'];
const results = probes.map(field => {
  const copy = structuredClone(original);
  let count = 0;
  const walk = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    const row = value as Record<string, unknown>;
    if (Object.hasOwn(row, field)) {
      if (field === 'scriptDamageEffects' && Array.isArray(row[field]) && row[field].length) {
        row[field] = structuredClone(row[field]);
        (row[field] as Array<Record<string, unknown>>)[0].formula = '999999 × 主塔当前魔法';
        count++;
      } else if (typeof row[field] === 'string' && row[field]) {
        row[field] = field === 'attackType' ? '审计测试类型' : '999999'; count++;
      }
    }
    Object.values(row).forEach(walk);
  };
  walk(copy);
  const report = buildMonsterComparisonReport(original, copy);
  return { field, changedInputOccurrences: count, detectedMonsters: report.summary.modified,
    scope: 'Monster comparison only; does not prove absence from common-fact supplement' };
});
writeFileSync('docs/audits/data-completeness-2026-09-10/monster-probes.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
