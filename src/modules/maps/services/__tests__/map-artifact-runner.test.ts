vi.mock('../coverage-ledger-service.js', () => ({ensureRootReceipt: vi.fn(), beginProcess: vi.fn(async () => ({})), finishProcess: vi.fn()}));
import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import { PythonMapArtifactRunner } from '../map-artifact-runner.js';
import path from 'node:path';

const manifest: MapArtifactManifest = {
  schemaVersion: 1,
  profileSchemaVersion: 2,
  parserVersion: 'parser-1',
  mapId: 'map-1',
  mapSha256: 'a'.repeat(64),
  sourceFile: 'map.w3x',
  parsedAt: '2026-07-15T01:00:00.000Z',
  status: 'ready',
  counts: { heroTowers: 34, growthTowers: 17, skills: 100 },
  completeness: { towerInventory: true, skillText: true, skillValues: true },
};

describe('固定 Python 地图解析入口', () => {
  it('使用固定脚本和参数数组执行且不启用 shell', async () => {
    const runProcess = vi.fn(async (_command: string, _args: string[], _options: unknown) => ({
      stdout: JSON.stringify({ cache_hit: false, manifest }),
      stderr: '',
    }));
    const runner = new PythonMapArtifactRunner({
      pythonExecutable: 'python',
      scriptPath: 'C:\\app\\tools\\parse_registered_map.py',
      runProcess,
    });

    const result = await runner.run({
      mapId: 'map-1',
      mapVersion: 'V8.8.2',
      mapPath: 'C:\\maps\\new map.w3x',
      outputDirectory: 'C:\\data\\map-1',
      expectedSha256: 'a'.repeat(64),
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      force: true,
    });

    expect(result).toEqual(manifest);
    expect(runProcess).toHaveBeenCalledWith(
      'python',
      [
        'C:\\app\\tools\\parse_registered_map.py',
        '--map-path',
        'C:\\maps\\new map.w3x',
        '--output-directory',
        'C:\\data\\map-1',
        '--expected-sha256',
        'a'.repeat(64),
        '--map-id',
        'map-1',
        '--map-version',
        'V8.8.2',
        '--parser-version',
        'parser-1',
        '--profile-schema-version',
        '2',
        '--force',
      ],
      expect.objectContaining({ shell: false, windowsHide: true }),
    );
    const frozenRunner = new PythonMapArtifactRunner({ pythonExecutable: 'C:\\app\\parser.exe', runProcess });
    const deepOutput = 'C:\\data' + '\\nested'.repeat(50);
    const frozenInput = { mapId: 'map-1', mapVersion: 'V8.8.2', mapPath: 'C:\\maps\\new map.w3x',
      outputDirectory: deepOutput, expectedSha256: 'a'.repeat(64), parserVersion: 'parser-1', profileSchemaVersion: 2, force: true };
    await frozenRunner.run(frozenInput);
    expect(runProcess.mock.lastCall?.[1]).toEqual(expect.arrayContaining([
      '--map-path', path.toNamespacedPath(frozenInput.mapPath), '--output-directory', path.toNamespacedPath(deepOutput),
    ]));
    const coverageProcess = vi.fn(async (_command: string, _args: string[], _options: unknown) => ({ stdout: JSON.stringify({ coverage_only: true }), stderr: '' }));
    await new PythonMapArtifactRunner({ pythonExecutable: 'C:\\app\\parser.exe', runProcess: coverageProcess }).ensureCoverage(frozenInput);
    expect(coverageProcess.mock.lastCall?.[1]).toEqual(expect.arrayContaining(['--output-directory', path.toNamespacedPath(deepOutput)]));
  });

  it('拒绝没有合法清单的进程输出', async () => {
    const runner = new PythonMapArtifactRunner({
      pythonExecutable: 'python',
      scriptPath: 'C:\\app\\tools\\parse_registered_map.py',
      runProcess: async () => ({ stdout: 'not-json', stderr: 'internal path' }),
    });

    await expect(
      runner.run({
        mapId: 'map-1',
        mapVersion: 'V8.8.2',
        mapPath: 'C:\\maps\\map.w3x',
        outputDirectory: 'C:\\data\\map-1',
        expectedSha256: 'a'.repeat(64),
        parserVersion: 'parser-1',
        profileSchemaVersion: 2,
        force: false,
      }),
    ).rejects.toThrow('地图解析进程没有返回有效结果');
  });
});
