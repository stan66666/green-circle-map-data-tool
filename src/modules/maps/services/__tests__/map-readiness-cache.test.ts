import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';
import {MapReadinessCache} from '../map-readiness-cache.js';import type {MapRecord} from '../../types/map.js';
it('binds reuse to source/evidence/pointer/build content and rejects mutation during validation',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'readiness-proof-'));const perform=vi.fn(async()=>{});const cache=new MapReadinessCache(pathToFileURL(path.join(root,'runtime/worker.js')),{},()=>{});const map={id:'m',dataDirectory:root} as MapRecord;
 try{
  for(const dir of ['source','artifacts','fact-snapshots','runtime'])await mkdir(path.join(root,dir));
  const files=['source/map.w3x','artifacts/evidence.json','fact-snapshots/active.json','runtime/worker.js'];for(const file of files)await writeFile(path.join(root,file),'one');
  await cache.validate(map,perform);await cache.validate(map,perform);expect(perform).toHaveBeenCalledTimes(1);
  for(const file of files){await writeFile(path.join(root,file),'two');await cache.validate(map,perform);await cache.validate(map,perform);}expect(perform).toHaveBeenCalledTimes(5);
  await writeFile(path.join(root,files[0]),'new');await expect(cache.validate(map,async()=>{await writeFile(path.join(root,files[0]),'bad');})).rejects.toThrow('数据在校验期间发生变化');
  await cache.validate(map,perform);expect(perform).toHaveBeenCalledTimes(6);
 }finally{await rm(root,{recursive:true,force:true});}
});
