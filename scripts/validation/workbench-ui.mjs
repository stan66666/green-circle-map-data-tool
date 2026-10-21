import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {sampleUiContrast} from './ui-contrast-sample.mjs';
import {formatGameDataText} from '../../src/shared/utils/game-data-text.ts';
import {launchPackagedApp} from './packaged-app-driver.mjs';
const audit=path.resolve('docs/audits/data-stage-2026-10-11'),receipt=path.join(audit,'reader-maintenance.json');
const d=JSON.parse(await readFile(receipt)),out=path.join(audit,'product-flow','workbench-'+Date.now());await mkdir(out,{recursive:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),formalBefore=hash(await readFile('app_data/database/green-circle.db'));
const result={status:'IN_PROGRESS',out,cases:[],errors:[],runtime:null};let app;
try{
 app=await launchPackagedApp(d.candidateUpdate.root,out,path.join(audit,'product-flow/empty-appdata'),{executableName:'绿色循环圈审查候选.exe',disableHardwareAcceleration:false,mainInspector:true});
 await app.page.waitForFunction(()=>Boolean(window.desktopApi));await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setSize(1280,820);w.show();w.focus();});
 result.runtime=await app.evaluate(({app})=>({hardwareAcceleration:app.isHardwareAccelerationEnabled(),gpu:app.getGPUFeatureStatus()}));
 result.navigationSamples=[];
 const nav=async label=>{const started=Date.now();await app.page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:label,exact:true}).click();await app.page.locator('.workbench-content>.page').waitFor();result.navigationSamples.push({label,inputToPageMs:Date.now()-started});};
 const shot=async name=>{await app.page.mouse.move(850,30);await app.page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await new Promise(r=>setTimeout(r,220));const capture=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'));await writeFile(path.join(out,name+'.png'),Buffer.from(capture,'base64'));const layout=await app.page.evaluate(()=>{const box=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scrollLeft:e.scrollLeft,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight};};return {viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},shell:box('.workbench'),bar:box('.workbench-topbar'),sidebar:box('.workbench-sidebar'),content:box('.workbench-content'),workspace:box('.workbench-workspace'),body:{scrollHeight:document.body.scrollHeight,clientHeight:document.documentElement.clientHeight},navCount:document.querySelectorAll('.workbench-nav-link').length,theme:document.documentElement.dataset.theme};});assert.equal(layout.navCount,11);assert(layout.content.x>=layout.sidebar.width-1,'Workspace shifted behind the sidebar');assert(layout.body.scrollHeight<=layout.viewport.height+1,'Unexpected outer page scroll');assert(layout.content.scrollWidth<=layout.content.clientWidth+1,'Unexpected whole-content horizontal scroll');result.cases.push({name,layout,screenshot:path.join(out,name+'.png')});console.log(JSON.stringify({name,layout}));};
 await nav('首页');await app.page.getByRole('table',{name:'最近地图版本'}).waitFor();await shot('technology-home-1280');
 await nav('宠物数据');await app.page.locator('.pet-candy-rules').waitFor();await shot('technology-pets-1280');
 await nav('成长塔管理');await app.page.locator('.tower-model-card').first().waitFor();await shot('technology-growth-1280');await app.page.locator('.tower-model-card').first().click();await app.page.locator('.player-profile-body[aria-busy="false"]').waitFor({timeout:120000});await shot('technology-growth-detail-1280');await app.page.getByRole('button',{name:'关闭详情',exact:true}).click();
 if(process.argv.includes('--complete')){
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1440,960));
  for(const label of ['地图管理','英雄塔管理','分类塔数据','怪物数据','数据对比','解析检查','备份恢复','界面设置']){await nav(label);if(label==='解析检查')await app.page.locator('.inspection-table tbody tr').first().waitFor({timeout:120000});else if(label==='数据对比')await app.page.locator('.comparison-controls[aria-busy="false"]').waitFor({timeout:120000});else await new Promise(r=>setTimeout(r,700));await shot('technology-'+label+'-1440');if(label==='英雄塔管理'){await app.page.locator('.tower-model-card').first().click();await app.page.locator('.player-profile-body[aria-busy="false"]').waitFor({timeout:120000});await shot('technology-hero-detail-1440');await app.page.getByRole('button',{name:'关闭详情',exact:true}).click();}}
  await nav('宠物数据');await app.page.locator('.pet-profile-heading').waitFor();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1920,1080));await shot('technology-pets-1920');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1280,820));
  for(const factor of [1.25,1.5]){await app.evaluate(({BrowserWindow},factor)=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(factor),factor);await shot('technology-pets-zoom-'+factor);}
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
  await nav('界面设置');result.settingsChoices=await app.page.locator('main button').allTextContents();
 }
 if(process.argv.includes('--spectrum')){
  // Exact persisted production report, replayed only at the QA IPC transport.
  // This checks presentation, not a fresh comparison or cache validity.
  const source=path.resolve('app_data/cache/comparisons/f27c9eb21b6de6b8097e7e88080f648c8311a8a3bdc6253bc47717892325d592.json.gz');
  const bytes=await readFile(source),saved=JSON.parse(gunzipSync(bytes)),report=JSON.parse(saved.reportJson);
  assert.equal(hash(saved.reportJson),saved.reportSha256);
  const formal=new DatabaseSync(path.resolve('app_data/database/green-circle.db'),{readOnly:true});
  let rows;try{rows=formal.prepare('SELECT * FROM maps').all().filter(r=>['V9.0.1','V9.0.9'].includes(r.version));}finally{formal.close();}
  assert.equal(rows.length,2);rows.sort((a,b)=>a.version.localeCompare(b.version));
  const options=[];for(const r of rows){const manifest=JSON.parse(await readFile(path.join(r.data_directory,'artifacts/manifest.json')).catch(()=>readFile(path.join(r.data_directory,'manifest.json'))));options.push({mapId:r.id,mapName:r.name,version:r.version,fileModifiedAt:r.file_modified_at,isLatest:r.version==='V9.0.9',status:manifest.status,parsedAt:manifest.parsedAt,isArchived:r.deleted_at!==null,isInternalBaseline:false});}
  result.savedReportReplay={scope:'Exact saved V9.0.1 → V9.0.9 report through QA-only IPC transport. No new comparison, no QA/formal map or cache copying.',source,compressedSha256:hash(bytes),reportSha256:saved.reportSha256,summary:report.summary,sourceValidation:report.sourceValidation&&{confirmed:report.sourceValidation.confirmed,pending:report.sourceValidation.pending},options};
  await app.evaluate(({ipcMain},{options,report})=>{ipcMain.removeHandler('comparison:list-maps');ipcMain.handle('comparison:list-maps',()=>({ok:true,data:options}));ipcMain.removeHandler('comparison:cached');ipcMain.handle('comparison:cached',(_e,input)=>({ok:true,data:input.baselineMapId===options[0].mapId&&input.currentMapId===options[1].mapId?report:null}));ipcMain.removeHandler('comparison:compare');ipcMain.handle('comparison:compare',()=>{throw new Error('Fresh comparison forbidden during presentation replay');});},{options,report});
  const giant=report.towers.find(t=>t.towerName==='巨人');assert(giant);
   const recordFor=async(field,skill)=>{const group=app.page.locator('.tower-comparison-module').filter({has:app.page.getByRole('heading',{name:'巨人',exact:true})});return group.locator('.tech-review-stream>article, .fantasy-revision-leaves>article, tbody tr').filter({hasText:skill}).filter({hasText:field}).first();};
  result.comparisonText=[];
  for(const theme of [{id:'technology',name:'科技风'},{id:'minimal',name:'简约'},{id:'anime',name:'二次元'}]){
   await nav('界面设置');await app.page.getByRole('button',{name:new RegExp('^'+theme.name)}).click();await app.page.waitForFunction(id=>document.documentElement.dataset.theme===id,theme.id);await nav('数据对比');await app.page.locator('.comparison-controls[aria-busy="false"]').waitFor({timeout:120000});await app.page.locator('#current-map').selectOption(options[1].mapId);await app.page.locator('#baseline-map').selectOption(options[0].mapId);await app.page.locator('.comparison-overview').first().waitFor({timeout:120000});
   for(const width of theme.id==='technology'?[1280,1440]:[1440]){
    await app.evaluate(({BrowserWindow},width)=>BrowserWindow.getAllWindows()[0].setSize(width,width===1280?820:960),width);
    const formula=await recordFor('伤害计算式','链接巨人');await formula.scrollIntoViewIfNeeded();await shot(theme.id+'-formula-'+width);
    const cooldown=await recordFor('冷却','腐蚀之雨');await cooldown.scrollIntoViewIfNeeded();const text=await cooldown.innerText();assert(text.includes('12秒')&&text.includes('14秒'));await shot(theme.id+'-cooldown-'+width);
    const contrast=await app.page.evaluate(sampleUiContrast);const affected=contrast.samples.filter(s=>/comparison-(old|new|magnitude|readable)|comparison-change/.test(s.class)||['12秒','14秒'].includes(s.text));assert(affected.length>0);assert(affected.every(s=>s.ratio>=4.5),JSON.stringify(affected.filter(s=>s.ratio<4.5)));
    result.comparisonText.push({theme:theme.id,width,text,contrast:affected,allVisibleFailures:contrast.failures});assert.equal(contrast.failures.length,0,JSON.stringify(contrast.failures));
   }
   const explanation=await recordFor('游戏内中文说明','链接巨人');const expands=explanation.getByText('展开完整说明',{exact:true});assert.equal(await expands.count(),2);for(const summary of await expands.all())await summary.click();
   const complete=await explanation.locator('.comparison-complete-value').allTextContents();const expected=giant.changes.find(c=>c.skillName==='链接巨人'&&c.field.startsWith('游戏内中文说明'));assert.deepEqual(complete,[expected.oldValue,expected.newValue].map(formatGameDataText));assert(await explanation.locator('.comparison-new-fragment').count()>0);await explanation.scrollIntoViewIfNeeded();await shot(theme.id+'-expanded-description');
   const sourceRecord=await recordFor('冷却','腐蚀之雨');await sourceRecord.getByText('原始属性变化已确认 · 查看来源',{exact:true}).click();assert((await sourceRecord.innerText()).includes('地图 SHA-256'));await sourceRecord.scrollIntoViewIfNeeded();await shot(theme.id+'-source-evidence');
   const pending=app.page.locator('.comparison-pending-results');await pending.locator(':scope>summary').click();assert((await pending.innerText()).includes('不计为已确认'));assert(await pending.getByText('查看候选值',{exact:true}).count()>0);await pending.locator(':scope>summary').click();
   assert.equal(await app.page.getByText('不同来源配置对象 · 请展开来源区分',{exact:true}).count(),2);
  }
  await nav('界面设置');await app.page.getByRole('button',{name:/^科技风/}).click();await shot('technology-settings-spectrum');
  assert.equal(hash(await readFile(source)),result.savedReportReplay.compressedSha256);result.savedReportReplay.unchanged=true;
 }
 if(process.argv.includes('--themes')){
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1440,960));
  for(const theme of [{id:'minimal',name:'简约'},{id:'anime',name:'二次元'}]){
   await nav('界面设置');await app.page.getByRole('button',{name:new RegExp('^'+theme.name)}).click();await app.page.waitForFunction(id=>document.documentElement.dataset.theme===id,theme.id);
   await nav('首页');await app.page.getByRole('table',{name:'最近地图版本'}).waitFor();await shot(theme.id+'-home-1440');
   await nav('成长塔管理');await app.page.locator('.tower-catalog-section[aria-busy="false"]').waitFor();await app.page.locator('.tower-model-card').first().click();await app.page.locator('.player-profile-body[aria-busy="false"]').waitFor({timeout:120000});await shot(theme.id+'-detail-1440');await app.page.getByRole('button',{name:'关闭详情',exact:true}).click();
   await app.page.locator('.tower-toolbar input').fill('不存在的目录QA');await app.page.locator('.tower-catalog-section .empty-state').waitFor();await shot(theme.id+'-empty-1440');await app.page.locator('.tower-toolbar input').fill('');
   await nav('宠物数据');await app.page.locator('.pet-profile-heading').waitFor();await shot(theme.id+'-pets-1440');await nav('备份恢复');await shot(theme.id+'-backup-1440');
  }
  await nav('界面设置');await app.page.getByRole('button',{name:/^科技风/}).click();await app.page.waitForFunction(()=>document.documentElement.dataset.theme==='technology');
  result.motion=[];
  for(const motion of [{id:'standard',name:'标准动效'},{id:'reduced',name:'减弱动效'},{id:'off',name:'关闭动效'}]){
   await nav('界面设置');await app.page.getByRole('button',{name:new RegExp('^'+motion.name)}).click();await nav('宠物数据');await app.page.locator('.pet-profile-heading').waitFor();await new Promise(r=>setTimeout(r,300));const observation=await app.page.evaluate(()=>({preference:document.documentElement.dataset.motion,loops:document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getTiming().iterations===Infinity).length,systemReduced:matchMedia('(prefers-reduced-motion: reduce)').matches}));assert.equal(observation.preference,motion.id);assert(motion.id==='standard'?observation.loops>0:observation.loops===0);result.motion.push(observation);
  }
  await nav('界面设置');await app.page.getByRole('button',{name:/^标准动效/}).click();await nav('宠物数据');await app.page.emulateMedia({reducedMotion:'reduce'});await new Promise(r=>setTimeout(r,300));const system=await app.page.evaluate(()=>({systemReduced:matchMedia('(prefers-reduced-motion: reduce)').matches,loops:document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getTiming().iterations===Infinity).length}));assert(system.systemReduced&&system.loops===0);result.systemMotion=system;await app.page.emulateMedia({reducedMotion:'no-preference'});await shot('technology-pets-final-1440');
  await app.page.getByRole('button',{name:'最大化或还原窗口',exact:true}).click();assert(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMaximized()));await app.page.getByRole('button',{name:'最大化或还原窗口',exact:true}).click();await app.page.getByRole('button',{name:'最小化窗口',exact:true}).click();assert(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMinimized()));await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.restore();w.show();});result.windowControls={maximizeRestore:true,minimizeRestore:true};
 }
 if(process.argv.includes('--geometry')){
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1440,960));await nav('界面设置');await app.page.getByRole('button',{name:/^二次元/}).click();await app.page.getByRole('button',{name:/^科技风/}).click();await app.page.getByRole('button',{name:/^关闭动效/}).click();await app.page.getByRole('button',{name:/^标准动效/}).click();await nav('宠物数据');await app.page.emulateMedia({reducedMotion:'reduce'});await app.page.emulateMedia({reducedMotion:'no-preference'});await shot('geometry-after-theme-and-motion');
  result.geometry=await app.page.evaluate(()=>{const e=document.querySelector('.workbench-content');return {parents:[e,e.parentElement,e.parentElement.parentElement].map(x=>({className:x.className,scrollLeft:x.scrollLeft,overflow:getComputedStyle(x).overflow,transform:getComputedStyle(x).transform,marginLeft:getComputedStyle(x).marginLeft})),matches:[...document.styleSheets].flatMap(sheet=>{try{return [...sheet.cssRules]}catch{return []}}).filter(rule=>rule.selectorText&&e.matches(rule.selectorText)&&/transform|translate|margin-left/.test(rule.style?.cssText??'')).map(rule=>({selector:rule.selectorText,css:rule.style.cssText}))};});
 }
 result.status='SMOKE_RECORDED_REQUIRES_VISUAL_REVIEW';
 if(process.argv.includes('--hold'))await new Promise(r=>setTimeout(r,35000));
}catch(error){result.status='FAIL';result.errors.push(error.stack??String(error));if(app){result.body=(await app.page.locator('body').innerText()).slice(0,2500);await app.page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});}process.exitCode=1;}
finally{if(app)await app.close();result.formalUnchanged=formalBefore===hash(await readFile('app_data/database/green-circle.db'));assert(result.formalUnchanged);const latest=JSON.parse(await readFile(receipt));(latest.productFlow.redesign.uiAttempts??=[]).push(result);await writeFile(receipt,JSON.stringify(latest,null,2)+'\n');console.log(JSON.stringify({status:result.status,out,errors:result.errors}));}
