// Real Electron renderer and IPC against an isolated database. No map parser runs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import assert from 'node:assert/strict';
import { sampleUiContrast } from './ui-contrast-sample.mjs';
const root = process.cwd();
const require = createRequire(path.join(process.env.GC_AUTOMATION_MODULES ?? 'C:/Users/wuhu~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules','bundle.cjs'));
const { _electron } = require('playwright');
const out = path.join(root,process.env.GC_UI_AUDIT_OUTPUT ?? 'docs/screenshots/technology-neural-workspace');
const runtime = path.join(root,process.env.GC_UI_AUDIT_RUNTIME ?? 'tmp/technology-neural-workspace',`runtime-${Date.now()}`);
const source = path.join(root,'app_data/database/green-circle.db');
const target = path.join(runtime,'app_data/database/green-circle.db');
await mkdir(path.dirname(target),{recursive:true}); await mkdir(out,{recursive:true});
const hash = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const result = { screenshots:[], checks:[], errors:[], formalDatabaseBefore:await hash(source), scope:'Real IPC and existing data, isolated DB; UI verification, not map certification' };
const db = new DatabaseSync(source,{readOnly:true});
try {db.exec(`VACUUM INTO '${target.replaceAll("'","''")}'`);} finally {db.close();}
const entry = path.join(runtime,'entry.mjs');
await writeFile(entry,`import {app,BrowserWindow,dialog,ipcMain} from 'electron';
import path from 'node:path'; import {pathToFileURL} from 'node:url';
app.setPath('userData',path.join(process.cwd(),'session'));app.disableHardwareAcceleration();
BrowserWindow.prototype.showInactive=function(){};
globalThis.__uiHandlers=new Map();const register=ipcMain.handle.bind(ipcMain);ipcMain.handle=(c,h)=>{if(!globalThis.__uiHandlers.has(c))globalThis.__uiHandlers.set(c,h);register(c,h);};
app.on('browser-window-created',(_e,w)=>w.webContents.setBackgroundThrottling(false));
dialog.showErrorBox=(t,m)=>console.error(t,m);
await import(pathToFileURL(path.join(process.env.GC_PROJECT_ROOT,'dist/electron/main.js')).href);`);
const env={...process.env,GC_PROJECT_ROOT:root};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
let app;
try {
 app=await _electron.launch({executablePath:path.join(root,'node_modules/electron/dist/electron.exe'),args:[entry],cwd:runtime,env,timeout:60000});
 const page=await app.firstWindow(); page.on('pageerror',e=>result.errors.push(e.message));page.setDefaultTimeout(15000);
 await page.waitForSelector('.archive-current-version');
 if (process.env.GC_UI_REQUIRE_PUBLIC === '1') {
  assert.equal(await page.evaluate(()=>Object.hasOwn(window.desktopApi,'beastmasterSkillLock')),false,'public IPC excludes private feature');
  await page.locator('[data-route="settings"]').click();
  assert.equal(await page.locator('.hidden-feature-invitation').count(),0,'public settings exclude private entry');
  await page.locator('[data-route="home"]').click();
 }

 const size=async(w,h)=>app.evaluate(({BrowserWindow},{w,h})=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),{w,h});
 const route=async id=>{await page.locator(`[data-route="${id}"]`).click();await page.waitForTimeout(450);};
 const capture=async name=>{
  await page.mouse.move(10,10);await page.waitForTimeout(200);
  await page.evaluate(()=>Promise.race([Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,2000))]));
  const layout=await page.evaluate(()=>({width:innerWidth,height:innerHeight,pageOverflow:document.documentElement.scrollWidth>innerWidth+1,workspaceOverflow:[...document.querySelectorAll('.main-content')].some(i=>i.scrollWidth>i.clientWidth+1),dialogOverflow:[...document.querySelectorAll('.dialog-panel')].some(i=>i.scrollWidth>i.clientWidth+1),missingImages:[...document.images].filter(i=>i.getClientRects().length&&i.complete&&!i.naturalWidth).map(i=>i.src)}));
  const contrast=await page.evaluate(sampleUiContrast);
  await page.screenshot({path:path.join(out,`${name}.png`)});
  result.screenshots.push({name,...layout,contrast:{checked:contrast.checked,failures:contrast.failures,imageBackgrounds:contrast.imageBackgrounds.length}});
  console.log(`CAPTURE ${name} contrastFailures=${contrast.failures.length}`); assert.equal(contrast.failures.length,0,`${name}: sampled text contrast`);
  assert(!layout.pageOverflow&&!layout.workspaceOverflow&&!layout.dialogOverflow,`${name}: overflow`);assert.equal(layout.missingImages.length,0,`${name}: missing image`);
 };
 await size(1440,960);
 const motionSample=()=>page.evaluate(()=>{
  const orb=document.querySelector('.neural-orb');
  const flow=document.querySelector('.neural-signal-flow');
  return {rotation:orb?.getAttribute('data-rotation'),edge:orb?.querySelector('[data-edge]')?.getAttribute('d'),flow:flow?.getAttribute('d'),offset:flow?getComputedStyle(flow).strokeDashoffset:null,animations:document.body.getAnimations({subtree:true}).map(a=>({name:a.animationName,time:a.currentTime,state:a.playState})),signalVisible:flow?getComputedStyle(flow).display!=='none':false};
 });
 const assertMoving=async(label)=>{
  const before=await motionSample();await page.waitForTimeout(350);const after=await motionSample();
  assert.notEqual(before.rotation,after.rotation,`${label}: sphere rotation advances`);
  assert.notEqual(before.edge,after.edge,`${label}: projected mesh moves`);
  if (before.flow) assert.notEqual(before.offset,after.offset,`${label}: signal travels`);
  for(const name of ['neural-core-breathe','neural-aura-breathe','neural-dust-orbit',...(before.flow ? ['neural-node-breathe'] : [])]){
   const a=before.animations.find(a=>a.name===name),b=after.animations.find(a=>a.name===name);
   assert(a&&b&&b.time>a.time,`${label}: ${name} advances`);
  }
  result.checks.push(`${label}: live sphere geometry, flowing signal, breathing core/aura/nodes and orbiting dust`);
 };
 await page.emulateMedia({reducedMotion:'no-preference'});
 await route('home');await assertMoving('home');await capture('technology-motion-home');
 const oldPath=(await motionSample()).flow;await page.getByRole('button',{name:'查看宠物',exact:true}).click();
 assert.notEqual((await motionSample()).flow,oldPath,'selected home signal follows new node');
 await route('growth-towers');await page.locator('.technology-data-nodes > button, .neural-catalog-nodes > button').first().waitFor();await assertMoving('growth catalog');
 const catalogPath=(await motionSample()).flow;await page.locator('.technology-data-nodes > button, .neural-catalog-nodes > button').nth(2).click();
 if(catalogPath) assert.notEqual((await motionSample()).flow,catalogPath,'catalog signal follows new node');await capture('technology-motion-catalog');
 const assertStill=async(label)=>{
  const before=await motionSample();await page.waitForTimeout(350);const after=await motionSample();
  assert.equal(after.rotation,before.rotation,`${label}: rotation stops`);
  assert.equal(after.edge,before.edge,`${label}: mesh stays still`);
  assert.equal(after.signalVisible,false,`${label}: signal hidden`);
  assert.equal(after.animations.filter(a=>a.name?.startsWith('neural-')).length,0,`${label}: persistent animations stop`);
  result.checks.push(`${label}: sphere and persistent effects stop`);
 };
 for(const label of ['减弱动效','关闭动效']){await route('settings');await page.getByRole('button',{name:new RegExp(label)}).click();await route('home');await assertStill(label);}
 await route('settings');await page.getByRole('button',{name:/标准动效/}).click();await route('home');await assertMoving('standard restored');
 await page.emulateMedia({reducedMotion:'reduce'});await assertStill('system reduced motion live');
 await page.emulateMedia({reducedMotion:'no-preference'});await assertMoving('system motion restored');
 for (const [w,h] of [[1440,960],[1280,820]]) {
  await size(w,h);
  for(const id of ['home','maps','growth-towers','hero-towers','classified-towers','monsters','pets','comparison','import-export','backup','settings']) {
   await route(id);
   if(['growth-towers','hero-towers'].includes(id))await page.locator('.tower-catalog-section[aria-busy="false"]').waitFor();
   if(id==='pets')await page.locator('.pet-profile').waitFor();
   if(id==='classified-towers')await page.locator('.classified-tower-card').first().waitFor();
   if(id==='monsters')await page.locator('.wave-monster-card').first().waitFor();
   await capture(`technology-${w}-${id}`);
   const accent=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--tech-route-color').trim());
   result.checks.push(`page accent ${w} ${id}: ${accent}`);
   if(id==='home')assert.equal(await page.locator('.neural-module-node > svg.lucide-arrow-right').count(),0,'home node arrows removed');
   if(['growth-towers','hero-towers'].includes(id))assert.equal(await page.locator('.neural-catalog-nodes > button > svg').count(),0,'catalog node arrows removed');
   if(id==='monsters'){
    for(const tab of ['兽王宝宝','伏魔宝宝']){
     await page.getByRole('tab',{name:tab,exact:true}).click();await page.locator('.monster-rule-band').waitFor();
     await page.locator('.monster-rule-band').scrollIntoViewIfNeeded();
     await capture(`technology-${w}-${tab==='伏魔宝宝'?'fumo':'beastmaster'}-rules`);
    }
    await page.getByRole('tab',{name:'波次怪物',exact:true}).click();
   }
   if(w===1440&&['growth-towers','hero-towers'].includes(id)){
    const nodes=page.locator('.technology-data-nodes > button, .neural-catalog-nodes > button');const n=await nodes.count();assert(n>1);
    const last=nodes.last();const name=(await last.locator('span').innerText()).trim();await last.click();
    if(await page.locator('.technology-data-reading').count()){await page.locator('.technology-inline-profile .player-profile-body[aria-busy="false"]').waitFor();assert((await page.locator('.technology-data-reading').innerText()).includes(name),'last object profile selection retained');}else assert((await page.locator('.neural-preview-slot:not([hidden])').innerText()).includes(name),'last object selection retained');
    await capture(`technology-${w}-${id}-last-node`);
    await nodes.first().click();if(await page.locator('.technology-data-reading').count())await page.getByRole('button',{name:'展开档案',exact:true}).click();else await page.locator('.neural-preview-slot:not([hidden]) .tower-model-card').click();
    await page.locator('.player-profile-body[aria-busy="false"]').waitFor();await capture(`technology-${w}-${id}-detail`);
    await page.getByRole('button',{name:'关闭详情'}).click();assert(await page.locator('.tower-model-card:focus, .technology-data-reading > header button:focus').count(),'close restores opener focus');
    result.checks.push(`${id}: all ${n} nodes accessible, last selection, original detail, close focus`);
   }
   if(w===1440&&id==='maps'){
    await page.locator('.map-archive-button').first().click();await capture('technology-archive-confirmation');await page.getByRole('button',{name:'取消',exact:true}).click();
   }
  }
 }
 await size(1440,960);await route('home');await page.getByRole('button',{name:'查看怪物',exact:true}).click();assert.equal(await page.locator('.neural-selected-module h2').innerText(),'怪物');await page.getByRole('button',{name:'打开怪物',exact:true}).click();await page.getByRole('heading',{name:'怪物数据',exact:true}).waitFor();result.checks.push('home selected module navigates to matching route');
 await route('growth-towers');await page.locator('select').first().click();await capture('technology-select');await page.keyboard.press('Escape');
 await route('settings');await page.getByRole('button',{name:/关闭动效/}).click();await route('home');assert.equal(await page.evaluate(()=>document.body.getAnimations({subtree:true}).length),0,'off motion');
 await page.reload();await page.waitForSelector('.archive-current-version');
 if (process.env.GC_UI_REQUIRE_PUBLIC === '1') {
  assert.equal(await page.evaluate(()=>Object.hasOwn(window.desktopApi,'beastmasterSkillLock')),false,'public IPC excludes private feature');
  await page.locator('[data-route="settings"]').click();
  assert.equal(await page.locator('.hidden-feature-invitation').count(),0,'public settings exclude private entry');
  await page.locator('[data-route="home"]').click();
 }
assert.equal(await page.evaluate(()=>document.documentElement.dataset.motion),'off');result.checks.push('off motion and reload persistence');
 await route('settings');await page.getByRole('button',{name:/标准动效/}).click();
 await page.emulateMedia({reducedMotion:'reduce'});await route('home');assert.equal(await page.evaluate(()=>document.body.getAnimations({subtree:true}).length),0,'reduced motion');await page.emulateMedia({reducedMotion:'no-preference'});result.checks.push('system reduced motion');
 for(const theme of ['minimal','anime']){await route('settings');await page.locator(`.theme-option-${theme}`).click();await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);await route('home');await capture(`${theme}-unchanged-home`);await route('growth-towers');await capture(`${theme}-unchanged-growth`);}
 await route('settings');await page.locator('.theme-option-technology').click();await route('home');
 assert.deepEqual(result.errors,[]);
} catch(e){result.errors.push(e.stack??String(e));process.exitCode=1;}
finally {await app?.close();result.formalDatabaseAfter=await hash(source);result.databaseUnchanged=result.formalDatabaseAfter===result.formalDatabaseBefore;result.completedAt=new Date().toISOString();await writeFile(path.join(out,'runtime-checks.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({screenshots:result.screenshots.length,checks:result.checks,errors:result.errors,databaseUnchanged:result.databaseUnchanged}));assert(result.databaseUnchanged);}
