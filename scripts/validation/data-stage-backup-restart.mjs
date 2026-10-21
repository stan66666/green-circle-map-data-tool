import path from 'node:path';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {launchPackagedApp} from './packaged-app-driver.mjs';
const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const prior=JSON.parse(await readFile(path.join(audit,'package-backup-restore-fixed/result.json'),'utf8'));
assert(prior.restore?.restartRequired,'Resume only the already successful real restore; no repeated restore/copy');
const hold=JSON.parse(await readFile(path.join(audit,'package-backup-restore-fixed/artifact-hold-receipt.json'),'utf8'));
assert(hold.every(h=>h.returned));
const packageReceipt=JSON.parse(await readFile(path.join(audit,'candidate-incremental-backup-fix.json'),'utf8'));
const original=JSON.parse(await readFile(path.join(audit,'package-recovery/import-compare.json'),'utf8'));
const appData=path.resolve(process.argv[2]);assert(appData.startsWith(audit+path.sep));
const out=path.join(audit,'package-backup-restart');await mkdir(out,{recursive:true});
const result={status:'FAIL',scope:prior.scope,restore:prior.restore,backup:prior.backup,checks:[...prior.checks,'Prior real restore IPC returned success; previous wait failure was debugger exit handling, not a failed restore.'],errors:[]};
let app;
try{
 app=await launchPackagedApp(packageReceipt.root,out,appData,{executableName:'绿色循环圈审查候选.exe'});
 await app.page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
 const maps=await app.page.evaluate(()=>window.desktopApi.maps.list());
 assert.deepEqual(maps.map(m=>[m.id,m.fileHash]).sort(),original.parserStatuses.map(m=>[m.mapId,m.mapSha256]).sort());
 const statuses=await app.page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());
 assert(statuses.ok);assert(statuses.data.every(s=>['ready','needs_review'].includes(s.status)));
 const inventory=await app.page.evaluate(()=>window.desktopApi.backup.list());assert(inventory.ok);
 assert(inventory.data.backups.some(b=>b.id===prior.restore.rescueBackupId));
 const comparison=await app.page.evaluate(ids=>window.desktopApi.comparison.compare({baselineMapId:ids[0],currentMapId:ids[1]}),maps.map(m=>m.id));
 assert(comparison.ok,JSON.stringify(comparison));
 assert.equal(comparison.data.commonFactComparison.knownCoverage.originalMapCoverageComplete,false);
 assert.equal(comparison.data.commonFactComparison.knownCoverage.currentSnapshotIdentity,'verified');
 result.checks.push('Controlled restart preserved two active map identities, exact held artifact bytes, current snapshot readiness, rescue backup and actual comparison.');
 result.status='PASS';
}catch(e){result.errors.push(e.stack??String(e));}
finally{if(app)await app.close().catch(()=>{});}
await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(result.status!=='PASS')process.exitCode=1;
