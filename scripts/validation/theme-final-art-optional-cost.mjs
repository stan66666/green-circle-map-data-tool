// Real Electron renderer / real IPC, isolated database, no parser invocation.
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { sampleUiContrast } from './ui-contrast-sample.mjs';

const root = process.cwd();
const require = createRequire(path.join(process.env.GC_AUTOMATION_MODULES ?? 'C:/Users/wuhu~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules', 'bundle.cjs'));
const { _electron } = require('playwright');
// Reuse the existing interaction-test fixture. These states are explicitly
// recorded as simulated presentation checks, never as map accuracy evidence.
const { transformSync } = createRequire(path.join(root, 'package.json'))('esbuild');
const fixtureText = await readFile(path.join(root, 'src/modules/comparison/__tests__/ComparisonPage.test.tsx'), 'utf8');
const fixtureStart = fixtureText.indexOf('const maps =');
const fixtureEnd = fixtureText.indexOf('beforeEach(');
assert(fixtureStart >= 0 && fixtureEnd > fixtureStart, 'comparison fixture boundaries');
const fixtureScript = transformSync(fixtureText.slice(fixtureStart, fixtureEnd), { loader: 'tsx', target: 'es2022' }).code;
const fixtureContext = { window: {}, vi: { fn: fn => fn ?? (() => {}) } };
vm.runInNewContext(`${fixtureScript}\nwindow.fixtureApi = installApi();`, fixtureContext);
const comparisonFixture = await fixtureContext.window.fixtureApi.compare();
await fixtureContext.window.fixtureApi.parse();
const comparisonMapFixture = await fixtureContext.window.fixtureApi.listMaps();
const freshDirection = process.argv.includes('--fresh-direction');
const finalExperience = process.argv.includes('--final-experience');
const selectedTheme = process.argv.find(arg => arg.startsWith('--theme='))?.slice(8);
assert(!selectedTheme || ['minimal', 'technology', 'anime'].includes(selectedTheme), 'valid capture theme');
const captureThemes = selectedTheme ? [selectedTheme] : ['minimal', 'technology', 'anime'];
const evidenceFolder = 'theme-final-art-finish';
const out = path.join(root, 'docs/screenshots', evidenceFolder);
const runtime = path.join(root, 'tmp', evidenceFolder, `runtime-${Date.now()}`);
const source = path.join(root, 'app_data/database/green-circle.db');
const target = path.join(runtime, 'app_data/database/green-circle.db');
await mkdir(path.dirname(target), { recursive: true });
await mkdir(out, { recursive: true });
const hash = async (file) => createHash('sha256').update(await readFile(file)).digest('hex');
const before = await hash(source);
const db = new DatabaseSync(source, { readOnly: true });
try { db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`); } finally { db.close(); }
const entry = path.join(runtime, 'entry.mjs');
await writeFile(entry, `import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
app.setPath('userData', path.join(process.cwd(), 'session'));
app.disableHardwareAcceleration();
globalThis.__uiHandlers = new Map();
const register = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, handler) => { if (!globalThis.__uiHandlers.has(channel)) globalThis.__uiHandlers.set(channel, handler); register(channel, handler); };
app.on('browser-window-created', (_event, window) => window.webContents.setBackgroundThrottling(false));
// Test window uses the real renderer and compositor.
BrowserWindow.prototype.showInactive = function () {};
dialog.showErrorBox = (title, message) => console.error(title, message);
await import(pathToFileURL(path.join(process.env.GC_PROJECT_ROOT, 'dist/electron/main.js')).href);
`);
const env = { ...process.env, GC_PROJECT_ROOT: root }; delete env.ELECTRON_RUN_AS_NODE;
const result = { baseline: 'accepted theme-art-direction working tree', capturedThemes: captureThemes, visualDirection: 'Final Art Finish / precision terminal and bound atlas', screenshots: [], checks: [], errors: [], formalDatabaseBefore: before };
let app;
try {
  app = await _electron.launch({ executablePath: path.join(root, 'node_modules/electron/dist/electron.exe'), args: [entry], cwd: runtime, env, timeout: 60000 });
  const page = await app.firstWindow();
  page.on('pageerror', error => result.errors.push(error.message));
  await page.waitForFunction(() => Boolean(window.desktopApi));
  await page.waitForSelector('.archive-current-version');
  page.setDefaultTimeout(15000);
  const size = async (width, height) => {
    await app.evaluate(({ BrowserWindow }, { width, height }) => BrowserWindow.getAllWindows()[0].setContentSize(width, height), { width, height });
  };
  await size(1440, 960);
  const capture = async (name) => {
    // Keep deliberate pointer-state evidence, dismiss incidental title tooltips.
    if (!/tooltip|hover|pressed/.test(name)) {
      const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      await page.mouse.move(viewport.width - 12, viewport.height - 12);
    }
    await page.waitForTimeout(400);
    await page.evaluate(() => Promise.all([...document.images].filter(i => i.loading !== 'lazy').map(i => i.decode().catch(() => {}))));
    const filename = `${name}.png`;
    await page.screenshot({ path: path.join(out, filename), timeout: 10000 });
    const overflow = await page.evaluate(() => ({ pageOverflow: document.documentElement.scrollWidth > innerWidth + 1, workspaceOverflow: [...document.querySelectorAll('.main-content')].some(i => i.scrollWidth > i.clientWidth + 1), width: innerWidth, height: innerHeight, missingImages: [...document.images].filter(i => i.complete && !i.naturalWidth).map(i => i.src), dialogOverflow: [...document.querySelectorAll('.dialog-panel')].some(i => i.scrollWidth > i.clientWidth + 1) }));
    assert(!overflow.pageOverflow, `${name}: page overflow`);
    assert(!overflow.dialogOverflow, `${name}: dialog overflow`);
    assert(!overflow.workspaceOverflow, `${name}: workspace overflow`);
    assert.equal(overflow.missingImages.length, 0, `${name}: broken image`);
    if (await page.locator('.dialog-backdrop').count()) {
      const bounds = await page.locator('.dialog-backdrop').last().boundingBox();
      assert(Math.abs(bounds.x) < 1 && Math.abs(bounds.y) < 1 && Math.abs(bounds.width - overflow.width) < 1 && Math.abs(bounds.height - overflow.height) < 1, `${name}: modal backdrop must cover window`);
    }
    result.screenshots.push({ filename, bytes: (await stat(path.join(out, filename))).size, ...overflow });
    if (/technology|anime/.test(name)) {
      const contrast = await page.evaluate(sampleUiContrast);
      result.contrast ??= [];
      result.contrast.push({ filename, ...contrast });
      if (contrast.failures.length) console.log(`CONTRAST ${name}: ${JSON.stringify(contrast.failures.slice(0, 5))}`);
      assert.equal(contrast.failures.length, 0, `${name}: sampled text contrast`);
    }
    assert.equal(await page.locator('.nav-module-code').count(), 0, 'navigation has no ordinal labels');
    const themeName = await page.evaluate(() => document.documentElement.dataset.theme);
    if (/^(technology|anime|mini).*-(growth-towers|hero-towers)$/.test(name)) {
      assert.equal(await page.locator(themeName === 'technology' ? '.tech-catalog-console' : themeName === 'anime' ? '.fantasy-catalog-book' : '.tower-model-grid').count(), 1);
    }
    if (name.endsWith('-detail') && themeName !== 'minimal') {
      assert.equal(await page.locator(themeName === 'technology' ? '.tech-dossier-workspace > .tech-skill-navigation' : '.fantasy-dossier-spread > .fantasy-identity-leaf').count(), 1);
    }
    if (name.endsWith('-maps') && themeName !== 'minimal') assert.equal(await page.locator('.maps-library-table').count(), 0, 'themed map collection does not inherit the table');
    if (name.endsWith('-comparison-fixture-changes') && themeName !== 'minimal') {
      const tower = page.locator('.tower-comparison-module').filter({ has: page.getByRole('heading', { name: '水魔', exact: true }) });
      assert.equal(await tower.locator('table').count(), 0, 'themed review uses record surfaces');
      assert((await tower.textContent()).includes('100') && (await tower.textContent()).includes('120'), 'old/new fixture values retained');
      assert((await tower.textContent()).includes('旧值 · 1.0') && (await tower.textContent()).includes('新值 · 2.0'), 'version labels retained');
    }
    console.log(`CAPTURE ${name}`);
  };
  const route = async (id) => {
    await page.locator(`[data-route="${id}"]`).click();
    await page.waitForTimeout(380);
  };
  const theme = async (name) => {
    await route('settings');
    await page.locator(`.theme-option-${name}`).click();
    await page.waitForFunction(name => document.documentElement.dataset.theme === name, name);
    const palette = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      const luminance = color => { let c = color.trim().slice(1); if (c.length === 3) c = [...c].map(i => i+i).join(''); const rgb = [0,2,4].map(i => parseInt(c.slice(i,i+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4); return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722; };
      const contrast = (a,b) => { const x=luminance(s.getPropertyValue(a)),y=luminance(s.getPropertyValue(b)); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };
      return { text: contrast('--polish-text','--polish-surface'), secondary: contrast('--polish-secondary','--polish-cell'), muted: contrast('--polish-muted','--polish-cell'), primaryButton: contrast('--polish-on-accent','--polish-accent') };
    });
    for (const [role, ratio] of Object.entries(palette)) assert(ratio >= 4.5, `${name}/${role}: palette text contrast ${ratio}`);
    result.palette ??= {}; result.palette[name] = palette;
  };
  const replace = async (channel, response, delay = 0) => app.evaluate(({ ipcMain }, { channel, response, delay }) => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async () => { if (delay) await new Promise(resolve => setTimeout(resolve, delay)); return response; });
  }, { channel, response, delay });
  const restore = async channel => app.evaluate(({ ipcMain }, channel) => {
    const handler = globalThis.__uiHandlers.get(channel);
    ipcMain.removeHandler(channel); ipcMain.handle(channel, handler);
  }, channel);
  const delayOriginal = async (channel, delay) => app.evaluate(({ ipcMain }, { channel, delay }) => {
    const handler = globalThis.__uiHandlers.get(channel);
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (event, ...args) => { await new Promise(resolve => setTimeout(resolve, delay)); return handler(event, ...args); });
  }, { channel, delay });
  const reject = async (channel, message) => app.evaluate(({ ipcMain }, { channel, message }) => {
    ipcMain.removeHandler(channel); ipcMain.handle(channel, async () => { throw new Error(message); });
  }, { channel, message });
  const checkLevelPanels = async (label) => {
    const panels = await page.locator('.classified-tower-level').evaluateAll(levels => levels.map(level => {
      const grid = level.querySelector('.classified-level-facts');
      const header = level.querySelector('header').getBoundingClientRect();
      const bounds = grid.getBoundingClientRect();
      const fields = [...grid.children].map(cell => {
        const rect = cell.getBoundingClientRect();
        return { fact: cell.dataset.fact, text: cell.textContent, top: rect.top, left: rect.left, right: rect.right, width: rect.width };
      });
      const rows = [];
      for (const field of fields) {
        let row = rows.find(row => Math.abs(row.top - field.top) < 1);
        if (!row) { row = { top: field.top, width: 0, cells: 0 }; rows.push(row); }
        row.width += field.width; row.cells++;
      }
      return { level: level.querySelector('strong').textContent, gridWidth: bounds.width,
        headerAbove: header.bottom <= bounds.top + 1, columns: getComputedStyle(grid).gridTemplateColumns,
        gap: parseFloat(getComputedStyle(grid).columnGap), rows, fields };
    }));
    assert(panels.length > 0, `${label}: real level panels exist`);
    for (const panel of panels) {
      assert(panel.headerAbove, `${label}: level heading occupies its own row`);
      assert.equal(panel.columns.split(' ').length, 2, `${label}: explicit two-column parameter grid`);
      assert(Math.abs(panel.fields.find(f => f.fact === 'attack').width - panel.gridWidth) < 2, `${label}: attack spans full row`);
      for (const row of panel.rows) assert(Math.abs(row.width + (row.cells - 1) * panel.gap - panel.gridWidth) < 2, `${label}: no unfilled parameter-grid slot`);
    }
    result.classificationPanels ??= [];
    result.classificationPanels.push({ label, panels });
  };
  await theme('technology');
  for (const width of [1440, 960]) {
    await size(width, width === 1440 ? 960 : 640); await route('classified-towers');
    await page.locator('.classified-tower-level').first().waitFor();
    // A renderer-only fixture exercises the source-optional cost slot. It is
    // never saved to the store, IPC response, database or map-derived result.
    const first = page.locator('.classified-tower-level').first();
    await first.locator('[data-fact="cost"]').evaluate(i => i.remove());
    await checkLevelPanels(`renderer-only absent-cost fixture/${width}`);
    assert.equal(await first.locator('[data-fact="cost"]').count(), 0);
    await capture(`technology-classified-optional-cost-fixture-${width}`);
    await route('home');
  }
  result.checks.push('renderer-only optional-cost fixture: range occupies the full final row; no store, IPC or database edit');
} catch (error) {
  result.errors.push(error.stack ?? String(error));
  process.exitCode = 1;
} finally {
  await app?.close();
  result.formalDatabaseAfter = await hash(source);
  result.databaseUnchanged = result.formalDatabaseAfter === before;
  assert(result.databaseUnchanged, 'formal database changed');
  result.completedAt = new Date().toISOString();
  await writeFile(path.join(out, 'optional-cost-checks.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ screenshots: result.screenshots.length, checks: result.checks.length, errors: result.errors, databaseUnchanged: result.databaseUnchanged }));
}
