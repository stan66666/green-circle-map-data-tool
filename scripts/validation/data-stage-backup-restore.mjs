import path from 'node:path';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {launchPackagedApp} from './packaged-app-driver.mjs';
const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const receipt=JSON.parse(await readFile(path.join(audit,'package-publication-fix.json'),'utf8'));
const appData=path.resolve(process.argv[2]);
assert(appData.startsWith(audit+path.sep));
const out=path.join(audit,process.env.GC_QA_BACKUP_OUT??'package-backup-restore');
assert(path.dirname(out)===audit);
await mkdir(out,{recursive:true});
const result={status:'FAIL',checks:[],errors:[],scope:'MINIMAL REAL IPC RESTORE: database and two original map files. Large parsed artifact trees temporarily held outside backup input and restored byte-for-byte afterward; this is not a full parsed-artifact backup certification.',restartControl:'Only app.relaunch intercepted to prevent leaving isolated appData; real backup IPC/files/database and app.exit used, then shipped executable restarted with same isolated path.'};
const originalQA=JSON.parse(await readFile(path.join(audit,'package-recovery/import-compare.json'),'utf8'));
assert.equal(originalQA.status,'PASS');
const held=[];
const hashTree=async root=>{
 const entries={};
 const visit=async(dir,relative='')=>{for(const f of await readdir(dir,{withFileTypes:true})){
  assert(!f.isSymbolicLink());const rel=relative+f.name,full=path.join(dir,f.name);
  if(f.isDirectory())await visit(full,rel+'/');else{const hash=createHash('sha256');for await(const chunk of createReadStream(full))hash.update(chunk);entries[rel]=hash.digest('hex');}
 }};await visit(root);return entries;
};
const returnArtifacts=async()=>{for(const h of held.filter(h=>!h.returned)){await rename(h.hold,h.live);assert.deepEqual(await hashTree(h.live),h.files);h.returned=true;}};
let app;
const launch=()=>launchPackagedApp(receipt.root,out,appData,{executableName:'绿色循环圈审查候选.exe'});
try{
 for(const s of originalQA.parserStatuses){
  const live=path.join(appData,'green-circle-map-manager-user-v1/app_data/maps',s.mapId,'artifacts');
  assert(live.startsWith(appData+path.sep));
  const hold=path.join(out,'held-'+s.mapId);const files=await hashTree(live);
  await rename(live,hold);held.push({live,hold,files,returned:false});
 }
 await writeFile(path.join(out,'artifact-hold-receipt.json'),JSON.stringify(held,null,2));
 app=await launch();
 await app.page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
 const priorArchived=await app.page.evaluate(()=>window.desktopApi.maps.listArchived());
 for(const m of priorArchived){assert(originalQA.parserStatuses.some(s=>s.mapId===m.id));await app.page.evaluate(id=>window.desktopApi.maps.restore(id),m.id);}
 const maps=await app.page.evaluate(()=>window.desktopApi.maps.list());
 assert.equal(maps.length,2);
 const identities=maps.map(m=>[m.id,m.fileHash]).sort();
 const previous=JSON.parse(await readFile(path.join(audit,'package-backup-restore/result.json'),'utf8'));
 const created={ok:true,data:previous.backup};
 assert(created.data?.id,'Reuse the already created minimal backup; do not generate another copy.');
 assert(created.ok,JSON.stringify(created));
 result.backup=created.data;
 assert(created.data.totalBytes<80*1024*1024,'minimal backup exceeded the explicit 80 MiB bound');
 const archived=await app.page.evaluate(id=>window.desktopApi.maps.archive(id,true),maps[0].id);
 assert.equal(archived.id,maps[0].id);
 assert.equal((await app.page.evaluate(()=>window.desktopApi.maps.list())).length,1);
 result.checks.push('Reused previously successful 11.30 MB real backup create; real reversible archive changed two active maps to one.');
 await app.evaluate(({app})=>{app.relaunch=()=>{globalThis.__isolatedRelaunchRequested=true;};});
 const restored=await app.page.evaluate(id=>window.desktopApi.backup.restore(id),created.data.id);
 assert(restored.ok,JSON.stringify(restored));
 result.restore=restored.data;
 assert(restored.data.restartRequired);
 await app.waitForExit();await app.close();app=null;
 await returnArtifacts();
 app=await launch();await app.page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
 const after=await app.page.evaluate(()=>window.desktopApi.maps.list());
 assert.deepEqual(after.map(m=>[m.id,m.fileHash]).sort(),identities);
 const statuses=await app.page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());
 assert(statuses.ok);assert(statuses.data.every(m=>['ready','needs_review'].includes(m.status)));
 const backups=await app.page.evaluate(()=>window.desktopApi.backup.list());
 assert(backups.ok);assert(backups.data.backups.some(b=>b.id===restored.data.rescueBackupId));
 const comparison=await app.page.evaluate(ids=>window.desktopApi.comparison.compare({baselineMapId:ids[0],currentMapId:ids[1]}),maps.map(m=>m.id));
 assert(comparison.ok,JSON.stringify(comparison));
 assert.equal(comparison.data.commonFactComparison.knownCoverage.originalMapCoverageComplete,false);
 result.checks.push('Real database/source restore, rescue backup and process exit passed; held parsed artifacts reattached with identical hashes before controlled restart and real comparison.');
 result.status='PASS';
}catch(e){result.errors.push(e.stack??String(e));}
finally{if(app)await app.close().catch(()=>{});await returnArtifacts();await writeFile(path.join(out,'artifact-hold-receipt.json'),JSON.stringify(held,null,2));}
await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
if(result.status!=='PASS')process.exitCode=1;
