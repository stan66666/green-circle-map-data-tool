import { EventEmitter } from 'node:events';
import type { Worker } from 'node:worker_threads';

import type { MapRecord } from '../../../maps/types/map.js';
import { BackgroundComparisonService } from '../background-comparison-service.js';
import { ComparisonDataError } from '../comparison-service.js';

class TestWorker extends EventEmitter {
  terminate = vi.fn(async () => 0);
}

function setup(timeoutMs = 1000) {
  const workers: TestWorker[] = [];
  const log = vi.fn();
  const createWorker = vi.fn(() => {
    const worker = new TestWorker();
    workers.push(worker);
    return worker as unknown as Worker;
  });
  const service = new BackgroundComparisonService({
    repository: { listMaps: () => [], getByIds: () => new Map() },
    workerUrl: new URL('file:///comparison-worker.js'), timeoutMs, createWorker, log,
  });
  return { service, workers, createWorker, log };
}
const input = { baselineMapId: 'old', currentMapId: 'new' };
const result = { summary: { total: 52 }, towers: [] };

describe('background comparison lifecycle', () => {
  afterEach(() => vi.useRealTimers());

  it('publishes the unchanged result only after the worker has released its heap', async () => {
    const { service, workers, createWorker, log } = setup();
    const task = service.compare(input);
    await Promise.resolve();
    let release!: () => void;
    workers[0].terminate.mockImplementation(() => new Promise(resolve => { release = () => resolve(0); }));
    let published = false;
    void task.then(() => { published = true; });
    workers[0].emit('message', { ok: true, report: result });
    await Promise.resolve();
    expect(published).toBe(false);
    release();
    await expect(task).resolves.toEqual(result);
    expect(createWorker.mock.calls).toHaveLength(1);
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'completed' }));
  });

  it('serializes jobs and uses a fresh worker for each comparison', async () => {
    const { service, workers } = setup();
    const first = service.compare(input);
    const second = service.compare({ ...input, currentMapId: 'another' });
    await Promise.resolve();
    expect(workers).toHaveLength(1);
    workers[0].emit('message', { ok: true, report: result });
    await first;
    await Promise.resolve();
    expect(workers).toHaveLength(2);
    workers[1].emit('message', { ok: true, report: result });
    await expect(second).resolves.toEqual(result);
  });

  it('preserves actionable map validation failures across the thread boundary', async () => {
    const { service, workers } = setup();
    const task = service.compare(input);
    const rejection = expect(task).rejects.toBeInstanceOf(ComparisonDataError);
    await Promise.resolve();
    workers[0].emit('message', { ok: false, error: {
      code: 'COMPARISON_DATA_NOT_READY', mapId: 'old', mapVersion: 'V1', message: 'hash mismatch',
    } });
    await rejection;
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  });

  it('terminates a stalled job and allows retry after timeout', async () => {
    vi.useFakeTimers();
    const { service, workers } = setup(100);
    const task = service.compare(input);
    const rejection = expect(task).rejects.toMatchObject({ code: 'COMPARISON_TIMEOUT' });
    await vi.advanceTimersByTimeAsync(101);
    await rejection;
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
    const retry = service.compare(input);
    await Promise.resolve();
    workers[1].emit('message', { ok: true, report: result });
    await expect(retry).resolves.toEqual(result);
  });

  it.each(['error', 'exit', 'malformed'] as const)('rejects %s instead of leaving the interface busy', async event => {
    const { service, workers } = setup();
    const task = service.compare(input);
    const rejection = expect(task).rejects.toMatchObject({ code: 'COMPARISON_WORKER_FAILED' });
    await Promise.resolve();
    if (event === 'error') workers[0].emit('error', new Error('worker failed'));
    else if (event === 'exit') workers[0].emit('exit', 1);
    else workers[0].emit('message', { ok: false });
    await rejection;
  });

  it('stops both running and queued work on application exit', async () => {
    const { service, workers } = setup();
    const active = service.compare(input);
    const queued = service.compare(input);
    const rejected = Promise.all([
      expect(active).rejects.toMatchObject({ code: 'COMPARISON_CANCELLED' }),
      expect(queued).rejects.toMatchObject({ code: 'COMPARISON_CANCELLED' }),
    ]);
    await Promise.resolve();
    service.dispose();
    await rejected;
    expect(workers).toHaveLength(1);
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  });

  it('moves parse-completion validation off the main thread too', async () => {
    const { service, workers, createWorker } = setup();
    const map = { id: 'map', dataDirectory: 'artifacts' } as MapRecord;
    const task = service.assertMapReadyForComparison(map);
    await Promise.resolve();
    expect(createWorker).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ operation: 'validate', map }));
    workers[0].emit('message', { ok: true, report: null });
    await expect(task).resolves.toBeUndefined();
  });
});
