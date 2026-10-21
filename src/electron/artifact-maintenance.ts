import {createTaskProcess} from './task-process.js';
import type {ArtifactMaintenanceRequest} from '../modules/maps/services/map-artifact-runner.js';
export function artifactMaintenance(url:URL,request:ArtifactMaintenanceRequest,signal?:AbortSignal):Promise<{fingerprint?:string}>{
 const cancelled=()=>Object.assign(new Error('地图解析已取消，已有资料保留'),{code:'MAP_PARSE_CANCELLED'});
 if(signal?.aborted)return Promise.reject(cancelled());
 return new Promise((resolve,reject)=>{
  const child=createTaskProcess(url,request);let finished=false;
  const finish=(result:{fingerprint?:string},error?:Error)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);void child.terminate().then(()=>{child.removeAllListeners();error?reject(error):resolve(result);},reject);};
  const abort=()=>finish({},cancelled());
  const timer=setTimeout(()=>finish({},new Error('解析资料收尾超时，已保留恢复资料')),120000);
  child.on('message',(message:{ok:boolean;result:{fingerprint?:string};error?:{message:string;code?:string}})=>{if(message?.ok===true&&message.result)finish(message.result);else finish({},Object.assign(new Error(message?.error?.message??'资料收尾失败'),{code:message?.error?.code}));});
  child.once('error',error=>finish({},error));child.once('exit',()=>{if(!finished)finish({},new Error('资料收尾进程提前退出'));});
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 });
}
