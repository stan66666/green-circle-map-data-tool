import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const scriptPath = path.resolve('scripts/cleanup-project-artifacts.ps1');
const temporaryRoots: string[] = [];

function writeFixture(filePath: string, content = 'fixture'): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, content, 'utf8');
}

function createProjectFixture(): string {
  const projectRoot = mkdtempSync(path.join(tmpdir(), 'green-circle-cleanup-'));
  temporaryRoots.push(projectRoot);
  writeFixture(path.join(projectRoot, 'package.json'), '{}');
  mkdirSync(path.join(projectRoot, 'src'), { recursive: true });
  writeFixture(path.join(projectRoot, '.tmp-build', 'artifact.txt'));
  writeFixture(path.join(projectRoot, '.packaging', 'smoke', 'app.exe'));
  writeFixture(path.join(projectRoot, 'app_data', 'backups', 'protected.db'));

  for (const version of ['1.0.1', '1.0.2', '1.0.3']) {
    const baseName = `无聊的小工具-v${version}-Windows-x64`;
    writeFixture(path.join(projectRoot, '.packaging', 'release', baseName, 'app.exe'));
    writeFixture(path.join(projectRoot, '.packaging', 'release', `${baseName}.zip`));
    writeFixture(path.join(projectRoot, '.packaging', 'release', `${baseName}.zip.sha256.txt`));
  }
  return projectRoot;
}

function runCleanup(projectRoot: string, execute = false): void {
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    scriptPath,
    '-ProjectRoot',
    projectRoot,
    '-KeepReleaseCount',
    '2',
  ];
  if (execute) args.push('-Execute');
  execFileSync('powershell.exe', args, { encoding: 'utf8' });
}

function latestCleanupReport(projectRoot: string): Record<string, unknown> {
  const logDirectory = path.join(projectRoot, 'app_data', 'logs');
  const logName = readdirSync(logDirectory)
    .filter((name) => name.startsWith('project-cleanup-'))
    .sort()
    .at(-1);
  if (!logName) throw new Error('未生成清理日志');
  return JSON.parse(readFileSync(path.join(logDirectory, logName), 'utf8')) as Record<
    string,
    unknown
  >;
}

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('项目安全清理脚本', () => {
  it('默认仅预览，不删除任何候选文件', () => {
    const projectRoot = createProjectFixture();

    runCleanup(projectRoot);

    expect(existsSync(path.join(projectRoot, '.tmp-build', 'artifact.txt'))).toBe(true);
    expect(existsSync(path.join(projectRoot, '.packaging', 'smoke', 'app.exe'))).toBe(true);
    expect(
      existsSync(
        path.join(
          projectRoot,
          '.packaging',
          'release',
          '无聊的小工具-v1.0.1-Windows-x64.zip',
        ),
      ),
    ).toBe(true);
    expect(latestCleanupReport(projectRoot)).toMatchObject({
      mode: 'preview',
      keepReleaseCount: 2,
    });
  }, 30_000);

  it('显式执行时只删除临时产物和过期分享包', () => {
    const projectRoot = createProjectFixture();

    runCleanup(projectRoot, true);

    expect(existsSync(path.join(projectRoot, '.tmp-build'))).toBe(false);
    expect(existsSync(path.join(projectRoot, '.packaging', 'smoke'))).toBe(false);
    expect(
      existsSync(
        path.join(projectRoot, '.packaging', 'release', '无聊的小工具-v1.0.1-Windows-x64'),
      ),
    ).toBe(false);
    expect(
      existsSync(
        path.join(projectRoot, '.packaging', 'release', '无聊的小工具-v1.0.2-Windows-x64'),
      ),
    ).toBe(true);
    expect(
      existsSync(
        path.join(projectRoot, '.packaging', 'release', '无聊的小工具-v1.0.3-Windows-x64'),
      ),
    ).toBe(true);
    expect(existsSync(path.join(projectRoot, 'app_data', 'backups', 'protected.db'))).toBe(true);
    expect(latestCleanupReport(projectRoot)).toMatchObject({
      mode: 'execute',
      keepReleaseCount: 2,
    });
  }, 30_000);
});
