import {hasWorkbenchTasks,readMapTaskResponse} from './workbench-api.js';
import {createDesktopApi} from '../electron/preload-api.js';
import {ipcChannels} from '../electron/ipc/channels.js';

const task={mapId:'map-1',mapVersion:'V1',startedAt:100,status:{state:'running',phase:'核对解析资料',elapsedMs:50,timeoutMs:120000,noProgressTimeoutMs:60000,pending:1}};
it('exposes a fixed presentation channel with validated real task metadata',async()=>{
 const invoke=vi.fn(async()=>({ok:true,data:[task]}));
 const api=createDesktopApi(invoke);
 expect(hasWorkbenchTasks(api)).toBe(true);
 expect(await api.mapArtifacts.listTasks()).toEqual({ok:true,data:[task]});
 expect(invoke).toHaveBeenCalledWith(ipcChannels.mapArtifactsListTasks);
});
it.each([null,{ok:true},{ok:true,data:[{...task,status:{...task.status,elapsedMs:-1}}]},{ok:true,data:[{...task,status:{...task.status,state:'invented'}}]},{ok:true,data:[{...task,status:{...task.status,state:{toString:():string=> 'running'}}}]}])('rejects invalid task payload instead of publishing fake progress',value=>{
 expect(readMapTaskResponse(value)).toMatchObject({ok:false,error:{code:'TASK_STATUS_INVALID'}});
});
