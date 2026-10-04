// Runs the shipped executable, real packaged main/preload/IPC, fresh user profile.
// The inspector isolates appData; the shipped main chooses its own user profile.
// Native picker cancellation is explicitly simulated after that IPC is exercised.
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchPackagedApp } from './packaged-app-driver.mjs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
const root = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3]);
await mkdir(out, { recursive: true });
const appData = path.join(out, `isolated-appdata-${Date.now()}`);
const profile = path.join(appData, 'green-circle-map-manager-user-v1');
const legacyFile = path.join(appData, '无聊的小工具/app_data/database/green-circle.db');
await mkdir(path.dirname(legacyFile), { recursive: true });
const legacy = new DatabaseSync(legacyFile);
legacy.exec("CREATE TABLE maps(id TEXT); INSERT INTO maps VALUES ('old-bundled-map')"); legacy.close();
const result = { packagedRoot: root, profile, checks: [], captures: [], errors: [], failedRequests: [], themes: ['minimal','technology','anime'] };
let app;
try {
  app = await launchPackagedApp(root, out, appData);
  const page = app.page;
  page.on('pageerror', e => result.errors.push(e.message));
  page.on('requestfailed', r => result.failedRequests.push({url:r.url(),error:r.failure()?.errorText}));
  page.on('console', m => { if(m.type()==='error') result.errors.push(m.text()); });
  page.setDefaultTimeout(15000);
  await page.waitForFunction(() => Boolean(window.desktopApi));
  await page.waitForSelector('[data-route="maps"]');
  result.runtime = await app.evaluate(({app}) => ({isPackaged:app.isPackaged, appPath:app.getAppPath(), resourcesPath:process.resourcesPath, userData:app.getPath('userData')}));
  assert(result.runtime.isPackaged && path.resolve(result.runtime.appPath) === path.join(root,'resources','app'));
  assert.equal(path.resolve(result.runtime.userData),profile);
  assert.equal((await page.evaluate(() => window.desktopApi.maps.list())).length,0);
  const oldDb = new DatabaseSync(legacyFile,{readOnly:true});
  assert.equal(oldDb.prepare('SELECT COUNT(*) AS n FROM maps').get().n,1); oldDb.close();
  result.checks.push('legacy profile retained and ignored; shipped main selected stable user profile; real IPC returned zero maps');
  const route = async id => { await page.locator(`[data-route="${id}"]`).click(); await page.waitForTimeout(250); };
  const capture = async name => {
    await page.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(()=>{}))));
    const state = await page.evaluate(() => ({ missingImages:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src), pageOverflow:document.documentElement.scrollWidth>innerWidth+1, body:document.body.innerText, width:innerWidth,height:innerHeight }));
    assert.equal(state.missingImages.length,0,name); assert(!state.pageOverflow,name);
    assert(state.body.trim().length>15 && !state.body.includes('程序启动失败'));
    const pixels = await page.screenshot({path:path.join(out,`${name}.png`)});
    result.captures.push({name,sha256:createHash('sha256').update(pixels).digest('hex'),...state});
  };
  for(const theme of result.themes) {
    await route('settings'); await page.locator(`.theme-option-${theme}`).click();
    await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);
    for(const id of ['home','maps','growth-towers','hero-towers','classified-towers','monsters','pets','comparison','import-export','backup','settings']) {
      await route(id); await capture(`${theme}-${id}`);
    }
    await route('maps'); const trigger=page.getByRole('button',{name:'一键添加地图',exact:true});
    await app.evaluate(({dialog}) => { globalThis.__originalPicker = dialog.showOpenDialog; globalThis.__pickerCalled = false; dialog.showOpenDialog = async (...args) => { globalThis.__pickerCalled = true; return { canceled:true,filePaths:[] }; }; });
    await trigger.click(); await page.waitForFunction(() => !document.querySelector('.add-map-button').disabled);
    assert(await app.evaluate(() => globalThis.__pickerCalled),'real IPC reached native picker');
    await app.evaluate(({dialog}) => { dialog.showOpenDialog = globalThis.__originalPicker; });
    assert.equal((await page.evaluate(() => window.desktopApi.maps.list())).length,0);
    await route('home'); const modalTrigger=page.locator('.archive-game-entry'); await modalTrigger.click();
    await page.locator('dialog[open]').waitFor(); await capture(`${theme}-modal`);
    await page.keyboard.press('Escape'); await page.locator('dialog[open]').waitFor({state:'detached'});
    assert(await modalTrigger.evaluate(e=>e===document.activeElement),'focus return');
    result.checks.push(`${theme}: 11 empty pages, real import IPC with explicitly simulated native-picker cancel; real game modal, Escape, focus return`);
    await route('growth-towers'); const select=page.locator('select').first();
    if(await select.count() && await select.isEnabled()) { await select.click(); await page.getByRole('listbox').waitFor(); await capture(`${theme}-dropdown`); await page.keyboard.press('Escape'); }
    else result.checks.push(`${theme}: map selector appropriately disabled/absent with no maps; dropdown covered by populated source smoke`);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(960,640));
    await route('home'); await capture(`${theme}-narrow`);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,960));
  }
  await route('settings'); await page.getByRole('button',{name:/减少动效|减弱动效/}).click();
  await page.emulateMedia({reducedMotion:'reduce'}); await capture('system-reduced-motion');
  result.checks.push('reduced motion; details unavailable on empty data and covered by source populated smoke');
  assert.equal(result.errors.length,0); assert.equal(result.failedRequests.length,0);
  result.status='PASS';
} catch(error) { result.errors.push(error.stack ?? String(error)); result.status='FAIL'; }
finally { if(app) await app.close().catch(()=>{}); }
const databasePath=path.join(profile,'app_data/database/green-circle.db');
try {
  const db=new DatabaseSync(databasePath,{readOnly:true});
  result.database={integrity:db.prepare('PRAGMA integrity_check').get().integrity_check, mapCount:db.prepare('SELECT COUNT(*) AS n FROM maps').get().n,migrations:db.prepare('SELECT MAX(version) AS n FROM schema_migrations').get().n}; db.close();
  assert.equal(result.database.integrity,'ok'); assert.equal(result.database.mapCount,0); assert.equal(result.database.migrations,8);
} catch(error) { result.status='FAIL'; result.errors.push(error.stack ?? String(error)); }
await writeFile(path.join(out,'empty-smoke.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({status:result.status,checks:result.checks,database:result.database,errors:result.errors}));
if(result.status!=='PASS') process.exitCode=1;
