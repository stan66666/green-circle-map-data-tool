import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const root = process.cwd();
const out = path.join(root, 'docs/audits/data-stage-2026-10-11/ui');
const runtime = path.join(os.tmpdir(), 'green-circle-data-stage-ui', String(Date.now()));
const source = path.join(root, 'app_data/database/green-circle.db');
const target = path.join(runtime, 'app_data/database/green-circle.db');
const hash = async p => createHash('sha256').update(await readFile(p)).digest('hex');
const result = { errors: [], screenshots: [], formalBefore: await hash(source), scope: 'Real public Electron and IPC against isolated parsed maps; no gameplay validation' };
await mkdir(path.dirname(target), { recursive: true }); await mkdir(out, { recursive: true });
const db = new DatabaseSync(source, { readOnly: true });
try { db.prepare('VACUUM INTO ?').run(target); } finally { db.close(); }
const copy = new DatabaseSync(target);
for (const prefix of ['prior-', 'latest-']) {
  const { maps } = JSON.parse(await readFile(path.join(root, `docs/audits/data-stage-2026-10-11/${prefix}isolated-parses.json`), 'utf8'));
  for (const m of maps) { assert.equal(m.exitCode, 0); copy.prepare('UPDATE maps SET data_directory = ? WHERE id = ?').run(m.target, m.mapId); }
}
copy.close();
const entry = path.join(runtime, 'entry.mjs');
await writeFile(entry, `import {app,BrowserWindow} from 'electron';import path from 'node:path';import {pathToFileURL} from 'node:url';
app.setPath('userData',path.join(process.cwd(),'session'));app.disableHardwareAcceleration();BrowserWindow.prototype.showInactive=function(){};
await import(pathToFileURL(path.join(process.env.GC_PROJECT_ROOT,'dist/electron/main.js')).href);`);
const require = createRequire('C:/Users/wuhu~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/bundle.cjs');
const { _electron } = require('playwright');
const env = { ...process.env, GC_PROJECT_ROOT: root }; delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app;
try {
  const electronDirectory = path.join(runtime, 'electron');
  await cp(path.join(root, 'node_modules/electron/dist'), electronDirectory, { recursive: true });
  assert.equal(await hash(path.join(electronDirectory, 'electron.exe')), await hash(path.join(root, 'node_modules/electron/dist/electron.exe')));
  app = await _electron.launch({ executablePath: path.join(electronDirectory, 'electron.exe'), args: [entry], cwd: runtime, env, timeout: 60000 });
  const page = await app.firstWindow(); page.setDefaultTimeout(30000); page.on('pageerror', e => result.errors.push(e.message));
  await page.waitForSelector('.archive-current-version');
  assert.equal(await page.evaluate(() => Object.hasOwn(window.desktopApi, 'beastmasterSkillLock')), false);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 960));
  await page.locator('[data-route="settings"]').click(); await page.locator('.theme-option-technology').click();
  for (const [route, name, expected] of [['hero-towers', '猛犸', ['150', '240']], ['growth-towers', '天神', ['÷ 50', '缓存']]]) {
    await page.locator(`[data-route="${route}"]`).click();
    await page.locator('select').first().selectOption('63daf711-7a7d-432e-8934-1bd22793c980');
    const nodes = page.locator('.technology-data-nodes'); await nodes.waitFor();
    await nodes.getByRole('button', { name: new RegExp(name) }).click();
    await page.locator('.technology-inline-profile .player-profile-body[aria-busy="false"]').waitFor();
    const sections = page.locator('.technology-inline-profile section[aria-label$="局部脚本计算"]');
    assert.equal(await sections.count(), 2);
    const text = await sections.allTextContents(); for (const value of expected) assert(text.join('\n').includes(value));
    assert(text.every(t => t.includes('完整上游状态和原生结算仍需核实')));
    for (let i = 0; i < 2; i++) {
      await sections.nth(i).scrollIntoViewIfNeeded();
      const name = `${route}-reviewed-${i + 1}.png`;
      await page.screenshot({ path: path.join(out, name) }); result.screenshots.push(name);
      assert(await sections.nth(i).isVisible());
    }
  }
  assert.deepEqual(result.errors, []);
} catch (error) { result.errors.push(error.stack ?? String(error)); process.exitCode = 1; }
finally {
  await app?.close(); result.formalAfter = await hash(source); assert.equal(result.formalAfter, result.formalBefore);
  await writeFile(path.join(out, 'runtime.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
}
