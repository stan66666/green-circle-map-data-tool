import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import parserConfig from '../../../config/map-parser.json' with { type: 'json' };
import { MapRepository } from '../../modules/maps/repository/map-repository.js';
import { BackgroundComparisonService } from '../../modules/comparison/services/background-comparison-service.js';
import { ComparisonService } from '../../modules/comparison/services/comparison-service.js';

describe('real comparison worker', () => {
  it('returns the entire unchanged report through a real worker without blocking the parent', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'comparison-worker-test-'));
    const outfile = path.join(directory, 'worker.mjs');
    const database = new DatabaseSync(path.join(process.cwd(), 'app_data/database/green-circle.db'), { readOnly: true });
    const repository = new MapRepository(database);
    let background: BackgroundComparisonService | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      await build({
        absWorkingDir: process.cwd(),
        entryPoints: [path.join(process.cwd(), 'src/electron/comparison-worker.ts')],
        outfile, bundle: true, platform: 'node', format: 'esm', target: 'node24',
        tsconfig: path.join(process.cwd(), 'tsconfig.electron.json'),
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
      expect(actual).toEqual(expected);
      expect(gaps.length).toBeGreaterThan(3);
      expect(Math.max(...gaps)).toBeLessThan(1000);
      const current = repository.getByIds([input.currentMapId], 'withArchived').get(input.currentMapId)!;
      await expect(background.assertMapReadyForComparison(current)).resolves.toBeUndefined();
    } finally {
      if (timer) clearInterval(timer);
      await background?.dispose();
      database.close();
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000);
});
