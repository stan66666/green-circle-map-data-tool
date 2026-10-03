import { ensureRootReceipt, beginProcess, finishProcess } from './coverage-ledger-service.js';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import type {
  MapArtifactRunInput,
  MapArtifactRunner,
} from '../types/map-artifact.js';

interface RunProcessOptions {
  cwd: string;
  shell: false;
  windowsHide: true;
  timeout: number;
  maxBuffer: number;
}

type RunProcess = (
  command: string,
  args: string[],
  options: RunProcessOptions,
) => Promise<{ stdout: string; stderr: string }>;

interface PythonMapArtifactRunnerDependencies {
  pythonExecutable: string;
  scriptPath?: string;
  runProcess?: RunProcess;
}

const execFileAsync = promisify(execFile);

function parserPath(value: string, scriptPath?: string): string {
  return !scriptPath && process.platform === 'win32' ? path.toNamespacedPath(value) : value;
}

async function defaultRunProcess(
  command: string,
  args: string[],
  options: RunProcessOptions,
): Promise<{ stdout: string; stderr: string }> {
  const result = await execFileAsync(command, args, {
    ...options,
    encoding: 'utf8',
  });
  return { stdout: String(result.stdout), stderr: String(result.stderr) };
}

function isManifest(value: unknown): value is MapArtifactManifest {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as Partial<MapArtifactManifest>;
  return (
    typeof manifest.mapId === 'string' &&
    typeof manifest.mapSha256 === 'string' &&
    typeof manifest.parserVersion === 'string' &&
    typeof manifest.profileSchemaVersion === 'number' &&
    (manifest.status === 'ready' || manifest.status === 'needs_review') &&
    Boolean(manifest.counts) &&
    Boolean(manifest.completeness)
  );
}

function parseManifest(stdout: string): MapArtifactManifest {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .reverse();
  for (const line of lines) {
    try {
      const payload = JSON.parse(line) as { manifest?: unknown };
      if (isManifest(payload.manifest)) return payload.manifest;
    } catch {
      // Continue to the previous line. Some extraction tools may emit progress text.
    }
  }
  throw new Error('地图解析进程没有返回有效结果');
}

export class PythonMapArtifactRunner implements MapArtifactRunner {
  private readonly runProcess: RunProcess;

  constructor(private readonly dependencies: PythonMapArtifactRunnerDependencies) {
    this.runProcess = dependencies.runProcess ?? defaultRunProcess;
  }

  async ensureCoverage(input: MapArtifactRunInput): Promise<void> {
    await ensureRootReceipt(input.outputDirectory, input.mapPath, input.expectedSha256);
    const context = await beginProcess(input.outputDirectory);
    const args = [...(this.dependencies.scriptPath ? [this.dependencies.scriptPath] : []),
      '--map-path', parserPath(input.mapPath, this.dependencies.scriptPath),
      '--output-directory', parserPath(input.outputDirectory, this.dependencies.scriptPath),
      '--expected-sha256', input.expectedSha256, '--map-id', input.mapId, '--coverage-only'];
    try {
      const output = await this.runProcess(this.dependencies.pythonExecutable, args, {
        cwd: path.dirname(this.dependencies.scriptPath ?? this.dependencies.pythonExecutable),
        shell: false, windowsHide: true, timeout: 30 * 60 * 1000, maxBuffer: 16 * 1024 * 1024,
      });
      const lines = output.stdout.trim().split(/\r?\n/);
      if (JSON.parse(lines.at(-1)!).coverage_only !== true) throw new Error('Coverage-only process returned invalid result');
      await finishProcess(context);
    } catch (error) { await finishProcess(context, error); throw error; }
  }

  async run(input: MapArtifactRunInput): Promise<MapArtifactManifest> {
    await ensureRootReceipt(input.outputDirectory, input.mapPath, input.expectedSha256);
    const args = [
      ...(this.dependencies.scriptPath ? [this.dependencies.scriptPath] : []),
      '--map-path',
      parserPath(input.mapPath, this.dependencies.scriptPath),
      '--output-directory',
      parserPath(input.outputDirectory, this.dependencies.scriptPath),
      '--expected-sha256',
      input.expectedSha256,
      '--map-id',
      input.mapId,
      '--map-version',
      input.mapVersion,
      '--parser-version',
      input.parserVersion,
      '--profile-schema-version',
      String(input.profileSchemaVersion),
    ];
    if (input.force) args.push('--force');
    const processContext = await beginProcess(input.outputDirectory);
    try {
    const result = await this.runProcess(
      this.dependencies.pythonExecutable,
      args,
      {
        cwd: this.dependencies.scriptPath
          ? path.dirname(this.dependencies.scriptPath)
          : path.dirname(this.dependencies.pythonExecutable),
        shell: false,
        windowsHide: true,
        timeout: 30 * 60 * 1000,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    const manifest = parseManifest(result.stdout);
    await finishProcess(processContext);
    return manifest;
    } catch (error) {
      await finishProcess(processContext, error);
      throw error;
    }
  }
}
