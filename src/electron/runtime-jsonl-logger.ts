import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

export type RuntimeLogEntry = Readonly<Record<string, unknown>>;

export function createRuntimeJsonlLogger(
  filePath: string,
  source: string,
): (entry: RuntimeLogEntry) => Promise<void> {
  return async (entry) => {
    await mkdir(path.dirname(filePath), { recursive: true });
    await appendFile(
      filePath,
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        source,
        ...entry,
      })}\n`,
      'utf8',
    );
  };
}
