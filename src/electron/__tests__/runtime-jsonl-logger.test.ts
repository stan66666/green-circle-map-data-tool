import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createRuntimeJsonlLogger } from '../runtime-jsonl-logger.js';

describe('runtime JSONL logger', () => {
  it('creates the log directory and keeps parser failure details in a local file', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'green-circle-log-'));
    try {
      const logPath = path.join(root, 'logs', 'map-artifacts.jsonl');
      const log = createRuntimeJsonlLogger(logPath, 'map-artifacts');

      await log({ operation: 'parse', mapId: 'map-1', errorMessage: 'failed' });

      const entry = JSON.parse((await readFile(logPath, 'utf8')).trim()) as Record<string, unknown>;
      expect(entry).toMatchObject({
        source: 'map-artifacts',
        operation: 'parse',
        mapId: 'map-1',
        errorMessage: 'failed',
      });
      expect(entry.timestamp).toEqual(expect.any(String));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
