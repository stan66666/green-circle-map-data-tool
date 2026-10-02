import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import baseline from '../../../../config/snapshot-rule-identity.json' with { type: 'json' };
import type { SnapshotIdentity, SnapshotRuleIdentity } from '@/shared/types/snapshot-identity.js';

function digestFiles(root: string, names: string[]): string {
  const entries = Object.fromEntries(names.sort().map(name => [name,
    createHash('sha256').update(readFileSync(path.join(root, name))).digest('hex')]));
  return createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
function files(root: string, directory: string, extension: string): string[] {
  return readdirSync(path.join(root, directory), { withFileTypes: true }).filter(item => item.isFile() && item.name.endsWith(extension))
    .map(item => `${directory}/${item.name}`);
}
function recursiveFiles(root: string, directory: string): string[] {
  return readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap(item =>
    item.isDirectory() ? recursiveFiles(root, `${directory}/${item.name}`)
      : item.isFile() ? [`${directory}/${item.name}`] : []);
}
export function currentSnapshotRules(root = process.cwd()): SnapshotRuleIdentity {
  // Packaged app uses the frozen build identity. Local source runs verify all
  // dependencies live so changing code/config/defaults invalidates the cache.
  if (!existsSync(path.join(root, 'tools/snapshot_identity.py'))) return baseline as SnapshotRuleIdentity;
  const config = JSON.parse(readFileSync(path.join(root, 'config/map-parser.json'), 'utf8'));
  return {
    identitySchemaVersion: 1, parserVersion: config.parserVersion,
    parserBuildSha256: digestFiles(root, files(root, 'tools', '.py')),
    parserConfigVersion: String(config.profileSchemaVersion),
    configSha256: digestFiles(root, ['config/map-parser.json']),
    factSchemaVersion: '1', factSchemaSha256: digestFiles(root, files(root, 'src/shared/types', '.ts')),
    domainAdapterVersion: 'phase1-1', adapterSha256: digestFiles(root, [...files(root, 'src/modules/comparison/services', '.ts'), ...files(root, 'src/modules/comparison/utils', '.ts')]),
    manualDecisionVersion: 'source-scoped-1', decisionSetSha256: digestFiles(root, ['tools/skill_source_decisions.py', 'tools/build_monster_repository.py']),
    defaultsSha256: digestFiles(root, recursiveFiles(root, 'tools/data')),
  };
}
export function snapshotIdentityMatches(actual: SnapshotIdentity | undefined, sourceSha256: string, rules: SnapshotRuleIdentity): boolean {
  if (!actual || actual.sourceSha256 !== sourceSha256 || !/^[a-f\d]{64}$/u.test(sourceSha256)) return false;
  const keys = Object.keys(rules) as Array<keyof SnapshotRuleIdentity>;
  return Object.keys(actual).length === keys.length + 1 && keys.every(key => actual[key] === rules[key]);
}
