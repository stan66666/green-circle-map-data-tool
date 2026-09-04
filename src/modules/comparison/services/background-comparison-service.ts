import { Worker } from 'node:worker_threads';

import type { MapRecord } from '../../maps/types/map.js';
import type { ComparisonRequest, MapComparisonReport } from '../types/comparison.js';
import { ComparisonDataError, ComparisonService, type ComparisonServiceDependencies } from './comparison-service.js';

interface WorkerSettings {
  expectedParserVersion?: string;
  expectedProfileSchemaVersion?: number;
}

export type ComparisonWorkerRequest = WorkerSettings & (
  | { operation: 'compare'; maps: MapRecord[]; input: ComparisonRequest }
  | { operation: 'validate'; map: MapRecord }
);

export type ComparisonWorkerResponse =
  | { ok: true; report: MapComparisonReport | null }
  | { ok: false; error: { message: string; code?: string; mapId?: string; mapVersion?: string } };

interface Dependencies extends ComparisonServiceDependencies {
  workerUrl: URL;
  log: (entry: Readonly<Record<string, unknown>>) => void;
  timeoutMs?: number;
  createWorker?: (url: URL, request: ComparisonWorkerRequest) => Worker;
}

export class ComparisonTaskError extends Error {
  constructor(readonly code: string, readonly safeMessage: string, details = safeMessage) {
    super(details);
  }
}

export class BackgroundComparisonService {
  private readonly listing: ComparisonService;
  private queue: Promise<void> = Promise.resolve();
  private pending = 0;
  private disposed = false;
  private cancelActive: (() => void) | null = null;

  constructor(private readonly dependencies: Dependencies) {
    this.listing = new ComparisonService(dependencies);
  }

  listComparableMaps() {
    return this.listing.listComparableMaps();
  }

  async compare(input: ComparisonRequest): Promise<MapComparisonReport> {
    const report = await this.enqueue({
      ...this.settings(),
      operation: 'compare',
      maps: this.dependencies.repository.listMaps('withArchived'),
      input,
    });
    if (!report) throw new ComparisonTaskError('COMPARISON_WORKER_FAILED', '地图对比没有返回结果，请重试');
    return report;
  }

  async assertMapReadyForComparison(map: MapRecord): Promise<void> {
    await this.enqueue({ ...this.settings(), operation: 'validate', map });
  }

  dispose(): Promise<void> {
    this.disposed = true;
    this.cancelActive?.();
    return this.queue;
  }

  private settings(): WorkerSettings {
    return {
      expectedParserVersion: this.dependencies.expectedParserVersion,
      expectedProfileSchemaVersion: this.dependencies.expectedProfileSchemaVersion,
    };
  }

  private async enqueue(request: ComparisonWorkerRequest): Promise<MapComparisonReport | null> {
    if (this.disposed) throw new ComparisonTaskError('COMPARISON_CANCELLED', '后台对比已停止');
    if (this.pending >= 4) throw new ComparisonTaskError('COMPARISON_BUSY', '后台对比任务较多，请稍后重试');
    this.pending += 1;
    const task = this.queue.then(() => {
      if (this.disposed) throw new ComparisonTaskError('COMPARISON_CANCELLED', '后台对比已停止');
      return this.run(request);
    });
    this.queue = task.then(() => undefined, () => undefined);
    try { return await task; } finally { this.pending -= 1; }
  }

  private log(entry: Readonly<Record<string, unknown>>): void {
    try { this.dependencies.log(entry); } catch { /* Logging must not strand a task. */ }
  }

  private run(request: ComparisonWorkerRequest): Promise<MapComparisonReport | null> {
    const startedAt = performance.now();
    const context = {
      operation: `comparison.${request.operation}`,
      mapIds: request.operation === 'compare'
        ? [request.input.baselineMapId, request.input.currentMapId]
        : [request.map.id],
    };
    this.log({ ...context, event: 'started' });
    return new Promise((resolve, reject) => {
      let worker: Worker;
      try {
        worker = this.dependencies.createWorker
          ? this.dependencies.createWorker(this.dependencies.workerUrl, request)
          : new Worker(this.dependencies.workerUrl, { workerData: request });
      } catch (error) {
        this.log({ ...context, event: 'failed', errorMessage: String(error) });
        reject(new ComparisonTaskError('COMPARISON_WORKER_FAILED', '后台对比启动失败，请重试', String(error)));
        return;
      }
      let finished = false;
      const finish = (report: MapComparisonReport | null, error?: Error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        this.cancelActive = null;
        // Retire the isolate before publishing its result; no fact graph stays in the UI process.
        void worker.terminate().then(() => {
          worker.removeAllListeners();
          this.log({
            ...context,
            event: error ? 'failed' : 'completed',
            durationMs: Math.round(performance.now() - startedAt),
            mainHeapMiB: Math.round(process.memoryUsage().heapUsed / 1048576),
            ...(error ? { errorMessage: error.message } : {}),
          });
          if (error) reject(error);
          else resolve(report);
        }, (terminationError: unknown) => {
          this.log({ ...context, event: 'failed', errorMessage: String(terminationError) });
          reject(error ?? new ComparisonTaskError('COMPARISON_WORKER_FAILED', '后台对比结束异常，请重试'));
        });
      };
      const timer = setTimeout(() => finish(null, new ComparisonTaskError(
        'COMPARISON_TIMEOUT', '地图对比超时，后台任务已停止，可以重新对比',
      )), this.dependencies.timeoutMs ?? 180_000);
      this.cancelActive = () => finish(null, new ComparisonTaskError('COMPARISON_CANCELLED', '后台对比已停止'));
      worker.once('message', (response: ComparisonWorkerResponse) => {
        if (!response || typeof response.ok !== 'boolean') {
          finish(null, new ComparisonTaskError('COMPARISON_WORKER_FAILED', '后台对比结果无效，请重试'));
        } else if (response.ok) {
          if (request.operation === 'compare' && (!response.report || typeof response.report !== 'object')) {
            finish(null, new ComparisonTaskError('COMPARISON_WORKER_FAILED', '后台对比结果无效，请重试'));
          } else finish(response.report);
        } else if (!response.error || typeof response.error.message !== 'string') {
          finish(null, new ComparisonTaskError('COMPARISON_WORKER_FAILED', '后台对比结果无效，请重试'));
        } else if (response.error.code === 'COMPARISON_DATA_NOT_READY'
          && typeof response.error.mapId === 'string' && typeof response.error.mapVersion === 'string') {
          finish(null, new ComparisonDataError(response.error.mapId, response.error.mapVersion, response.error.message));
        } else {
          finish(null, new ComparisonTaskError('COMPARISON_FAILED', '地图数据对比失败，请重试', response.error.message));
        }
      });
      worker.once('error', error => finish(null, new ComparisonTaskError(
        'COMPARISON_WORKER_FAILED', '后台对比出现异常，请重试', error.message,
      )));
      worker.once('exit', code => {
        if (!finished) finish(null, new ComparisonTaskError(
          'COMPARISON_WORKER_FAILED', '后台对比提前退出，请重试', `Worker exited without a result: ${code}`,
        ));
      });
    });
  }
}
