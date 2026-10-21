import {readFile,realpath,stat,rm,rename,writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import type {TaskWorker} from '../../comparison/services/background-comparison-service.js';
import path from 'node:path';
import type {MapRecord} from '../types/map.js';
import type {RuntimeContractEntry,runtimeSemanticProof} from './runtime-contract-compiler.js';
import {validateRuntimeContractApproval,type RuntimeContractApproval} from './runtime-contract-approval.js';
import {activateReconstruction} from './reconstruction-snapshot-store.js';
import {currentSnapshotRules} from '../../comparison/services/snapshot-identity.js';
import {RECONSTRUCTION_ADAPTER_REVISION} from './reconstruction-input-adapter.js';
import type {ComparisonTaskStatus} from '../../../shared/types/task-status.js';
import {taskLimits} from './task-limits.js';
/** Candidates stay inactive unless a map-bound, hash-verified actual-QA receipt is installed. */
export class RuntimeContractService {
 private jobs=new Map<string,{status:ComparisonTaskStatus;started:number;cancel:()=>boolean}>();
 constructor(private options:{registryRoot:string;workerUrl:URL;createWorker?:(url:URL,request:unknown)=>TaskWorker}){}
 getTaskStatus(mapId:string){const job=this.jobs.get(mapId);if(!job)return undefined;return {...job.status,elapsedMs:Date.now()-job.started};}
 cancel(mapId:string){return this.jobs.get(mapId)?.cancel()??false;}
 private async entry(sha:string):Promise<RuntimeContractEntry|null>{
  let registry:{schemaVersion:number;entries:RuntimeContractEntry[]};try{registry=JSON.parse(await readFile(path.join(this.options.registryRoot,'registry.json'),'utf8'));}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
  if(registry.schemaVersion!==1)throw new Error('runtime_contract_registry_schema');
  const matches=registry.entries.filter(e=>e.originalMapSha256===sha);if(matches.length>1)throw new Error('runtime_contract_duplicate_map');const entry=matches[0];
  if(!entry)return null;
  if(entry.approval&&(!/^[a-f0-9]{64}\.approval\.json$/u.test(entry.approval.file)||!/^[a-f0-9]{64}$/u.test(entry.approval.sha256)))throw new Error('runtime_contract_approval_path');
  if(!/^[a-f0-9]{64}\.recipe\.json\.gz$/u.test(entry.archive)||!/^[a-f0-9]{64}$/u.test(entry.archiveSha256))throw new Error('runtime_contract_registry_path');return entry;
 }
 async recipe(sha:string){const entry=await this.entry(sha);if(!entry)return undefined;const root=await realpath(this.options.registryRoot),file=await realpath(path.join(root,entry.archive));if(!file.startsWith(root+path.sep)||(await stat(file)).size>16*1024*1024)throw new Error('runtime_contract_archive_bounds');if(createHash('sha256').update(await readFile(file)).digest('hex')!==entry.archiveSha256)throw new Error('runtime_contract_archive_integrity');return {path:file,sha256:entry.archiveSha256};}
 async prepare(map:MapRecord):Promise<void>{
  const entry=await this.entry(map.fileHash);if(!entry)return;await this.recipe(map.fileHash);
  const directory=path.join(map.dataDirectory,'.runtime-contract-'+randomUUID()),limits=taskLimits();let finished=false;let actualProof:ReturnType<typeof runtimeSemanticProof>|undefined;
  await new Promise<void>((resolve,reject)=>{
   const status:ComparisonTaskStatus={state:'running',phase:'准备运行契约候选',elapsedMs:0,timeoutMs:limits.parserMs,noProgressTimeoutMs:limits.parserNoProgressMs,pending:1};
   const request={map,entry,directory},worker=this.options.createWorker?this.options.createWorker(this.options.workerUrl,request):new Worker(this.options.workerUrl,{workerData:request});let lastProgress=Date.now();
   const finish=(error?:Error)=>{if(finished)return;finished=true;clearTimeout(timer);clearInterval(stall);this.jobs.delete(map.id);void worker.terminate().then(async()=>{
     if(error){await rm(directory,{recursive:true,force:true});reject(error);return;}
     // A unique candidate directory is retained for gate review. Active pointers are untouched.
     resolve();
    },reject);};
   const timer=setTimeout(()=>finish(new Error('运行契约生成超时，已有有效快照保留')),limits.parserMs);
   const stall=setInterval(()=>{if(Date.now()-lastProgress>limits.parserNoProgressMs)finish(new Error('运行契约持续无进展，已有有效快照保留'));},1000);
   this.jobs.set(map.id,{status,started:Date.now(),cancel:()=>{if(finished)return false;finish(new Error('运行契约生成已取消，已有有效快照保留'));return true;}});
   worker.on('message',m=>{if(finished)return;if(m.kind==='progress'){lastProgress=Date.now();status.phase=m.stage;}else if(m.kind==='result'){if(m.ok)actualProof=m.result?.proof;finish(m.ok?undefined:new Error(m.error));}else finish(new Error('运行契约结果无效'));});
   worker.once('error',error=>finish(error));worker.once('exit',code=>{if(!finished)finish(new Error('运行契约后台任务提前退出：'+code));});
  });
  if(entry.approval){
   if(!actualProof)throw new Error('runtime_contract_approval_result_missing');
   const root=await realpath(this.options.registryRoot),file=await realpath(path.join(root,entry.approval.file));
   if(!file.startsWith(root+path.sep)||(await stat(file)).size>64*1024)throw new Error('runtime_contract_approval_bounds');
   const bytes=await readFile(file);if(createHash('sha256').update(bytes).digest('hex')!==entry.approval.sha256)throw new Error('runtime_contract_approval_integrity');
   const receipt=JSON.parse(bytes.toString('utf8')) as RuntimeContractApproval;
   const approved=validateRuntimeContractApproval(receipt,entry,actualProof,{adapterRevision:RECONSTRUCTION_ADAPTER_REVISION,parserBuildSha256:currentSnapshotRules().parserBuildSha256});
   const manifestPath=path.join(directory,'snapshot-manifest.json'),manifest=JSON.parse(await readFile(manifestPath,'utf8'));
   if(manifest.originalMapSha256!==map.fileHash||manifest.adapterRevision!==receipt.adapterRevision)throw new Error('runtime_contract_approval_candidate_identity');
   manifest.activationEligible=true;manifest.gate='ACTUAL_QA_RECEIPT_VERIFIED';manifest.activationReceiptSha256=approved.receiptSha256;
   await writeFile(manifestPath,JSON.stringify(manifest));
   await activateReconstruction(map.dataDirectory,directory,map.fileHash,approved.gates);
  }
 }
}
