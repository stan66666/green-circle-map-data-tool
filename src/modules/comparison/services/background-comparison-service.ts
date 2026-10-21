import {taskLimits} from '../../maps/services/task-limits.js';
import {performanceSpan} from '../../maps/services/performance-trace.js';
import {mapValidationFingerprint} from '../../maps/services/validation-fingerprint.js';
import {ComparisonResultCache} from './comparison-result-cache.js';
import {createHash} from 'node:crypto';
import {currentSnapshotRules} from './snapshot-identity.js';
import type {ComparisonTaskStatus} from '../../../shared/types/task-status.js';
import { Worker } from 'node:worker_threads';
import type {EventEmitter} from 'node:events';
export interface TaskWorker extends EventEmitter {terminate():Promise<number>}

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
  resultCacheDirectory?:string;
  workerUrl: URL;
  log: (entry: Readonly<Record<string, unknown>>) => void;
  timeoutMs?: number;
  noProgressTimeoutMs?: number;
  createWorker?: (url: URL, request: ComparisonWorkerRequest) => TaskWorker;
}
interface ComparisonWorkflow {mapIds:string[];state:ComparisonTaskStatus['state'];phase:string;started:number;ended?:number;controller:AbortController}

export class ComparisonTaskError extends Error {
  constructor(readonly code: string, readonly safeMessage: string, details = safeMessage) {
    super(details);
  }
}

export class BackgroundComparisonService {
  private readonly resultCache?:ComparisonResultCache;
  private readonly listing: ComparisonService;
  private queue: Promise<void> = Promise.resolve();
  private pending = 0;
  private disposed = false;
  private cancellationEpoch=0;
  private phase='等待任务';private taskState:ComparisonTaskStatus['state']='idle';private taskStarted=0;private taskEnded=0;
  private workflows=new Set<ComparisonWorkflow>();private lastWorkflow?:ComparisonWorkflow;
  getTaskStatus():ComparisonTaskStatus {const limits=taskLimits(),workflow=[...this.workflows][0]??this.lastWorkflow;return {state:workflow?.state??'idle',phase:workflow?.phase??'等待对比',elapsedMs:workflow?(workflow.ended??Date.now())-workflow.started:0,timeoutMs:this.dependencies.timeoutMs??limits.comparisonMs,noProgressTimeoutMs:this.dependencies.noProgressTimeoutMs??limits.noProgressMs,pending:this.workflows.size};}
  private readonly fingerprintTasks=new Set<AbortController>();
  /** UI comparison cancellation never owns a parser's post-parse validation. */
  cancel():boolean {this.cancellationEpoch++;const active=this.workflows.size>0||this.fingerprintTasks.size>0||this.activeOperation==='compare';for(const workflow of this.workflows)workflow.controller.abort();for(const controller of this.fingerprintTasks)controller.abort();if(this.activeOperation==='compare')this.cancelActive?.();return active;}
  /** Deleting one map owns only workflows which actually include that map. */
  cancelForMap(mapId:string):boolean {let cancelled=false;for(const workflow of this.workflows){if(workflow.mapIds.includes(mapId)){workflow.controller.abort();cancelled=true;}}return cancelled;}
  private cancelActive: (() => void) | null = null;
  private activeOperation:ComparisonWorkerRequest['operation']|null=null;

  constructor(private readonly dependencies: Dependencies) {
    this.listing = new ComparisonService(dependencies);
    if(dependencies.resultCacheDirectory)this.resultCache=new ComparisonResultCache(dependencies.resultCacheDirectory,entry=>this.log(entry));
  }

  listComparableMaps() {
    return this.listing.listComparableMaps();
  }

  async compare(input: ComparisonRequest): Promise<MapComparisonReport> {
    const workflow:ComparisonWorkflow={mapIds:[input.baselineMapId,input.currentMapId],state:'running',phase:'核对对比输入与来源',started:Date.now(),controller:new AbortController()};this.workflows.add(workflow);
    try{const result=await this.compareWithLifecycle(input,workflow);workflow.state='completed';workflow.phase='对比结果已就绪';return result;}
    catch(error){workflow.state=error instanceof ComparisonTaskError&&error.code==='COMPARISON_CANCELLED'?'cancelled':'failed';workflow.phase=workflow.state==='cancelled'?'对比已取消':'对比失败';throw error;}
    finally{workflow.ended=Date.now();this.workflows.delete(workflow);this.lastWorkflow=workflow;}
  }

  private async compareWithLifecycle(input:ComparisonRequest,workflow:ComparisonWorkflow):Promise<MapComparisonReport>{
    const epoch=this.cancellationEpoch;
    const fingerprint=this.resultCache?await this.resultFingerprint(input,workflow.controller.signal):null;
    if(workflow.controller.signal.aborted||this.disposed||epoch!==this.cancellationEpoch)throw new ComparisonTaskError('COMPARISON_CANCELLED','后台对比已停止');
    if(fingerprint){const saved=await this.resultCache!.read(input,fingerprint);if(saved){const after=await this.resultFingerprint(input,workflow.controller.signal);if(workflow.controller.signal.aborted||epoch!==this.cancellationEpoch||this.disposed)throw new ComparisonTaskError('COMPARISON_CANCELLED','后台对比已停止');if(after!==fingerprint)throw new ComparisonTaskError('COMPARISON_SOURCE_CHANGED','资料在核对期间发生变化，请重试');return saved;}}
    workflow.state='queued';workflow.phase='等待后台对比';
    const report = await this.enqueue({
      ...this.settings(),
      operation: 'compare',
      maps: this.dependencies.repository.listMaps('withArchived'),
      input,
    },workflow.controller.signal,workflow);
    if (!report) throw new ComparisonTaskError('COMPARISON_WORKER_FAILED', '地图对比没有返回结果，请重试');
    if(fingerprint){workflow.phase='核对对比后的完整来源';const after=await this.resultFingerprint(input,workflow.controller.signal);if(workflow.controller.signal.aborted||epoch!==this.cancellationEpoch||this.disposed)throw new ComparisonTaskError('COMPARISON_CANCELLED','后台对比已停止');if(after!==fingerprint)throw new ComparisonTaskError('COMPARISON_SOURCE_CHANGED','资料在对比期间发生变化，请重试');report.resultIdentity=createHash('sha256').update(fingerprint).update(JSON.stringify(report)).digest('hex');workflow.phase='保存对比结果';await this.resultCache!.write(input,fingerprint,report).catch(error=>this.log({operation:'comparison.cache',event:'write_failed',reason:String(error)}));}
    return report;
  }

  async getCached(input:ComparisonRequest):Promise<MapComparisonReport|null>{
    if(!this.resultCache||!await this.resultCache.has(input))return null;
    const epoch=this.cancellationEpoch,fingerprint=await this.resultFingerprint(input);if(!fingerprint)return null;
    const saved=await this.resultCache.read(input,fingerprint);
    if(epoch!==this.cancellationEpoch||this.disposed||saved&&await this.resultFingerprint(input)!==fingerprint)return null;
    return saved;
  }

  private async resultFingerprint(input:ComparisonRequest,signal?:AbortSignal):Promise<string|null>{
    if(signal?.aborted)throw new ComparisonTaskError('COMPARISON_CANCELLED','后台对比已停止');
    if(input.baselineMapId===input.currentMapId)return null;
    const maps=this.dependencies.repository.getByIds([input.baselineMapId,input.currentMapId],'withArchived'),a=maps.get(input.baselineMapId),b=maps.get(input.currentMapId);if(!a||!b)return null;
    const settings={...this.settings(),rules:currentSnapshotRules()};
    const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();this.fingerprintTasks.add(controller);
    try{
      const values=await Promise.all([a,b].map(map=>mapValidationFingerprint(map,this.dependencies.workerUrl,settings,{signal:controller.signal})));
      return values.every(Boolean)?createHash('sha256').update(JSON.stringify(values)).digest('hex'):null;
    }catch(error){if(controller.signal.aborted)throw new ComparisonTaskError('COMPARISON_CANCELLED','后台对比已停止');throw error;}
    finally{signal?.removeEventListener('abort',abort);controller.abort();this.fingerprintTasks.delete(controller);}
  }

  async assertMapReadyForComparison(map: MapRecord, signal?:AbortSignal): Promise<void> {
    await this.enqueue({ ...this.settings(), operation: 'validate', map },signal);
  }

  /** Cancellation can return to its caller before the worker has actually exited. */
  waitForIdle(): Promise<void> { return this.queue; }

  dispose(): Promise<void> {
    this.disposed = true;
    this.cancel();
    this.cancelActive?.(); // Application exit owns every remaining business task.
    return this.queue;
  }

  private settings(): WorkerSettings {
    return {
      expectedParserVersion: this.dependencies.expectedParserVersion,
      expectedProfileSchemaVersion: this.dependencies.expectedProfileSchemaVersion,
    };
  }

  private async enqueue(request: ComparisonWorkerRequest,signal?:AbortSignal,workflow?:ComparisonWorkflow): Promise<MapComparisonReport | null> {
    if(signal?.aborted)throw new ComparisonTaskError('COMPARISON_CANCELLED','后台校验已停止');
    if (this.disposed) throw new ComparisonTaskError('COMPARISON_CANCELLED', '后台对比已停止');
    if (this.pending >= 4) throw new ComparisonTaskError('COMPARISON_BUSY', '后台对比任务较多，请稍后重试');
    const epoch=this.cancellationEpoch;this.pending += 1;if(this.pending===1){this.taskStarted=Date.now();this.taskEnded=0;this.taskState='queued';this.phase='等待后台任务';}
    const endQueue=performanceSpan('worker.queue',{operation:request.operation});
    const task = this.queue.then(() => {
      endQueue();
      if (this.disposed||(request.operation==='compare'&&epoch!==this.cancellationEpoch)||signal?.aborted) throw new ComparisonTaskError('COMPARISON_CANCELLED', '后台对比已停止');
      return this.run(request,signal,workflow);
    });
    this.queue = task.then(() => undefined, () => undefined);
    let abort:(()=>void)|undefined;
    const cancelled=new Promise<never>((_resolve,reject)=>{if(signal){abort=()=>reject(new ComparisonTaskError('COMPARISON_CANCELLED','后台校验已停止'));signal.addEventListener('abort',abort,{once:true});}});
    try { return await (signal?Promise.race([task,cancelled]):task); } finally { if(abort)signal?.removeEventListener('abort',abort);this.pending -= 1; }
  }

  private log(entry: Readonly<Record<string, unknown>>): void {
    try { this.dependencies.log(entry); } catch { /* Logging must not strand a task. */ }
  }

  private run(request: ComparisonWorkerRequest,signal?:AbortSignal,workflow?:ComparisonWorkflow): Promise<MapComparisonReport | null> {
    const startedAt = performance.now();this.taskState='running';this.phase='读取并校验地图事实';this.taskStarted=Date.now();this.taskEnded=0;
    if(workflow){workflow.state='running';workflow.phase=this.phase;}
    const context = {
      operation: `comparison.${request.operation}`,
      mapIds: request.operation === 'compare'
        ? [request.input.baselineMapId, request.input.currentMapId]
        : [request.map.id],
    };
    const endLifecycle=performanceSpan('worker.lifecycle',context);
    this.log({ ...context, event: 'started' });
    return new Promise((resolve, reject) => {
      let worker: TaskWorker;
      try {
        worker = this.dependencies.createWorker
          ? this.dependencies.createWorker(this.dependencies.workerUrl, request)
          : new Worker(this.dependencies.workerUrl, { workerData: request });
      } catch (error) {
        endLifecycle();
        this.taskState='failed';this.taskEnded=Date.now();
        this.log({ ...context, event: 'failed', errorMessage: String(error) });
        reject(new ComparisonTaskError('COMPARISON_WORKER_FAILED', '后台对比启动失败，请重试', String(error)));
        return;
      }
      let finished = false;let lastProgress=Date.now();
      const finish = (report: MapComparisonReport | null, error?: Error) => {
        if (finished) return;
        finished = true;this.taskEnded=Date.now();
        clearTimeout(timer);clearInterval(stallTimer);signal?.removeEventListener('abort',abort);this.taskState=error?(error instanceof ComparisonTaskError&&error.code==='COMPARISON_CANCELLED'?'cancelled':'failed'):'completed';
        this.cancelActive = null;this.activeOperation=null;
        if(workflow&&!error)workflow.phase='结束计算并核对结果';
        // Retire the isolate before publishing its result; no fact graph stays in the UI process.
        void worker.terminate().then(() => {
          endLifecycle();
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
          endLifecycle();
          this.log({ ...context, event: 'failed', errorMessage: String(terminationError) });
          reject(error ?? new ComparisonTaskError('COMPARISON_WORKER_FAILED', '后台对比结束异常，请重试'));
        });
      };
      const timer = setTimeout(() => finish(null, new ComparisonTaskError(
        'COMPARISON_TIMEOUT', '地图对比超时，后台任务已停止，可以重新对比',
      )), this.dependencies.timeoutMs ?? taskLimits().comparisonMs);
      const stallTimer=setInterval(()=>{if(Date.now()-lastProgress>(this.dependencies.noProgressTimeoutMs??taskLimits().noProgressMs))finish(null,new ComparisonTaskError('COMPARISON_NO_PROGRESS','对比持续无进展，后台任务已安全停止；请检查可用内存后重试'));},1000);
      this.activeOperation=request.operation;
      this.cancelActive = () => finish(null, new ComparisonTaskError('COMPARISON_CANCELLED', '后台对比已停止'));
      const abort=()=>finish(null,new ComparisonTaskError('COMPARISON_CANCELLED','后台校验已停止'));
      signal?.addEventListener('abort',abort,{once:true});
      if(signal?.aborted)abort();
      worker.on('message', (message: ComparisonWorkerResponse|{kind:'progress';stage:string}) => {
        if(finished)return;
        if(message&&'kind' in message&&message.kind==='progress'){lastProgress=Date.now();const labels:Record<string,string>={'compare.load_artifacts':'读取与校验地图事实','snapshot.parse':'解析快照数据','snapshot.decompress':'解压快照数据','snapshot.lineage_validation':'校验机制与来源','compare.traditional_towers':'比较成长塔与英雄塔','compare.classified':'比较分类塔','compare.common':'比较公共事实','compare.mechanic_load':'读取并核对机制','compare.mechanics':'比较机制与公式','compare.domain_adapter':'整理比较结果'};this.phase=labels[message.stage]??'处理地图数据';if(workflow)workflow.phase=this.phase;return;}
        const response=message as ComparisonWorkerResponse;
        performanceSpan('worker.receive',context)();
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
        (error as NodeJS.ErrnoException).code==='ERR_WORKER_OUT_OF_MEMORY'?'COMPARISON_MEMORY_ERROR':'COMPARISON_WORKER_FAILED', (error as NodeJS.ErrnoException).code==='ERR_WORKER_OUT_OF_MEMORY'?'可用内存不足，后台对比已停止；请关闭其他大型程序后重试':'后台对比出现异常，请重试', error.message,
      )));
      worker.once('exit', code => {
        if (!finished) finish(null, new ComparisonTaskError(
          'COMPARISON_WORKER_FAILED', '后台对比提前退出，请重试', `Worker exited without a result: ${code}`,
        ));
      });
    });
  }
}
