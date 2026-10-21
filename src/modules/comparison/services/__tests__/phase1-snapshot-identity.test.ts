import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { currentSnapshotRules, snapshotIdentityMatches } from '../snapshot-identity.js';

describe('Phase 1 immutable identity', () => {
  it('covers nested defaults of every file type in both languages', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'comparison-rules-'));
    try {
      for (const directory of ['config', 'tools/data/nested', 'src/shared/types', 'src/modules/comparison/services', 'src/modules/comparison/utils']) mkdirSync(path.join(root, directory), {recursive: true});
      // Include the fixed rule/decision dependencies as well as the scanned directories.
      for (const name of ['tools/snapshot_identity.py', 'tools/skill_source_decisions.py', 'tools/build_monster_repository.py',
        'tools/random_integer_expression.py', 'src/shared/source-field-context.ts', 'src/shared/capture-rule-coverage.ts']) writeFileSync(path.join(root, name), 'fixture');
      writeFileSync(path.join(root, 'config/map-parser.json'), JSON.stringify({parserVersion: 52, profileSchemaVersion: 4}));
      const before = currentSnapshotRules(root);
      writeFileSync(path.join(root, 'tools/data/nested/engine.defaults'), 'changed');
      const after = currentSnapshotRules(root);
      expect(after.defaultsSha256).not.toBe(before.defaultsSha256);
      const result = spawnSync('python', ['-c', 'import json,sys; from pathlib import Path; from tools.snapshot_identity import rule_identity; print(json.dumps(rule_identity(Path(sys.argv[1]))))', root], {encoding: 'utf8'});
      expect(result.status).toBe(0);
      expect(after).toEqual(JSON.parse(result.stdout));
    } finally { rmSync(root, {recursive: true, force: true}); }
  });
  it('matches Python and TypeScript including parser, schema, rules, decisions and defaults', () => {
    const result = spawnSync('python', ['-c', 'import json; from tools.snapshot_identity import rule_identity; print(json.dumps(rule_identity()))'], {encoding: 'utf8'});
    expect(result.status).toBe(0);
    expect(currentSnapshotRules()).toEqual(JSON.parse(result.stdout));
  });
  it('fails closed on absent identity and every stale dependency', () => {
    const rules = currentSnapshotRules();
    const source = 'a'.repeat(64);
    const identity = {...rules, sourceSha256: source};
    expect(snapshotIdentityMatches(identity, source, rules)).toBe(true);
    expect(snapshotIdentityMatches(undefined, source, rules)).toBe(false);
    for (const field of Object.keys(rules)) {
      expect(snapshotIdentityMatches({...identity, [field]: 'stale'} as typeof identity, source, rules)).toBe(false);
    }
    expect(snapshotIdentityMatches(identity, 'b'.repeat(64), rules)).toBe(false);
  });
});
