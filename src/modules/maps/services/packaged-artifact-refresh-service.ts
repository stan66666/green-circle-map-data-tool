import { randomUUID } from 'node:crypto';
import {
  cp,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
} from 'node:fs/promises';
import path from 'node:path';

interface PackagedArtifactManifest {
  mapId: string;
  mapSha256: string;
  parserVersion: string;
  profileSchemaVersion: number;
  status: 'ready' | 'needs_review';
}

interface RefreshInput {
  runtimeRoot: string;
  seedRoot: string;
  parserVersion: string;
  profileSchemaVersion: number;
  log?: (entry: unknown) => void;
}

export interface PackagedArtifactRefreshSkip {
  mapId: string;
  reason:
    | 'runtime_map_missing'
    | 'runtime_manifest_missing'
    | 'seed_manifest_invalid'
    | 'map_hash_mismatch'
    | 'already_current';
}

export interface PackagedArtifactRefreshReport {
  refreshed: string[];
  skipped: PackagedArtifactRefreshSkip[];
  failed: Array<{ mapId: string; message: string }>;
}

async function readManifest(filePath: string): Promise<PackagedArtifactManifest | null> {
  try {
    const value = JSON.parse(await readFile(filePath, 'utf8')) as Partial<PackagedArtifactManifest>;
    if (
      typeof value.mapId !== 'string'
      || typeof value.mapSha256 !== 'string'
      || typeof value.parserVersion !== 'string'
      || typeof value.profileSchemaVersion !== 'number'
      || (value.status !== 'ready' && value.status !== 'needs_review')
    ) {
      return null;
    }
    return value as PackagedArtifactManifest;
  } catch {
    return null;
  }
}

function isCurrent(
  manifest: PackagedArtifactManifest,
  parserVersion: string,
  profileSchemaVersion: number,
): boolean {
  return manifest.parserVersion === parserVersion
    && manifest.profileSchemaVersion === profileSchemaVersion;
}

async function replaceArtifacts(
  runtimeMapRoot: string,
  seedArtifacts: string,
): Promise<void> {
  const runtimeArtifacts = path.join(runtimeMapRoot, 'artifacts');
  const suffix = randomUUID();
  const staging = path.join(runtimeMapRoot, `.artifacts-refresh-${suffix}`);
  const backup = path.join(runtimeMapRoot, `.artifacts-previous-${suffix}`);
  await cp(seedArtifacts, staging, { recursive: true, force: true });
  await rename(runtimeArtifacts, backup);
  try {
    await rename(staging, runtimeArtifacts);
  } catch (error) {
    await rename(backup, runtimeArtifacts).catch(() => undefined);
    throw error;
  }
  await rm(backup, { recursive: true, force: true });
  await rm(path.join(runtimeMapRoot, 'parse-status.json'), { force: true });
}

export async function refreshPackagedMapArtifacts(
  input: RefreshInput,
): Promise<PackagedArtifactRefreshReport> {
  const report: PackagedArtifactRefreshReport = {
    refreshed: [],
    skipped: [],
    failed: [],
  };
  const seedMapsRoot = path.join(input.seedRoot, 'maps');
  const runtimeMapsRoot = path.join(input.runtimeRoot, 'maps');
  let seedMapIds: string[];
  try {
    seedMapIds = (await readdir(seedMapsRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return report;
  }

  await mkdir(runtimeMapsRoot, { recursive: true });
  for (const mapId of seedMapIds) {
    const seedArtifacts = path.join(seedMapsRoot, mapId, 'artifacts');
    const runtimeMapRoot = path.join(runtimeMapsRoot, mapId);
    const runtimeArtifacts = path.join(runtimeMapRoot, 'artifacts');
    const seedManifest = await readManifest(path.join(seedArtifacts, 'manifest.json'));
    if (
      !seedManifest
      || seedManifest.mapId !== mapId
      || !isCurrent(seedManifest, input.parserVersion, input.profileSchemaVersion)
    ) {
      report.skipped.push({ mapId, reason: 'seed_manifest_invalid' });
      continue;
    }
    const runtimeManifest = await readManifest(path.join(runtimeArtifacts, 'manifest.json'));
    if (!runtimeManifest) {
      const runtimeDirectoryExists = await readdir(runtimeMapRoot).then(() => true).catch(() => false);
      report.skipped.push({
        mapId,
        reason: runtimeDirectoryExists ? 'runtime_manifest_missing' : 'runtime_map_missing',
      });
      continue;
    }
    if (runtimeManifest.mapId !== mapId || runtimeManifest.mapSha256 !== seedManifest.mapSha256) {
      report.skipped.push({ mapId, reason: 'map_hash_mismatch' });
      continue;
    }
    if (isCurrent(runtimeManifest, input.parserVersion, input.profileSchemaVersion)) {
      report.skipped.push({ mapId, reason: 'already_current' });
      continue;
    }

    try {
      await replaceArtifacts(runtimeMapRoot, seedArtifacts);
      const publishedManifest = await readManifest(path.join(runtimeArtifacts, 'manifest.json'));
      if (
        !publishedManifest
        || publishedManifest.mapId !== mapId
        || publishedManifest.mapSha256 !== runtimeManifest.mapSha256
        || !isCurrent(publishedManifest, input.parserVersion, input.profileSchemaVersion)
      ) {
        throw new Error('刷新后的地图工件校验失败');
      }
      report.refreshed.push(mapId);
      input.log?.({ operation: 'packagedArtifacts.refresh', mapId, status: 'refreshed' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      report.failed.push({ mapId, message });
      input.log?.({ operation: 'packagedArtifacts.refresh', mapId, status: 'failed', message });
    }
  }
  return report;
}
