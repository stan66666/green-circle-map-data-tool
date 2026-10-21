import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe,expect,it} from 'vitest';
import {historical53ClosureIdentity,writePinnedReplayFile} from './historical53-replay.js';

const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const archive={'rule.ts':hash('exact archived rule')};
const identity=(host:string)=>historical53ClosureIdentity(archive,{'host.ts':{sha256:hash(host)}},hash('entry'),hash('config'));

describe('historical53 replay capsule identities',()=>{
 it('separates LF and CRLF host bytes without normalizing archived identity',()=>{
  expect(identity('host\n')).not.toBe(identity('host\r\n'));
  expect(historical53ClosureIdentity({'rule.ts':hash('other rule')},{'host.ts':{sha256:hash('host\n')}},hash('entry'),hash('config'))).not.toBe(identity('host\n'));
 });
 it('pins generated driver/config and sorts closure keys independently of traversal order',()=>{
  const a={'a.ts':hash('a'),'b.ts':hash('b')},b={'b.ts':hash('b'),'a.ts':hash('a')},host={'host.ts':{sha256:hash('host')}};
  const first=historical53ClosureIdentity(a,host,hash('entry'),hash('config'));
  expect(historical53ClosureIdentity(b,host,hash('entry'),hash('config'))).toBe(first);
  expect(historical53ClosureIdentity(a,host,hash('changed entry'),hash('config'))).not.toBe(first);
  expect(historical53ClosureIdentity(a,host,hash('entry'),hash('changed config'))).not.toBe(first);
 });
 it('keeps byte-distinct capsules and never overwrites a previously prepared file',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'gc-history53-host-'));
  try{
   const lf=Buffer.from('host\n'),crlf=Buffer.from('host\r\n'),a=path.join(temp,identity(lf.toString()),'host.ts'),b=path.join(temp,identity(crlf.toString()),'host.ts');
   writePinnedReplayFile(a,lf);writePinnedReplayFile(b,crlf);writePinnedReplayFile(a,lf);
   expect(readFileSync(a)).toEqual(lf);expect(readFileSync(b)).toEqual(crlf);
   expect(()=>writePinnedReplayFile(a,crlf)).toThrow('Replay capsule file changed');expect(readFileSync(a)).toEqual(lf);
   writeFileSync(b,'damaged');expect(()=>writePinnedReplayFile(b,crlf)).toThrow('Replay capsule file changed');expect(readFileSync(b,'utf8')).toBe('damaged');
  }finally{rmSync(temp,{recursive:true,force:true});}
 });
});
