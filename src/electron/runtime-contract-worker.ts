import {workerData,parentPort} from 'node:worker_threads';
import {compileRuntimeContract} from '../modules/maps/services/runtime-contract-compiler.js';
const port=parentPort??process.parentPort;
if(!port)throw new Error('Runtime contract requires its owned background host');
const {map,entry,directory}=workerData??await new Promise<any>(resolve=>process.parentPort.once('message',event=>resolve(event.data)));
try{const result=await compileRuntimeContract(map,entry,directory,stage=>port.postMessage({kind:'progress',stage}));port.postMessage({kind:'result',ok:true,result});}
catch(error){port.postMessage({kind:'result',ok:false,error:error instanceof Error?error.message:String(error)});}
parentPort?.close();
