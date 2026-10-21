import type {DesktopApi} from './types/desktop-api.js';
import type {ComparisonTaskStatus} from './types/task-status.js';
import type {SafeIpcResult} from './types/safe-ipc.js';

// Presentation IPC is separate from the persisted fact schema identity.
export interface MapTaskStatus {mapId:string;mapVersion:string;startedAt:number;status:ComparisonTaskStatus}
export type WorkbenchDesktopApi=DesktopApi&{mapArtifacts:DesktopApi['mapArtifacts']&{listTasks:()=>Promise<SafeIpcResult<MapTaskStatus[]>>}};

export function hasWorkbenchTasks(api:DesktopApi):api is WorkbenchDesktopApi{
 return Boolean(api?.mapArtifacts&&'listTasks' in api.mapArtifacts&&typeof api.mapArtifacts.listTasks==='function');
}
const record=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null;
function taskStatus(value:unknown):value is ComparisonTaskStatus{
 return record(value)&&typeof value.state==='string'&&['idle','queued','running','completed','cancelled','failed'].includes(value.state)&&typeof value.phase==='string'&&['elapsedMs','timeoutMs','noProgressTimeoutMs','pending'].every(key=>typeof value[key]==='number'&&Number.isFinite(value[key])&&Number(value[key])>=0);
}
function mapTask(value:unknown):value is MapTaskStatus{
 return record(value)&&typeof value.mapId==='string'&&typeof value.mapVersion==='string'&&typeof value.startedAt==='number'&&Number.isFinite(value.startedAt)&&taskStatus(value.status);
}
/** Validate the presentation payload at its IPC boundary, without coercing unknown data. */
export function readMapTaskResponse(value:unknown):SafeIpcResult<MapTaskStatus[]>{
 if(record(value)&&value.ok===true&&Array.isArray(value.data)&&value.data.every(mapTask))return {ok:true,data:value.data};
 if(record(value)&&value.ok===false&&record(value.error)&&typeof value.error.message==='string')return {ok:false,error:{code:'TASK_STATUS_UNAVAILABLE',message:value.error.message,retryable:true,safeContext:{}}};
 return {ok:false,error:{code:'TASK_STATUS_INVALID',message:'任务状态暂时无法读取，请稍后重试。',retryable:true,safeContext:{}}};
}
