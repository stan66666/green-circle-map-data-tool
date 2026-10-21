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
const out = path.join(root,'docs/screenshots/technology-real-comparison');
const runtime = path.join(root,'tmp/technology-real-comparison',`runtime-${Date.now()}`);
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

 await route('comparison');
 await capture('comparison-before');
 await page.getByRole('button',{name:'开始对比',exact:true}).click();
 await page.waitForFunction(()=>!document.body.innerText.includes('正在对比'),{},{timeout:120000}); await page.waitForTimeout(500);
 console.log('PAGE_ERRORS',JSON.stringify(result.errors));
 assert(await page.getByRole('region',{name:'总对比结果'}).count(),'real comparison result is present');
 const descriptions=page.getByText('查看游戏内说明文字的变化（与实际效果分开记录）');
 if(await descriptions.count()){await descriptions.click();await descriptions.scrollIntoViewIfNeeded();await capture('real-description-changes');}
 result.checks.push('real default map pair completes and displays result and description changes');
 await capture('comparison-after');
 assert.deepEqual(result.errors,[]);
} catch(e){result.errors.push(e.stack??String(e));process.exitCode=1;}
finally {await app?.close();result.formalDatabaseAfter=await hash(source);result.databaseUnchanged=result.formalDatabaseAfter===result.formalDatabaseBefore;result.completedAt=new Date().toISOString();await writeFile(path.join(out,'runtime-checks.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({screenshots:result.screenshots.length,checks:result.checks,errors:result.errors,databaseUnchanged:result.databaseUnchanged}));assert(result.databaseUnchanged);}
