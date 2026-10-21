import { readFile, writeFile, copyFile, unlink, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
const root = process.cwd();
const out = path.join(root,'docs/audits/project-maintenance-2026-10-11/package-ui');
const receipt = JSON.parse(await readFile(path.join(root,'docs/audits/project-maintenance-2026-10-11/package.json'),'utf8'));
const candidate = path.resolve(receipt.root);
assert(candidate.startsWith(path.join(root,'.packaging') + path.sep));
const main = path.join(candidate,'resources/app/dist/electron/main.js');
const original = await readFile(main);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const reference = path.join(path.dirname(main),'qa-original-main.js');
const isolatedAppData = path.join(path.dirname(candidate),'isolated-app-data');
await mkdir(isolatedAppData,{recursive:true}); await mkdir(out,{recursive:true});
await copyFile(main,reference);
// Test storage redirection only; original shipped entry executes unmodified.
const wrapper = `import {app} from 'electron';app.setPath('appData',${JSON.stringify(isolatedAppData)});await import('./qa-original-main.js');`;
await writeFile(main,wrapper);
await writeFile(path.join(out,'qa-storage-wrapper.txt'),wrapper);
const require = createRequire('C:/Users/wuhu~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/bundle.cjs');
const {_electron} = require('playwright');
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
const result={scope:'Actual local packaged executable, empty profile; only appData location redirected before the original entry; not release certification',screenshots:[],errors:[],originalMainSha256:sha(original),hardwareAccelerationDisabledByHarness:false};
let app;const started=Date.now();
try {
 app=await _electron.launch({executablePath:path.join(candidate,'绿色循环圈审查候选.exe'),args:[],cwd:candidate,env,timeout:60000});
 const page=await app.firstWindow();page.on('pageerror',e=>result.errors.push(e.message));page.setDefaultTimeout(20000);
 await page.waitForSelector('.archive-current-version');result.startupToHomeMs=Date.now()-started;
 result.paths=await app.evaluate(({app})=>({packaged:app.isPackaged,appData:app.getPath('appData'),userData:app.getPath('userData')}));
 assert(result.paths.packaged);assert(result.paths.userData.startsWith(isolatedAppData));
 assert.equal(await page.evaluate(()=>Object.hasOwn(window.desktopApi,'beastmasterSkillLock')),false);
 const summary=await page.evaluate(()=>window.desktopApi.dashboard.getSummary());assert.equal(summary.mapCount,0);result.emptyDatabaseSummary=summary;
 for(const route of ['home','maps','growth-towers','hero-towers','classified-towers','monsters','pets','comparison','import-export','backup','settings']){
  const begin=Date.now();await page.locator(`[data-route="${route}"]`).click();await page.waitForTimeout(250);
  const layout=await page.evaluate(()=>({pageOverflow:document.documentElement.scrollWidth>innerWidth+1,workspaceOverflow:[...document.querySelectorAll('.main-content')].some(e=>e.scrollWidth>e.clientWidth+1)}));
  await page.screenshot({path:path.join(out,`${route}-empty.png`)});result.screenshots.push({route,...layout,elapsedToCaptureMs:Date.now()-begin});assert(!layout.pageOverflow&&!layout.workspaceOverflow);
 }
 result.rawElectronMetrics=await app.evaluate(({app})=>app.getAppMetrics());
 assert.deepEqual(result.errors,[]);
}catch(error){result.errors.push(error.stack??String(error));process.exitCode=1;}
finally {
 await app?.close();await writeFile(main,original);await unlink(reference);
 result.originalMainRestored=sha(await readFile(main))===result.originalMainSha256;result.elapsedMs=Date.now()-started;
 await writeFile(path.join(out,'runtime.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));assert(result.originalMainRestored);
}
