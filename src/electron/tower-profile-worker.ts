import {TowerPlayerProfileReader} from '../modules/tower-player-profiles/services/tower-player-profile-reader.js';
import type {TowerPlayerProfileRequest} from '../modules/tower-player-profiles/types/tower-player-profile.js';
import {performanceSpan,flushPerformanceEvents} from '../modules/maps/services/performance-trace.js';
if(!process.parentPort)throw new Error('Profile reader requires its owned process');
process.parentPort.once('message',async event=>{
  const request=event.data as {filePath:string;input:TowerPlayerProfileRequest};
  const end=performanceSpan('profile.read',{mapHash:request.input.mapHash,towerId:request.input.towerId});
  let response;
  try{response={ok:true,profile:await new TowerPlayerProfileReader(request.filePath).get(request.input)};}
  catch(error){response={ok:false,message:error instanceof Error?error.message:String(error)};}
  end();await flushPerformanceEvents();process.parentPort.postMessage(response);
});
