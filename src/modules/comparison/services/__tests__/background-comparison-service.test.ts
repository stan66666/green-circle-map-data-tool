import { EventEmitter } from 'node:events';
import type { Worker } from 'node:worker_threads';

import type { MapRecord } from '../../../maps/types/map.js';
import { BackgroundComparisonService } from '../background-comparison-service.js';
import { ComparisonDataError } from '../comparison-service.js';

class TestWorker extends EventEmitter {
  terminate = vi.fn(async () => 0);
}

function setup(timeoutMs = 1000, noProgressTimeoutMs?:number) {
  const workers: TestWorker[] = [];
  const log = vi.fn();
  const createWorker = vi.fn(() => {
    const worker = new TestWorker();
    workers.push(worker);
    return worker as unknown as Worker;
  });
  const service = new BackgroundComparisonService({
    repository: { listMaps: () => [], getByIds: () => new Map() },
    workerUrl: new URL('file:///comparison-worker.js'), timeoutMs, noProgressTimeoutMs, createWorker, log,
  });
  return { service, workers, createWorker, log };
}
const input = { baselineMapId: 'old', currentMapId: 'new' };
const result = { summary: { total: 52 }, towers: [] };

describe('background comparison lifecycle', () => {
  it('comparison cancellation leaves active parser verification alive and removes its queued comparison',async()=>{
    const {service,workers}=setup();
    const validation=service.assertMapReadyForComparison({id:'parsing-map'} as MapRecord);
    await Promise.resolve();
    expect(service.getTaskStatus()).toMatchObject({state:'idle',pending:0});
    const comparison=service.compare(input),rejected=expect(comparison).rejects.toMatchObject({code:'COMPARISON_CANCELLED'});
    expect(service.cancel()).toBe(true);await rejected;
    expect(workers[0].terminate).not.toHaveBeenCalled();
    workers[0].emit('message',{ok:true,report:null});await validation;
    await service.dispose();expect(workers).toHaveLength(1);
  });
  it('comparison cancellation stops an active comparison but lets queued parser verification finish',async()=>{
    const {service,workers}=setup();const comparison=service.compare(input),rejected=expect(comparison).rejects.toMatchObject({code:'COMPARISON_CANCELLED'});
    await Promise.resolve();const validation=service.assertMapReadyForComparison({id:'parsing-map'} as MapRecord);
    service.cancel();await rejected;
    await vi.waitFor(()=>expect(workers).toHaveLength(2));
    workers[1].emit('message',{ok:true,report:null});await validation;
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);await service.dispose();
  });
  it('exit still owns active parser verification',async()=>{
    const {service,workers}=setup();const task=service.assertMapReadyForComparison({id:'map'} as MapRecord),rejected=expect(task).rejects.toMatchObject({code:'COMPARISON_CANCELLED'});
    await Promise.resolve();expect(service.cancel()).toBe(false);expect(workers[0].terminate).not.toHaveBeenCalled();
    await service.dispose();await rejected;expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  });
  it('cancels a queued map validation without cancelling the active comparison',async()=>{
    const {service,workers}=setup();const comparison=service.compare(input);await Promise.resolve();
    const controller=new AbortController(),validation=service.assertMapReadyForComparison({id:'map'} as MapRecord,controller.signal),rejected=expect(validation).rejects.toMatchObject({code:'COMPARISON_CANCELLED'});
    controller.abort();await rejected;expect(workers).toHaveLength(1);expect(workers[0].terminate).not.toHaveBeenCalled();workers[0].emit('message',{ok:true,report:result});await expect(comparison).resolves.toEqual(result);await service.dispose();expect(workers).toHaveLength(1);
  });
  it('cancels only the running map validation and allows a queued comparison to continue',async()=>{
    const {service,workers}=setup(),controller=new AbortController();const validation=service.assertMapReadyForComparison({id:'map'} as MapRecord,controller.signal),rejected=expect(validation).rejects.toMatchObject({code:'COMPARISON_CANCELLED'});await Promise.resolve();
    const comparison=service.compare(input);controller.abort();await rejected;await vi.waitFor(()=>expect(workers).toHaveLength(2));workers[1].emit('message',{ok:true,report:result});await expect(comparison).resolves.toEqual(result);expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  });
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
    expect(service.getTaskStatus()).toMatchObject({state:'running',phase:'结束计算并核对结果',pending:1});
    release();
    await expect(task).resolves.toEqual(result);
    expect(service.getTaskStatus()).toMatchObject({state:'completed',phase:'对比结果已就绪',pending:0});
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
    await vi.waitFor(()=>expect(createWorker).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ operation: 'validate', map })));
    workers[0].emit('message', { ok: true, report: null });
    await expect(task).resolves.toBeUndefined();
  });
  it('receives actual stages without publishing a result and freezes completed elapsed time',async()=>{
    vi.useFakeTimers();const {service,workers}=setup(10000);const task=service.compare(input);await Promise.resolve();
    workers[0].emit('message',{kind:'progress',stage:'compare.mechanics'});
    expect(service.getTaskStatus()).toMatchObject({state:'running',phase:'比较机制与公式'});
    await vi.advanceTimersByTimeAsync(200);
    workers[0].emit('message',{ok:true,report:result});await task;
    const elapsed=service.getTaskStatus().elapsedMs;await vi.advanceTimersByTimeAsync(500);
    expect(service.getTaskStatus().elapsedMs).toBe(elapsed);
  });
  it('cancels running and queued jobs but permits a fresh retry',async()=>{
    const {service,workers}=setup();const active=service.compare(input);const queued=service.compare(input);
    const rejected=Promise.all([expect(active).rejects.toMatchObject({code:'COMPARISON_CANCELLED'}),expect(queued).rejects.toMatchObject({code:'COMPARISON_CANCELLED'})]);
    await Promise.resolve();expect(service.cancel()).toBe(true);await rejected;expect(workers).toHaveLength(1);
    const retry=service.compare(input);await Promise.resolve();workers[1].emit('message',{ok:true,report:result});await expect(retry).resolves.toEqual(result);
  });
  it('distinguishes no progress from total timeout and permits recovery',async()=>{
    vi.useFakeTimers();const {service,workers}=setup(10000,1500);const task=service.compare(input);
    const rejected=expect(task).rejects.toMatchObject({code:'COMPARISON_NO_PROGRESS'});
    await vi.advanceTimersByTimeAsync(1000);workers[0].emit('message',{kind:'progress',stage:'compare.common'});
    await vi.advanceTimersByTimeAsync(1000);expect(service.getTaskStatus().state).toBe('running');
    await vi.advanceTimersByTimeAsync(1000);await rejected;expect(workers[0].terminate).toHaveBeenCalledTimes(1);
    const retry=service.compare(input);await Promise.resolve();workers[1].emit('message',{ok:true,report:result});await expect(retry).resolves.toEqual(result);
  });
  it('reports memory exhaustion distinctly and retires the worker',async()=>{
    const {service,workers}=setup();const task=service.compare(input);const rejected=expect(task).rejects.toMatchObject({code:'COMPARISON_MEMORY_ERROR'});
    await Promise.resolve();workers[0].emit('error',Object.assign(new Error('heap limit'),{code:'ERR_WORKER_OUT_OF_MEMORY'}));await rejected;expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  });

});
