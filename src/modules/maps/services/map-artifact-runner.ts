import {taskLimits} from './task-limits.js';
import {performanceSpan} from './performance-trace.js';
import { compactCoverage } from './coverage-compaction.js';
import { ensureRootReceipt, beginProcess, finishProcess } from './coverage-ledger-service.js';
import { execFile } from 'node:child_process';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,rename,rm,stat,lstat,readdir,open,cp,writeFile} from 'node:fs/promises';
import type {ComparisonTaskStatus} from '../../../shared/types/task-status.js';

import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import type {
  MapArtifactRunInput,
  MapArtifactRunner,
} from '../types/map-artifact.js';

interface RunProcessOptions {
  cwd: string;
  shell: false;
  windowsHide: true;
  timeout: number;
  maxBuffer: number;
  signal?:AbortSignal;
}

type RunProcess = (
  command: string,
  args: string[],
  options: RunProcessOptions,
) => Promise<{ stdout: string; stderr: string }>;

interface PythonMapArtifactRunnerDependencies {
  pythonExecutable: string;
  scriptPath?: string;
  runProcess?: RunProcess;
  transactionalPublication?:boolean;
  publicationRename?:typeof rename;
  runtimeRecipe?:(sha:string)=>Promise<{path:string;sha256:string}|undefined>;
  runMaintenance?:(request:ArtifactMaintenanceRequest,signal?:AbortSignal)=>Promise<{fingerprint?:string}>;
}
export interface ArtifactMaintenanceRequest {operation:'compact'|'fingerprint'|'cleanup';directory:string;ownerRoot:string;sourceSha256?:string}

async function renameForPublication(from:string,to:string,move:typeof rename):Promise<void> {
  for(let attempt=0;;attempt++) {
    try {await move(path.toNamespacedPath(from),path.toNamespacedPath(to));return;}
    catch(error) {
      if(attempt>=7 || !['EPERM','EBUSY','EACCES'].includes((error as NodeJS.ErrnoException).code??''))throw error;
      await new Promise(resolve=>setTimeout(resolve,75*(attempt+1)));
    }
  }
}

/** Verify the exact recovery tree before an accepted artifact path is replaced. */
export async function publicationFingerprint(directory:string):Promise<string>{
 const digest=createHash('sha256');
 const tree=async(dir:string)=>{
  const meta=await lstat(dir);if(meta.isSymbolicLink()||!meta.isDirectory())throw new Error('publication_recovery_path');
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
   const file=path.join(dir,entry.name);if(entry.isSymbolicLink())throw new Error('publication_recovery_path');
   if(entry.isDirectory())await tree(file);else{
    const hash=createHash('sha256');let bytes=0;
    for await(const chunk of createReadStream(file)){hash.update(chunk);bytes+=chunk.length;}
    digest.update(JSON.stringify([path.relative(directory,file).split(path.sep).join('/'),bytes,hash.digest('hex')]));
   }
  }
 };await tree(directory);return digest.digest('hex');
}

function parserPath(value:string,scriptPath?:string):string {
 return process.platform==='win32'?path.toNamespacedPath(value):value;
}
export class MapParseTaskError extends Error {
 constructor(readonly code:string,readonly safeMessage:string){super(safeMessage);}
}
/** Stops only the child tree owned by this task. The output is an isolated task tree. */
async function defaultRunProcess(command:string,args:string[],options:RunProcessOptions):Promise<{stdout:string;stderr:string}> {
 return new Promise((resolve,reject)=>{
  const {signal,...nativeOptions}=options;let reason:MapParseTaskError|undefined;let stopping:Promise<void>|undefined;
  const child=execFile(command,args,{...nativeOptions,timeout:0,encoding:'utf8'},(error,stdout,stderr)=>{
   clearTimeout(timer);signal?.removeEventListener('abort',abort);
   void (stopping??Promise.resolve()).then(()=>{if(reason)reject(reason);else if(error)reject(error);else resolve({stdout:String(stdout),stderr:String(stderr)});});
  });
  const stop=(error:MapParseTaskError)=>{if(stopping)return;reason=error;
   stopping=new Promise<void>(done=>{if(process.platform==='win32'&&child.pid){execFile('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,timeout:10000},()=>{child.kill();done();});}else{child.kill();done();}});
  };
  const abort=()=>stop(new MapParseTaskError('MAP_PARSE_CANCELLED','地图解析已取消，已有数据与快照保留'));
  const timer=setTimeout(()=>stop(new MapParseTaskError('MAP_PARSE_TIMEOUT','地图解析超时，已有数据与快照保留；可以重试')),options.timeout);
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 });
}

function isManifest(value: unknown): value is MapArtifactManifest {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as Partial<MapArtifactManifest>;
  return (
    typeof manifest.mapId === 'string' &&
    typeof manifest.mapSha256 === 'string' &&
    typeof manifest.parserVersion === 'string' &&
    typeof manifest.profileSchemaVersion === 'number' &&
    (manifest.status === 'ready' || manifest.status === 'needs_review') &&
    Boolean(manifest.counts) &&
    Boolean(manifest.completeness)
  );
}

function parseManifest(stdout: string): MapArtifactManifest {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .reverse();
  for (const line of lines) {
    try {
      const payload = JSON.parse(line) as { manifest?: unknown };
      if (isManifest(payload.manifest)) return payload.manifest;
    } catch {
      // Continue to the previous line. Some extraction tools may emit progress text.
    }
  }
  throw new Error('地图解析进程没有返回有效结果');
}

export class PythonMapArtifactRunner implements MapArtifactRunner {
  private readonly runProcess: RunProcess;
  private readonly tasks=new Map<string,{controller:AbortController;started:number;ended?:number;state:ComparisonTaskStatus['state'];phase:string;failure?:MapParseTaskError}>();
  cancel(mapId:string):boolean {const task=this.tasks.get(mapId);if(!task||task.state!=='running'||task.phase==='安全提交解析结果')return false;task.controller.abort();return true;}
  getTaskStatus(mapId:string):ComparisonTaskStatus {const task=this.tasks.get(mapId);return {state:task?.state??'idle',phase:task?.phase??'等待解析',elapsedMs:task?(task.ended??Date.now())-task.started:0,timeoutMs:taskLimits().parserMs,noProgressTimeoutMs:Math.min(taskLimits().parserMs,taskLimits().parserNoProgressMs),pending:task?.state==='running'?1:0};}


  constructor(private readonly dependencies: PythonMapArtifactRunnerDependencies) {
    this.runProcess = dependencies.runProcess ?? defaultRunProcess;
  }

  async ensureCoverage(input: MapArtifactRunInput): Promise<void> {
    await ensureRootReceipt(input.outputDirectory, input.mapPath, input.expectedSha256);
    const context = await beginProcess(input.outputDirectory);
    const args = [...(this.dependencies.scriptPath ? [this.dependencies.scriptPath] : []),
      '--map-path', parserPath(input.mapPath, this.dependencies.scriptPath),
      '--output-directory', parserPath(input.outputDirectory, this.dependencies.scriptPath),
      '--expected-sha256', input.expectedSha256, '--map-id', input.mapId, '--coverage-only'];
    try {
      const output = await this.runProcess(this.dependencies.pythonExecutable, args, {
        cwd: path.dirname(this.dependencies.scriptPath ?? this.dependencies.pythonExecutable),
        shell: false, windowsHide: true, timeout: taskLimits().parserMs, maxBuffer: 16 * 1024 * 1024,
      });
      const lines = output.stdout.trim().split(/\r?\n/);
      if (JSON.parse(lines.at(-1)!).coverage_only !== true) throw new Error('Coverage-only process returned invalid result');
      await finishProcess(context);
    } catch (error) { await finishProcess(context, error); throw error; }
  }

  async run(input: MapArtifactRunInput): Promise<MapArtifactManifest> {
    await ensureRootReceipt(input.outputDirectory, input.mapPath, input.expectedSha256);
    const transactional=this.dependencies.transactionalPublication!==false;
    const taskRoot=transactional?path.join(input.outputDirectory,'.parse-task-'+randomUUID()):input.outputDirectory;
    if(transactional)await mkdir(taskRoot,{recursive:true});
    const task={controller:new AbortController(),started:Date.now(),ended:undefined as number|undefined,state:'running' as ComparisonTaskStatus['state'],phase:'解析与校验原图（后台）',failure:undefined as MapParseTaskError|undefined};this.tasks.set(input.mapId,task);
    const args = [
      ...(this.dependencies.scriptPath ? [this.dependencies.scriptPath] : []),
      '--map-path',
      parserPath(input.mapPath, this.dependencies.scriptPath),
      '--output-directory',
      parserPath(taskRoot, this.dependencies.scriptPath),
      '--expected-sha256',
      input.expectedSha256,
      '--map-id',
      input.mapId,
      '--map-version',
      input.mapVersion,
      '--parser-version',
      input.parserVersion,
      '--profile-schema-version',
      String(input.profileSchemaVersion),
    ];
    if (input.force) args.push('--force');
    const recipe=await this.dependencies.runtimeRecipe?.(input.expectedSha256);if(recipe)args.push('--runtime-recipe',parserPath(recipe.path,this.dependencies.scriptPath),'--runtime-recipe-sha256',recipe.sha256);
    let lastProgress=Date.now(),lastObserved=0,probing=false,parserFinished=false;
    let progressProbe: Promise<void> | undefined;
    const progressTimer=setInterval(()=>{if(probing||parserFinished||task.state!=='running')return;probing=true;
      progressProbe=(async()=>{
        const runs=path.join(taskRoot,'artifacts','coverage','runs');
        try{for(const run of await readdir(runs)){
          const file=path.join(runs,run,'processing_results.jsonl');const metadata=await stat(file);
          if(metadata.mtimeMs>lastObserved){lastObserved=metadata.mtimeMs;lastProgress=Date.now();
            const handle=await open(file,'r');try{const bytes=Buffer.alloc(Math.min(8192,metadata.size));await handle.read(bytes,0,bytes.length,Math.max(0,metadata.size-bytes.length));const rows=bytes.toString('utf8').trim().split(/\r?\n/);const row=JSON.parse(rows.at(-1)!);const labels:Record<string,string>={discover:'读取地图成员',decode:'读取原始数据',build:'生成事实与机制',receive:'校验地图来源'};task.phase=labels[row.stage]??'解析与校验原图（后台）';}catch{/* A partial last record is not reliable progress text. */}finally{await handle.close();}
          }
        }}catch{/* Before the evidence ledger is created the absolute timeout still applies. */}
        if(Date.now()-lastProgress>Math.min(taskLimits().parserMs,taskLimits().parserNoProgressMs)){
          task.failure=new MapParseTaskError('MAP_PARSE_NO_PROGRESS','解析持续无进展，后台任务已停止；已有数据与快照保留');task.controller.abort();
        }
      })().finally(()=>{probing=false;});
    },1000);
    const processContext = await beginProcess(input.outputDirectory);
    let processFinished=false;
    let retainVerifiedCandidate=false;
    try {
    const result = await this.runProcess(
      this.dependencies.pythonExecutable,
      args,
      {
        cwd: this.dependencies.scriptPath
          ? path.dirname(this.dependencies.scriptPath)
          : path.dirname(this.dependencies.pythonExecutable),
        shell: false,
        windowsHide: true,
        timeout: taskLimits().parserMs,
        maxBuffer: 16 * 1024 * 1024,
        signal:task.controller.signal,
      },
    );
    parserFinished=true;
    const maintenance=async(operation:ArtifactMaintenanceRequest['operation'],directory:string,signal?:AbortSignal)=>{
      if(this.dependencies.runMaintenance)return this.dependencies.runMaintenance({operation,directory,ownerRoot:input.outputDirectory,sourceSha256:input.expectedSha256},signal);
      if(operation==='compact'){await compactCoverage(directory,input.expectedSha256);return {};}
      if(operation==='cleanup'){await rm(directory,{recursive:true,force:true});return {};}
      return {fingerprint:await publicationFingerprint(directory)};
    };
    const endManifest=performanceSpan('parser.result_manifest');const manifest = parseManifest(result.stdout);endManifest();
    if(task.controller.signal.aborted)throw new MapParseTaskError('MAP_PARSE_CANCELLED','地图解析已取消，已有数据与快照保留');
    if(transactional){
      task.phase='整理并核对解析资料';
      const staged=path.join(taskRoot,'artifacts'),target=path.join(input.outputDirectory,'artifacts'),backup=path.join(input.outputDirectory,'.parse-previous-'+randomUUID());
      if(!(await stat(staged)).isDirectory())throw new Error('staged_artifact_missing');
      retainVerifiedCandidate=true;
      // Finish and retain the owned process receipt before replacing its directory.
      const endReceipt=performanceSpan('parser.finish_receipt');await finishProcess(processContext);processFinished=true;endReceipt();
      if(processContext.run){
        const retained=path.join(staged,'coverage','runs',path.basename(processContext.run));
        await mkdir(path.dirname(retained),{recursive:true});
        await cp(processContext.run,retained,{recursive:true,errorOnExist:true,force:false});
      }
      const endCompact=performanceSpan('parser.compact');await maintenance('compact',staged,task.controller.signal);endCompact();
      if(task.controller.signal.aborted)throw new MapParseTaskError('MAP_PARSE_CANCELLED','地图解析已取消，已有数据与快照保留');
      let previous=false;
      const move=this.dependencies.publicationRename??rename;
      let expected:string|undefined;
      try{expected=(await maintenance('fingerprint',target,task.controller.signal)).fingerprint;}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
      if(task.controller.signal.aborted)throw new MapParseTaskError('MAP_PARSE_CANCELLED','地图解析已取消，已有数据与快照保留');
      task.phase='安全提交解析结果';
      if(expected){
       await renameForPublication(target,backup,move);previous=true;
       try{if((await maintenance('fingerprint',backup)).fingerprint!==expected)throw new Error('publication_recovery_hash_mismatch');await writeFile(backup+'.recovery.json',JSON.stringify({mapId:input.mapId,expectedSha256:input.expectedSha256,contentSha256:expected,scope:'Verified previous artifacts before replacement'}),{flag:'wx'});}
       catch(error){await renameForPublication(backup,target,move);throw error;}
      }
      try{await renameForPublication(staged,target,move);}catch(error){if(previous)await renameForPublication(backup,target,move);throw error;}
      // Previous artifacts retain independent audit value until explicit reference review.
    }
    task.state='completed';task.ended=Date.now();
    if(!processFinished)await finishProcess(processContext);
    return manifest;
    } catch (error) {
      const failure=task.failure??error;task.state=task.controller.signal.aborted&&!task.failure?'cancelled':'failed';task.ended=Date.now();
      if(!processFinished)await finishProcess(processContext, failure);
      if(transactional&&retainVerifiedCandidate)await writeFile(path.join(taskRoot,'publication-failure.json'),JSON.stringify({mapId:input.mapId,expectedSha256:input.expectedSha256,state:task.state,error:failure instanceof Error?failure.message:String(failure),scope:'Owned parsed candidate retained for review; not applied to live artifacts'})).catch(()=>{});
      throw failure;
    } finally {
      clearInterval(progressTimer);
      await progressProbe;
      if(transactional&&(!retainVerifiedCandidate||task.state==='completed')){
        if(this.dependencies.runMaintenance)await this.dependencies.runMaintenance({operation:'cleanup',directory:taskRoot,ownerRoot:input.outputDirectory});
        else await rm(taskRoot,{recursive:true,force:true});
      }
    }
  }
}
