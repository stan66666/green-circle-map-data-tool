import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {launchPackagedApp} from './packaged-app-driver.mjs';

const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const receipt=path.join(audit,'reader-maintenance.json');
const d=JSON.parse(await readFile(receipt));
const map=d.productFlow.responsiveness.parse;
assert(map.responsivenessAccepted,'Complete the first-task response gate first');
const out=path.join(audit,'product-flow','parse-lifecycle-'+Date.now());await mkdir(out,{recursive:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const protectedPaths=['manifest.json','player_profiles/player_profiles.json','monsters/monster_repository.json','pets/pet_repository.json'];
const protectedBytes=async()=>Object.fromEntries(await Promise.all(protectedPaths.map(async file=>[file,hash(await readFile(path.join(map.dataDirectory,'artifacts',file)))])));
const ownedParsers=async()=>{const command=`Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'green-circle-parser.exe' -and $_.CommandLine -like '*${map.mapId}*' } | Select-Object ProcessId,ParentProcessId,CreationDate,ExecutablePath | ConvertTo-Json -Compress`;const r=await promisify(execFile)('powershell.exe',['-NoProfile','-Command',command],{windowsHide:true,encoding:'utf8'});const value=JSON.parse(r.stdout.trim()||'[]');return Array.isArray(value)?value:[value];};
const before=await protectedBytes(),formalBefore=hash(await readFile('app_data/database/green-circle.db'));
const result={status:'IN_PROGRESS',mapId:map.mapId,protectedBefore:before,actions:[],errors:[]};let app;
const open=async suffix=>{const folder=path.join(out,suffix);await mkdir(folder);const current=await launchPackagedApp(d.candidateUpdate.root,folder,path.join(audit,'product-flow/empty-appdata'),{executableName:'绿色循环圈审查候选.exe',disableHardwareAcceleration:false,mainInspector:true});await current.page.waitForFunction(()=>Boolean(window.desktopApi));return current;};
const waitTask=async predicate=>{const deadline=Date.now()+15000;while(Date.now()<deadline){const response=await app.page.evaluate(id=>window.desktopApi.mapArtifacts.getTaskStatus(id),map.mapId);if(response.ok&&predicate(response.data))return response;await new Promise(r=>setTimeout(r,50));}throw new Error('Task did not reach the required terminal state');};
const start=async()=>{await app.page.getByRole('button',{name:'解析检查',exact:true}).first().click();await app.page.getByRole('button',{name:'重新解析 V8.6.5',exact:true}).click();await waitTask(s=>s.state==='running');};
try{
 app=await open('cancel');await start();await new Promise(r=>setTimeout(r,2500));result.parserBeforeCancel=await ownedParsers();assert(result.parserBeforeCancel.length>0);await app.page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'宠物数据',exact:true}).click();await app.page.locator('.pet-profile-heading').waitFor();await app.page.locator('.workbench-task-tray [data-state="running"]').waitFor();const t=Date.now();
 await app.page.locator('.workbench-task-tray').getByRole('button',{name:'取消解析',exact:true}).click();
 const terminal=await waitTask(s=>s.state==='cancelled'&&s.pending===0);
 const cancelElapsed=Date.now()-t;assert(cancelElapsed<1000);await app.page.locator('.workbench-task-tray [data-state="cancelled"]').waitFor();result.parserAfterCancel=await ownedParsers();assert.equal(result.parserAfterCancel.length,0);await app.page.screenshot({path:path.join(out,'cancelled-on-pets.png')});result.actions.push({name:'cancel-active-parser-from-pets-tray',elapsedMs:cancelElapsed,status:terminal});assert.deepEqual(await protectedBytes(),before);
 await app.close();app=null;
 app=await open('close');await start();await new Promise(r=>setTimeout(r,2500));result.parserBeforeClose=await ownedParsers();assert(result.parserBeforeClose.length>0);const closeAt=Date.now();await app.page.getByRole('button',{name:'关闭窗口',exact:true}).click();await app.waitForExit();result.actions.push({name:'native-close-active-parser',elapsedMs:Date.now()-closeAt});await app.close();app=null;result.parserAfterClose=await ownedParsers();assert.equal(result.parserAfterClose.length,0);assert.deepEqual(await protectedBytes(),before);
 app=await open('reopen');const status=await app.page.evaluate(id=>window.desktopApi.mapArtifacts.getTaskStatus(id),map.mapId);assert(status.ok&&!['running','queued'].includes(status.data.state));const maps=await app.page.evaluate(()=>window.desktopApi.maps.listData());assert(maps.some(row=>row.id===map.mapId));assert.deepEqual(await protectedBytes(),before);result.actions.push({name:'reopen-no-phantom-task',status});result.status='PASS_BOUNDED_CANCEL_CLOSE_REOPEN';
}catch(error){result.status='FAIL';result.errors.push(error.stack??String(error));process.exitCode=1;}
finally{if(app)await app.close();result.protectedAfter=await protectedBytes();result.formalUnchanged=formalBefore===hash(await readFile('app_data/database/green-circle.db'));assert(result.formalUnchanged);const latest=JSON.parse(await readFile(receipt));(latest.productFlow.responsiveness.lifecycleAttempts??=[]).push(latest.productFlow.responsiveness.lifecycle);latest.productFlow.responsiveness.lifecycle=result;await writeFile(receipt,JSON.stringify(latest,null,2)+'\n');console.log(JSON.stringify(result));}
