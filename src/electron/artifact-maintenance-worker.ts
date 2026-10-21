import path from 'node:path';
import {lstat,realpath,rm} from 'node:fs/promises';
import {compactCoverage} from '../modules/maps/services/coverage-compaction.js';
import {publicationFingerprint,type ArtifactMaintenanceRequest} from '../modules/maps/services/map-artifact-runner.js';
import {flushPerformanceEvents} from '../modules/maps/services/performance-trace.js';
if(!process.parentPort)throw new Error('Artifact maintenance requires its owned process');
process.parentPort.once('message',async event=>{
 const request=event.data as ArtifactMaintenanceRequest;let response;
 try{
  const root=path.resolve(request.ownerRoot),target=path.resolve(request.directory);
  if(!path.isAbsolute(request.directory)||!target.startsWith(root+path.sep)||!['compact','fingerprint','cleanup'].includes(request.operation))throw new Error('maintenance_path_scope');
  const metadata=await lstat(target).catch(error=>{if(request.operation==='cleanup'&&error.code==='ENOENT')return null;throw error;});
  if(metadata&&(metadata.isSymbolicLink()||(await realpath(target)).toLowerCase()!==target.toLowerCase()))throw new Error('maintenance_path_scope');
  if(request.operation==='cleanup'){
   if(path.dirname(target)!==root||!/^\.parse-task-[a-f0-9-]+$/u.test(path.basename(target)))throw new Error('maintenance_cleanup_scope');
   await rm(target,{recursive:true,force:true});response={ok:true,result:{}};
  }else if(request.operation==='compact'){if(!/^[a-f0-9]{64}$/u.test(request.sourceSha256??''))throw new Error('maintenance_source_scope');await compactCoverage(target,request.sourceSha256!);response={ok:true,result:{}};}
  else response={ok:true,result:{fingerprint:await publicationFingerprint(target)}};
 }catch(error){response={ok:false,error:{message:String(error),code:(error as NodeJS.ErrnoException).code}};}
 await flushPerformanceEvents();process.parentPort.postMessage(response);
});
