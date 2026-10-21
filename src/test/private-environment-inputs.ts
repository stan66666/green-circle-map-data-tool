import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import profiles from '../../config/beastmaster-verified-profiles.json' with { type: 'json' };

interface PrivateInputs {
  nativeDirectory: string;
  gameDirectory: string;
  mapPath: string;
  sourceRoots: Record<string, string>;
}
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
function exactPath(value: unknown): string {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error('PRIVATE_INPUT_ABSOLUTE_PATH_REQUIRED');
  const resolved = realpathSync(value);
  for (const candidate of [value, resolved]) {
    if (/(^|[\\/])app_data([\\/]|$)/i.test(candidate)) throw new Error('PRIVATE_TEST_FORMAL_DATA_FORBIDDEN');
  }
  return resolved;
}
export function privateEnvironmentInputs(): PrivateInputs {
  const manifest = process.env.GREEN_CIRCLE_PRIVATE_ENVIRONMENT_INPUTS;
  if (!manifest) throw new Error('GREEN_CIRCLE_PRIVATE_ENVIRONMENT_INPUTS is required; no game, dist or tmp fallback');
  const raw = JSON.parse(readFileSync(exactPath(manifest), 'utf8')) as PrivateInputs;
  const inputs = { nativeDirectory: exactPath(raw.nativeDirectory), gameDirectory: exactPath(raw.gameDirectory),
    mapPath: exactPath(raw.mapPath), sourceRoots: raw.sourceRoots };
  const runtime = profiles.runtime.find((item) => item.name === 'KNOWN_REFERENCE')!;
  for (const [name, expected] of [['War3.exe', runtime.warcraftExeSha256], ['Game.dll', runtime.gameDllSha256], ['Storm.dll', runtime.stormDllSha256]]) {
    if (hash(exactPath(path.join(inputs.gameDirectory, name))) !== expected) throw new Error(`PRIVATE_RUNTIME_HASH_MISMATCH:${name}`);
  }
  if (hash(inputs.mapPath) !== profiles.maps.find((item) => item.name === 'KNOWN_REFERENCE')!.mapSha256) throw new Error('PRIVATE_MAP_HASH_MISMATCH');
  if (!raw.sourceRoots || typeof raw.sourceRoots !== 'object' || Array.isArray(raw.sourceRoots)) throw new Error('PRIVATE_SOURCE_ROOTS_REQUIRED');
  return inputs;
}
export function loadPrivateMapFixture(name: 'reference' | 'current' | 'platform') {
  const inputs = privateEnvironmentInputs();
  const names = { reference: 'KNOWN_REFERENCE', current: 'CURRENT_LOCAL_TEST', platform: 'CURRENT_PLATFORM_TEST' };
  const profile = profiles.maps.find((item) => item.name === names[name])!;
  const directory = exactPath(inputs.sourceRoots[name]);
  const sourceFile = exactPath(path.join(directory, 'source.bin'));
  const evidenceFile = exactPath(path.join(directory, 'evidence.json'));
  const source = readFileSync(sourceFile);
  const evidence = JSON.parse(readFileSync(evidenceFile, 'utf8'));
  if (hash(sourceFile) !== profile.scriptSha256 || evidence.scriptSha256 !== profile.scriptSha256 || evidence.mapSha256 !== profile.mapSha256) {
    throw new Error(`PRIVATE_SOURCE_IDENTITY_MISMATCH:${name}`);
  }
  return { source, evidence };
}
