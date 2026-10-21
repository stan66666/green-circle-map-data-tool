import {appendFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {threadId} from 'node:worker_threads';
let observer:((event:{event:string;stage:string;time:number})=>void)|undefined;
let writes:Promise<unknown>=Promise.resolve();
const directories=new Set<string>();
function append(file:string,row:unknown){
 const line=JSON.stringify(row)+'\n',directory=path.dirname(file);
 writes=writes.then(async()=>{if(!directories.has(directory)){await mkdir(directory,{recursive:true});directories.add(directory);}await appendFile(file,line);}).catch(()=>undefined);
}
export async function flushPerformanceEvents(){await writes;}
export function observePerformanceStages(callback:typeof observer){observer=callback;}
/** Opt-in diagnostics only; never changes comparison inputs, gates or timeout. */
export function performanceSpan(stage:string,details:Record<string,unknown>={}){
 const file=process.env.GC_COMPARISON_PROFILE_FILE;if(!file&&!observer)return ()=>undefined;
 const started=performance.now();const emit=(event:string)=>{try{observer?.({event,stage,time:Date.now()});}catch{/* Diagnostic observers cannot alter comparison semantics. */}if(!file)return;const m=process.memoryUsage();append(file,{event,stage,pid:process.pid,threadId,time:Date.now(),elapsedMs:performance.now()-started,heapUsed:m.heapUsed,rss:m.rss,external:m.external,arrayBuffers:m.arrayBuffers,...details});};
 emit('begin');return ()=>emit('end');
}
