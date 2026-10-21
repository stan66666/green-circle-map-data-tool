import {createHash} from 'node:crypto';
import {readdirSync,lstatSync,openSync,readSync,closeSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {MapRecord} from '../types/map.js';

/** Hashing only: no parser, comparison, graph loading or gameplay projection. */
export function contentFingerprint(map:MapRecord,workerUrl:URL,settings:unknown){
 const metrics={files:0,bytes:0};
 if(!map.dataDirectory||workerUrl.protocol!=='file:')return {fingerprint:null,...metrics};
 const hash=createHash('sha256');hash.update(JSON.stringify({fingerprintVersion:2,map,settings}));
 const files:Array<{filePath:string;label:string}>=[];
 const tree=(directory:string,label:string)=>{for(const row of readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){const filePath=path.join(directory,row.name),key=label+'/'+row.name;if(row.isSymbolicLink())throw new Error('validation_fingerprint_unsupported');if(row.isDirectory())tree(filePath,key);else files.push({filePath,label:key});}};
 try{
  tree(map.dataDirectory,'map');const bundle=path.dirname(fileURLToPath(workerUrl));
  for(const name of readdirSync(bundle).filter(n=>/\.(?:js|cjs)$/u.test(n)).sort())files.push({filePath:path.join(bundle,name),label:'runtime/'+name});
  const buffer=Buffer.allocUnsafe(256*1024);
  for(const {filePath,label}of files){
   const meta=lstatSync(filePath);if(!meta.isFile()||meta.isSymbolicLink())throw new Error('validation_fingerprint_unsupported');
   const content=createHash('sha256'),fd=openSync(filePath,'r');let bytesRead=0;
   try{for(;;){const n=readSync(fd,buffer,0,buffer.length,null);if(!n)break;content.update(buffer.subarray(0,n));bytesRead+=n;}}finally{closeSync(fd);}
   if(bytesRead!==meta.size)throw new Error('validation_fingerprint_unsupported');metrics.files++;metrics.bytes+=bytesRead;hash.update(JSON.stringify([label,bytesRead,content.digest('hex')]));
  }
  return {fingerprint:hash.digest('hex'),...metrics};
 }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT'||(error as Error).message==='validation_fingerprint_unsupported')return {fingerprint:null,...metrics};throw error;}
}
