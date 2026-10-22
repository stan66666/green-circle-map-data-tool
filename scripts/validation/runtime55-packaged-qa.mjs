// Current-55 actual EXE QA. Only the owned profile, window geometry and existing
// task-limit environment are controlled; no IPC, reader, worker or data is mocked.
import assert from 'node:assert/strict';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir, readFile, writeFile, stat} from 'node:fs/promises';
import {launchPackagedApp} from './packaged-app-driver.mjs';

const root=process.cwd();
const [candidateArg,profileArg,outArg,servicesContinuationArg,comparisonContinuationArg]=process.argv.slice(2);
assert(candidateArg&&profileArg&&outArg,'candidate-package.json owned-profile.json newEvidenceDirectory required');
const candidateFile=path.resolve(candidateArg), profileFile=path.resolve(profileArg), out=path.resolve(outArg);
const load=async file=>JSON.parse(await readFile(file,'utf8'));
const hash=async file=>{const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');};
const inside=(dir,file)=>{const r=path.relative(path.resolve(dir),path.resolve(file));return r!==''&&r!=='..'&&!r.startsWith('..'+path.sep)&&!path.isAbsolute(r);};
assert(inside(root,out),'evidence must remain inside source workspace');
await mkdir(out,{recursive:false});
const report={schemaVersion:1,status:'FAIL',scope:'CURRENT_55_ACTUAL_PACKAGED_V901_V902_OWN_VERSION_SWITCH; V902 nonrecipe native only; public comparison payload and real worker full-report hash evidence; core separately proves semantic contents; not old 52/53 EXE certification or full-map runtime certification',formalActivation:false,formalDatabaseRead:false,packaged:false,errors:[],checks:{},observations:[],screenshots:[],startedAt:new Date().toISOString()};
let app,page;
const save=()=>writeFile(path.join(out,'gate.json'),JSON.stringify(report,null,2)+'\n');
const proof=async(name,value)=>{await writeFile(path.join(out,name+'.json'),JSON.stringify(value,null,2)+'\n',{flag:'wx'});report.observations.push(name+'.json');};
const checkpoint=async(name,value='PASS')=>{report.checks[name]=value;await save();console.log(JSON.stringify({event:'check',name,value}));};
const capture=async name=>{const file=name+'.png';await page.screenshot({path:path.join(out,file),fullPage:false});report.screenshots.push(file);};
const wait=async(label,read,timeoutMs=1800000)=>{const start=Date.now();let last=start;while(Date.now()-start<timeoutMs){const v=await read();if(v)return v;if(Date.now()-last>30000){console.log(JSON.stringify({event:'waiting',label,elapsedMs:Date.now()-start}));last=Date.now();}await new Promise(r=>setTimeout(r,500));}throw new Error(label+' timed out');};
const nav=async route=>{const direct=page.locator(`[data-route="${route}"]`).first();if(await direct.count())await direct.click({force:true});else{await page.locator('[data-route="home"]').first().click({force:true});await page.locator(`[data-module="${route}"]`).first().click({force:true});}};
try{
 const candidate=await load(candidateFile),owned=await load(profileFile),cases=await load(path.join(path.dirname(profileFile),'tower-cases.json'));
 assert.equal(owned.status,'PASS');assert.equal(owned.formalActivation,false);assert.equal(owned.formalDatabaseRead,false);
 const packageRoot=path.resolve(candidate.root),appData=path.resolve(owned.appData),profile=path.join(appData,'green-circle-map-manager-user-v1');
 assert(inside(root,appData)&&inside(appData,owned.dbFile),'only a workspace-owned isolated database may be launched');
 const executableName='绿色循环圈审查候选.exe',current=owned.current,baseline=owned.baseline;
 assert.notEqual(current.fileHash,baseline.fileHash);assert.equal(current.version,'V9.0.1');assert.equal(baseline.version,'V9.0.2');
 report.currentMapHash=current.fileHash;report.baselineMapHash=baseline.fileHash;report.parserBuildSha256=owned.parserBuildSha256;
 report.packageRoot=packageRoot;report.profileFile=profileFile;report.appData=appData;
 const bindings=[];
 for(const member of candidate.files){const file=path.join(packageRoot,member.path);assert(inside(packageRoot,file));assert.equal(await hash(file),member.sha256,member.path);bindings.push({path:member.path,sha256:member.sha256});}
 assert(bindings.some(m=>m.path===executableName));
 await proof('package-binding',{candidateFile,candidateSha256:await hash(candidateFile),files:bindings});
 const inputs=[];
 for(const map of [current,baseline]){
  assert(inside(profile,map.dataDirectory)&&inside(profile,map.filePath),'own parser inputs required');
  assert.equal(await hash(map.filePath),map.fileHash);
  const manifestFile=path.join(map.dataDirectory,'artifacts/manifest.json'),manifest=await load(manifestFile);
  assert.equal(manifest.parserVersion,'55');assert.equal(manifest.mapId,map.mapId);assert.equal(manifest.mapSha256,map.fileHash);assert.equal(manifest.snapshotIdentity.parserBuildSha256,owned.parserBuildSha256);
  inputs.push({mapId:map.mapId,mapHash:map.fileHash,manifestFile,manifestSha256:await hash(manifestFile),identity:manifest.snapshotIdentity});
 }
 const activeFile=path.join(current.dataDirectory,'fact-snapshots/reconstruction/active.json'),activeBefore=await hash(activeFile);
 await assert.rejects(stat(path.join(baseline.dataDirectory,'fact-snapshots/reconstruction/active.json')),e=>e.code==='ENOENT');
 await proof('owned-current55-inputs',{inputs,currentActiveSha256:activeBefore,baselineActivePointer:false,sourceMapsReparsed:false});
 await mkdir(path.join(out,'process'));
 app=await launchPackagedApp(packageRoot,path.join(out,'process'),appData,{executableName,disableHardwareAcceleration:false,mainInspector:true,performanceFile:path.join(out,'performance.jsonl')});
 page=app.page;page.setDefaultTimeout(60000);page.on('pageerror',error=>report.errors.push(error.message));
 await page.waitForFunction(()=>Boolean(window.desktopApi));
 const isolation=await app.evaluate(({app})=>({pid:process.pid,appData:app.getPath('appData'),userData:app.getPath('userData'),executable:process.execPath,packaged:app.isPackaged}));
 assert.equal(path.resolve(isolation.appData),appData);assert.equal(path.resolve(isolation.userData),profile);assert.equal(path.resolve(isolation.executable),path.join(packageRoot,executableName));assert.equal(isolation.packaged,true);report.packaged=true;
 await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setSize(1440,960);process.env.GC_SOURCE_GATE_PROOF='1';});
 await proof('actual-process',isolation);
 const maps=await page.evaluate(()=>window.desktopApi.maps.listData());assert.equal(maps.length,2);
 for(const fixture of [current,baseline])assert(maps.some(m=>m.id===fixture.mapId&&m.fileHash===fixture.fileHash));
 const statuses=await page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());assert(statuses.ok);assert(statuses.data.every(s=>['ready','needs_review'].includes(s.status)));
 await proof('maps-and-statuses',{maps,statuses});
 let serviceRows=[],counts={growth:0,hero:0,classified:0};
 if(servicesContinuationArg){
  const prior=path.resolve(servicesContinuationArg),priorGate=await load(path.join(prior,'gate.json')),priorBinding=await load(path.join(prior,'package-binding.json')),priorInputs=await load(path.join(prior,'owned-current55-inputs.json')),priorServices=await load(path.join(prior,'all-tower-services.json'));
  assert.equal(priorGate.packaged,true);assert.equal(priorGate.ownedProcessClosed,true);assert.equal(priorGate.currentMapHash,current.fileHash);assert.equal(priorGate.baselineMapHash,baseline.fileHash);assert.equal(priorGate.parserBuildSha256,owned.parserBuildSha256);
  assert.equal(priorGate.checks.allTowerServices.status,'PASS');assert.deepEqual(priorBinding.files,bindings);assert.deepEqual(priorInputs.inputs,inputs);assert.equal(priorInputs.currentActiveSha256,activeBefore);
  assert.deepEqual(priorServices.counts,{growth:18,hero:35,classified:51});assert.equal(priorServices.rows.length,cases.length);
  for(const c of cases){const row=priorServices.rows.find(r=>r.category===c.category&&r.towerId===c.rawcode);assert(row&&row.mapHash===current.fileHash&&row.sourceRules>0);}
  serviceRows=priorServices.rows;counts=priorServices.counts;
  report.sameByteActualServiceContinuation={directory:prior,scope:'Current 55 actual EXE service evidence, same 316 package file hashes and same own inputs/active snapshot; fresh UI and comparison below',gateSha256:await hash(path.join(prior,'gate.json')),servicesSha256:await hash(path.join(prior,'all-tower-services.json'))};
 }else{
 for(const c of cases.filter(c=>c.category!=='classified')){
  const p=await page.evaluate(input=>window.desktopApi.towerPlayerProfiles.get(input),{mapHash:current.fileHash,category:c.category,towerId:c.rawcode});
  assert.equal(p?.reconstruction?.originalMapSha256,current.fileHash,c.rawcode);assert(p.reconstruction.sourceRules.length>0,c.rawcode);
  serviceRows.push({category:c.category,towerId:c.rawcode,mapHash:p.reconstruction.originalMapSha256,snapshotId:p.reconstruction.snapshotId,sourceRules:p.reconstruction.sourceRules.length,semanticNodes:p.reconstruction.semanticNodes?.length??0});counts[c.category]++;
  if(serviceRows.length%10===0)console.log(JSON.stringify({event:'actual-tower-read',completed:serviceRows.length,last:c.rawcode}));
 }
 const classified=await page.evaluate(id=>window.desktopApi.classifiedTowers.getMapData(id),current.mapId);assert(classified.ok);
 const towers=classified.data.categories.flatMap(c=>c.towers);
 for(const c of cases.filter(c=>c.category==='classified')){
  const tower=towers.find(t=>t.internalId===c.rawcode);assert.equal(tower?.reconstruction?.originalMapSha256,current.fileHash,c.rawcode);
  const detail=await page.evaluate(({mapId,towerId})=>window.desktopApi.classifiedTowers.getReconstruction(mapId,towerId),{mapId:current.mapId,towerId:c.rawcode});
  assert(detail.ok&&detail.data,c.rawcode);assert.equal(detail.data.originalMapSha256,current.fileHash,c.rawcode);assert(detail.data.sourceRules.length>0,c.rawcode);
  serviceRows.push({category:c.category,towerId:c.rawcode,mapHash:detail.data.originalMapSha256,snapshotId:detail.data.snapshotId,sourceRules:detail.data.sourceRules.length,semanticNodes:detail.data.semanticNodes?.length??0});counts.classified++;
  if(serviceRows.length%10===0)console.log(JSON.stringify({event:'actual-tower-read',completed:serviceRows.length,last:c.rawcode}));
 }
 }
 assert.deepEqual(counts,{growth:18,hero:35,classified:51});await proof('all-tower-services',{counts,rows:serviceRows});await checkpoint('allTowerServices',{status:'PASS',counts});
 const complex=await page.evaluate(mapHash=>window.desktopApi.towerPlayerProfiles.get({mapHash,category:'growth',towerId:'h00Z'}),current.fileHash);
 const complexNodes=complex.reconstruction.semanticNodes;assert(complexNodes.some(n=>n.mapping.sourceRuleId==='semantic-node:attackTerms'));assert(complexNodes.some(n=>n.mapping.sourceRuleId==='semantic-node:damageSelection'));
 await proof('complex-h00Z-actual-ipc',{mapHash:current.fileHash,semanticNodes:complexNodes,reconstruction:complex.reconstruction});
 for(const [route,id]of [['growth-towers','h00Z'],['hero-towers','h05Z']]){
  await nav(route);const selector=page.locator('.tower-toolbar select');await selector.selectOption(current.mapId);await page.locator('.tower-catalog-section[aria-busy="false"]').waitFor();
  await page.locator(`button[data-tower-id="${id}"]`).first().click();await page.locator(`[data-reconstruction-map="${current.fileHash}"]`).waitFor();await capture(route+'-current55-detail');await page.getByRole('button',{name:'关闭详情',exact:true}).click();
 }
 await checkpoint('complexMechanics');
 // The second version has its own current-55 parser output and no matching recipe.
 const nativeHero=await page.evaluate(mapHash=>window.desktopApi.towerPlayerProfiles.get({mapHash,category:'hero',towerId:'h05Z'}),baseline.fileHash);assert(nativeHero);assert(!nativeHero.reconstruction);
 const nativeClassified=await page.evaluate(id=>window.desktopApi.classifiedTowers.getMapData(id),baseline.mapId);assert(nativeClassified.ok);assert(nativeClassified.data.categories.flatMap(c=>c.towers).every(t=>!t.reconstruction));
 await proof('nonrecipe-v902-native',{hero:nativeHero,classified:nativeClassified,scope:'Current 55 own V9.0.2 native path; not 52/53 compatibility'});await checkpoint('historicalOwnPath');
 await nav('classified-towers');const selector=page.getByLabel('地图版本',{exact:true});await selector.selectOption(current.mapId);await page.locator(`[data-reconstruction-map="${current.fileHash}"]`).first().waitFor();
 await page.getByRole('button',{name:'读取完整结构与来源',exact:true}).first().click();await page.locator('[aria-label="已重建的有效塔结构"] details').first().waitFor();await capture('classified-current55-loaded');
 await selector.selectOption(baseline.mapId);await page.waitForFunction(()=>document.querySelector('.classified-map-controls')?.getAttribute('aria-busy')!=='true');
 assert.equal(await page.locator(`[data-reconstruction-map="${current.fileHash}"]`).count(),0);await capture('classified-v902-native-no-leak');
 await selector.selectOption(current.mapId);await page.locator(`[data-reconstruction-map="${current.fileHash}"]`).first().waitFor();await checkpoint('historySwitch');
 await nav('comparison');const input={baselineMapId:baseline.mapId,currentMapId:current.mapId};
 await page.locator('#current-map').selectOption(current.mapId);await page.locator('#baseline-map').selectOption(baseline.mapId);
 let compared;
 if(comparisonContinuationArg){
  const prior=path.resolve(comparisonContinuationArg),priorGate=await load(path.join(prior,'gate.json')),priorBinding=await load(path.join(prior,'package-binding.json')),priorInputs=await load(path.join(prior,'owned-current55-inputs.json')),timed=await load(path.join(prior,'actual-timeout.json')),accepted=await load(path.join(prior,'full-comparison-result.json')),integrity=await load(path.join(prior,'actual-worker-full-report-integrity.json'));
  assert.equal(priorGate.packaged,true);assert.equal(priorGate.ownedProcessClosed,true);assert.equal(priorGate.currentMapHash,current.fileHash);assert.equal(priorGate.baselineMapHash,baseline.fileHash);assert.equal(priorGate.parserBuildSha256,owned.parserBuildSha256);assert.equal(priorGate.checks.timeoutRecovery,'PASS');assert.equal(priorGate.checks.fullComparison,'PASS');
  assert.deepEqual(priorBinding.files,bindings);assert.deepEqual(priorInputs.inputs,inputs);assert.equal(priorInputs.currentActiveSha256,activeBefore);
  assert.equal(timed.result.error.code,'COMPARISON_TIMEOUT');assert(timed.elapsedMs>=30000&&timed.syntheticDelay===false);assert.equal(timed.status.data.pending,0);
  const live=await page.evaluate(input=>window.desktopApi.comparison.getCached(input),input);assert(live.ok&&live.data&&accepted.ok);assert.equal(live.data.resultIdentity,accepted.data.resultIdentity);
  await page.getByRole('region',{name:'总对比结果',exact:true}).waitFor();assert.equal(await page.locator('.comparison-page').getAttribute('data-result-identity'),live.data.resultIdentity);compared=live.data;
  report.sameByteActualComparisonContinuation={directory:prior,scope:'Real current55 timeout and fresh full comparison were completed in the preceding normally closed same-byte EXE attempt; this launch revalidates accepted cache and continues actual UI cancel',files:await Promise.all(['gate.json','actual-timeout.json','full-comparison-result.json','actual-worker-full-report-integrity.json'].map(async name=>({name,sha256:await hash(path.join(prior,name))})))};
  report.comparison=priorGate.comparison;await proof('live-revalidated-accepted-result',live);await proof('continued-full-report-integrity',integrity);await checkpoint('timeoutRecovery');await checkpoint('fullComparison');await capture('revalidated-full-comparison');
 }else{
 // This is the shipped task timeout, with its production-supported minimum.
 // The first comparison has no accepted cache; no worker or business callback is replaced.
 const initialCache=await page.evaluate(input=>window.desktopApi.comparison.getCached(input),input);assert(initialCache.ok);assert.equal(initialCache.data,null,'fresh owned QA must start without comparison cache');
 await app.evaluate(()=>{process.env.GC_COMPARISON_TIMEOUT_MS='30000';});
 const timeoutStarted=Date.now();const timedPromise=page.evaluate(input=>window.desktopApi.comparison.compare(input),input);
 await wait('actual-timeout-task-running',async()=>{const s=await page.evaluate(()=>window.desktopApi.comparison.getTaskStatus());return s.ok&&s.data.pending>0?s.data:null;},60000);
 const timed=await timedPromise;assert.equal(timed.ok,false);assert.equal(timed.error.code,'COMPARISON_TIMEOUT');assert(Date.now()-timeoutStarted>=30000);
 const timeoutState=await page.evaluate(()=>window.desktopApi.comparison.getTaskStatus());assert(timeoutState.ok&&timeoutState.data.state==='failed'&&timeoutState.data.pending===0);
 await proof('actual-timeout',{result:timed,status:timeoutState,elapsedMs:Date.now()-timeoutStarted,taskLimitMs:30000,syntheticDelay:false});await checkpoint('timeoutRecovery');
 await app.evaluate(()=>{delete process.env.GC_COMPARISON_TIMEOUT_MS;});
 const started=Date.now();await page.getByRole('button',{name:'开始对比',exact:true}).click();
 await page.getByRole('region',{name:'总对比结果',exact:true}).waitFor({timeout:1800000});
 const result=await page.evaluate(input=>window.desktopApi.comparison.getCached(input),input);assert(result.ok&&result.data);compared=result.data;
 assert(compared.resultIdentity);assert.equal(compared.hasUnresolvedMechanicDifferences,true);assert.equal(compared.mechanicComparison,undefined,'public IPC intentionally omits internal mechanic graphs');
 const integrity=(await readFile(path.join(out,'performance.jsonl'),'utf8')).split(/\r?\n/u).filter(Boolean).map(line=>JSON.parse(line)).filter(e=>e.event==='end'&&e.stage==='worker.report_integrity').at(-1);
 assert(integrity&&integrity.bytes>0);assert.match(integrity.sha256,/^[a-f0-9]{64}$/u);assert.match(integrity.unchangedBlockHashes?.mechanicComparison,/^[a-f0-9]{64}$/u);
 await proof('actual-worker-full-report-integrity',integrity);
 assert.equal(await page.locator('.comparison-page').getAttribute('data-result-identity'),compared.resultIdentity);
 await proof('full-comparison-result',result);report.comparison={elapsedMs:Date.now()-started,resultIdentity:compared.resultIdentity,summary:compared.summary,hasUnresolvedMechanicDifferences:compared.hasUnresolvedMechanicDifferences,fullWorkerReportSha256:integrity.sha256,fullWorkerReportBytes:integrity.bytes,internalMechanicComparisonSha256:integrity.unchangedBlockHashes.mechanicComparison,scope:'Public V902 native versus V901 reconstructed result plus full real worker mechanic-comparison hash; core separately proves semantic content and native namespaces'};
 await capture('full-comparison-after-actual-timeout');await checkpoint('fullComparison');
 }
 const cancelButton=page.locator('.comparison-page').getByRole('button',{name:'取消对比',exact:true});
 await page.getByRole('button',{name:'开始对比',exact:true}).click();await cancelButton.waitFor();
 const running=await page.evaluate(()=>window.desktopApi.comparison.getTaskStatus());assert(running.ok&&running.data.pending>0);
 await cancelButton.click();
 await page.getByRole('button',{name:'开始对比',exact:true}).waitFor({timeout:180000});
 const cancelled=await page.evaluate(()=>window.desktopApi.comparison.getTaskStatus());assert(cancelled.ok&&cancelled.data.state==='cancelled'&&cancelled.data.pending===0);
 await page.getByRole('region',{name:'总对比结果',exact:true}).waitFor();assert.equal(await page.locator('.comparison-page').getAttribute('data-result-identity'),compared.resultIdentity);
 const preserved=await page.evaluate(input=>window.desktopApi.comparison.getCached(input),input);assert(preserved.ok&&preserved.data?.resultIdentity===compared.resultIdentity);
 await proof('cancel-preserves-accepted-result',{running,cancelled,acceptedBefore:compared.resultIdentity,acceptedAfter:preserved.data.resultIdentity,uiResultIdentity:await page.locator('.comparison-page').getAttribute('data-result-identity'),bodyExcerpt:(await page.locator('body').innerText()).slice(0,18000)});
 await capture('cancel-keeps-accepted-result');await checkpoint('acceptedResultPreservedAfterCancel');
 // A normal real IPC request can still complete after cancellation and returns
 // the already validated application cache with its exact accepted identity.
 const recovered=await page.evaluate(input=>window.desktopApi.comparison.compare(input),input);assert(recovered.ok&&recovered.data.resultIdentity===compared.resultIdentity);
 const recoveredStatus=await page.evaluate(()=>window.desktopApi.comparison.getTaskStatus());assert(recoveredStatus.ok&&recoveredStatus.data.state==='completed'&&recoveredStatus.data.pending===0);
 await proof('continue-after-cancel',{resultIdentity:recovered.data.resultIdentity,status:recoveredStatus});await checkpoint('canContinueAfterCancel');
 assert.equal(await hash(activeFile),activeBefore);await assert.rejects(stat(path.join(baseline.dataDirectory,'fact-snapshots/reconstruction/active.json')),e=>e.code==='ENOENT');
 for(const item of inputs){assert.equal(await hash(item.manifestFile),item.manifestSha256);const map=[current,baseline].find(m=>m.mapId===item.mapId);assert.equal(await hash(map.filePath),map.fileHash);}
 for(const member of bindings)assert.equal(await hash(path.join(packageRoot,member.path)),member.sha256,member.path);
 await checkpoint('inputsAndPackageUnchanged');assert.deepEqual(report.errors,[]);report.status='PASS';
}catch(error){report.errors.push(error.stack??String(error));if(page){await capture('failure').catch(()=>{});await proof('failure-observation',{body:(await page.locator('body').innerText().catch(()=>'')),url:page.url()}).catch(()=>{});}}
finally{if(app){try{await app.close();report.ownedProcessClosed=true;}catch(error){report.errors.push('Owned EXE close: '+String(error));report.status='FAIL';}}report.finishedAt=new Date().toISOString();await save();}
console.log(JSON.stringify({status:report.status,gate:path.join(out,'gate.json'),checks:report.checks,errors:report.errors}));
if(report.status!=='PASS')process.exitCode=1;
