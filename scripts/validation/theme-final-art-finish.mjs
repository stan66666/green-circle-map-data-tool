// Real Electron renderer / real IPC, isolated database, no parser invocation.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
const requestedEvidenceRoot = process.argv.find(arg => arg.startsWith('--evidence-root='))?.slice(16);
const compactCaptures = process.argv.includes('--compact-captures');
const out = requestedEvidenceRoot ? path.resolve(root, requestedEvidenceRoot) : path.join(root, 'docs/screenshots', evidenceFolder);
assert(out.startsWith(root + path.sep), 'evidence directory remains inside project');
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
    const saved = !compactCaptures || /(?:home-final|growth-towers-detail|hero-towers-detail|growth-towers-dropdown)$/.test(name);
    const pixels = await page.screenshot({ ...(saved ? { path: path.join(out, filename) } : {}), timeout: 10000 });
    const overflow = await page.evaluate(() => ({ pageOverflow: document.documentElement.scrollWidth > innerWidth + 1, workspaceOverflow: [...document.querySelectorAll('.main-content')].some(i => i.scrollWidth > i.clientWidth + 1), width: innerWidth, height: innerHeight, missingImages: [...document.images].filter(i => i.complete && !i.naturalWidth).map(i => i.src), dialogOverflow: [...document.querySelectorAll('.dialog-panel')].some(i => i.scrollWidth > i.clientWidth + 1) }));
    assert(!overflow.pageOverflow, `${name}: page overflow`);
    assert(!overflow.dialogOverflow, `${name}: dialog overflow`);
    assert(!overflow.workspaceOverflow, `${name}: workspace overflow`);
    assert.equal(overflow.missingImages.length, 0, `${name}: broken image`);
    if (await page.locator('.dialog-backdrop').count()) {
      const bounds = await page.locator('.dialog-backdrop').last().boundingBox();
      assert(Math.abs(bounds.x) < 1 && Math.abs(bounds.y) < 1 && Math.abs(bounds.width - overflow.width) < 1 && Math.abs(bounds.height - overflow.height) < 1, `${name}: modal backdrop must cover window`);
    }
    result.screenshots.push({ filename, saved, bytes: pixels.length, sha256: createHash('sha256').update(pixels).digest('hex'), ...overflow });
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
  if (!process.argv.includes('--motion-only') && !process.argv.includes('--states-only') && !process.argv.includes('--comparison-only')) {
  for (const name of captureThemes) {
    await theme(name);
    for (const id of ['home', 'growth-towers', 'hero-towers', 'classified-towers', 'monsters', 'pets', 'maps', 'comparison', 'import-export', 'backup', 'settings']) {
      await route(id);
      await page.mouse.move(1420, 940);
      if (id === 'growth-towers' || id === 'hero-towers') await page.locator('.tower-catalog-section[aria-busy="false"]').waitFor();
      if (id === 'pets') await page.locator('.pet-profile').waitFor();
      if (id === 'classified-towers') await page.locator('.classified-tower-card').first().waitFor();
      if (id === 'monsters') await page.locator('.wave-monster-card').first().waitFor();
      if (finalExperience && id !== 'home') assert.equal(await page.locator(`[data-experience-route="${id}"]`).count(), 1, `${name}/${id}: route chapter identity`);
      await capture(`${name}-${id}`);
      if (name === 'technology' && id === 'classified-towers') await checkLevelPanels('technology/default/1440');
      if (['growth-towers','hero-towers','maps','pets','monsters'].includes(id)) { await page.addStyleTag({ content: 'html { filter: grayscale(1) !important; }' }).then(async style => { await capture(`${name}-${id}-grayscale`); await style.evaluate(i => i.remove()); }); }
      if (id === 'growth-towers' || id === 'hero-towers') {
        await page.locator('.tower-model-card:not(:disabled)').first().click();
        await page.locator('.player-profile-body[aria-busy="false"]').waitFor();
        await capture(`${name}-${id}-detail`);
        const grayStyle = await page.addStyleTag({ content: 'html { filter: grayscale(1) !important; }' }); await capture(`${name}-${id}-detail-grayscale`); await grayStyle.evaluate(i => i.remove());
        const closed = await page.locator('.skill-source-appendix[open]').count();
        assert.equal(closed, 0, 'source appendix starts folded');
        if (finalExperience) {
          await page.getByRole('button', { name: '来源说明', exact: true }).click();
          assert(await page.locator('.profile-description').evaluate(i => i.open), 'source navigation expands the complete source');
          await capture(`${name}-${id}-source-navigation`);
          await page.getByRole('button', { name: /^技能档案 / }).click();
          await page.locator('.profile-skill-outline button').first().click();
          await page.waitForFunction(() => document.querySelector('.profile-skill-outline button')?.getAttribute('aria-current') === 'location');
          result.checks.push(`${name}/${id}: reading tools, source navigation, active skill bookmark`);
        }
        await page.keyboard.press('Escape');
        await page.locator('.player-profile-dialog').waitFor({ state: 'detached' });
        assert(await page.locator('.tower-model-card').first().evaluate(i => i === document.activeElement), 'focus returned to card');
        result.checks.push(`${name}/${id}: detail, folded source, Escape, focus return`);
      }
      if (id === 'growth-towers' || id === 'comparison') {
        const select = page.locator('select').first();
        await select.click();
        await page.getByRole('listbox').waitFor();
        await capture(`${name}-${id}-dropdown`);
        await page.keyboard.press('Escape');
        assert.equal(await page.getByRole('listbox').count(), 0);
      }
    }
    await route('growth-towers');
    // Live search / empty state, never alter backend data.
    await page.getByLabel('搜索成长塔').fill('___没有这座塔___');
    await page.getByText('暂无成长塔', { exact: true }).waitFor();
    await capture(`${name}-empty`);
    await page.getByLabel('搜索成长塔').fill('');
    await page.locator('.tower-model-card').first().waitFor();
    await route('maps');
    if (finalExperience) {
      const expected = await page.locator('.path-cell .copyable-text').first().textContent();
      await page.evaluate(() => { window.__copiedUiValue = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__copiedUiValue = text; } } }); });
      await page.getByRole('button', { name: '复制完整文件路径' }).first().click();
      assert.equal(await page.evaluate(() => window.__copiedUiValue), expected, 'complete path copied');
      await capture(`${name}-map-copy-success-fixture`);
      await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('clipboard unavailable fixture'); }; });
      await page.getByRole('button', { name: '复制完整SHA-256' }).first().click();
      await page.locator('.hash-cell [data-copy-state="error"]').first().waitFor();
      await capture(`${name}-map-copy-error-fixture`);
      result.checks.push(`${name}: complete map field copy; clipboard success/error explicitly simulated`);
    }
    if (name !== 'minimal') {
      await page.locator('.map-source-drawer summary').first().click();
      await capture(`${name}-map-source-expanded`);
      const expected = await page.locator('.map-source-drawer .copyable-text').first().textContent();
      await page.evaluate(() => { window.__copiedUiValue = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__copiedUiValue = text; } } }); });
      await page.getByRole('button', { name: '复制完整文件路径' }).first().click();
      assert.equal(await page.evaluate(() => window.__copiedUiValue), expected, 'complete source value preserved');
      await page.getByRole('button', { name: /已移除地图（/ }).click();
      await capture(`${name}-archived-map-collection`);
      assert.equal(await page.locator('.archived-maps-table').count(), 0);
      assert(await page.locator('.map-restore-button').count() > 0);
    }
    await page.locator('.map-archive-button').first().click();
    await page.getByRole('dialog').waitFor();
    await capture(`${name}-map-confirm`);
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
    await route('home');
    await size(960, 640);
    await capture(`${name}-home-small`);
    await route('hero-towers');
    await page.locator('.tower-model-card').first().click();
    await page.locator('.player-profile-body[aria-busy="false"]').waitFor();
    await capture(`${name}-detail-small`);
    await page.keyboard.press('Escape');
    {
      for (const id of ['growth-towers', 'hero-towers', 'maps', 'monsters', 'pets', 'comparison', 'classified-towers', 'import-export', 'backup', 'settings']) {
        await route(id); await capture(`${name}-${id}-small`);
      }
    }
    await size(1440, 960);
    // Menus, title tooltips, pointer/keyboard and scroll states use real controls.
    await route('home');
    await page.getByRole('button', { name: '更多地图操作' }).click();
    await page.getByRole('menu').waitFor(); await capture(`${name}-command-menu`);
    await page.keyboard.press('End'); await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: '备份恢复', exact: true }).waitFor();
    await route('maps');
    const archive = page.locator('.map-archive-button').first();
    await page.mouse.move(1420, 940); await page.waitForTimeout(500);
    await archive.hover(); await page.getByRole('tooltip').waitFor();
    await capture(`${name}-tooltip`); await page.mouse.move(1420, 940);
    await archive.focus(); await page.keyboard.press('Tab');
    await capture(`${name}-keyboard-focus`);
    await route('pets');
    await page.locator('.pet-profile').waitFor();
    await page.locator('.main-content').evaluate(i => { i.scrollTop = i.scrollHeight; });
    await capture(`${name}-pets-long`);
    await route('monsters');
    await page.locator('.wave-monster-card').first().waitFor();
    await page.locator('.wave-monster-scroll').evaluate(i => { i.scrollTop = i.scrollHeight; });
    await capture(`${name}-monsters-long`);
    // Existing comparison fixture through IPC into the actual bundled renderer.
    await replace('comparison:list-maps', comparisonMapFixture);
    await replace('comparison:compare', comparisonFixture);
    await route('comparison'); await page.getByRole('button', { name: '开始对比', exact: true }).click();
    await page.getByRole('region', { name: '总对比结果' }).waitFor();
    await capture(`${name}-comparison-fixture-overview`);
    await page.getByRole('heading', { name: '水魔', exact: true }).scrollIntoViewIfNeeded();
    await capture(`${name}-comparison-fixture-changes`);
    const grayStyle = await page.addStyleTag({ content: 'html { filter: grayscale(1) !important; }' }); await capture(`${name}-comparison-grayscale`); await grayStyle.evaluate(i => i.remove());
    await page.getByRole('button', { name: '只看加强，共3项' }).click();
    assert.equal(await page.getByText('冷却', { exact: true }).count(), 0);
    await capture(`${name}-comparison-fixture-filter`);
    await restore('comparison:list-maps'); await restore('comparison:compare');
    result.checks.push(`${name}: actual menu, tooltip, focus, large-list scroll; simulated comparison fixture and filter`);
    // Never perform imports, parses, restore/delete or writes. Only inspect/cancel
    // their rendered dialogs with envelopes supplied by this disposable process.
    const records = await page.evaluate(() => window.desktopApi.maps.list());
    const record = records[0];
    await replace('maps:choose-and-prepare', { pendingId: 'UI-ONLY', status: 'needs-choice', existingSeriesName: record.name, file: { name: record.name, fileName: path.basename(record.filePath), filePath: record.filePath, fileHash: record.fileHash, fileSize: record.fileSize, fileModifiedAt: record.fileModifiedAt } });
    await route('maps'); await page.locator('.add-map-button').click();
    await page.getByRole('dialog').waitFor(); await capture(`${name}-add-map-fixture`);
    await page.keyboard.press('Escape'); await restore('maps:choose-and-prepare');
    await replace('backup:list', { ok: true, data: { backups: [{ id: 'UI-FIXTURE-DO-NOT-RESTORE', createdAt: record.createdAt, databaseSha256: before, mapFileCount: records.length, totalBytes: 1024 * 1024 }], issues: [] } });
    await route('backup'); await page.getByRole('button', { name: '恢复', exact: true }).click();
    await page.getByRole('dialog').waitFor(); await capture(`${name}-restore-fixture-confirm`);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^删除备份：/ }).click();
    await page.getByRole('dialog').waitFor(); await capture(`${name}-delete-fixture-confirm`);
    await page.keyboard.press('Escape'); await restore('backup:list');
    await replace('map-artifacts:list-statuses', { ok: false, error: { message: '视觉验收模拟：读取失败，请重试', code: 'UI_FIXTURE' } }, 1800);
    await route('import-export');
    await page.locator('.inspection-table-section[aria-busy="true"]').waitFor();
    await capture(`${name}-loading-fixture`);
    await page.getByRole('alert').waitFor(); await capture(`${name}-error-fixture`);
    await restore('map-artifacts:list-statuses');
    await page.getByRole('button', { name: '刷新检查' }).click();
    await page.locator('.inspection-table-section[aria-busy="false"]').waitFor();
    assert.equal(await page.getByRole('alert').count(), 0);
    result.checks.push(`${name}: simulated add-map / restore / delete canceled; delayed loading, error and real retry recovery`);
    await route('growth-towers');
    await delayOriginal('tower-player-profiles:get', 1600);
    await page.locator('.tower-model-card:not(:disabled)').first().click();
    await page.locator('.profile-loading').waitFor(); await capture(`${name}-detail-loading`);
    await page.locator('.player-profile-body[aria-busy="false"]').waitFor();
    await restore('tower-player-profiles:get');
    const sourceSummary = page.locator('.skill-source-appendix > summary').first();
    await sourceSummary.click(); await capture(`${name}-detail-source-expanded`);
    await page.locator('.player-profile-body').evaluate(i => { i.scrollTop = i.scrollHeight; });
    await capture(`${name}-detail-long`); await page.keyboard.press('Escape');
    await reject('tower-player-profiles:get', '视觉验收模拟：资料读取失败');
    await page.locator('.tower-model-card:not(:disabled)').first().click();
    await page.locator('.profile-error').waitFor(); await capture(`${name}-detail-error-fixture`);
    await restore('tower-player-profiles:get'); await page.getByRole('button', { name: '重试', exact: true }).click();
    await page.locator('.player-profile-body[aria-busy="false"]').waitFor();
    assert.equal(await page.locator('.profile-error').count(), 0);
    if (await page.getByRole('button', { name: '查看金属性' }).count()) {
      for (const element of ['金', '木', '水', '火', '土']) {
        await page.getByRole('button', { name: `查看${element}属性` }).first().click();
        await capture(`${name}-five-${element}`);
      }
      const formLevel = page.locator('.five-element-level-select select').first();
      await formLevel.selectOption(await formLevel.locator('option').last().getAttribute('value'));
      await capture(`${name}-five-form-max`);
    }
    await page.keyboard.press('Escape');
    await route('home'); await page.locator('.archive-game-entry').click();
    await page.locator('dialog[open]').waitFor(); await capture(`${name}-game-modal`);
    await page.getByRole('button', { name: '开始贪吃蛇', exact: true }).click();
    await page.locator('[data-game-status="running"]').waitFor();
    await page.getByRole('button', { name: '暂停', exact: true }).click();
    await page.locator('.home-snake-pause-layer').waitFor(); await capture(`${name}-game-paused`);
    await page.keyboard.press('Escape'); assert.equal(await page.locator('dialog[open]').count(), 0);
    result.checks.push(`${name}: delayed real profile, full source/long scroll, simulated error + real retry, native game modal`);
  }
  // Exercise actual form/level and modal-local dropdown layers on complex objects.
  await theme('technology'); await route('growth-towers');
  const firstMap = page.locator('select').first();
  const mapOptions = await firstMap.locator('option').evaluateAll(items => items.filter(i => i.value && !i.disabled).map(i => i.value));
  if (mapOptions[0]) await firstMap.selectOption(mapOptions[0]);
  const findTower = async name => {
    await page.getByLabel('搜索成长塔').fill(name);
    await page.getByRole('button', { name: `查看中文技能 ${name}` }).first().click();
    await page.locator('.player-profile-body[aria-busy="false"]').waitFor();
  };
  await findTower('五行塔');
  for (const element of ['金', '木', '水', '火', '土']) {
    await page.getByRole('button', { name: `查看${element}属性` }).first().click();
    await capture(`technology-five-${element}`);
  }
  await page.keyboard.press('Escape');
  await findTower('冰龙塔');
  const level = page.locator('.skill-level-select select').first();
  if (await level.count()) {
    await level.click(); await page.getByRole('listbox').waitFor();
    await capture('technology-level-dropdown');
    await page.keyboard.press('End'); await page.keyboard.press('Enter');
    assert.equal(await level.inputValue(), await level.locator('option').last().getAttribute('value'));
    await capture('technology-level-max');
    result.checks.push('冰龙：键盘选择满级更新参数');
  }
  await page.keyboard.press('Escape');
  }
  if (process.argv.includes('--states-only')) {
    for (const name of captureThemes) {
      await theme(name); await route('maps');
      const archive = page.locator('.map-archive-button').first();
      await archive.hover(); await page.mouse.down(); await capture(`${name}-button-pressed`);
      await page.mouse.up(); await page.getByRole('dialog').waitFor();
      if (finalExperience) await capture(`${name}-map-confirm`);
      await page.keyboard.press('Escape');
      const records = await page.evaluate(() => window.desktopApi.maps.list());
      const backup = { id: 'UI-FIXTURE-SUCCESS', createdAt: records[0].createdAt, databaseSha256: before, mapFileCount: records.length, totalBytes: 1048576 };
      await replace('backup:list', { ok: true, data: { backups: [], issues: [] } });
      await replace('backup:create', { ok: true, data: backup }, 1600);
      await route('backup'); await page.getByRole('button', { name: '立即完整备份', exact: true }).click();
      await page.getByRole('button', { name: '正在备份', exact: true }).waitFor(); await capture(`${name}-saving-fixture`);
      await page.locator('.backup-success').waitFor(); await capture(`${name}-success-fixture`);
      await restore('backup:list'); await restore('backup:create');
      const statuses = await page.evaluate(() => window.desktopApi.mapArtifacts.listStatuses());
      assert(statuses.ok);
      const states = ['ready', 'needs_review', 'not_parsed', 'failed', 'parsing'];
      await replace('map-artifacts:list-statuses', { ok: true, data: statuses.data.map((item, i) => ({ ...item, status: states[i % states.length], message: '视觉验收模拟状态；不代表实际解析结果' })) });
      await route('import-export'); await page.locator('.inspection-table-section[aria-busy="false"]').waitFor(); await capture(`${name}-status-fixture`);
      await restore('map-artifacts:list-statuses');
      await page.getByRole('button', { name: '刷新检查' }).click();
      await page.locator('.inspection-table-section[aria-busy="false"]').waitFor(); await capture(`${name}-import-export`);
      result.checks.push(`${name}: real pointer pressed; simulated saving/success/statuses, no backend write`);
      if (freshDirection) {
        for (const id of ['growth-towers', 'hero-towers']) {
          await route(id); await page.locator('.tower-model-card:not(:disabled)').first().waitFor();
          const countTheme = await page.locator('.tower-catalog-count').evaluate(element => {
            const style = getComputedStyle(element);
            const expected = document.createElement('span'); expected.style.backgroundColor = 'var(--polish-selected)'; document.body.append(expected);
            const matchingBackground = style.backgroundColor === getComputedStyle(expected).backgroundColor; expected.remove();
            return matchingBackground;
          });
          assert(countTheme, `${name}/${id}: count uses fresh theme background`);
          await capture(`${name}-${id}`);
      if (['growth-towers','hero-towers','maps','pets','monsters'].includes(id)) { await page.addStyleTag({ content: 'html { filter: grayscale(1) !important; }' }).then(async style => { await capture(`${name}-${id}-grayscale`); await style.evaluate(i => i.remove()); }); }
        }
        result.checks.push(`${name}: repaired catalog count theme verified in both tower directories`);
      }
    }
  }
  if (process.argv.includes('--comparison-only')) {
    for (const name of captureThemes) {
      await theme(name);
      await replace('comparison:list-maps', comparisonMapFixture); await replace('comparison:compare', comparisonFixture);
      await route('comparison'); await page.getByRole('button', { name: '开始对比', exact: true }).click();
      await page.getByRole('region', { name: '总对比结果' }).waitFor();
      await page.locator('.comparison-module-tabs').getByRole('button', { name: '塔数据', exact: true }).click();
      await capture(`${name}-comparison-fixture-overview`);
      await page.getByRole('heading', { name: '水魔', exact: true }).scrollIntoViewIfNeeded(); await capture(`${name}-comparison-fixture-changes`);
      await page.getByRole('button', { name: '只看加强，共3项' }).click();
      const summaryTheme = await page.locator('.common-fact-supplement > summary').evaluate(element => {
        const style = getComputedStyle(element); const expected = document.createElement('span');
        expected.style.backgroundColor = 'var(--polish-cell)'; expected.style.color = 'var(--polish-text)'; document.body.append(expected);
        const match = style.backgroundColor === getComputedStyle(expected).backgroundColor && style.color === getComputedStyle(expected).color; expected.remove(); return match;
      });
      assert(summaryTheme, `${name}: supplemental source summary readable themed surface`);
      await capture(`${name}-comparison-fixture-filter`); await restore('comparison:list-maps'); await restore('comparison:compare');
      if (finalExperience) {
        const semanticFixture = structuredClone(comparisonFixture);
        semanticFixture.data.commonFactDomainCoverage.groups[0].changes[0].assessment = 'data_supplement';
        semanticFixture.data.commonFactDomainCoverage.groups[1].changes[0].assessment = 'needs_review';
        await replace('comparison:list-maps', comparisonMapFixture); await replace('comparison:compare', semanticFixture);
        await route('home'); await route('comparison'); await page.getByRole('button', { name: '开始对比', exact: true }).click();
        await page.getByRole('region', { name: '总对比结果' }).waitFor();
        await page.getByRole('button', { name: '只看资料补充，共1项' }).click();
        await page.locator('.common-fact-supplement-row[data-change-tone="supplement"]').waitFor();
        await page.locator('.common-fact-supplement-row[data-change-tone="supplement"]').scrollIntoViewIfNeeded();
        await capture(`${name}-comparison-fixture-supplement`);
        await page.getByRole('button', { name: '只看待核对，共2项' }).click();
        await page.locator('.common-fact-supplement-row[data-change-tone="uncertain"]').scrollIntoViewIfNeeded();
        await capture(`${name}-comparison-fixture-review`);
        await page.getByRole('button', { name: '查看全部变化，共7项' }).click();
        await page.locator('.comparison-module-tabs').getByRole('button', { name: '怪物数据', exact: true }).click();
        await page.locator('.tower-status-added').scrollIntoViewIfNeeded(); await capture(`${name}-comparison-fixture-added`);
        const removalFixture = structuredClone(semanticFixture);
        const removed = removalFixture.data.monsters.find(monster => monster.status === 'added');
        removed.status = 'removed';
        removed.changes = [{ field: '怪物状态', oldValue: '旧版本存在（视觉验收模拟）', newValue: '新版本移除（视觉验收模拟）', kind: 'removed' }];
        Object.assign(removalFixture.data.monsterSummary, { baselineTotal: 3, currentTotal: 2, added: 0, removed: 1 });
        await replace('comparison:compare', removalFixture);
        await page.getByRole('button', { name: '开始对比', exact: true }).click();
        await page.locator('.comparison-module-tabs').getByRole('button', { name: '怪物数据', exact: true }).click();
        await page.locator('.tower-status-removed').scrollIntoViewIfNeeded(); await capture(`${name}-comparison-fixture-removed`);
        result.checks.push(`${name}: separate supplement/review/added/removed colors; removed-object fixture explicitly synthetic, no map result changed`);
        await restore('comparison:list-maps'); await restore('comparison:compare');
      }
      await route('growth-towers'); await page.locator('.tower-model-card:not(:disabled)').first().waitFor();
      await page.locator('select').first().click(); await capture(`${name}-growth-towers-dropdown`); await page.keyboard.press('Escape');
      await page.getByPlaceholder('输入成长塔名称').fill('UI-VISUAL-NO-RESULT'); await capture(`${name}-empty`);
      result.checks.push(`${name}: supplemental summary, navigation controls, catalog dropdown and empty count repaired`);
    }
  }
  // The reported defect is checked across every real category at both sizes.
  if (!process.argv.includes('--motion-only')) {
    await theme('technology'); await route('classified-towers');
    const categories = await page.getByLabel('塔类别', { exact: true }).locator('option').evaluateAll(items => items.map(i => ({ value: i.value, text: i.textContent })));
    for (const width of [1440, 960]) {
      await size(width, width === 1440 ? 960 : 640);
      for (const category of categories) {
        await page.getByLabel('塔类别', { exact: true }).selectOption(category.value);
        await page.waitForTimeout(100);
        if (await page.locator('.classified-tower-level').count()) await checkLevelPanels(`${category.text}/${width}`);
      }
      await page.getByLabel('塔类别', { exact: true }).selectOption(categories[0].value);
      await capture(`technology-classified-repair-${width}`);
      await page.locator('.classified-tower-level').first().screenshot({ path: path.join(out, `technology-level-card-${width}.png`) });
    }
    await size(1440, 960);
    result.checks.push('every available real classification with level data: full-width attack and completely filled parameter rows at 1440 and 960; optional cost remains absent where source omits it');
  }
  for (const name of ['technology', 'anime']) {
    await theme(name); await route('home');
    const command = page.locator('.cover-actions').getByRole('button', { name: name === 'technology' ? '管理地图库' : '打开地图卷宗', exact: true });
    await command.hover(); await capture(`${name}-primary-hover`);
    await command.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    assert(await command.evaluate(i => i.matches(':focus-visible')), 'keyboard-visible command focus');
    const outline = await command.evaluate(i => ({ width: getComputedStyle(i).outlineWidth, style: getComputedStyle(i).outlineStyle }));
    assert(parseFloat(outline.width) >= 2 && outline.style !== 'none', 'focus has a visible outline');
    await capture(`${name}-primary-focus`);
    await command.hover(); await page.mouse.down(); await capture(`${name}-primary-pressed`); await page.mouse.up();
    await route('growth-towers');
    const select = page.locator('.polish-select select').first();
    await select.focus(); await page.keyboard.press('Enter');
    const original = await select.inputValue();
    await page.keyboard.press('ArrowDown'); await capture(`${name}-selector-keyboard-active`);
    await page.keyboard.press('Escape'); assert.equal(await select.inputValue(), original, 'Escape never applies a pending value');
    assert(await select.evaluate(i => i === document.activeElement), 'selector returns focus');
    const records = await page.evaluate(() => window.desktopApi.maps.list());
    const backup = { id: 'UI-FINAL-FINISH', createdAt: records[0].createdAt, databaseSha256: before, mapFileCount: records.length, totalBytes: 1048576 };
    await replace('backup:list', { ok: true, data: { backups: [], issues: [] } });
    await replace('backup:create', { ok: true, data: backup }, 1800);
    await route('backup'); await page.getByRole('button', { name: '立即完整备份', exact: true }).click();
    const busy = page.getByRole('button', { name: '正在备份', exact: true });
    await busy.waitFor(); assert(await busy.isDisabled(), 'real busy button is disabled');
    await capture(`${name}-saving-disabled-fixture`);
    await page.locator('.backup-success').waitFor(); await capture(`${name}-backup-success-fixture`);
    await restore('backup:list'); await restore('backup:create');
    result.checks.push(`${name}: real primary hover/pressed/keyboard focus and keyboard selector pending/Escape state`);
    result.checks.push(`${name}: real disabled busy presentation and completed feedback with explicitly simulated backup response; no backend write`);
  }
  // New cover compositions: real commands, full-world motion and readable active navigation.
  for (const name of captureThemes) {
    await theme(name);
    for (const mode of ['standard', 'reduced', 'off']) {
      await route('settings');
      await page.getByRole('button', { name: mode === 'standard' ? /标准动效/ : mode === 'reduced' ? /减弱动效/ : /关闭动效/ }).click();
      await route('home');
      if (name === 'technology') {
        const orbit = await page.locator('.geometry-orbit').evaluate(i => getComputedStyle(i).animationName);
        assert.equal(orbit, mode === 'standard' ? 'archive-orbit' : 'none');
      }
      if (mode !== 'standard') assert.equal(await page.evaluate(() => document.body.getAnimations({ subtree: true }).length), 0);
      if (mode === 'standard') {
        if (name === 'anime') {
          const composition = await page.evaluate(() => {
            const art = document.querySelector('.atlas-landscape').getBoundingClientRect();
            const title = document.querySelector('.atlas-title-page').getBoundingClientRect();
            return { aligned: Math.abs(art.top - title.top) < 2, separate: art.right <= title.left + 2 };
          });
          assert(composition.aligned && composition.separate, 'Fantasy has separate landscape and title columns');
        }
        await page.mouse.move(1420,940); await page.waitForTimeout(400);
        await capture(`${name}-home-final`);
      }
    }
    await route('settings'); await page.getByRole('button', { name: /标准动效/ }).click();
    await route('home');
    await page.getByRole('button', { name: '查看成长塔', exact: true }).click();
    await page.getByLabel('搜索成长塔').waitFor();
    await route('home');
    await page.getByRole('button', { name: '查看版本对比', exact: true }).click();
    await page.getByRole('heading', { name: '地图数据对比', exact: true }).waitFor();
    await route('home');
    await page.getByRole('button', { name: '更多地图操作' }).click();
    await page.getByRole('menu').waitFor(); await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('menu').count(), 0);
    await page.getByRole('button', { name: '打开贪吃蛇小游戏' }).click();
    await page.getByRole('dialog').waitFor(); await page.keyboard.press('Escape');
    result.checks.push(`${name}: composed cover, home command routing, menu dismissal, game dismissal, standard/reduced/off decorative motion`);
  }
  // Motion applies to every surface, including portal and pseudo-elements.
  for (const motionTheme of ['technology', 'anime']) {
  await theme(motionTheme);
  for (const mode of ['standard', 'reduced', 'off']) {
    await route('settings');
    await page.locator('.motion-preference-option').filter({ hasText: mode === 'standard' ? '标准动效' : mode === 'reduced' ? '减弱动效' : '关闭动效' }).click();
    await route('growth-towers'); await page.locator('select').first().click();
    const animation = await page.locator('.polish-select-surface').evaluate(i => getComputedStyle(i).animationName);
    assert.equal(animation === 'none', mode !== 'standard');
    result.checks.push(`${motionTheme}/motion ${mode}: popup=${animation}`);
    if (mode !== 'standard') assert.equal(await page.evaluate(() => document.body.getAnimations({ subtree: true }).length), 0, 'all UI animations stopped');
    await page.keyboard.press('Escape');
  }
  }
  for (const systemTheme of ['technology', 'anime']) {
  await theme(systemTheme);
  await route('settings'); await page.getByRole('button', { name: /标准动效/ }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await route('growth-towers'); await page.locator('select').first().click();
  assert.equal(await page.locator('.polish-select-surface').evaluate(i => getComputedStyle(i).animationName), 'none');
  assert.equal(await page.evaluate(() => document.body.getAnimations({ subtree: true }).length), 0, 'system setting stops page and status effects');
  await capture(`${systemTheme}-system-reduced-motion`); await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  result.checks.push(`${systemTheme}: system reduced motion stops page, popup and pseudo-element animations`);
  }
  await theme('technology');
  await route('settings'); await page.getByRole('button', { name: /关闭动效/ }).click();
  await page.reload(); await page.waitForSelector('.archive-current-version');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'off');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'technology');
  result.checks.push('system reduced motion + reload persists off/theme');
  await route('settings'); await page.getByRole('button', { name: /标准动效/ }).click();
  await route('home'); await page.mouse.move(1420,940);
  const activeEffects = await page.evaluate(() => {
    const names = document.body.getAnimations({subtree:true}).map(a=>a.animationName).filter(Boolean);
    return [...new Set(names)].sort();
  });
  for (const name of ['archive-orbit','instrument-counter-orbit','instrument-scan','reactor-light','terminal-lock-sweep']) assert(activeEffects.includes(name), `active effect ${name}`);
  result.activeEffects = activeEffects;
  const measureFrames = async () => page.evaluate(async () => {
    const gaps=[]; let last=performance.now();
    for (let i=0;i<120;i++) {await new Promise(requestAnimationFrame); const now=performance.now(); gaps.push(now-last);last=now;}
    gaps.sort((a,b)=>a-b);return {medianFrameMs:gaps[60],p95FrameMs:gaps[114],sampleFrames:gaps.length};
  });
  result.standardMotionPerformance=await measureFrames();
  await route('settings'); await page.getByRole('button', { name: /关闭动效/ }).click();
  await route('home'); result.offMotionPerformance=await measureFrames();
  result.checks.push('new energy rings, scan, light and navigation sweep active in standard; all effects stop with reduced/off; software standard/off frame samples recorded');
  // Compositor responsiveness in this software-rendering test environment.
  result.performance = await page.evaluate(async () => {
    const gaps = []; let last = performance.now();
    for (let i = 0; i < 120; i++) { await new Promise(requestAnimationFrame); const now = performance.now(); gaps.push(now - last); last = now; }
    gaps.sort((a,b) => a-b);
    return { sampleFrames: gaps.length, medianFrameMs: gaps[60], p95FrameMs: gaps[114], note: 'idle/off; software-rendered Electron; not hardware GPU certification' };
  });
  assert.deepEqual(result.errors, []);
} catch (error) {
  result.errors.push(error.stack ?? String(error));
  process.exitCode = 1;
} finally {
  await app?.close();
  result.formalDatabaseAfter = await hash(source);
  result.databaseUnchanged = result.formalDatabaseAfter === before;
  assert(result.databaseUnchanged, 'formal database changed');
  result.completedAt = new Date().toISOString();
  await writeFile(path.join(out, process.argv.includes('--comparison-only') ? 'comparison-checks.json' : process.argv.includes('--motion-only') ? 'motion-checks.json' : process.argv.includes('--states-only') ? 'state-checks.json' : 'runtime-checks.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ screenshots: result.screenshots.length, checks: result.checks.length, errors: result.errors, databaseUnchanged: result.databaseUnchanged }));
}
