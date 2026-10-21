import { readFile, readdir, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
const root=process.cwd(),directory=path.join(root,'dist/electron');
const entries=['main.js','preload.cjs','comparison-worker.js','runtime-contract-worker.js','content-fingerprint-worker.js','tower-profile-worker.js','artifact-maintenance-worker.js'];
const keep=new Set(),pending=[...entries];
while(pending.length){
 const name=pending.pop();if(keep.has(name))continue;
 if(path.basename(name)!==name)throw new Error('Electron output reference escaped');
 const bytes=await readFile(path.join(directory,name));keep.add(name);keep.add(name+'.map');
 for(const match of bytes.toString('utf8').matchAll(/(?:from\s*|import\s*\()\s*['"]\.\/([^'"]+\.js)['"]/g))pending.push(match[1]);
}
const obsolete=(await readdir(directory)).filter(name=>/^(comparison-service|snapshot-identity|content-fingerprint)-[-\w]+\.js(?:\.map)?$/.test(name)&&!keep.has(name));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const rows=[];
if(process.argv.includes('--prune')&&obsolete.length){
 const baselineFile=path.join(root,'.packaging/quarantine/electron-output-baseline.json');
 let baseline;
 try{baseline=JSON.parse(await readFile(baselineFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 if(baseline){
  const recovery=path.resolve(root,baseline.recovery);
  if(!recovery.startsWith(path.join(root,'.packaging/quarantine')+path.sep))throw new Error('Unsafe generated output recovery');
  if(hash(await readFile(path.join(recovery,'manifest.json')))!==baseline.manifestSha256)throw new Error('Generated output baseline changed');
 }
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const recovery=baseline?null:path.join(root,'.packaging/quarantine/electron-output-'+stamp);
 if(recovery)await mkdir(recovery,{recursive:true});
 for(const name of obsolete){
  const file=path.join(directory,name),bytes=await readFile(file),sha256=hash(bytes),encoded=gzipSync(bytes);
  if(hash(gunzipSync(encoded))!==sha256)throw new Error('Electron recovery verification failed');
  if(recovery)await writeFile(path.join(recovery,name+'.gz'),encoded,{flag:'wx'});
  rows.push({name,sha256,bytes:bytes.length,recoveryBytes:recovery?encoded.length:0});
 }
 const manifest=JSON.stringify({scope:'Only generated public chunks unreachable from the current entry points. First baseline recoverable; subsequent build leftovers regenerable from source. No private output or source touched.',entries,kept:[...keep],files:rows},null,2);
 if(recovery){
  await writeFile(path.join(recovery,'manifest.json'),manifest);
  await writeFile(baselineFile,JSON.stringify({recovery:path.relative(root,recovery),manifestSha256:hash(Buffer.from(manifest))},null,2),{flag:'wx'});
 }
 await writeFile(path.join(root,'.packaging/quarantine/electron-output-latest.json'),manifest);
 // Guard each exact file again immediately before removal.
 for(const row of rows){const file=path.join(directory,row.name);if(hash(await readFile(file))!==row.sha256)throw new Error('Concurrent Electron output change');await unlink(file);}
 console.log(JSON.stringify({status:'PASS',obsoleteFilesRetired:rows.length,netBytesSaved:rows.reduce((n,r)=>n+r.bytes-r.recoveryBytes,0),recovery}));
}else console.log(JSON.stringify({status:'PASS',reachableFiles:keep.size,obsoleteFiles:obsolete.length}));
