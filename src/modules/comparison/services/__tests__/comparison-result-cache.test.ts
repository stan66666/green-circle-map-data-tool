import {mkdir,readFile,readdir,writeFile,stat,utimes} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {EventEmitter} from 'node:events';
import type {Worker} from 'node:worker_threads';
import type {MapRecord} from '../../../maps/types/map.js';
import type {MapComparisonReport} from '../../types/comparison.js';
import {ComparisonResultCache} from '../comparison-result-cache.js';
import {BackgroundComparisonService} from '../background-comparison-service.js';
import {withHintSources} from '../../__tests__/fixtures/source-hint-fixture.js';

const report={baselineLabel:'旧',currentLabel:'新',summary:{total:1},towers:[]} as unknown as MapComparisonReport;
const input={baselineMapId:'old',currentMapId:'new'};
it('bounds stored results, keeps direction distinct, rejects corrupt content and leaves unrelated files alone',()=>withHintSources(async root=>{
  const directory=path.join(root,'cache'),cache=new ComparisonResultCache(directory,()=>{}, {entries:2,bytes:100000,entryBytes:50000}),fingerprint='a'.repeat(64);
  await cache.write(input,fingerprint,report);expect(await cache.read(input,fingerprint)).toEqual(report);
  expect(await cache.read({baselineMapId:'new',currentMapId:'old'},fingerprint)).toBeNull();
  await writeFile(path.join(directory,'keep.txt'),'unrelated');
  await cache.write({baselineMapId:'new',currentMapId:'old'},fingerprint,{...report,baselineLabel:'新'});
  await cache.write({baselineMapId:'third',currentMapId:'old'},fingerprint,report);
  expect(await cache.read({baselineMapId:'third',currentMapId:'old'},fingerprint)).toEqual(report);
  expect((await readdir(directory)).filter(n=>n.endsWith('.json.gz'))).toHaveLength(2);expect(await readFile(path.join(directory,'keep.txt'),'utf8')).toBe('unrelated');
  const reverse={baselineMapId:'new',currentMapId:'old'};expect(await cache.read(reverse,'b'.repeat(64))).toBeNull();
  const corruptDirectory=path.join(root,'corrupt-cache'),corrupt=new ComparisonResultCache(corruptDirectory,()=>{});await corrupt.write(input,fingerprint,report);const file=(await readdir(corruptDirectory))[0];await writeFile(path.join(corruptDirectory,file),'bad gzip');expect(await corrupt.read(input,fingerprint)).toBeNull();expect(await corrupt.has(input)).toBe(false);
}));

it('reuses a verified completed result across service restart, rejects same-size source/rule edits and starts no worker for lookup',()=>withHintSources(async root=>{
  const runtime=path.join(root,'runtime');await mkdir(runtime,{recursive:true});const worker=path.join(runtime,'comparison-worker.js');await writeFile(worker,'rule-one');
  const maps=[] as MapRecord[];
  for(const id of ['old','new']){const directory=path.join(root,id);await mkdir(directory);await writeFile(path.join(directory,'original.bin'),'source-one');maps.push({id,fileHash:(id==='old'?'a':'b').repeat(64),dataDirectory:directory,version:id,deletedAt:null} as MapRecord);}
  let workers=0;
  const make=()=>new BackgroundComparisonService({repository:{listMaps:()=>maps,getByIds:()=>new Map(maps.map(m=>[m.id,m]))},workerUrl:pathToFileURL(worker),resultCacheDirectory:path.join(root,'cache'),log:()=>{},createWorker:()=>{workers++;const w=new EventEmitter() as EventEmitter&{terminate:()=>Promise<number>};w.terminate=async()=>0;queueMicrotask(()=>w.emit('message',{ok:true,report:structuredClone(report)}));return w as unknown as Worker;}});
  const first=make(),result=await first.compare(input);expect(result.resultIdentity).toMatch(/^[a-f0-9]{64}$/);expect(workers).toBe(1);await first.dispose();
  const restarted=make();expect(await restarted.getCached(input)).toEqual(result);expect(await restarted.compare(input)).toEqual(result);expect(workers).toBe(1);expect(await restarted.getCached({baselineMapId:'new',currentMapId:'old'})).toBeNull();
  const file=path.join(maps[0].dataDirectory,'original.bin'),info=await stat(file);await writeFile(file,'source-two');await utimes(file,info.atime,info.mtime);
  expect(await restarted.getCached(input)).toBeNull();expect(workers).toBe(1);const changed=await restarted.compare(input);expect(changed.resultIdentity).not.toBe(result.resultIdentity);expect(workers).toBe(2);
  await writeFile(worker,'rule-two');expect(await restarted.getCached(input)).toBeNull();expect(workers).toBe(2);await restarted.dispose();
}));
