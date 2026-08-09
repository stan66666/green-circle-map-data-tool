import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { refreshPackagedMapArtifacts } from '../packaged-artifact-refresh-service.js';

interface TestManifest {
  mapId: string;
  mapSha256: string;
  parserVersion: string;
  profileSchemaVersion: number;
  status: 'ready';
}

async function writeArtifacts(
  root: string,
  mapId: string,
  manifest: TestManifest,
  marker: string,
): Promise<void> {
  const artifacts = path.join(root, 'maps', mapId, 'artifacts');
  await mkdir(artifacts, { recursive: true });
  await writeFile(path.join(artifacts, 'manifest.json'), JSON.stringify(manifest), 'utf8');
  await writeFile(path.join(artifacts, 'marker.txt'), marker, 'utf8');
}

describe('打包版内置地图工件刷新', () => {
  it('只替换同地图同哈希的旧工件，并保留源地图和用户地图', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'packaged-artifact-refresh-'));
    const runtimeRoot = path.join(root, 'runtime');
    const seedRoot = path.join(root, 'seed');
    const builtInId = 'built-in';
    const userId = 'user-map';
    const hash = 'a'.repeat(64);
    try {
      await writeArtifacts(runtimeRoot, builtInId, {
        mapId: builtInId,
        mapSha256: hash,
        parserVersion: '25',
        profileSchemaVersion: 4,
        status: 'ready',
      }, 'old');
      await writeArtifacts(seedRoot, builtInId, {
        mapId: builtInId,
        mapSha256: hash,
        parserVersion: '27',
        profileSchemaVersion: 4,
        status: 'ready',
      }, 'new');
      await writeArtifacts(runtimeRoot, userId, {
        mapId: userId,
        mapSha256: 'b'.repeat(64),
        parserVersion: '25',
        profileSchemaVersion: 4,
        status: 'ready',
      }, 'user');
      await mkdir(path.join(runtimeRoot, 'maps', builtInId, 'source'), { recursive: true });
      await writeFile(path.join(runtimeRoot, 'maps', builtInId, 'source', 'map.w3x'), 'source', 'utf8');
      await writeFile(path.join(runtimeRoot, 'maps', builtInId, 'parse-status.json'), 'stale', 'utf8');

      const report = await refreshPackagedMapArtifacts({
        runtimeRoot,
        seedRoot,
        parserVersion: '27',
        profileSchemaVersion: 4,
      });

      expect(report).toMatchObject({ refreshed: [builtInId], failed: [] });
      expect(await readFile(path.join(runtimeRoot, 'maps', builtInId, 'artifacts', 'marker.txt'), 'utf8')).toBe('new');
      expect(await readFile(path.join(runtimeRoot, 'maps', builtInId, 'source', 'map.w3x'), 'utf8')).toBe('source');
      expect(await readFile(path.join(runtimeRoot, 'maps', userId, 'artifacts', 'marker.txt'), 'utf8')).toBe('user');
      await expect(readFile(path.join(runtimeRoot, 'maps', builtInId, 'parse-status.json'), 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('地图哈希不同时拒绝覆盖运行目录', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'packaged-artifact-refresh-'));
    const runtimeRoot = path.join(root, 'runtime');
    const seedRoot = path.join(root, 'seed');
    try {
      await writeArtifacts(runtimeRoot, 'same-id', {
        mapId: 'same-id', mapSha256: 'a'.repeat(64), parserVersion: '25', profileSchemaVersion: 4, status: 'ready',
      }, 'runtime');
      await writeArtifacts(seedRoot, 'same-id', {
        mapId: 'same-id', mapSha256: 'b'.repeat(64), parserVersion: '27', profileSchemaVersion: 4, status: 'ready',
      }, 'seed');

      const report = await refreshPackagedMapArtifacts({
        runtimeRoot,
        seedRoot,
        parserVersion: '27',
        profileSchemaVersion: 4,
      });

      expect(report.refreshed).toEqual([]);
      expect(report.skipped).toContainEqual(expect.objectContaining({ mapId: 'same-id', reason: 'map_hash_mismatch' }));
      expect(await readFile(path.join(runtimeRoot, 'maps', 'same-id', 'artifacts', 'marker.txt'), 'utf8')).toBe('runtime');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
