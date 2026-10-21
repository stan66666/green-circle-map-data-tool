import {useEffect,useRef,useState} from 'react';
import {useStore} from 'zustand';
import {Activity,ArrowUpRight,CheckCircle2,LoaderCircle,X} from 'lucide-react';
import {comparisonStore} from '@/modules/comparison/store/comparison-store.js';
import type {RouteId} from '@/app/routes.js';
import type {ComparisonTaskStatus} from '@/shared/types/task-status.js';
import {hasWorkbenchTasks,type MapTaskStatus} from '@/shared/workbench-api.js';

export interface WorkbenchTask {key:string;label:string;route:RouteId;mapId?:string;status:ComparisonTaskStatus}
const active=(status:ComparisonTaskStatus)=>status.state==='running'||status.state==='queued';
export function useWorkbenchTasks(){
 const comparing=useStore(comparisonStore,s=>s.comparing),report=useStore(comparisonStore,s=>s.report),comparisonError=useStore(comparisonStore,s=>s.error);
 const [maps,setMaps]=useState<MapTaskStatus[]>([]),[comparisonSnapshot,setComparison]=useState<{started:number;status:ComparisonTaskStatus}|null>(null),[dismissed,setDismissed]=useState<string[]>([]),[error,setError]=useState<string|null>(null);
 const comparisonRun=useRef<{started:number;label:string}|null>(null);
 const wasComparing=useRef(false);
 if(comparing&&!wasComparing.current){const state=comparisonStore.getState(),name=(id:string)=>state.maps.find(m=>m.mapId===id)?.version??'所选地图';comparisonRun.current={started:Date.now(),label:`${name(state.baselineMapId)} → ${name(state.currentMapId)}`};}
 wasComparing.current=comparing;
 useEffect(()=>{let disposed=false,pending=false;
  const poll=async()=>{if(pending)return;pending=true;try{
   const [parseResult,compareResult]=await Promise.all([hasWorkbenchTasks(window.desktopApi)?window.desktopApi.mapArtifacts.listTasks():undefined,comparisonRun.current?window.desktopApi?.comparison.getTaskStatus?.():undefined]);
   if(!disposed){if(parseResult?.ok)setMaps(parseResult.data);if(compareResult?.ok&&comparisonRun.current)setComparison({started:comparisonRun.current.started,status:compareResult.data});}
  }catch{/* A failed status read cannot fail or fabricate a business task. */}finally{pending=false;}};
  void poll();const timer=setInterval(()=>void poll(),500);return()=>{disposed=true;clearInterval(timer);};
 },[comparing]);
 const tasks:WorkbenchTask[]=maps.map(row=>({key:`parse:${row.mapId}:${row.startedAt}`,label:`解析 ${row.mapVersion}`,route:'import-export',mapId:row.mapId,status:row.status}));
 const run=comparisonRun.current;
 const comparison=comparisonSnapshot?.started===run?.started?comparisonSnapshot?.status:null;
 if(run){const status:ComparisonTaskStatus=comparing?{state:comparison?.state??'queued',phase:comparison?.phase??'正在请求任务状态',elapsedMs:comparison?.elapsedMs??0,timeoutMs:comparison?.timeoutMs??0,noProgressTimeoutMs:comparison?.noProgressTimeoutMs??0,pending:1}:{state:comparisonError?(comparison?.state==='cancelled'?'cancelled':'failed'):report?'completed':'idle',phase:comparisonError??(report?'对比结果已就绪':'等待任务状态'),elapsedMs:comparison?.elapsedMs??0,timeoutMs:0,noProgressTimeoutMs:0,pending:0};tasks.unshift({key:`compare:${run.started}`,label:run.label,route:'comparison',status});}
 const visible=tasks.filter(task=>task.status.state!=='idle'&&!dismissed.includes(task.key));
 const ordered=[...visible.filter(task=>active(task.status)),...visible.filter(task=>!active(task.status)).slice(-1)];
 return {tasks:ordered,error,activeCount:visible.filter(task=>active(task.status)).length,
  dismiss:(key:string)=>setDismissed(current=>[...current,key]),
  cancel:async(task:WorkbenchTask)=>{setError(null);try{const response=task.mapId?await window.desktopApi.mapArtifacts.cancel?.(task.mapId):await window.desktopApi.comparison.cancel?.();if(response&&!response.ok)setError(response.error.message);else if(response?.data===false)setError('任务正在收尾，请稍候再查看状态。');}catch{setError('未能取消任务，请重试。');}}
 };
}
export function WorkbenchTaskTray({tasks,onNavigate,onCancel,onDismiss,error}:{tasks:WorkbenchTask[];onNavigate:(route:RouteId)=>void;onCancel:(task:WorkbenchTask)=>void;onDismiss:(key:string)=>void;error:string|null}){
 if(!tasks.length&&!error)return null;
 return <aside className="workbench-task-tray" aria-label="后台任务">
  {tasks.map(task=><div className="workbench-task" key={task.key} data-state={task.status.state}>
   {active(task.status)?<LoaderCircle className="workbench-task-spinner" size={17} aria-hidden="true"/>:task.status.state==='completed'?<CheckCircle2 size={17}/>:<Activity size={17}/>}
   <div className="workbench-task-copy"><strong>{task.label}</strong><span>{task.status.phase}{active(task.status)?` · 已耗时 ${Math.floor(task.status.elapsedMs/1000)} 秒`:''}</span></div>
   <button type="button" className="workbench-text-action" onClick={()=>onNavigate(task.route)}>查看<ArrowUpRight size={14}/></button>
   {active(task.status)?<button type="button" className="workbench-text-action" disabled={task.status.phase==='安全提交解析结果'} onClick={()=>onCancel(task)}>取消{task.mapId?'解析':'对比'}</button>:<button type="button" className="workbench-text-action" aria-label="收起任务记录" onClick={()=>onDismiss(task.key)}><X size={15}/></button>}
  </div>)}
  {error&&<p role="alert">{error}</p>}
 </aside>;
}
