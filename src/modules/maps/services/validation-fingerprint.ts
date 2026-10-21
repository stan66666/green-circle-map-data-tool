import {existsSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
import type {MapRecord} from '../types/map.js';
import {contentFingerprint} from './content-fingerprint.js';
import {performanceSpan} from './performance-trace.js';

type Result = ReturnType<typeof contentFingerprint>;
type Options = {signal?: AbortSignal; timeoutMs?: number};
type Pending = {finish: (result?: Result, error?: Error) => void};
type Context = {worker: Worker; pending: Map<number, Pending>; sequence: number; closed: boolean; retirement?: Promise<number>};
const workers = new Map<string, Context>();
const retirements = new Set<Promise<number>>();
const cancelled = () => Object.assign(new Error('资料内容校验已停止'), {name: 'AbortError'});

function retire(context: Context, key: string): void {
  if (context.retirement) return;
  context.closed = true;
  if (workers.get(key) === context) workers.delete(key);
  const task = context.worker.terminate();
  context.retirement = task;
  retirements.add(task);
  // Failed termination stays visible to the maintenance boundary (fail closed).
  void task.then(() => retirements.delete(task), () => undefined);
}

/** Admission must be closed and callers drained first. Includes workers whose
 * cancellation already returned but whose file handles are still being retired. */
export async function drainValidationFingerprintWorkers(): Promise<void> {
  if ([...workers.values()].some(context => context.pending.size)) throw new Error('资料内容校验尚未退出');
  for (const [key, context] of workers) retire(context, key);
  await Promise.all([...retirements]);
}

function run(url: URL, map: MapRecord, workerUrl: URL, settings: unknown, options: Options): Promise<Result> {
  if (options.signal?.aborted) return Promise.reject(cancelled());
  let context = workers.get(url.href);
  if (!context) {
    const worker = new Worker(url);
    context = {worker, pending: new Map(), sequence: 0, closed: false};
    const current = context;
    workers.set(url.href, current);
    const failed = (error: Error) => {
      if (current.closed) return;
      retire(current, url.href);
      for (const request of [...current.pending.values()]) request.finish(undefined, error);
    };
    worker.on('message', (message: {id: number; ok: boolean; result: Result; message?: string}) => {
      if (!message || !Number.isSafeInteger(message.id)) {
        failed(new Error('内容校验线程返回了无效结果'));
        return;
      }
      const request = current.pending.get(message.id);
      if (!request) return;
      const result = message.result;
      if (message.ok && result
        && (result.fingerprint === null || typeof result.fingerprint === 'string' && /^[a-f0-9]{64}$/u.test(result.fingerprint))
        && Number.isSafeInteger(result.files) && result.files >= 0
        && Number.isSafeInteger(result.bytes) && result.bytes >= 0) request.finish(result);
      else request.finish(undefined, new Error(message.message ?? '内容校验未完成'));
    });
    worker.on('error', failed);
    worker.on('exit', () => failed(new Error('内容校验线程已结束')));
    worker.unref();
  }
  if (context.pending.size >= 32) return Promise.reject(new Error('资料校验请求较多，请稍后重试'));
  const current = context, id = ++current.sequence;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (result?: Result, error?: Error) => {
      if (settled) return;
      settled = true;
      current.pending.delete(id);
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      if (!current.pending.size) current.worker.unref();
      if (error) reject(error);
      else resolve(result!);
    };
    const abort = () => {
      finish(undefined, cancelled());
      if (!current.pending.size) retire(current, url.href);
    };
    const timer = setTimeout(() => {
      const error = new Error('资料内容校验超时，请重试');
      // A stuck synchronous reader retires its isolate and all queued jobs.
      retire(current, url.href);
      for (const request of [...current.pending.values()]) request.finish(undefined, error);
    }, options.timeoutMs ?? 120000);
    current.pending.set(id, {finish});
    options.signal?.addEventListener('abort', abort, {once: true});
    current.worker.ref();
    try { current.worker.postMessage({id, map, workerUrl: workerUrl.href, settings}); }
    catch (error) { finish(undefined, error as Error); }
  });
}

/** Full byte validation on an owned, lightweight isolate; no hash-result cache. */
export async function mapValidationFingerprint(map: MapRecord, workerUrl: URL, settings: unknown, options: Options = {}): Promise<string | null> {
  if (options.signal?.aborted) throw cancelled();
  if (!map.dataDirectory || workerUrl.protocol !== 'file:') return null;
  const metrics = {mapId: map.id, files: 0, bytes: 0}, end = performanceSpan('readiness.fingerprint', metrics);
  try {
    const url = new URL('content-fingerprint-worker.js', workerUrl);
    const result = existsSync(fileURLToPath(url))
      ? await run(url, map, workerUrl, settings, options)
      : contentFingerprint(map, workerUrl, settings); // Source-only test fixtures.
    if (options.signal?.aborted) throw cancelled();
    metrics.files = result.files;
    metrics.bytes = result.bytes;
    return result.fingerprint;
  } finally { end(); }
}
