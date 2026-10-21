import {utilityProcess} from 'electron';
import {EventEmitter} from 'node:events';
import {fileURLToPath} from 'node:url';
import type {TaskWorker} from '../modules/comparison/services/background-comparison-service.js';
import {performanceSpan} from '../modules/maps/services/performance-trace.js';

/** One owned computation per OS process. Large native JSON operations cannot
 * postpone cancellation or share the window process's allocation pressure. */
export function createTaskProcess(url: URL, request: unknown): TaskWorker {
  const child=utilityProcess.fork(fileURLToPath(url),[],{serviceName:'地图资料任务',stdio:'pipe',execArgv:[]});
  const events=new EventEmitter();
  let exitCode:number|undefined,stopping=false;
  let stopped:(code:number)=>void;
  const exited=new Promise<number>(resolve=>{stopped=resolve;});
  child.on('spawn',()=>{
    performanceSpan('process.spawn',{childPid:child.pid,entry:fileURLToPath(url)})();
    if(stopping)child.kill();else child.postMessage(request);
  });
  child.on('message',message=>events.emit('message',message));
  child.on('error',(_type,location)=>{if(events.listenerCount('error'))events.emit('error',new Error('后台资料进程异常：'+location));});
  child.on('exit',code=>{exitCode=code;stopped(code);events.emit('exit',code);});
  // Pipes must be drained even when diagnostics are disabled.
  child.stdout?.on('data',()=>{});
  child.stderr?.on('data',bytes=>{if(process.env.GC_COMPARISON_PROFILE_FILE)console.error('[data-process]',String(bytes));});
  return Object.assign(events,{
    terminate:async()=>{
      if(exitCode!==undefined)return exitCode;
      stopping=true;child.kill();
      let timer:ReturnType<typeof setTimeout>|undefined;
      try{return await Promise.race([exited,new Promise<number>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('后台进程未能结束')),5000);})]);}
      finally{clearTimeout(timer);}
    },
  });
}
