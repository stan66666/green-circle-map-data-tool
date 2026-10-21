import { createHash } from 'node:crypto';
import { build } from 'vite';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import parserConfig from '../../../config/map-parser.json' with { type: 'json' };
import { MapRepository } from '../../modules/maps/repository/map-repository.js';
import { BackgroundComparisonService } from '../../modules/comparison/services/background-comparison-service.js';
import { ComparisonService } from '../../modules/comparison/services/comparison-service.js';
import {playerComparisonReport} from '../../modules/comparison/services/player-comparison-report.js';
import {historicalDatabasePath} from '../../test/historical-inputs.js';

describe('real comparison worker', () => {
  it('returns every player field and witness through a real worker without blocking the parent', async () => {
    const projectRoot = process.cwd();
    const lifecycleCli = path.join(projectRoot, 'tools/storage_lifecycle.py');
    const begin = spawnSync('python', [lifecycleCli, '--project-root', projectRoot,
      'begin', '--purpose', 'comparison worker test bundle'], { encoding: 'utf8' });
    if (begin.status !== 0) throw new Error(begin.stderr || 'Could not create comparison worker test workspace');
    const workspace = JSON.parse(begin.stdout) as { workspaceId: string; path: string };
    const workspacePath = path.join(projectRoot, '.packaging', 'work', 'managed', workspace.workspaceId, 'data');
    const bundleRoot = path.join(workspacePath, 'electron-build');
    const outfile = path.join(bundleRoot, 'comparison-worker.js');
    let database: DatabaseSync | undefined;
    let background: BackgroundComparisonService | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let succeeded = false;
    try {
      database = new DatabaseSync(historicalDatabasePath(), { readOnly: true });
      const repository = new MapRepository(database);
      await mkdir(bundleRoot, { recursive: true });
      await build({
        configFile: path.join(projectRoot, 'vite.main.config.ts'),
        mode: 'test',
        build: {
          outDir: bundleRoot,
          emptyOutDir: true,
          sourcemap: false,
        },
      });
      const input = {
        baselineMapId: '5af54bd3-b387-4ed6-982d-5cc1d3e5d355',
        currentMapId: '7961faf2-4336-4922-8a3f-540e8a8e1e68',
      };
      const dependencies = {
        repository,
        expectedParserVersion: parserConfig.parserVersion,
        expectedProfileSchemaVersion: parserConfig.profileSchemaVersion,
      };
      const expected = await new ComparisonService(dependencies).compare(input);
      background = new BackgroundComparisonService({
        ...dependencies, workerUrl: pathToFileURL(outfile), log: () => undefined,
      });
      const gaps: number[] = [];
      let lastTick = performance.now();
      timer = setInterval(() => {
        const now = performance.now();
        gaps.push(now - lastTick);
        lastTick = now;
      }, 25);
      const actual = await background.compare(input);
      clearInterval(timer);
      const reportHash = (report: unknown) => createHash('sha256').update(JSON.stringify(report)).digest('hex');
      expect(reportHash(actual)).toBe(reportHash(playerComparisonReport(expected)));
      for(const key of ['summary','towers','sourceValidation','monsters','monsterSummary','classifiedTowers','classifiedTowerSummary','announcementAudit','commonFactComparison','commonFactDomainCoverage'] as const){
        expect(reportHash(actual[key]??null)).toBe(reportHash(expected[key]??null));
      }
      expect(actual.sourceReconciliation?.fields).toEqual(expected.sourceReconciliation?.fields);
      expect(actual.sourceReconciliation?.summary).toEqual(expected.sourceReconciliation?.summary);
      const identities = actual.towers.flatMap(tower => tower.changes.map(change => change.identity));
      expect(identities.length).toBeGreaterThan(0);
      expect(identities.every(identity => identity?.entityId && identity.fieldId)).toBe(true);
      expect(JSON.parse(JSON.stringify(actual))).toEqual(actual);
      expect(gaps.length).toBeGreaterThan(3);
      expect(Math.max(...gaps)).toBeLessThan(1000);
      const current = repository.getByIds([input.currentMapId], 'withArchived').get(input.currentMapId)!;
      await expect(background.assertMapReadyForComparison(current)).resolves.toBeUndefined();
      succeeded = true;
    } finally {
      if (timer) clearInterval(timer);
      await background?.dispose();
      database?.close();
      const finish = spawnSync('python', [lifecycleCli, '--project-root', projectRoot,
        'finish', '--id', workspace.workspaceId, '--state', succeeded ? 'success' : 'failure'],
      { encoding: 'utf8' });
      if (finish.status !== 0) throw new Error(finish.stderr || 'Could not finish comparison worker test workspace');
    }
  }, 240_000);
});
