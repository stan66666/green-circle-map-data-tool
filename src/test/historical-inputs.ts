import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync,mkdirSync,readFileSync,realpathSync} from 'node:fs';
import type {MapComparisonReport} from '../modules/comparison/types/comparison.js';

const canonical = (value: string) => {
  const resolved = realpathSync.native(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};
const ownerRoot = () => path.resolve(process.env.GREEN_CIRCLE_TEST_WORKSPACE_ROOT ?? '.');

/** Historical integration inputs are an explicit restoration, never the user's live library. */
export function historicalDatabasePath(): string {
  const supplied = process.env.GREEN_CIRCLE_TEST_DATABASE;
  if (!supplied) throw new Error('历史集成测试需要显式 GREEN_CIRCLE_TEST_DATABASE；请先在托管 TEMP 恢复已登记历史输入。不得使用空的正式业务库代替，也不得把未运行记为通过。');
  const file = path.resolve(supplied);
  if (!existsSync(file)) throw new Error(`历史测试数据库不存在：${file}`);
  for (const live of [path.join(ownerRoot(), 'app_data/database/green-circle.db'), path.resolve('app_data/database/green-circle.db')]) {
    if (existsSync(live) && canonical(file) === canonical(live)) throw new Error('历史测试禁止使用正式运行库（含大小写及目录链接别名）');
  }
  return file;
}

export function historicalMapsDirectory(): string {
  const supplied = process.env.GREEN_CIRCLE_TEST_MAPS;
  if (!supplied) throw new Error('历史资料测试需要显式 GREEN_CIRCLE_TEST_MAPS，指向恢复后的托管 TEMP/maps；不读取正式地图库。');
  const directory = path.resolve(supplied);
  if (!existsSync(directory)) throw new Error(`历史资料目录不存在：${directory}`);
  for (const live of [path.join(ownerRoot(), 'app_data/maps'), path.resolve('app_data/maps')]) {
    if (existsSync(live) && canonical(directory) === canonical(live)) throw new Error('历史测试禁止使用正式地图库（含大小写及目录链接别名）');
  }
  return directory;
}

interface Parser53Inputs {
  schemaVersion: number;
  workspacePath: string;
  databasePath: string;
  databaseSha256: string;
  mapsDirectory: string;
  maps: Array<{mapId: string; sourceSha256: string; manifestSha256: string}>;
}

const digest = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** A separate historical epoch: it never changes the default parser52 inputs. */
function parser53Inputs(): Parser53Inputs {
  const supplied = process.env.GREEN_CIRCLE_TEST_PARSER53_INPUTS;
  if (!supplied) throw new Error('53期历史合同需要显式 GREEN_CIRCLE_TEST_PARSER53_INPUTS，指向已校验的受管 inputs.json；不得混用52期资料。');
  const file = path.resolve(supplied);
  const descriptor = JSON.parse(readFileSync(file, 'utf8')) as Parser53Inputs;
  const workspace = canonical(descriptor.workspacePath);
  const managed = canonical(path.join(ownerRoot(), '.packaging/work/managed'));
  const workspaceId = path.basename(path.dirname(workspace));
  const marker = JSON.parse(readFileSync(path.join(path.dirname(workspace), '.lifecycle.json'), 'utf8'));
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/u.test(workspaceId)
    || marker.schemaVersion !== 1 || marker.kind !== 'TEMP' || marker.workspaceId !== workspaceId
    || !['running', 'ready', 'failed', 'succeeded'].includes(marker.state)
    || descriptor.schemaVersion !== 1 || workspace !== canonical(path.join(managed, workspaceId, 'data'))
    || canonical(path.dirname(file)) !== workspace
    || canonical(descriptor.mapsDirectory) !== canonical(path.join(workspace, 'maps'))
    || canonical(descriptor.databasePath) !== canonical(path.join(workspace, 'history53.db'))
    || digest(descriptor.databasePath) !== descriptor.databaseSha256
    || descriptor.maps.length !== 20 || new Set(descriptor.maps.map(row => row.mapId)).size !== 20) {
    throw new Error('53期历史输入描述符、受管路径或只读数据库身份不符');
  }
  for (const row of descriptor.maps) {
    if (!/^[0-9a-f-]{36}$/u.test(row.mapId)) throw new Error('53期地图ID无效');
    const file = path.join(descriptor.mapsDirectory, row.mapId, 'artifacts/manifest.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    if (digest(file) !== row.manifestSha256 || manifest.parserVersion !== '53'
      || manifest.mapId !== row.mapId || manifest.mapSha256 !== row.sourceSha256) {
      throw new Error(`53期原发布manifest身份不符：${row.mapId}`);
    }
  }
  return descriptor;
}

export function historicalParser53MapsDirectory(): string {
  return parser53Inputs().mapsDirectory;
}

export function historicalParser53DatabasePath(): string {
  return parser53Inputs().databasePath;
}

/** Actually execute frozen parser53 rules, independently of the current service. */
export async function replayHistoricalParser53Entry(): Promise<MapComparisonReport> {
  const descriptor = parser53Inputs();
  const outputDirectory = path.join(descriptor.workspacePath, 'replay-results');
  mkdirSync(outputDirectory, {recursive: true});
  const output = path.join(outputDirectory, `entry-${randomUUID()}.json`);
  await promisify(execFile)(process.execPath, [
    path.resolve('node_modules/tsx/dist/cli.mjs'),
    path.resolve('scripts/analysis/historical53-replay.ts'),
    path.resolve(process.env.GREEN_CIRCLE_TEST_PARSER53_INPUTS!), output,
  ], {cwd: path.resolve('.'), windowsHide: true, timeout: 180_000, maxBuffer: 4 * 1024 * 1024});
  const replay = JSON.parse(readFileSync(output, 'utf8'));
  if (replay.rules?.parserVersion !== '53') throw new Error('历史回放未实际使用冻结53规则');
  return replay.report as MapComparisonReport;
}

/** Preserved independent historical result; this does not replay the current service. */
export function preservedParser53Report(provenance: {sourceReport: string; wholeReportSha256: string}): MapComparisonReport {
  const file = path.resolve(ownerRoot(), provenance.sourceReport);
  if (!canonical(file).startsWith(canonical(path.join(ownerRoot(), 'docs/audits/data-stage-2026-10-11')) + path.sep)
    || digest(file) !== provenance.wholeReportSha256) throw new Error('53期独立原报告整文件SHA不符');
  return JSON.parse(readFileSync(file, 'utf8')) as MapComparisonReport;
}
