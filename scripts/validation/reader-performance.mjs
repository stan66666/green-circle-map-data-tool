// Reuses the existing candidate and QA database. No parsing, package/DB/map cloning.
import assert from 'node:assert/strict';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readFile,writeFile,readdir,mkdir,copyFile,unlink,appendFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {launchPackagedApp} from './packaged-app-driver.mjs';
import {verifyGeneratedRecovery} from './verify-generated-recovery.mjs';

const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const receipt=path.join(audit,'reader-maintenance.json');
const digest=v=>createHash('sha256').update(v).digest('hex');
const read=async()=>JSON.parse(await readFile(receipt,'utf8'));
const save=async d=>writeFile(receipt,JSON.stringify(d,null,2)+'\n');
const fileHash=async p=>digest(await readFile(p));

if(process.argv.includes('--update-candidate')||process.argv.includes('--verify-update')){
  const d=await read(),root=path.resolve(d.candidateUpdate.root);
  assert(root.startsWith(path.resolve('.packaging/work/managed')+path.sep));
  const destination=path.join(root,'resources/app/dist/electron');
  const before=d.performanceStage.latestInstalled;
  const recovery=d.performanceStage.updateRecovery;
  assert(recovery,'Verified generated recovery must be prepared before updating');
  assert.deepEqual(Object.fromEntries(Object.entries(recovery).map(([name,row])=>[name,{sha256:row.sha256,bytes:row.bytes}])),before);
  const recovered=await readFile(path.resolve(d.performanceStage.recovery));
  assert.equal(digest(recovered),d.performanceStage.recoverySha256,'Recovery archive changed');
  verifyGeneratedRecovery(recovered,recovery);
  assert.deepEqual((await readdir(destination)).sort(),Object.keys(before).sort());
  for(const [name,row] of Object.entries(before))assert.equal(await fileHash(path.join(destination,name)),row.sha256);
  if(process.argv.includes('--verify-update')){console.log('Recovery and candidate verified; no files changed.');process.exit(0);}
  const installed={};
  for(const name of await readdir('dist/electron')){
    const source=path.resolve('dist/electron',name),bytes=await readFile(source);
    if(before[name]?.sha256!==digest(bytes))await copyFile(source,path.join(destination,name));assert.equal(await fileHash(path.join(destination,name)),digest(bytes));
    installed[name]={sha256:digest(bytes),bytes:bytes.length};
  }
  // Only superseded members of the verified old generated closure; the original
  // closure and source are already preserved in reader-performance-before.zip.
  for(const [name,row] of Object.entries(before))if(!installed[name]){
    assert.equal(await fileHash(path.join(destination,name)),row.sha256);await unlink(path.join(destination,name));
  }
  d.performanceStage.latestInstalled=installed;await save(d);
  console.log('Updated only the existing candidate Electron closure.');
}else if(['monster-source-ui','capture-source-ui'].includes(process.argv[2])){
  const d=await read(),matrix=d.sevenItemAcceptance.monsterVerdict.nativeMatrix,capture=process.argv[2]==='capture-source-ui',extended=process.argv.includes('--extended'),packet=d.sevenItemAcceptance.monsterVerdict.captureDeclaration,expected=capture?packet.runtimeExpected:extended?matrix.extendedRuntimeContract:matrix.selectedRuntimeContract[0];
  assert(expected.confirmed.length>0);
  if(capture){assert.equal(packet.realEntries.status,'PASS_BOUNDED_TWO_DIRECT_ENDPOINTS_NORMAL_COMPILED_ENTRY');for(const [name,row]of Object.entries({...packet.afterFiles,...packet.shadowAndDiscoveryRepair?.currentFiles}))assert.equal(await fileHash(path.resolve(name)),row.sha256);}
  else{assert.equal(matrix.status,'PASS_BOUNDED_NATIVE_MONSTER_SLICE');for(const [name,sha256] of Object.entries(matrix.sourceFiles))assert.equal(await fileHash(path.resolve('src/modules/comparison/services',name)),sha256);for(const [name,sha256] of Object.entries(matrix.sourceDependencies??{}))assert.equal(await fileHash(path.resolve(name)),sha256);}
  const root=path.resolve(d.candidateUpdate.root),out=path.join(audit,capture?'reader-runtime/monster-capture':extended?'reader-runtime/monster-extended':'reader-runtime/monster-source');await mkdir(out,{recursive:true});
  for(const [name,row] of Object.entries(d.performanceStage.latestInstalled))assert.equal(await fileHash(path.join(root,'resources/app/dist/electron',name)),row.sha256);
  for(const [name,row] of Object.entries(d.correctnessMechanicDisplay.rendererInstalled))assert.equal(await fileHash(path.join(root,'resources/app/dist/renderer',name)),row.sha256);
  const appData=path.join(audit,'compressed-runtime-ui/appdata'),dbPath=path.join(appData,'green-circle-map-manager-user-v1/app_data/database/green-circle.db');
  const formal=path.resolve('app_data/database/green-circle.db'),formalBefore=await fileHash(formal);
  const publication=JSON.parse(await readFile(path.join(audit,'compressed-publication.json'),'utf8'));
  const manifests=await Promise.all(publication.maps.map(async m=>({path:path.join(m.destination,'manifest.json'),sha256:await fileHash(path.join(m.destination,'manifest.json'))})));
  let db=new DatabaseSync(dbPath);const oldRows=db.prepare('SELECT id,version,deleted_at,data_directory,repository_file_path FROM maps').all();assert.equal(oldRows.length,20);
  const ids=expected.pair.map(version=>oldRows.find(r=>r.version===version).id),marker=new Date().toISOString(),trace=path.join(out,'stages.jsonl');
  process.env.GC_COMPARISON_PROFILE_FILE=trace;process.env.GC_MONSTER_SOURCE_PROOF='1';delete process.env.GC_SOURCE_GATE_PROOF;delete process.env.GC_FIELD_CONTEXT_PROOF;
  d.sevenItemAcceptance.monsterVerdict.selectionRecovery={rows:oldRows,restored:false};await save(d);
  const result={status:'FAIL',checkedAt:marker,pair:expected.pair,scope:capture?'One actual candidate UI comparison of V8.8.2 and V9.0.4; six source-declaration rows matched to the normal compiled entry, remaining runtime candidates retained; no full-map or runtime certification.':'One real packaged UI comparison of direct endpoints, native monster slice matched to the verified source matrix; no parser, replay, clone or full-map certification.',errors:[]};let app;
  try{
    db.exec('BEGIN IMMEDIATE');for(const r of oldRows)db.prepare('UPDATE maps SET deleted_at=? WHERE id=?').run(ids.includes(r.id)?null:r.deleted_at??marker,r.id);db.exec('COMMIT');db.close();db=undefined;
    app=await launchPackagedApp(root,out,appData,{executableName:'绿色循环圈审查候选.exe',disableHardwareAcceleration:false,mainInspector:false,readerAudit:true});
    await app.page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
    db=new DatabaseSync(dbPath);for(const m of publication.maps)db.prepare('UPDATE maps SET data_directory=? WHERE id=?').run(path.dirname(m.destination),m.mapId);db.close();db=undefined;
    app.page.on('pageerror',e=>result.errors.push(e.message));
    const started=Date.now();
    await app.page.getByRole('button',{name:'数据对比',exact:true}).click();
    // Baseline options exclude the selected current map. This order also works
    // when the requested baseline is the newest version initially selected.
    await app.page.locator('#current-map').selectOption(ids[1]);await app.page.locator('#baseline-map').selectOption(ids[0]);
    await app.page.getByRole('button',{name:'开始对比',exact:true}).click();
    await app.page.locator('.comparison-page .comparison-overview').first().waitFor({state:'visible',timeout:600000});
    await app.page.getByRole('button',{name:'开始对比',exact:true}).waitFor({state:'visible',timeout:600000});
    await app.page.locator('.comparison-page').getByRole('button',{name:'怪物数据',exact:true}).click();
    const overview=`本次对比发现 ${capture?expected.fullConfirmedObjects:expected.confirmedObjects} 种怪物有变化，共 ${capture?expected.fullConfirmedFields:expected.confirmed.length} 项差异`;
    result.observedOverview=await app.page.locator('[aria-label="怪物对比结果"] .comparison-overview-main').innerText();
    const readRows=elements=>elements.map(row=>{const value=i=>row.cells?.[i]?.textContent??row.querySelector(`.review-field-${i} dd`)?.textContent??row.querySelector(`.revision-field-${i}>div`)?.textContent;return {monsterName:row.closest('.tower-comparison-module')?.querySelector('h2')?.textContent,field:value(0),oldValue:value(1),newValue:value(2)};});
    result.observedRows=await app.page.locator('[aria-label="逐个怪物变化"] .confirmed-change-row').evaluateAll(readRows);
    result.screenshot=path.join(out,'monster-source-result.png');await app.page.screenshot({path:result.screenshot,fullPage:false});
    await app.page.getByText(overview,{exact:true}).waitFor({state:'visible',timeout:30000});
    const rows=capture?result.observedRows.filter(r=>r.field.includes('随机判定配置（脚本声明）')):result.observedRows;
    const normalize=rows=>rows.map(r=>[r.monsterName,r.field,r.oldValue,r.newValue].map(v=>v.replace(/\s+/gu,'')).join('|')).sort();assert.deepEqual(normalize(rows),normalize(expected.confirmed));
    const body=await app.page.locator('body').innerText();assert(body.includes(capture?'随机判定配置（脚本声明）':'原始单位配置'));assert(!body.includes('n001'));if(capture){for(const id of ['h07X','unec','e007','A0MN','A0NF'])assert(!body.includes(id));result.captureFieldsMatched=rows.length;result.pendingRuntimeCandidatesRetained=body.includes('待核实')||body.includes('待核对');assert(result.pendingRuntimeCandidatesRetained);}assert.deepEqual(result.errors,[]);
    const proofs=(await readFile(trace,'utf8')).trim().split('\n').map(JSON.parse).filter(e=>e.time>=started&&e.stage==='worker.report_integrity'&&e.event==='end');assert.equal(proofs.length,1,'one production UI comparison only');
    result.reportSha256=proofs[0].sha256;result.reportBytes=proofs[0].bytes;result.confirmedObjects=expected.confirmedObjects;result.confirmedFields=rows.length;result.actualRowsSha256=digest(JSON.stringify(rows));result.sourceClaimsMatched=true;
    await app.page.getByText(overview,{exact:true}).scrollIntoViewIfNeeded();result.screenshot=path.join(out,'monster-source-result.png');await app.page.screenshot({path:result.screenshot,fullPage:false});
    for(const m of manifests)assert.equal(await fileHash(m.path),m.sha256);result.oldManifestBytesUnchanged=true;result.status='PASS_BOUNDED';
  }catch(error){result.errors.push(error.stack??String(error));if(app){result.failureBody=await app.page.locator('body').innerText().catch(()=>null);result.failureOptions=await app.page.locator('#baseline-map option').evaluateAll(rows=>rows.map(r=>({value:r.value,text:r.textContent}))).catch(()=>[]);result.screenshot=path.join(out,'monster-source-failure.png');await app.page.screenshot({path:result.screenshot}).catch(()=>{});}process.exitCode=1;}
  finally{
    if(app)await app.close();if(db)db.close();db=new DatabaseSync(dbPath);db.exec('PRAGMA busy_timeout=10000');db.exec('BEGIN IMMEDIATE');
    try{for(const r of oldRows)db.prepare('UPDATE maps SET deleted_at=?,data_directory=?,repository_file_path=? WHERE id=?').run(r.deleted_at,r.data_directory,r.repository_file_path,r.id);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
    for(const r of oldRows)assert.deepEqual({...db.prepare('SELECT deleted_at,data_directory,repository_file_path FROM maps WHERE id=?').get(r.id)},{deleted_at:r.deleted_at,data_directory:r.data_directory,repository_file_path:r.repository_file_path});db.close();
    result.qaRestored=true;result.formalDatabaseUnchanged=await fileHash(formal)===formalBefore;assert(result.formalDatabaseUnchanged);
    const latest=await read();latest.sevenItemAcceptance.monsterVerdict.selectionRecovery.restored=true;if(capture)latest.sevenItemAcceptance.monsterVerdict.captureDeclaration.runtime=result;else if(extended)latest.sevenItemAcceptance.monsterVerdict.extendedContracts.runtime=result;else latest.sevenItemAcceptance.monsterVerdict.runtime=result;await save(latest);await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({...result,observedRows:result.observedRows?.length}));
  }
}else if(process.argv[2]==='identity-startup'){
  // A bounded restart proof, without repeating the expensive comparison.
  const d=await read(),root=path.resolve(d.candidateUpdate.root);
  const out=path.join(audit,'reader-runtime/identity-startup');await mkdir(out,{recursive:true});
  const appData=path.join(audit,'compressed-runtime-ui/appdata');
  const dbPath=path.join(appData,'green-circle-map-manager-user-v1/app_data/database/green-circle.db');
  const formal=path.resolve('app_data/database/green-circle.db'),formalBefore=await fileHash(formal);
  const publication=JSON.parse(await readFile(path.join(audit,'compressed-publication.json'),'utf8'));
  const identity=JSON.parse(await readFile(path.join(audit,'reader-identity-current.json'),'utf8'));
  assert.equal(identity.status,'PASS');assert.equal(identity.rows.length,20);assert(identity.rows.every(r=>r.eligible&&r.oldIdentityRetained));
  const closure=path.join(root,'resources/app/dist/electron');
  assert.deepEqual((await readdir(closure)).sort(),Object.keys(d.performanceStage.latestInstalled).sort());
  for(const [name,row] of Object.entries(d.performanceStage.latestInstalled))assert.equal(await fileHash(path.join(closure,name)),row.sha256);
  const manifests=await Promise.all(publication.maps.map(async m=>({path:path.join(m.destination,'manifest.json'),sha256:await fileHash(path.join(m.destination,'manifest.json'))})));
  let db=new DatabaseSync(dbPath);db.exec('PRAGMA busy_timeout=10000');
  const oldRows=db.prepare('SELECT id,version,deleted_at,data_directory,repository_file_path FROM maps').all();assert.equal(oldRows.length,20);
  const selected=oldRows.filter(r=>['V9.0.2','V9.0.4'].includes(r.version));assert.equal(selected.length,2);
  const ids=selected.map(r=>r.id),marker=new Date().toISOString();
  d.identityAndStartupReview.currentConfirmation.selectionRecovery={rows:oldRows,restored:false};await save(d);
  const result={status:'FAIL',checkedAt:marker,scope:'Current packaged main/preload/worker; two existing QA records are reattached to formal read-only artifacts after the ordinary packaged path rebasing. No parser or comparison invoked.',identityReceipt:'reader-identity-current.json',eligible:20,actions:[],errors:[],mainInspector:false,hardwareAccelerationDisabled:false};
  let app;
  try{
    for(const r of oldRows)if(r.deleted_at===null&&!ids.includes(r.id))db.prepare('UPDATE maps SET deleted_at=? WHERE id=?').run(marker,r.id);
    db.close();db=undefined;
    for(const pass of ['cold','restart']){
      app=await launchPackagedApp(root,out,appData,{executableName:'绿色循环圈审查候选.exe',disableHardwareAcceleration:false,mainInspector:false,readerAudit:true});
      await app.page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
      const runtime=app.logs().match(/READER_AUDIT_RUNTIME (\{[^\n]+\})/);assert(runtime,'isolated profile must be reported');
      result.environment=JSON.parse(runtime[1]);assert.equal(result.environment.userData,path.join(appData,'green-circle-map-manager-user-v1'));
      db=new DatabaseSync(dbPath);db.exec('PRAGMA busy_timeout=10000');
      for(const m of publication.maps)db.prepare('UPDATE maps SET data_directory=? WHERE id=?').run(path.dirname(m.destination),m.mapId);
      db.close();db=undefined;
      for(const warmth of ['first','repeat']){
        const states=await app.page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());
        assert(states.ok);assert.equal(states.data.length,2);
        assert(states.data.every(s=>['ready','needs_review'].includes(s.status)&&s.cacheHit));
        const tasks=await app.page.evaluate(async ids=>Promise.all(ids.map(id=>window.desktopApi.mapArtifacts.getTaskStatus(id))),ids);
        assert(tasks.every(t=>t.ok&&t.data.state==='idle'),'parser must remain idle');
        result.actions.push({pass,warmth,statuses:states.data.map(s=>({mapId:s.mapId,status:s.status,cacheHit:s.cacheHit})),parserStates:tasks.map(t=>t.data.state)});
      }
      await app.close();app=undefined;console.log('identity-startup',pass,'ready and reused');
    }
    for(const m of manifests)assert.equal(await fileHash(m.path),m.sha256);
    result.oldManifestBytesUnchanged=true;result.status='PASS_BOUNDED';
  }catch(error){result.errors.push(error.stack??String(error));process.exitCode=1;}
  finally{
    if(app)await app.close();if(db)db.close();
    db=new DatabaseSync(dbPath);db.exec('PRAGMA busy_timeout=10000');db.exec('BEGIN IMMEDIATE');
    try{for(const r of oldRows)db.prepare('UPDATE maps SET deleted_at=?,data_directory=?,repository_file_path=? WHERE id=?').run(r.deleted_at,r.data_directory,r.repository_file_path,r.id);db.exec('COMMIT');}
    catch(error){db.exec('ROLLBACK');throw error;}
    for(const r of oldRows)assert.deepEqual({...db.prepare('SELECT deleted_at,data_directory,repository_file_path FROM maps WHERE id=?').get(r.id)},{deleted_at:r.deleted_at,data_directory:r.data_directory,repository_file_path:r.repository_file_path});
    db.close();result.qaRestored=true;result.formalDatabaseUnchanged=await fileHash(formal)===formalBefore;assert(result.formalDatabaseUnchanged);
    const latest=await read();latest.identityAndStartupReview.currentConfirmation={...latest.identityAndStartupReview.currentConfirmation,...result};latest.identityAndStartupReview.currentConfirmation.selectionRecovery.restored=true;await save(latest);
    await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');
    console.log(JSON.stringify({status:result.status,actions:result.actions.length,qaRestored:result.qaRestored,formalDatabaseUnchanged:result.formalDatabaseUnchanged}));
  }
}else{
  const sample=process.argv[2];assert(['baseline','optimized','restart','focus-before','focus-after','load-on','load-off','load-poll','load-detached','load-off-after','load-poll-after','correctness-mechanic','correctness-supplement','correctness-context'].includes(sample));
  const contextual=sample==='correctness-context',supplemental=sample==='correctness-supplement'||contextual,correctness=sample==='correctness-mechanic'||supplemental;
  const restartProof=process.argv.includes('--restart-proof');assert(!restartProof||correctness);
  const loadStage=sample.startsWith('load-')||correctness,mainInspector=!['load-off','load-detached','load-off-after','correctness-mechanic','correctness-supplement','correctness-context'].includes(sample),pollMemory=correctness?false:loadStage?['load-poll','load-poll-after'].includes(sample):sample.startsWith('focus-');
  const d=await read(),root=d.candidateUpdate.root;
  const out=path.join(audit,contextual?'reader-runtime/field-context':supplemental?'reader-runtime/supplement-source-gate':correctness?'reader-runtime/correctness-mechanic-display':'reader-runtime/performance');await mkdir(out,{recursive:true});
  const trace=path.join(out,'stages.jsonl');process.env.GC_COMPARISON_PROFILE_FILE=trace;
  if(supplemental)process.env.GC_SOURCE_GATE_PROOF='1';if(contextual)process.env.GC_FIELD_CONTEXT_PROOF='1';
  const appData=path.join(audit,'compressed-runtime-ui/appdata');
  const dbPath=path.join(appData,'green-circle-map-manager-user-v1/app_data/database/green-circle.db');
  const formal=path.resolve('app_data/database/green-circle.db'),formalBefore=await fileHash(formal);
  const publication=JSON.parse(await readFile(path.join(audit,'compressed-publication.json'),'utf8'));
  const expected=JSON.parse(await readFile(path.join(audit,'comparisons-after-all-pairs-13-19/V9.0.2-V9.0.4.json'),'utf8'));
  const expectedHash=digest(JSON.stringify(expected));
  let db=new DatabaseSync(dbPath);
  const oldRows=db.prepare('SELECT id,version,deleted_at,data_directory,file_hash FROM maps').all();assert.equal(oldRows.length,20);
  const ids=['V9.0.2','V9.0.4'].map(v=>oldRows.find(r=>r.version===v).id);
  if(loadStage&&!correctness)process.env.GC_MECHANIC_PROFILE_SOURCE_SHA=oldRows.find(r=>r.id===ids[0]).file_hash;
  const marker=new Date().toISOString();
  d.performanceStage.selectionRecovery={marker,rows:oldRows.map(({id,deleted_at,data_directory})=>({id,deleted_at,data_directory})),restored:false};
  await save(d);
  // Restrict only the owned QA active selection, so cold/warm samples do not
  // repeatedly validate unrelated versions. Archived data stay intact.
  for(const r of oldRows)if(r.deleted_at===null&&!ids.includes(r.id))db.prepare('UPDATE maps SET deleted_at=? WHERE id=?').run(marker,r.id);
  db.close();
  const result={sample,restartProof,status:'FAIL',pair:['V9.0.2','V9.0.4'],activeSampleMaps:2,errors:[],actions:[],hardwareAccelerationDisabled:false};
  result.instrumentation={mainInspector,rendererCDP:sample==='load-detached'?'disconnected during comparison':'attached',memoryPolling:pollMemory,stageTracing:true,sourceSha:process.env.GC_MECHANIC_PROFILE_SOURCE_SHA??null};
  let app,memoryTimer,memoryTask;
  const memory={intervalMs:500,samples:0,processRssPeak:0,mainHeapPeak:0,mainExternalPeak:0,scope:'Sampled whole Electron main process RSS includes worker isolates; main heap/external are separate from worker span observations.'};
  const mark=async(event,action)=>appendFile(trace,JSON.stringify({event,stage:'audit.action',sample,action,time:Date.now()})+'\n');
  try{
    for(const [name,row] of Object.entries(d.performanceStage.latestInstalled))assert.equal(await fileHash(path.join(root,'resources/app/dist/electron',name)),row.sha256);
    await mark('begin','launch');const launchStart=Date.now();
    app=await launchPackagedApp(root,out,appData,{executableName:'绿色循环圈审查候选.exe',disableHardwareAcceleration:false,mainInspector,readerAudit:loadStage});
    await app.page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
    if(loadStage){const runtime=app.logs().match(/READER_AUDIT_RUNTIME (\{[^\n]+\})/);assert(runtime,'actual audit runtime must report isolated profile');result.environment=JSON.parse(runtime[1]);assert.equal(result.environment.userData,path.join(appData,'green-circle-map-manager-user-v1'));}
    else result.environment=await app.evaluate(({app})=>({versions:process.versions,execArgv:process.execArgv,gpu:app.getGPUFeatureStatus(),packaged:app.isPackaged,appData:app.getPath('appData')}));
    if(sample==='load-on')result.zlibDecodeEvidence=await app.evaluate(()=>{
      const source=process.binding('natives').zlib,from=source.indexOf('function processChunkSync'),next=source.indexOf('\nfunction ',from+1),section=source.slice(from,next);
      const at=section.indexOf('Buffer.concat');return {runtime:process.versions,sourceSha256:process.getBuiltinModule('crypto').createHash('sha256').update(source).digest('hex'),chunkCollection:section.includes('buffers.push'),concat:at>=0,concatExcerpt:section.slice(Math.max(0,at-120),at+120)};
    });
    if(pollMemory)memoryTimer=setInterval(()=>{
      if(memoryTask)return;
      memoryTask=app.evaluate(()=>process.memoryUsage()).then(m=>{memory.samples++;memory.processRssPeak=Math.max(memory.processRssPeak,m.rss);memory.mainHeapPeak=Math.max(memory.mainHeapPeak,m.heapUsed);memory.mainExternalPeak=Math.max(memory.mainExternalPeak,m.external);}).catch(()=>{}).finally(()=>{memoryTask=undefined;});
    },memory.intervalMs);
    result.actions.push({action:'launch',ms:Date.now()-launchStart});await mark('end','launch');
    db=new DatabaseSync(dbPath);
    for(const m of publication.maps)db.prepare('UPDATE maps SET data_directory=? WHERE id=?').run(path.dirname(m.destination),m.mapId);
    db.close();
    app.page.on('pageerror',e=>result.errors.push(e.message));
    for(const warmth of supplemental?[]:['cold','warm']){
      await mark('begin',warmth+'.status');const start=Date.now();
      const states=await app.page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());
      assert(states.ok);assert.equal(states.data.length,2);assert(states.data.every(s=>s.status==='ready'||s.status==='needs_review'));
      result.actions.push({action:warmth+'.status',ms:Date.now()-start,statuses:states.data.map(s=>({mapId:s.mapId,status:s.status}))});
      await mark('end',warmth+'.status');console.log(sample,warmth,'statuses',Date.now()-start);
    }
    if(!supplemental){
    await mark('begin','cold.compare');
    const compareInPage=async ids=>{
      const started=performance.now();const response=await window.desktopApi.comparison.compare({baselineMapId:ids[0],currentMapId:ids[1]});const returned=performance.now();
      if(!response.ok)return response;
      const serialized=JSON.stringify(response.data);const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
      const plain=JSON.parse(serialized);
      for(const report of [plain.mechanicComparison,plain.mechanicComparison?.nativeSourceComparison])if(report){
        let restored=false;
        for(const event of report.events??[]){
          delete event.sourceContext;
          if(event.sourceEquivalence){event.type=event.sourceEquivalence.originalType;event.reason=event.sourceEquivalence.originalReason;delete event.sourceEquivalence;restored=true;}
        }
        if(restored)for(const [key,type] of [['mechanicChanges','mechanic_change'],['knowledgeGains','knowledge_gain'],['coverageRegressions','coverage_regression']])report.summary[key]=report.events.filter(e=>e.type===type).length;
      }
      const core=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(plain)));
      const hex=v=>Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
      const first=response.data.mechanicComparison.events.find(e=>e.type==='mechanic_change');
      return {ok:true,ipcMs:returned-started,checkMs:performance.now()-returned,sha256:hex(hash),coreSha256:hex(core),summary:response.data.summary,complete:response.data.commonFactComparison.knownCoverage.originalMapCoverageComplete,
        mechanicDetails:{total:response.data.mechanicComparison.events.length,staticChanges:response.data.mechanicComparison.summary.mechanicChanges,contextCount:response.data.mechanicComparison.events.filter(e=>e.sourceContext).length,equivalent:response.data.mechanicComparison.events.filter(e=>e.sourceEquivalence).length,summary:response.data.mechanicComparison.summary,first}};
    };
    let comparison;
    if(sample==='load-detached'){
      await app.page.evaluate(`window.__readerAuditResult=null; (${compareInPage.toString()})(${JSON.stringify(ids)}).then(result=>{window.__readerAuditResult=result;}).catch(e=>{window.__readerAuditResult={ok:false,message:String(e)};}); true`);
      await app.disconnectRenderer();
      const began=Date.now(),deadline=began+900000;
      while(Date.now()<deadline){const rows=(await readFile(trace,'utf8')).trim().split('\n').map(JSON.parse);if(rows.some(e=>e.stage==='worker.report_integrity'&&e.event==='end'&&e.time>=began))break;await new Promise(resolve=>setTimeout(resolve,500));}
      app.page=await app.reconnectRenderer();
      await app.page.waitForFunction(()=>Boolean(window.__readerAuditResult),undefined,{timeout:30000});
      comparison=await app.page.evaluate(()=>window.__readerAuditResult);
    }else comparison=await app.page.evaluate(compareInPage,ids);
    assert(comparison.ok,JSON.stringify(comparison));assert.equal(correctness?comparison.coreSha256:comparison.sha256,expectedHash);assert.equal(comparison.complete,false);
    if(correctness){assert.equal(comparison.mechanicDetails.total,2811);assert.equal(comparison.mechanicDetails.staticChanges,33);assert.equal(comparison.mechanicDetails.equivalent,26);assert.equal(comparison.mechanicDetails.summary.knowledgeGains,887);assert.equal(comparison.mechanicDetails.summary.coverageRegressions,887);assert.equal(comparison.mechanicDetails.summary.newlyDiscoveredGameplayChanges,0);assert.equal(comparison.mechanicDetails.contextCount,2811);assert(comparison.mechanicDetails.first.sourceContext.old.memberSha256);assert(comparison.mechanicDetails.first.sourceContext.current.memberSha256);}
    if(restartProof){const prior=d.performanceStage.samples.findLast(s=>s.sample===sample&&s.status==='PASS'&&s.actions.some(a=>a.action==='player.boundary.ui'));assert(prior,'restart must follow an accepted player-boundary runtime');assert.equal(comparison.sha256,prior.actions.find(a=>a.action==='cold.compare').sha256);result.restartWholeReportEqual=true;}
    result.actions.push({action:'cold.compare',...comparison});await mark('end','cold.compare');console.log(sample,'cold comparison',comparison.ipcMs);
    if(loadStage&&memoryTimer){clearInterval(memoryTimer);memoryTimer=undefined;if(memoryTask)await memoryTask;memory.sampledActions=['cold.status','warm.status','cold.compare'];}
    }
    if((!restartProof&&(['baseline','optimized'].includes(sample)||correctness))||process.argv.includes('--ui')){
      await app.page.locator('[data-route="comparison"]').click();
      await app.page.locator('#baseline-map').selectOption(ids[0]);await app.page.locator('#current-map').selectOption(ids[1]);
      const button=app.page.getByRole('button',{name:'开始对比',exact:true});await button.waitFor();assert(await button.isEnabled());
      await mark('begin','warm.ui_compare');const uiStart=Date.now();await button.click();
      await app.page.locator('.comparison-overview').first().waitFor({timeout:900000});await button.waitFor({timeout:900000});
      const text=await app.page.locator('.comparison-page').innerText();assert(text.includes('待核对')||text.includes('待核实'));
      result.actions.push({action:'warm.ui_compare',ms:Date.now()-uiStart,unknownVisible:true});await mark('end','warm.ui_compare');
      result.screenshot=path.join(out,sample+(restartProof?'-restart':'')+'-result.png');await app.page.screenshot({path:result.screenshot});console.log(sample,'visible comparison',Date.now()-uiStart);
      if(correctness){
        assert.equal(await app.page.locator('[data-mechanic-event]').count(),0);
        assert.equal(await app.page.getByRole('region',{name:'原图静态机制核对',exact:true}).count(),0);
        assert.equal(await app.page.locator('[aria-label="来源与解析审计"]').count(),0);
        assert.equal(await app.page.getByRole('region',{name:'未知变化与解释覆盖',exact:true}).count(),0);
        assert(text.includes('不能据此认定整张地图没有变化'));
        assert(!text.includes('共 2811 条'));
        result.actions.push({action:'player.boundary.ui',internalAuditRecordsVisible:false,coverageBoundaryVisible:true,unknownVisible:true});
      }
      if(supplemental){
        assert(!text.includes('项实际变化'));assert(text.includes('旧版已经写过，属于沿用公告'));
        const records=(await readFile(trace,'utf8')).trim().split('\n').map(JSON.parse),launch=records.findLast(e=>e.stage==='audit.action'&&e.sample===sample&&e.action==='launch'&&e.event==='begin').time;
        const proofs=records.filter(e=>e.time>=launch&&e.stage==='worker.report_integrity'&&e.event==='end');assert.equal(proofs.length,1,'one actual UI comparison, no repeated backend comparison');
        const proof=proofs[0];for(const [key,value] of Object.entries(expected))if(!(contextual?['commonFactDomainCoverage','announcementAudit','summary','towers','classifiedTowerSummary','classifiedTowers','sourceValidation','sourceReconciliation']:['commonFactDomainCoverage','announcementAudit']).includes(key))assert.equal(proof.unchangedBlockHashes[key],digest(JSON.stringify(value)),`Unchanged report block drift: ${key}`);
        assert.deepEqual(Object.keys(proof.unchangedBlockHashes).sort(),Object.keys(expected).filter(k=>!['commonFactDomainCoverage','announcementAudit'].includes(k)).sort());
        const oldRecords=new Map(expected.commonFactDomainCoverage.groups.flatMap(g=>g.changes).map(c=>[c.id,c]));
        for(const row of proof.domainRecords){const old=oldRecords.get(row.id);assert(old,`Unexpected domain record ${row.id}`);assert.equal(row.valuesSha256,digest(JSON.stringify([old.id,old.stableBinding,old.sourceFieldPath,old.oldValue,old.newValue])));assert.notEqual(row.assessment,'confirmed_change');}
        for(const index of [2,3]){const check=proof.announcement.find(c=>c.index===index);assert.equal(check.actualCount,0);assert.equal(check.status,'carried_over');}
        assert(proof.announcement.find(c=>c.index===2).mentionedEntities.includes('冰龙塔'));assert(proof.announcement.find(c=>c.index===3).mentionedEntities.includes('巨人'));
        if(contextual){assert(proof.fieldContext.source.inventoryVerified);assert.equal(proof.fieldContext.source.gameplayCoverageComplete,false);assert.equal(proof.fieldContext.source.baselineSha256,expected.sourceReconciliation.baselineSha256);assert.equal(proof.fieldContext.source.currentSha256,expected.sourceReconciliation.currentSha256);assert(proof.fieldContext.pending>0);assert.equal(proof.fieldContext.confirmed,0);result.actions.push({action:'field_context.live',...proof.fieldContext});}
        result.actions.push({action:'source_gate.live',sha256:proof.sha256,unchangedBlockHashes:proof.unchangedBlockHashes,domainRecords:proof.domainRecords,announcement:proof.announcement,oldValuesAndIdsPreserved:true});
      }
    }
    assert.deepEqual(result.errors,[]);result.status='PASS';
  }catch(e){result.errors.push(e.stack??String(e));console.log(result.errors);process.exitCode=1;}
  finally{
    clearInterval(memoryTimer);if(memoryTask)await memoryTask;if(memory.samples)result.memory=memory;
    if(app)await app.close();
    db=new DatabaseSync(dbPath);
    db.exec('PRAGMA busy_timeout=5000');db.exec('BEGIN IMMEDIATE');
    try{for(const r of oldRows){const now=db.prepare('SELECT deleted_at FROM maps WHERE id=?').get(r.id);assert(now.deleted_at===r.deleted_at||now.deleted_at===marker);db.prepare('UPDATE maps SET deleted_at=?,data_directory=? WHERE id=?').run(r.deleted_at,r.data_directory,r.id);}db.exec('COMMIT');}
    catch(error){db.exec('ROLLBACK');throw error;}
    for(const r of oldRows){const now=db.prepare('SELECT deleted_at,data_directory FROM maps WHERE id=?').get(r.id);assert.equal(now.deleted_at,r.deleted_at);assert.equal(now.data_directory,r.data_directory);}
    db.close();result.formalDatabaseUnchanged=await fileHash(formal)===formalBefore;assert(result.formalDatabaseUnchanged);
    const events=(await readFile(trace,'utf8')).trim().split('\n').map(JSON.parse);const begin=events.findLast(e=>e.stage==='audit.action'&&e.sample===sample&&e.action==='launch'&&e.event==='begin').time;
    const rows=events.filter(e=>e.time>=begin&&e.event==='end'&&e.stage!=='audit.action');
    result.profile={spans:rows.length,largest:rows.filter(e=>e.elapsedMs!==undefined).sort((a,b)=>b.elapsedMs-a.elapsedMs).slice(0,12),workerReads:rows.filter(e=>e.stage==='worker.read_totals'),reportProofs:rows.filter(e=>e.stage==='worker.report_integrity')};
    const acceptedHash=supplemental?result.actions.find(a=>a.action==='source_gate.live')?.sha256:correctness?result.actions.find(a=>a.action==='cold.compare')?.sha256:expectedHash;
    result.profile.reportIntegrityCheck=acceptedHash?'CHECKED':'NOT_CHECKED_COMPARISON_FAILED';
    if(acceptedHash)assert(result.profile.reportProofs.every(e=>e.sha256===acceptedHash));
    const latest=await read();latest.performanceStage.selectionRecovery.restored=true;latest.performanceStage.samples.push(result);await save(latest);
  }
}
