import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TowerPlayerProfileReader } from '../../src/modules/tower-player-profiles/services/tower-player-profile-reader.js';

const root = process.cwd();
const out = path.join(root, 'docs/audits/data-stage-2026-10-11');
const parses = JSON.parse(await readFile(path.join(out, 'latest-isolated-parses.json'), 'utf8'));
const map = parses.maps.find((m: { version: string }) => m.version === 'V9.0.4');
assert.equal(map.exitCode, 0);
const reader = new TowerPlayerProfileReader(path.join(map.target, 'artifacts/player_profiles/player_profiles.json'));
const profiles = [];
for (const [category, towerId] of [['hero', 'h05R'], ['growth', 'n00W']] as const) {
  const profile = await reader.get({ category, towerId, mapHash: map.mapSha256 });
  assert(profile);
  profiles.push({ category, towerId, profile });
}
const mammoth = profiles[0].profile;
const thunder = mammoth.skills.find(s => s.name === '雷霆');
const stomp = mammoth.skills.find(s => s.name === '践踏');
assert(thunder && stomp);
assert.match(thunder.damage, /150/);
assert.match(stomp.damage, /240/);
assert(thunder.reviewNotes?.some(s => s.includes('原生命中')));
const tianshen = profiles[1].profile;
assert(tianshen.skills.some(s => s.reviewedCalculationRows?.some(r => r.label === '伤害' && r.value.includes('÷ 50') && r.value.includes('尚未核实'))));
assert(tianshen.skills.some(s => s.reviewedCalculationRows?.some(r => r.label === '伤害' && r.value.includes('缓存') && r.value.includes('缓存更新之前'))));
await writeFile(path.join(out, 'profile-reader-check.json'), JSON.stringify({ scope: 'Actual production reader against isolated parsed modules, not runtime UI or gameplay', profiles, passed: true }, null, 2));
console.log(JSON.stringify({ profiles: profiles.length, damageAndReviewNotesReachProductionReader: true }));
