import {parentPort} from 'node:worker_threads';
import {contentFingerprint} from '../modules/maps/services/content-fingerprint.js';
import type {MapRecord} from '../modules/maps/types/map.js';
if(!parentPort)throw new Error('Content fingerprint requires its owned worker');
parentPort.on('message',(request:{id:number;map:MapRecord;workerUrl:string;settings:unknown})=>{
 try{parentPort!.postMessage({id:request.id,ok:true,result:contentFingerprint(request.map,new URL(request.workerUrl),request.settings)});}catch(error){parentPort!.postMessage({id:request.id,ok:false,message:String(error)});}
});
