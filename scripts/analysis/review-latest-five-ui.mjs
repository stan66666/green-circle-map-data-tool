// Exercise real Electron IPC against a copied DB; formal DB remains read-only.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root = process.cwd();
const { _electron, chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const mapRoot = path.resolve(process.argv[2] ?? 'app_data/maps');
const lifecycleCli = path.join(root, 'tools/storage_lifecycle.py');
const invokeLifecycle = (args) => {
  const result = spawnSync('python', [lifecycleCli, '--project-root', root, ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || `storage lifecycle exited ${result.status}`);
  return result.stdout ? JSON.parse(result.stdout) : null;
};
const workspace = invokeLifecycle(['begin', '--purpose', 'latest-five UI validation runtime and screenshot capture']);
const workspacePath = path.join(root, '.packaging', 'work', 'managed', workspace.workspaceId, 'data');
const output = path.join(workspacePath, 'review-output');
let lifecycleFinished = false;
process.on('exit', () => {
  if (lifecycleFinished) return;
  const result = spawnSync('python', [lifecycleCli, '--project-root', root, 'finish',
    '--id', workspace.workspaceId, '--state', 'failure'], { encoding: 'utf8' });
  if (result.status !== 0) process.stderr.write(result.stderr || 'Failed to retain temporary UI review workspace.\n');
});
const runtime = path.join(output, 'runtime');
const source = path.join(root, 'app_data/database/green-circle.db');
const target = path.join(runtime, 'app_data/database/green-circle.db');
await mkdir(path.dirname(target), { recursive: true });
const hash = async () => createHash('sha256').update(await readFile(source)).digest('hex');
const before = await hash();
const db = new DatabaseSync(source, { readOnly: true });
const maps = db.prepare("SELECT * FROM maps WHERE COALESCE(data_role,'user') != 'bundled_history' ORDER BY COALESCE(file_modified_at,created_at) DESC, id DESC LIMIT 5").all();
try { db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`); } finally { db.close(); }
const copy = new DatabaseSync(target);
for (const map of maps) copy.prepare('UPDATE maps SET data_directory=?,deleted_at=NULL WHERE id=?').run(path.join(mapRoot, map.id), map.id);
copy.close();
const env = { ...process.env, GC_PROJECT_ROOT: root }; delete env.ELECTRON_RUN_AS_NODE;
const report = { errors: [], pets: [], classified: [], hero: [], views: [] };
let app, browser;
try {
  app = await _electron.launch({ executablePath: path.join(root, 'node_modules/electron/dist/electron.exe'), args: [path.join(root, '.packaging/comparison-selection-check/entry.mjs')], cwd: runtime, env, timeout: 45000 });
  const native = await app.firstWindow();
  await native.waitForFunction(() => Boolean(window.desktopApi));
  const shape = await native.evaluate(() => Object.fromEntries(Object.entries(window.desktopApi).map(([name, api]) => [name, Object.keys(api)])));
  browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const allowed = new Set(['dashboard.getSummary', 'maps.list', 'maps.listData', 'maps.listArchived', 'growthTowers.list', 'heroTowers.list', 'towerPlayerProfiles.get', 'mapArtifacts.listStatuses', 'pets.listMaps', 'pets.getMapData', 'classifiedTowers.listMaps', 'classifiedTowers.getMapData']);
  await page.exposeFunction('readDesktopApi', (namespace, method, args) => {
    assert(allowed.has(`${namespace}.${method}`));
    return native.evaluate(({ namespace, method, args }) => window.desktopApi[namespace][method](...args), { namespace, method, args });
  });
  await page.addInitScript(shape => { window.desktopApi = Object.fromEntries(Object.entries(shape).map(([n, methods]) => [n, Object.fromEntries(methods.map(m => [m, (...args) => window.readDesktopApi(n, m, args)]))])); }, shape);
  page.on('pageerror', error => report.errors.push(error.message));
  await page.goto(pathToFileURL(path.join(root, 'dist/renderer/index.html')).href);
  const route = async name => {
    if (await page.locator(`[data-route="${name}"]`).count()) await page.locator(`[data-route="${name}"]`).click({ force: true });
    else { await page.locator('[data-route="home"]').click({ force: true }); await page.locator(`[data-module="${name}"]`).click({ force: true }); }
  };
  await route('pets');
  await page.locator('.pet-profile').waitFor();
  for (const map of maps) {
    await page.getByLabel('地图版本', { exact: true }).selectOption(map.id);
    await page.waitForFunction(() => document.querySelector('.pet-map-controls')?.getAttribute('aria-busy') === 'false');
    assert.equal(await page.locator('.pet-roster button').count(), 14);
    for (const name of ['青蛙', '飞翔的绵羊', '小火箭']) {
      await page.locator('.pet-roster button').filter({ has: page.getByText(name, { exact: true }) }).click();
      const selector = page.getByLabel('随机技能分支', { exact: true });
      const options = await selector.locator('option').evaluateAll(items => items.map(item => ({ value: item.value, name: item.textContent })));
      assert.equal(options.length, 2);
      for (const option of options) {
        await selector.selectOption(option.value);
        assert.equal(await page.locator('.pet-upgrade-effects article').count(), 4);
        assert(!(await page.locator('.pet-upgrade-effects').innerText()).includes('未找到'));
        report.pets.push({ version: map.version, pet: name, skill: option.name });
      }
    }
  }
  for (const width of [1200, 1440, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    const checks = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 1, imagesLoaded: [...document.querySelectorAll('.pet-roster img')].every(image => image.complete && image.naturalWidth > 0) }));
    assert(!checks.overflow && checks.imagesLoaded);
    report.views.push({ width, ...checks });
  }
  await page.screenshot({ path: path.join(output, 'pets.png'), fullPage: true });
  await route('classified-towers');
  await page.locator('.classified-tower-card').first().waitFor();
  for (const map of maps) {
    await page.getByLabel('地图版本', { exact: true }).selectOption(map.id);
    await page.waitForFunction(() => document.querySelector('.classified-tower-controls')?.getAttribute('aria-busy') === 'false');
    for (const [category, name] of [['original', '毒塔'], ['alternative', '燃烧塔']]) {
      await page.getByLabel('塔类别', { exact: true }).selectOption(category);
      const card = page.locator('.classified-tower-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
      const detail = card.getByLabel('来源对照与等级规则', { exact: true });
      await detail.waitFor();
      const detailText = await detail.innerText();
      assert(detailText.includes('伤害来源对照'));
      if (name === '燃烧塔') assert(detailText.includes('整数商'));
      report.classified.push({ version: map.version, name });
    }
  }
  await page.screenshot({ path: path.join(output, 'classified.png'), fullPage: true });
  await route('settings');
  await page.locator('.theme-option-technology').click();
  await route('hero-towers');
  await page.locator('[data-tower-id="h05X"]').waitFor();
  await page.locator('[data-tower-id="h05X"]').click();
  await page.locator('.player-profile-body[aria-busy="false"]').waitFor();
  assert.equal(await page.getByText('各状态魔法消耗', { exact: true }).count(), 4);
  report.hero.push('炼金：4项各状态魔法消耗');
  await page.screenshot({ path: path.join(output, 'alchemist.png'), fullPage: true });
  assert.deepEqual(report.errors, []);
} finally {
  await browser?.close();
  await app?.close();
  report.databaseUnchanged = before === await hash();
  await writeFile(path.join(output, 'checks.json'), JSON.stringify(report, null, 2));
}
assert(report.databaseUnchanged);
const auditRoot = path.join(root, '.packaging/audits/ui-review');
await mkdir(auditRoot, { recursive: true });
const auditPath = path.join(auditRoot, `latest-five-ui-${new Date().toISOString().replaceAll(':', '').replaceAll('.', '-')}.json`);
await writeFile(auditPath, JSON.stringify({ ...report, screenshotPaths: undefined }, null, 2));
invokeLifecycle(['finish', '--id', workspace.workspaceId, '--state', 'success']);
lifecycleFinished = true;
console.log(JSON.stringify({ auditPath, petBranches: report.pets.length, classified: report.classified.length, views: report.views.length, databaseUnchanged: report.databaseUnchanged }));
