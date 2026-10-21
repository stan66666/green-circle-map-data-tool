import {mkdir,writeFile,stat,utimes} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import type {MapRecord} from '../../types/map.js';
import {mapValidationFingerprint,drainValidationFingerprintWorkers} from '../validation-fingerprint.js';
import {Worker} from 'node:worker_threads';
import {contentFingerprint} from '../content-fingerprint.js';
import {existsSync} from 'node:fs';
import {withHintSources} from '@/modules/comparison/__tests__/fixtures/source-hint-fixture.js';

it('routes real hash-worker results independently and rechecks same-size restored-mtime edits',()=>withHintSources(async root=>{
 const url=pathToFileURL(path.resolve('dist/electron/comparison-worker.js'));
 expect(existsSync(new URL('content-fingerprint-worker.js',url))).toBe(true);
 const maps=[] as MapRecord[];
 for(const id of ['first','second']){const dataDirectory=path.join(root,id);await mkdir(dataDirectory);await writeFile(path.join(dataDirectory,'source.bin'),id==='first'?'old':'new');maps.push({id,dataDirectory} as MapRecord);}
 const expected=maps.map(map=>contentFingerprint(map,url,{rule:'one'}).fingerprint),values=await Promise.all(maps.map(map=>mapValidationFingerprint(map,url,{rule:'one'})));expect(values).toEqual(expected);expect(values[0]).not.toBe(values[1]);
 const file=path.join(maps[0].dataDirectory,'source.bin'),metadata=await stat(file);await writeFile(file,'bad');await utimes(file,metadata.atime,metadata.mtime);expect(await mapValidationFingerprint(maps[0],url,{rule:'one'})).not.toBe(values[0]);
 expect(await mapValidationFingerprint(maps[1],url,{rule:'two'})).not.toBe(values[1]);
}));

it('cancels one queued request without misrouting its late result, then recovers after timeout, exit and malformed output',()=>withHintSources(async root=>{
 await writeFile(path.join(root,'package.json'),JSON.stringify({type:'module'}));
 await writeFile(path.join(root,'content-fingerprint-worker.js'),`
 import {parentPort} from 'node:worker_threads';
 parentPort.on('message',request=>{
   if(request.settings==='hang')return;
   if(request.settings==='exit')process.exit(2);
   if(request.settings==='malformed'){parentPort.postMessage({id:request.id,ok:true,result:{fingerprint:'invalid'}});return;}
   setTimeout(()=>parentPort.postMessage({id:request.id,ok:true,result:{fingerprint:request.map.id.repeat(64),files:1,bytes:3}}),100);
 });`);
 const url=pathToFileURL(path.join(root,'comparison-worker.js'));
 const map=(id:string)=>({id,dataDirectory:root} as MapRecord);
 const controller=new AbortController();
 const first=mapValidationFingerprint(map('a'),url,{}, {signal:controller.signal});
 const rejected=expect(first).rejects.toMatchObject({name:'AbortError'});
 const second=mapValidationFingerprint(map('b'),url,{});
 controller.abort();await rejected;
 await expect(second).resolves.toBe('b'.repeat(64));
 await expect(mapValidationFingerprint(map('a'),url,'hang',{timeoutMs:25})).rejects.toThrow('超时');
 await expect(mapValidationFingerprint(map('c'),url,{})).resolves.toBe('c'.repeat(64));
 await expect(mapValidationFingerprint(map('a'),url,'exit')).rejects.toThrow('已结束');
 await expect(mapValidationFingerprint(map('d'),url,{})).resolves.toBe('d'.repeat(64));
 await expect(mapValidationFingerprint(map('a'),url,'malformed')).rejects.toThrow('未完成');
 await expect(mapValidationFingerprint(map('e'),url,{})).resolves.toBe('e'.repeat(64));
}));

it('maintenance waits for actual termination after fingerprint cancellation returned',()=>withHintSources(async root=>{
 await drainValidationFingerprintWorkers();
 await writeFile(path.join(root,'package.json'),JSON.stringify({type:'module'}));
 await writeFile(path.join(root,'content-fingerprint-worker.js'),`import {parentPort} from 'node:worker_threads';parentPort.on('message',()=>{});`);
 const original=Worker.prototype.terminate, workers:Worker[]=[];
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 const spy=vi.spyOn(Worker.prototype,'terminate').mockImplementation(function(this:Worker){workers.push(this);return gate.then(()=>original.call(this));});
 try{
  const controller=new AbortController(), url=pathToFileURL(path.join(root,'comparison-worker.js'));
  const task=mapValidationFingerprint({id:'isolated',dataDirectory:root} as MapRecord,url,{}, {signal:controller.signal});
  const rejected=expect(task).rejects.toMatchObject({name:'AbortError'});controller.abort();await rejected;
  let drained=false;const drain=drainValidationFingerprintWorkers().then(()=>{drained=true;});
  await Promise.resolve();expect(drained).toBe(false);expect(workers).toHaveLength(1);
  release();await drain;expect(workers[0].threadId).toBe(-1);
 }finally{release();spy.mockRestore();await drainValidationFingerprintWorkers();}
}));
