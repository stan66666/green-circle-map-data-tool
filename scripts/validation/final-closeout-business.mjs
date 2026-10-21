// Run only against a frozen package and a newly allocated lifecycle TEMP profile.
// The Inspector changes isolation, the native picker and relaunch scheduling only.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile, readdir, lstat, realpath } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { launchPackagedApp } from './packaged-app-driver.mjs';

export const stepNames = ['emptyImport', 'parsedDetails', 'compareForwardReverse', 'restartReuse', 'delete', 'backupRestore'];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const sha = text => createHash('sha256').update(text).digest('hex');
export const inside = (root, file) => { const r = path.relative(path.resolve(root), path.resolve(file)); return r !== '' && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); };
const same = (a, b) => process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
export async function fileHash(file) { const hash = createHash('sha256'); for await (const bytes of createReadStream(file)) hash.update(bytes); return hash.digest('hex'); }
async function exists(file) { try { await lstat(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } }
async function plain(file) { const info = await lstat(file); assert(!info.isSymbolicLink(), 'links/junctions are not permitted: ' + file); assert(same(await realpath(file), file), 'resolved path differs: ' + file); return info; }
export async function treeFiles(root, prefix = '') {
  const result = {}; await plain(root);
  for (const name of (await readdir(path.join(root, prefix))).sort()) {
    const relative = path.join(prefix, name), file = path.join(root, relative), info = await lstat(file);
    assert(!info.isSymbolicLink(), 'linked tree member: ' + file);
    if (info.isDirectory()) Object.assign(result, await treeFiles(root, relative));
    else { assert(info.isFile(), 'non-file tree member'); result[relative.replaceAll('\\', '/')] = await fileHash(file); }
  }
  return result;
}
const treeProof = files => ({ files: Object.keys(files).length, sha256: sha(JSON.stringify(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)))) });
/** Exact existing public package contract: direct Electron JS/CJS members and
 * the entire renderer tree. Debugger source maps remain in complete buildFiles
 * evidence, and are never copied into the public Electron runtime. */
export function expectedShippedFiles(built) {
  return Object.fromEntries(Object.entries(built).filter(([name]) => /^electron\/[^/]+\.(?:js|cjs)$/u.test(name) || name.startsWith('renderer/')));
}
export function parseArgs(args) {
  const positional = [], options = {};
  for (let index = 0; index < args.length; index++) {
    const value = args[index];
    if (!value.startsWith('--')) positional.push(value);
    else { assert(index + 1 < args.length && !args[index + 1].startsWith('--'), 'missing value for ' + value); assert(!Object.hasOwn(options, value.slice(2)), 'duplicate option'); options[value.slice(2)] = args[++index]; }
  }
  assert.equal(positional.length, 4, 'packagedRoot evidenceOut baselineOriginal currentOriginal are required');
  const allowed = new Set(['managed-temp', 'protected-database', 'workspace-root', 'source-root', 'build-root', 'git-commit', 'executable-name', 'timeout-ms']);
  assert(Object.keys(options).every(key => allowed.has(key)), 'unknown option');
  assert(options['managed-temp'] && options['protected-database'], '--managed-temp and --protected-database are required');
  return { positional, options };
}
export async function validateManagedTemp(workspaceRoot, target) {
  const relative = path.relative(workspaceRoot, target).replaceAll('\\', '/');
  const match = /^\.packaging\/work\/managed\/([^/]+)\/data\/(.+)$/u.exec(relative);
  assert(match && inside(workspaceRoot, target), 'profile must be a new child of the parent-owned managed TEMP/data');
  const owner = path.join(workspaceRoot, '.packaging/work/managed', match[1]);
  for (let current = path.dirname(target); inside(workspaceRoot, current); current = path.dirname(current)) await plain(current);
  assert((await plain(path.join(owner, '.lifecycle.json'))).isFile(), 'lifecycle marker must be a plain file');
  const marker = JSON.parse(await readFile(path.join(owner, '.lifecycle.json'), 'utf8'));
  assert(marker.schemaVersion === 1 && marker.workspaceId === match[1] && marker.kind === 'TEMP' && ['running', 'ready'].includes(marker.state) && marker.payloadDirectory === 'data', 'valid parent TEMP lifecycle marker required');
  assert(!await exists(target), 'profile target already exists; never reuse a populated QA profile');
  return { owner, workspaceId: marker.workspaceId, state: marker.state };
}
export function jobCounts(events) {
  return { parserJobs: events.filter(e => e.stage === 'parser.result_manifest' && e.event === 'begin').length,
    comparisonJobs: events.filter(e => e.stage === 'worker.lifecycle' && e.event === 'begin' && e.operation === 'comparison.compare').length };
}
async function readEvents(file) { if (!await exists(file)) return []; return (await readFile(file, 'utf8')).split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line)); }
export function databaseProof(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    const tables = {};
    for (const { name } of db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
      const rows = db.prepare('SELECT * FROM "' + name.replaceAll('"', '""') + '"').all().map(row => JSON.stringify(row)).sort();
      tables[name] = { rows: rows.length, sha256: sha(JSON.stringify(rows)) };
    }
    return { tables, sha256: sha(JSON.stringify(tables)) };
  } finally { db.close(); }
}

// CLI orchestration is defined below; helper exports are safe to import in offline tests.
async function waitFor(label, read, timeout = 120000) {
  const start = Date.now(); let reported = start;
  while (Date.now() - start < timeout) {
    const value = await read(); if (value) return value;
    if (Date.now() - reported > 30000) { console.log(JSON.stringify({ event: 'waiting', label, elapsedMs: Date.now() - start })); reported = Date.now(); }
    await delay(500);
  }
  throw new Error(label + ' timed out');
}
export async function main(argv = process.argv.slice(2)) {
  const { positional: [packageArg, evidenceArg, baselineArg, currentArg], options } = parseArgs(argv);
  const sourceRoot = path.resolve(options['source-root'] ?? process.cwd()), workspaceRoot = path.resolve(options['workspace-root'] ?? process.cwd());
  const packagedRoot = path.resolve(packageArg), evidenceOut = path.resolve(evidenceArg), managedTemp = path.resolve(options['managed-temp']);
  const sources = [path.resolve(baselineArg), path.resolve(currentArg)], protectedDatabase = path.resolve(options['protected-database']);
  const buildRoot = path.resolve(options['build-root'] ?? path.join(sourceRoot, 'dist'));
  const executableName = options['executable-name'] ?? '无聊的小工具.exe';
  assert.equal(path.basename(executableName), executableName);
  const lifecycle = await validateManagedTemp(workspaceRoot, managedTemp);
  assert(!same(evidenceOut, managedTemp) && !inside(evidenceOut, managedTemp) && !inside(managedTemp, evidenceOut), 'evidence and runtime data must be separate trees');
  assert(!same(evidenceOut, packagedRoot) && !same(evidenceOut, buildRoot) && !inside(packagedRoot, evidenceOut) && !inside(buildRoot, evidenceOut), 'evidence cannot be written into shipped/built files');
  assert(!same(managedTemp, packagedRoot) && !same(managedTemp, buildRoot) && !inside(packagedRoot, managedTemp) && !inside(buildRoot, managedTemp), 'runtime profile cannot be inside shipped/built files');
  for (const file of [...sources, protectedDatabase]) { assert((await plain(file)).isFile()); assert(!inside(managedTemp, file), 'protected input cannot be owned runtime data'); }
  const gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: sourceRoot, encoding: 'utf8', windowsHide: true }).trim();
  assert.match(gitCommit, /^[a-f0-9]{40}$/u);
  if (options['git-commit']) assert.equal(gitCommit, options['git-commit']);
  assert.equal(execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: sourceRoot, encoding: 'utf8', windowsHide: true }).trim(), '', 'tracked source must be frozen before business QA');
  const built = await treeFiles(buildRoot), shipped = await treeFiles(path.join(packagedRoot, 'resources/app/dist'));
  const expectedShipped = expectedShippedFiles(built);
  assert.deepEqual(shipped, expectedShipped, 'actual public package must match exactly the existing direct electron JS/CJS plus complete renderer whitelist');
  for (const required of ['electron/main.js', 'electron/preload.cjs', 'renderer/index.html']) assert(built[required], required + ' required');
  const buildFiles = Object.fromEntries(Object.entries(built).map(([name, digest]) => ['dist/' + name, digest]));
  const executableSha256 = await fileHash(path.join(packagedRoot, executableName));
  const protectedBefore = await Promise.all([protectedDatabase, ...sources].map(fileHash));
  assert.notEqual(protectedBefore[1], protectedBefore[2], 'two distinct originals are required');
  const resultFile = path.join(evidenceOut, 'ui-business.json'), uiRoot = path.join(evidenceOut, 'ui/business');
  assert(!await exists(resultFile) && !await exists(uiRoot), 'existing business evidence is never overwritten');
  await mkdir(path.dirname(uiRoot), { recursive: true }); await mkdir(uiRoot); await mkdir(managedTemp);
  const appData = path.join(managedTemp, 'appdata'), profile = path.join(appData, 'green-circle-map-manager-user-v1');
  const runtime = path.join(profile, 'app_data'), databaseFile = path.join(runtime, 'database/green-circle.db');
  const performanceFile = path.join(uiRoot, 'performance.jsonl');
  const result = { schemaVersion: 2, status: 'FAIL', gitCommit, buildFiles, executableSha256, errors: [],
    packageBinding: { rule: 'electron direct .js/.cjs members; complete renderer tree; Electron debug maps stay out of public package', shippedFiles: shipped,
      excludedBuildFiles: Object.fromEntries(Object.entries(built).filter(([name]) => !Object.hasOwn(expectedShipped, name))) },
    startedAt: new Date().toISOString(), capturedThemes: [], screenshots: [],
    nativeAutomaticRelaunch: false, restartMode: 'application-request-observed-owned-relaunch',
    scope: 'Fresh isolated profile; real shipped EXE/parser/UI; two source maps only. Controlled relaunch verifies restore and same-profile reopening, not the native relaunch scheduler.',
    steps: Object.fromEntries(stepNames.map(name => [name, { passed: false, proofFiles: [] }])) };
  const state = { app: null, maps: [], launches: [], backup: null, timeout: Number(options['timeout-ms'] ?? 1800000) };
  assert(Number.isSafeInteger(state.timeout) && state.timeout >= 60000 && state.timeout <= 7200000, 'timeout must be between one minute and two hours');
  const relative = file => { assert(inside(evidenceOut, file)); return path.relative(evidenceOut, file).replaceAll('\\', '/'); };
  const proof = async (name, data) => { const file = path.join(uiRoot, name + '.json'); await writeFile(file, JSON.stringify({ gitCommit, observedAt: new Date().toISOString(), ...data }, null, 2) + '\n', { flag: 'wx' }); return relative(file); };
  const step = async (name, details) => { const proofFile = await proof(name, details); result.steps[name] = { passed: true, ...details.gate, proofFiles: [proofFile] }; await writeFile(resultFile, JSON.stringify(result, null, 2) + '\n'); console.log(JSON.stringify({ event: 'step-passed', name })); };
  const c = { sourceRoot, packagedRoot, evidenceOut, managedTemp, sources, protectedBefore, executableName, appData, profile, runtime, databaseFile, performanceFile, result, state, proof, step, relative };
  c.events = () => readEvents(performanceFile);
  c.nav = route => state.app.page.locator(`[data-route="${route}"]`).first().click();
  c.open = async label => {
    const output = path.join(uiRoot, 'process-' + label); await mkdir(output);
    const app = await launchPackagedApp(packagedRoot, output, appData, { executableName, disableHardwareAcceleration: false, mainInspector: true, performanceFile }); state.app = app;
    app.page.setDefaultTimeout(120000); app.page.on('pageerror', error => result.errors.push(error.message));
    await app.page.waitForFunction(() => Boolean(window.desktopApi));
    const isolation = await app.evaluate(({ app }) => ({ appData: app.getPath('appData'), userData: app.getPath('userData'), executable: process.execPath, pid: process.pid }));
    assert(same(isolation.appData, appData) && same(isolation.userData, profile) && same(isolation.executable, path.join(packagedRoot, executableName)), 'owned process must use exact isolated profile and EXE');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 960));
    state.launches.push({ label, ...isolation }); return app;
  };
  c.close = async () => { if (state.app) { await state.app.close(); state.app = null; } };
  try {
    await writeFile(path.join(managedTemp, 'harness-owner.json'), JSON.stringify({ purpose: 'final isolated business QA', gitCommit, lifecycle, evidenceOut, packagedRoot, appData }, null, 2));
    await c.open('initial');
    await verifyImportAndDetails(c);
    await verifyComparisonsAndReuse(c);
    await verifyThemesAndPrepareBackup(c);
    await verifyDeleteAndRestore(c);
    assert.deepEqual(result.errors, []); assert(stepNames.every(name => result.steps[name].passed));
    result.status = 'PASS';
  } catch (error) {
    result.errors.push(error.stack ?? String(error));
    if (state.app) {
      await state.app.page.screenshot({ path: path.join(uiRoot, 'failure.png') }).catch(() => {});
      await proof('failure-observation', { bodyExcerpt: (await state.app.page.locator('body').innerText().catch(() => '')).slice(0, 12000) }).catch(() => {});
    }
  } finally {
    try { await c.close(); } catch (error) { result.errors.push('Owned process cleanup: ' + String(error)); result.status = 'FAIL'; }
    let after = [];
    try { after = await Promise.all([protectedDatabase, ...sources].map(fileHash)); }
    catch (error) { result.errors.push('Protected input verification failed: ' + String(error)); result.status = 'FAIL'; }
    result.protectedInputsUnchanged = JSON.stringify(after) === JSON.stringify(protectedBefore);
    if (!result.protectedInputsUnchanged) { result.errors.push('Protected original inputs changed'); result.status = 'FAIL'; }
    try {
      if (JSON.stringify(await treeFiles(buildRoot)) !== JSON.stringify(built) || JSON.stringify(await treeFiles(path.join(packagedRoot, 'resources/app/dist'))) !== JSON.stringify(shipped)) throw new Error('Frozen build changed during verification');
      assert.equal(await fileHash(path.join(packagedRoot, executableName)), executableSha256, 'shipped EXE changed during QA');
      assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: sourceRoot, encoding: 'utf8', windowsHide: true }).trim(), gitCommit, 'frozen commit changed during QA');
    } catch (error) { result.errors.push(String(error)); result.status = 'FAIL'; }
    result.protectedProof = await proof('protected-inputs', { inputs: [protectedDatabase, ...sources].map((file, index) => ({ role: index === 0 ? 'database' : 'map', path: file, beforeSha256: protectedBefore[index], afterSha256: after[index] })), launches: state.launches, originalsUntouched: result.protectedInputsUnchanged });
    result.finishedAt = new Date().toISOString();
    await writeFile(resultFile, JSON.stringify(result, null, 2) + '\n');
    await writeFile(path.join(evidenceOut, 'ui-business.exit'), result.status === 'PASS' ? '0\n' : '1\n');
  }
  console.log(JSON.stringify({ status: result.status, resultFile, errors: result.errors }));
  return result.status === 'PASS' ? 0 : 1;
}

async function unwrap(response) { assert(response?.ok, JSON.stringify(response)); return response.data; }
async function readStatuses(c) { return unwrap(await c.state.app.page.evaluate(() => window.desktopApi.mapArtifacts.listStatuses())); }
async function readTasks(c) {
  return unwrap(await c.state.app.page.evaluate(() => { if (typeof window.desktopApi.mapArtifacts.listTasks !== 'function') throw new Error('Actual map task audit API is required'); return window.desktopApi.mapArtifacts.listTasks(); }));
}
async function verifyImportAndDetails(c) {
  const { state, sources, protectedBefore } = c, before = await state.app.page.evaluate(() => window.desktopApi.maps.list());
  assert.equal(before.length, 0, 'fresh profile must begin with zero user maps');
  const imports = [], summaries = [];
  for (let index = 0; index < sources.length; index++) {
    await c.nav('maps'); const source = sources[index];
    await state.app.evaluate(({ dialog }, file) => { globalThis.__gcFinalPicker = dialog.showOpenDialog; dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, source);
    let map, submittedChoice = false;
    try {
      await state.app.page.getByRole('button', { name: '一键添加地图', exact: true }).click();
      map = await waitFor('normal visible map import', async () => {
        const error = state.app.page.locator('.add-map-control [role="alert"],[role="dialog"] [role="alert"]'); if (await error.count()) throw new Error(await error.first().innerText());
        const choice = state.app.page.getByRole('dialog', { name: '发现同名地图' });
        if (!submittedChoice && await choice.count()) { await choice.getByRole('button', { name: '作为旧地图的新版本', exact: true }).click(); submittedChoice = true; }
        return (await state.app.page.evaluate(() => window.desktopApi.maps.list())).find(item => item.fileHash === protectedBefore[index + 1]);
      });
    } finally { await state.app.evaluate(({ dialog }) => { dialog.showOpenDialog = globalThis.__gcFinalPicker; delete globalThis.__gcFinalPicker; }); }
    assert(inside(c.runtime, map.dataDirectory) && inside(map.dataDirectory, map.repositoryFilePath));
    assert.equal(await fileHash(map.repositoryFilePath), protectedBefore[index + 1]);
    imports.push({ source, mapId: map.id, fileHash: map.fileHash, at: Date.now(), normalVisibleImport: true });
    const status = await waitFor('standalone parser and catalog for ' + map.id, async () => {
      const current = (await readStatuses(c)).find(item => item.mapId === map.id);
      assert(current?.status !== 'failed', JSON.stringify(current));
      if (['ready', 'needs_review'].includes(current?.status)) {
        const tasks = await readTasks(c);
        if (!tasks.some(task => task.mapId === map.id && task.status.pending > 0)) return current;
      }
      return false;
    }, state.timeout);
    const refreshed = (await state.app.page.evaluate(() => window.desktopApi.maps.list())).find(item => item.id === map.id);
    const manifestFile = path.join(refreshed.dataDirectory, 'artifacts/manifest.json'), manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
    assert.equal(manifest.mapId, map.id); assert.equal(manifest.mapSha256, map.fileHash);
    summaries.push({ ...status, manifestSha256: await fileHash(manifestFile), standaloneParserVersion: manifest.parserVersion }); state.maps.push(refreshed);
  }
  const after = await state.app.page.evaluate(() => window.desktopApi.maps.list()); assert.equal(after.length, 2);
  assert.deepEqual(after.map(item => item.fileHash).sort(), protectedBefore.slice(1).sort());
  await c.step('emptyImport', { gate: { beforeMapCount: before.length, afterMapCount: after.length }, imports, beforeIds: before.map(item => item.id), afterIds: after.map(item => item.id) });
  await delay(500); const events = await c.events();
  assert(jobCounts(events).parserJobs >= 2, 'two actual standalone parser completions must be observed in this fresh run');
  const views = [];
  for (const [route, category] of [['hero-towers', '英雄塔'], ['growth-towers', '成长塔']]) {
    await c.nav(route);
    await state.app.page.locator('.tower-toolbar select').selectOption(state.maps[1].id);
    await state.app.page.locator('.tower-catalog-section[aria-busy="false"]').waitFor();
    const card = state.app.page.locator('.tower-model-card[data-record-state="ready"]').first(); await card.waitFor();
    const name = await card.getAttribute('aria-label'), towerId = await card.getAttribute('data-tower-id'); await card.click();
    const dialog = state.app.page.getByRole('dialog', { name: category + '详情', exact: true }); await dialog.waitFor();
    await dialog.locator('.player-profile-body[aria-busy="false"]').waitFor();
    assert.equal(await dialog.locator('[role="alert"]').count(), 0, 'actual detail must have loaded without a profile error');
    const text = await dialog.locator('.player-profile-body').innerText(); assert(text.trim().length > 80, 'actual populated detail required');
    const image = path.join('ui/business', route + '-detail.png').replaceAll('\\', '/');
    await state.app.page.screenshot({ path: path.join(c.evidenceOut, image) });
    views.push({ category, mapId: state.maps[1].id, towerId, name, textSha256: sha(text), textExcerpt: text.slice(0, 1800), screenshot: image });
    await dialog.getByRole('button', { name: '关闭详情', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
  }
  await c.step('parsedDetails', { gate: { readyMaps: summaries.length, detailViews: views.length }, summaries, views, actualParserJobs: jobCounts(events).parserJobs, parserEvidence: events.filter(e => e.stage === 'parser.result_manifest') });
}

async function readyComparison(c, expectedIdentity) {
  return waitFor('visible verified comparison', async () => {
    const page = c.state.app.page, errors = page.locator('.comparison-page [role="alert"]');
    if (await errors.count()) throw new Error(await errors.first().innerText());
    const identity = await page.locator('.comparison-page').getAttribute('data-result-identity');
    if (!identity || expectedIdentity && identity !== expectedIdentity) return false;
    const busy = await page.getByRole('button', { name: '开始对比', exact: true }).isEnabled().catch(() => false);
    const loading = await page.locator('.comparison-page').innerText();
    if (!busy || /正在核对资料是否仍适用|正在读取已有对比结果/u.test(loading)) return false;
    assert.match(identity, /^[a-f0-9]{64}$/u); return identity;
  }, c.state.timeout);
}
async function selectedPair(c, a, b) {
  await c.nav('comparison'); await c.state.app.page.locator('.comparison-controls[aria-busy="false"]').waitFor();
  await c.state.app.page.locator('#current-map').selectOption(b); await c.state.app.page.locator('#baseline-map').selectOption(a);
  assert.equal(await c.state.app.page.locator('#baseline-map').inputValue(), a); assert.equal(await c.state.app.page.locator('#current-map').inputValue(), b);
}
async function verifyComparisonsAndReuse(c) {
  const { state } = c, reports = [];
  for (const [direction, a, b] of [['forward', state.maps[0], state.maps[1]], ['reverse', state.maps[1], state.maps[0]]]) {
    await selectedPair(c, a.id, b.id);
    const input = { baselineMapId: a.id, currentMapId: b.id };
    const cached = await unwrap(await state.app.page.evaluate(value => window.desktopApi.comparison.getCached(value), input));
    assert.equal(cached, null, 'this fresh directed pair must not reuse an old report');
    const startEvents = await c.events();
    await state.app.page.getByRole('button', { name: '开始对比', exact: true }).click();
    const identity = await readyComparison(c); await delay(500);
    const actual = await unwrap(await state.app.page.evaluate(value => window.desktopApi.comparison.getCached(value), input));
    assert(actual && actual.resultIdentity === identity && actual.summary, 'visible report must match the newly computed saved report');
    const newJobs = jobCounts((await c.events()).slice(startEvents.length)).comparisonJobs; assert.equal(newJobs, 1, 'exactly one real computation for each visible Start action');
    reports.push({ direction, ...input, resultIdentity: identity, summary: actual.summary, baselineLabel: actual.baselineLabel, currentLabel: actual.currentLabel,
      originalCoverage: actual.commonFactComparison?.knownCoverage ?? null, freshComparisonJobs: newJobs,
      overview: (await state.app.page.locator('.comparison-overview').first().innerText()).slice(0, 4000) });
  }
  assert.notEqual(reports[0].resultIdentity, reports[1].resultIdentity);
  await c.step('compareForwardReverse', { gate: { forwardComparisons: 1, reverseComparisons: 1 }, reports });
  state.reports = reports;
  await selectedPair(c, state.maps[0].id, state.maps[1].id); await readyComparison(c, reports[0].resultIdentity);
  await c.close(); const beforeRestartEvents = (await c.events()).length;
  const priorPid = state.launches.at(-1).pid; await c.open('restart-reuse'); assert.notEqual(state.app.pid, priorPid);
  const statuses = await readStatuses(c); assert(statuses.length === 2 && statuses.every(item => ['ready', 'needs_review'].includes(item.status)));
  await c.nav('comparison');
  await state.app.page.locator('.comparison-controls[aria-busy="false"]').waitFor();
  assert.equal(await state.app.page.locator('#baseline-map').inputValue(), state.maps[0].id);
  assert.equal(await state.app.page.locator('#current-map').inputValue(), state.maps[1].id);
  await readyComparison(c, reports[0].resultIdentity);
  await selectedPair(c, state.maps[1].id, state.maps[0].id); await readyComparison(c, reports[1].resultIdentity);
  const tasks = await readTasks(c); assert.equal(tasks.length, 0, 'no parser workflow may start during the new process reuse window');
  await delay(1000); const reuseEvents = (await c.events()).slice(beforeRestartEvents), counts = jobCounts(reuseEvents);
  assert.equal(counts.parserJobs, 0); assert.equal(counts.comparisonJobs, 0);
  await c.step('restartReuse', { gate: { restarted: true, ...counts }, priorPid, newPid: state.app.pid, statuses, tasks,
    reusedIdentities: reports.map(report => report.resultIdentity), observations: reuseEvents, proofScope: 'No visible Start/Parse action; both completed directed reports restored by current source fingerprint checks.' });
}

export async function layoutObservation(page) {
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
  return page.evaluate(() => {
    const visible = element => { const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth; };
    const missingImages = Array.from(document.images).filter(visible).filter(image => !image.complete || image.naturalWidth === 0).map(image => ({ src: image.currentSrc || image.src, alt: image.alt }));
    const workspaces = Array.from(document.querySelectorAll('.workbench-content,.workbench-workspace,.page')).filter(visible);
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(visible);
    return { theme: document.documentElement.dataset.theme, missingImages,
      pageOverflow: document.documentElement.scrollWidth > innerWidth + 2,
      workspaceOverflow: workspaces.some(element => element.scrollWidth > element.clientWidth + 2),
      dialogOverflow: dialogs.some(element => { const b = element.getBoundingClientRect(); return b.left < -2 || b.right > innerWidth + 2 || b.top < -2 || b.bottom > innerHeight + 2 || element.scrollWidth > element.clientWidth + 2; }),
      viewport: { width: innerWidth, height: innerHeight }, visibleImageCount: Array.from(document.images).filter(visible).length,
      geometry: { pageWidth: document.documentElement.scrollWidth, workspaceWidths: workspaces.map(element => ({ className: element.className, content: element.scrollWidth, client: element.clientWidth })) } };
  });
}
async function deleteButton(c, map) {
  const page = c.state.app.page, name = '删除地图：' + map.name;
  const direct = page.getByRole('button', { name, exact: true });
  if (await direct.count() === 1) return direct;
  // Two different versions may have the same filename/name. Identify the actual
  // rendered row/card by its visible source-identity drawer, without mutating DOM.
  const record = page.locator('.tech-asset-record,.fantasy-map-volume,.maps-table tbody tr').filter({ hasText: map.fileHash });
  assert.equal(await record.count(), 1, 'unique rendered map file identity required');
  return record.getByRole('button', { name, exact: true });
}
async function verifyThemesAndPrepareBackup(c) {
  const { state, result } = c;
  for (const theme of ['minimal', 'technology', 'anime']) {
    await c.nav('settings'); await state.app.page.locator('.theme-option-' + theme).click();
    await state.app.page.waitForFunction(expected => document.documentElement.dataset.theme === expected, theme);
    await c.nav('maps');
    await (await deleteButton(c, state.maps[0])).click();
    const dialog = state.app.page.getByRole('dialog', { name: '删除地图及其数据', exact: true }); await dialog.waitFor();
    const observed = await layoutObservation(state.app.page);
    const screenshot = 'ui/business/theme-' + theme + '-delete-confirmation.png';
    await state.app.page.screenshot({ path: path.join(c.evidenceOut, screenshot) });
    result.screenshots.push({ path: screenshot, ...observed });
    assert.equal(observed.theme, theme); assert.deepEqual(observed.missingImages, []);
    assert(!observed.pageOverflow && !observed.workspaceOverflow && !observed.dialogOverflow, 'actual screenshot layout has overflow: ' + theme);
    result.capturedThemes.push(theme);
    await dialog.getByRole('button', { name: '取消', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
  }
  await c.proof('theme-layouts', { screenshots: result.screenshots });
  await c.nav('backup');
  const before = await unwrap(await state.app.page.evaluate(() => window.desktopApi.backup.list())); assert.equal(before.backups.length, 0, 'new profile must not reuse an old backup');
  await state.app.page.getByRole('button', { name: '立即完整备份', exact: true }).click();
  const created = await waitFor('real complete backup', async () => {
    const error = state.app.page.locator('.backup-page [role="alert"]'); if (await error.count()) throw new Error(await error.first().innerText());
    const inventory = await unwrap(await state.app.page.evaluate(() => window.desktopApi.backup.list()));
    return inventory.backups.length === 1 && await state.app.page.getByRole('button', { name: '立即完整备份', exact: true }).isEnabled().catch(() => false) ? inventory.backups[0] : false;
  }, state.timeout);
  const directory = path.join(c.runtime, 'backups', created.id); assert(inside(c.runtime, directory)); await plain(directory);
  const manifestFile = path.join(directory, 'manifest.json'), manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  assert.equal(manifest.id, created.id); assert.equal(manifest.schemaVersion, 1);
  assert.equal(await fileHash(path.join(directory, 'green-circle.db')), manifest.databaseSha256);
  const mapFiles = await treeFiles(path.join(directory, 'maps'));
  const expectedFiles = Object.fromEntries(manifest.files.map(file => { assert(inside(path.join(directory, 'maps'), path.join(directory, 'maps', file.path)), 'backup member escaped'); return [file.path.replaceAll('\\', '/'), file.sha256]; }));
  assert.equal(Object.keys(expectedFiles).length, manifest.files.length, 'duplicate backup paths'); assert.deepEqual(mapFiles, expectedFiles, 'full backup file manifest must match every saved map artifact');
  const database = databaseProof(path.join(directory, 'green-circle.db'));
  assert.deepEqual(database, databaseProof(c.databaseFile), 'the successful real backup must represent current logical database contents');
  assert.deepEqual(await treeFiles(path.join(c.runtime, 'maps')), mapFiles, 'complete maps tree must match actual backup');
  const createdProof = await c.proof('backup-created', { backup: created, manifestSha256: await fileHash(manifestFile), database, maps: treeProof(mapFiles), mapsBefore: state.maps.map(map => ({ id: map.id, sha256: map.fileHash })), fullArtifactsIncluded: true, sourceTreesTemporarilyRemoved: false });
  state.backup = { record: created, directory, manifest, mapFiles, database, createdProof };
}

export function deletionDatabaseCounts(databaseFile, mapId, targets) {
  const db = new DatabaseSync(databaseFile, { readOnly: true });
  try {
    const rows = {};
    rows.maps = db.prepare('SELECT COUNT(*) AS n FROM maps WHERE id = ?').get(mapId).n;
    for (const table of ['growth_towers', 'hero_towers', 'data_snapshots', 'battle_records']) rows[table] = db.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE map_id = ?').get(mapId).n;
    const placeholders = targets.map(() => '?').join(',');
    const comparisons = db.prepare(`SELECT COUNT(*) AS n FROM comparison_results WHERE left_target_id IN (${placeholders}) OR right_target_id IN (${placeholders})`).get(...targets, ...targets).n;
    return { rows, recordsRemaining: Object.values(rows).reduce((sum, n) => sum + n, 0), comparisonsRemaining: comparisons };
  } finally { db.close(); }
}
async function deleteOwnedFilesRemaining(c, map) {
  let count = await exists(map.dataDirectory) ? Object.keys(await treeFiles(map.dataDirectory)).length : 0;
  if (await exists(map.dataDirectory)) count = Math.max(1, count); // A surviving empty managed directory is still a failed deletion.
  const intake = path.join(c.runtime, 'maps/.coverage-intake');
  if (await exists(intake)) for (const name of await readdir(intake)) {
    if (name === 'blobs') continue;
    const manifest = path.join(intake, name, 'manifest.json');
    if (await exists(manifest) && JSON.parse(await readFile(manifest, 'utf8')).mapId === map.id) count++;
  }
  const journalRoot = path.join(c.runtime, '.map-deletions');
  if (await exists(journalRoot)) for (const name of await readdir(journalRoot)) {
    const journal = path.join(journalRoot, name, 'journal.json');
    if (await exists(journal) && JSON.parse(await readFile(journal, 'utf8')).mapId === map.id) count++;
  }
  return count;
}
async function verifyDeleteAndRestore(c) {
  const { state } = c, target = state.maps[0], other = state.maps[1];
  const originalBefore = await Promise.all(c.sources.map(fileHash)), otherBefore = await treeFiles(other.dataDirectory);
  const db = new DatabaseSync(c.databaseFile, { readOnly: true }); let targets, mapIds;
  try {
    targets = [target.id, ...db.prepare('SELECT id FROM growth_towers WHERE map_id = ? UNION SELECT id FROM hero_towers WHERE map_id = ?').all(target.id, target.id).map(row => row.id)];
    mapIds = db.prepare('SELECT id FROM maps').all().map(row => row.id);
  } finally { db.close(); }
  const cacheKeys = new Set(mapIds.flatMap(id => [sha(JSON.stringify([target.id, id])) + '.json.gz', sha(JSON.stringify([id, target.id])) + '.json.gz']));
  await c.nav('maps'); await (await deleteButton(c, target)).click();
  const confirmation = state.app.page.getByRole('dialog', { name: '删除地图及其数据', exact: true }); await confirmation.waitFor();
  const confirmationText = await confirmation.innerText(); assert(confirmationText.includes('原始地图') && confirmationText.includes('备份'));
  await confirmation.getByRole('button', { name: '确认删除', exact: true }).click();
  await confirmation.waitFor({ state: 'hidden', timeout: state.timeout });
  const after = await state.app.page.evaluate(() => window.desktopApi.maps.list()); assert.deepEqual(after.map(map => map.id), [other.id]);
  const hidden = await state.app.page.evaluate(() => window.desktopApi.maps.listArchived()); assert(!hidden.some(map => map.id === target.id));
  const counts = deletionDatabaseCounts(c.databaseFile, target.id, targets); assert.equal(counts.recordsRemaining, 0);
  const filesRemaining = await deleteOwnedFilesRemaining(c, target); assert.equal(filesRemaining, 0, 'normal deletion must finish its owned file cleanup');
  const cacheDirectory = path.join(c.runtime, 'cache/comparisons');
  const relatedCaches = await exists(cacheDirectory) ? (await readdir(cacheDirectory)).filter(name => cacheKeys.has(name)) : [];
  assert.equal(relatedCaches.length, 0); assert.equal(counts.comparisonsRemaining, 0);
  assert.deepEqual(await treeFiles(other.dataDirectory), otherBefore); assert.deepEqual(await Promise.all(c.sources.map(fileHash)), originalBefore);
  const options = await unwrap(await state.app.page.evaluate(() => window.desktopApi.comparison.listMaps())); assert(!options.some(option => option.mapId === target.id));
  await c.nav('comparison'); await state.app.page.locator('.comparison-controls[aria-busy="false"]').waitFor();
  assert.equal(await state.app.page.locator(`#baseline-map option[value="${target.id}"],#current-map option[value="${target.id}"]`).count(), 0);
  assert.equal(await state.app.page.locator('.comparison-page').getAttribute('data-result-identity'), null);
  await c.step('delete', { gate: { recordsRemaining: 0, managedFilesRemaining: 0, comparisonsRemaining: 0, originalFilesUnchanged: true, otherMapsUnchanged: true }, target: { id: target.id, sha256: target.fileHash }, databaseCounts: counts, relatedCaches, managedFilesRemaining: filesRemaining,
    originalsBefore: originalBefore, originalsAfter: await Promise.all(c.sources.map(fileHash)), otherBefore: treeProof(otherBefore), otherAfter: treeProof(await treeFiles(other.dataDirectory)), confirmationText, visibleMaps: after.map(map => map.id), archivedIds: hidden.map(map => map.id) });
  await restoreRealBackup(c, { mutatedMapCount: after.length, deletedMapId: target.id });
}

async function restoreRealBackup(c, mutation) {
  const { state } = c, backup = state.backup; assert(backup, 'a current successful complete backup is required');
  await c.nav('backup');
  const row = state.app.page.locator('.backup-row').filter({ hasText: backup.record.id }); assert.equal(await row.count(), 1);
  await row.getByRole('button', { name: '恢复', exact: true }).click();
  const dialog = state.app.page.getByRole('dialog', { name: '确认恢复备份', exact: true }); await dialog.waitFor();
  const previousPid = state.app.pid, requestFile = await state.app.armControlledRelaunch();
  await dialog.getByRole('button', { name: '确认恢复并重启', exact: true }).click();
  let exit; const restoringSince = Date.now();
  const restoreProgress = setInterval(() => console.log(JSON.stringify({ event: 'waiting', label: 'real restore and owned application exit', elapsedMs: Date.now() - restoringSince })), 30000);
  try { exit = await state.app.waitForExit({ timeoutMs: state.timeout }); }
  finally { clearInterval(restoreProgress); }
  assert.equal(exit.exitCode, 0); assert.equal(exit.signalCode, null);
  const request = JSON.parse(await readFile(requestFile, 'utf8')); assert.equal(request.pid, previousPid);
  assert.equal(request.nativeAutomaticRelaunch, false); assert.equal(request.restartMode, 'application-request-observed-owned-relaunch');
  assert(same(request.appData, c.appData) && same(request.userData, c.profile), 'real application relaunch request belongs to the isolated profile');
  await c.close(); await c.open('after-real-restore'); assert.notEqual(state.app.pid, previousPid);
  const actualMaps = await state.app.page.evaluate(() => window.desktopApi.maps.list());
  assert.deepEqual(actualMaps.map(map => [map.id, map.fileHash]).sort(), state.maps.map(map => [map.id, map.fileHash]).sort());
  const database = databaseProof(c.databaseFile); assert.deepEqual(database, backup.database, 'restored logical database contents must equal the actual valid backup');
  const mapFiles = await treeFiles(path.join(c.runtime, 'maps')); assert.deepEqual(mapFiles, backup.mapFiles, 'all restored source files and artifacts must equal the full backup');
  const statuses = await readStatuses(c); assert.equal(statuses.length, 2); assert(statuses.every(status => ['ready', 'needs_review'].includes(status.status)));
  const inventory = await unwrap(await state.app.page.evaluate(() => window.desktopApi.backup.list()));
  const rescue = inventory.backups.filter(record => record.id !== backup.record.id); assert(rescue.length >= 1, 'restore must create a real rescue backup before changing the database');
  await c.nav('maps'); assert.equal(await state.app.page.getByRole('button', { name: /^删除地图：/u }).count(), 2);
  await state.app.page.screenshot({ path: path.join(c.evidenceOut, 'ui/business/after-real-restore.png') });
  await c.step('backupRestore', { gate: { restarted: true, backupMatches: true }, backupId: backup.record.id, createdProof: backup.createdProof, mutation,
    request, requestProof: c.relative(requestFile), exit, oldPid: previousPid, newPid: state.app.pid,
    nativeAutomaticRelaunch: false, restartMode: request.restartMode, restoredMapIds: actualMaps.map(map => map.id),
    restoredDatabase: database, restoredMaps: treeProof(mapFiles), statuses, rescueBackups: rescue.map(record => ({ id: record.id, databaseSha256: record.databaseSha256, mapFileCount: record.mapFileCount })) });
  c.result.steps.backupRestore.proofFiles.push(backup.createdProof, c.relative(requestFile));
}

if (process.argv[1] && same(fileURLToPath(import.meta.url), process.argv[1])) {
  try { process.exitCode = await main(); }
  catch (error) { console.error(error.stack ?? String(error)); process.exitCode = 1; }
}
