import path from 'node:path';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {launchPackagedApp} from './packaged-app-driver.mjs';
const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const out=path.join(audit,'compressed-runtime-ui'),appData=path.join(out,'appdata');
const dbPath=path.join(appData,'green-circle-map-manager-user-v1/app_data/database/green-circle.db');
const prior=JSON.parse(await readFile(path.join(audit,'compressed-comparisons.json'),'utf8'));
const publication=JSON.parse(await readFile(path.join(audit,'compressed-publication.json'),'utf8'));
assert.equal(prior.status,'PASS');assert.equal(publication.status,'PASS');
await mkdir(path.dirname(dbPath),{recursive:true});
try{await readFile(dbPath);}catch(e){assert.equal(e.code,'ENOENT');await rename(prior.database,dbPath);}
const db=new DatabaseSync(dbPath);
for(const m of publication.maps)db.prepare('UPDATE maps SET data_directory=? WHERE id=?').run(path.dirname(m.destination),m.mapId);
db.close();
const candidate=JSON.parse(await readFile(path.join(audit,'candidate-incremental-status.json'),'utf8'));
const formal=path.resolve('app_data/database/green-circle.db');
const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const before=await hash(formal);
const result={status:'FAIL',scope:'Actual packaged Electron, same existing owned comparison DB moved into isolated appData; formal artifacts read only. No new DB/map/runtime clone or parse.',database:dbPath,checks:[],errors:[]};
let app;
try{
 for(let turn=0;turn<2;turn++){
  app=await launchPackagedApp(candidate.root,out,appData,{executableName:'绿色循环圈审查候选.exe'});
  await app.page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
  // Normal app migration rebases all data directories into its isolated profile.
  // Redirect only this already-owned QA database after startup, without copying data.
  const owned=new DatabaseSync(dbPath);
  for(const m of publication.maps)owned.prepare('UPDATE maps SET data_directory=? WHERE id=?').run(path.dirname(m.destination),m.mapId);
  owned.close();
  app.page.on('pageerror',e=>result.errors.push(e.message));
  const maps=await app.page.evaluate(()=>window.desktopApi.maps.list());
  console.log(JSON.stringify({phase:'maps',restart:turn,active:maps.length}));
  const archived=await app.page.evaluate(()=>window.desktopApi.maps.listArchived());
  assert.equal(maps.length+archived.length,20);
  const statuses=await app.page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());
  result.parserStatuses=statuses;
  console.log(JSON.stringify({phase:'statuses',restart:turn,statuses:statuses.data?.map(s=>({mapId:s.mapId,status:s.status,message:s.message}))}));
  assert(statuses.ok);assert.equal(statuses.data.length,maps.length);assert(statuses.data.every(s=>s.status==='ready'||s.status==='needs_review'));
  result.checks.push({restart:turn,mapCount:maps.length,statusCount:statuses.data.length});
  if(turn===0){
   const ids=['V9.0.2','V9.0.4'].map(v=>maps.find(m=>m.version===v).id);
   const comparison=await app.page.evaluate(ids=>window.desktopApi.comparison.compare({baselineMapId:ids[0],currentMapId:ids[1]}),ids);
   console.log(JSON.stringify({phase:'comparison',ok:comparison.ok}));
   assert(comparison.ok,JSON.stringify(comparison));
   const data=comparison.data;
   assert.equal(data.commonFactComparison.knownCoverage.originalMapCoverageComplete,false);
   assert.equal(data.commonFactComparison.knownCoverage.currentSnapshotIdentity,'verified');
   assert.equal(data.towers.find(t=>t.towerName==='猛犸').status,'unchanged');
   assert.equal(data.towers.find(t=>t.towerName.includes('天神')).status,'uncertain');
   result.comparison={summary:data.summary,knownCoverage:data.commonFactComparison.knownCoverage};
   await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,960));
   await app.page.locator('[data-route="settings"]').click();await app.page.locator('.theme-option-technology').click();
   await app.page.locator('[data-route="hero-towers"]').click();
   await app.page.locator('select').first().selectOption(ids[1]);
   await app.page.locator('.technology-data-nodes').getByRole('button',{name:/猛犸/}).click();
   await app.page.locator('.technology-inline-profile .player-profile-body[aria-busy="false"]').waitFor();
   const text=await app.page.locator('.technology-inline-profile').innerText();assert(text.includes('150')&&text.includes('240'));
   await app.page.screenshot({path:path.join(out,'mammoth-compressed.png')});
   result.checks.push('Real Technology profile renders source-bounded 150/240 formulas from formal compressed storage; real worker comparison retains unknown boundaries.');
  }
  await app.close();app=null;
 }
 assert.deepEqual(result.errors,[]);result.status='PASS';
}catch(e){result.errors.push(e.stack??String(e));}
finally{if(app)await app.close().catch(()=>{});result.formalDatabaseUnchanged=(await hash(formal))===before;assert(result.formalDatabaseUnchanged);await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));}
console.log(JSON.stringify(result));if(result.status!=='PASS')process.exitCode=1;
