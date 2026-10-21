import {readFile,readdir,stat,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import {compactCoverage} from '../../src/modules/maps/services/coverage-compaction.js';
import {readFile as storedReadFile} from '../../src/modules/maps/services/coverage-storage.js';
const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const held=JSON.parse(await readFile(path.join(audit,'package-backup-restore-fixed/artifact-hold-receipt.json'),'utf8'));
assert.equal(JSON.parse(await readFile(path.join(audit,'package-backup-restart/result.json'),'utf8')).status,'PASS');
const digest=async(file:string)=>{const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');};
async function inventory(root:string){const files:Record<string,string>={};let bytes=0;const visit=async(dir:string)=>{for(const e of await readdir(dir,{withFileTypes:true})){assert(!e.isSymbolicLink());const f=path.join(dir,e.name);if(e.isDirectory())await visit(f);else{files[path.relative(root,f).replaceAll('\\','/')]=await digest(f);bytes+=(await stat(f)).size;}}};await visit(root);return {files,bytes};}
const rows=[];
for(const item of held){
 assert(item.returned);assert(item.live.startsWith(path.join(audit,'package-import-resumed')+path.sep));
 const root=path.toNamespacedPath(item.live),before=await inventory(root);
 let indexed=false;try{await readFile(path.join(root,'coverage/.storage-index.json'));indexed=true;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 if(!indexed)assert.equal(JSON.stringify(Object.entries(before.files).sort()),JSON.stringify(Object.entries(item.files).sort()));
 let originalBytes=0;
 for(const [name,expected] of Object.entries(item.files)){
  const bytes=await storedReadFile(path.join(item.live,name));originalBytes+=bytes.length;
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,`Owned QA input changed: ${name}`);
 }
 const manifest=JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8'));
 if(!indexed)await compactCoverage(root,manifest.mapSha256);
 for(const [name,expected] of Object.entries(item.files)){
  const actual=createHash('sha256').update(await storedReadFile(path.join(item.live,name))).digest('hex');
  assert.equal(actual,expected,`QA logical bytes changed: ${name}`);
 }
 const after=await inventory(root);
 rows.push({root:item.live,mapSha256:manifest.mapSha256,logicalFilesVerified:Object.keys(item.files).length,beforeBytes:originalBytes,afterBytes:after.bytes,netBytesSaved:originalBytes-after.bytes});
}
const result={status:'PASS',scope:'Only the two already accepted owned QA artifact trees, lossless coverage compression in place, every old file decoded SHA preserved. No fresh parse, full clone or extra backup.',rows,netBytesSaved:rows.reduce((n,r)=>n+r.netBytesSaved,0)};
await writeFile(path.join(audit,'space/qa-compacted.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
