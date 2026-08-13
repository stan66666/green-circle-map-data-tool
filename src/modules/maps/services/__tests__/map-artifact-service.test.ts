import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import type { MapRecord } from '../../types/map.js';
import { MapArtifactService } from '../map-artifact-service.js';

function mapRecord(dataDirectory: string): MapRecord {
  return {
    id: 'map-1',
    seriesId: 'series-1',
    name: '测试地图',
    version: '1.0',
    filePath: 'C:\\maps\\test.w3x',
    repositoryFilePath: 'C:\\app_data\\maps\\map-1\\source\\test.w3x',
    fileHash: 'a'.repeat(64),
    fileSize: 100,
    fileModifiedAt: '2026-07-14T08:07:48.000Z',
    dataDirectory,
    createdAt: '2026-07-15T00:00:00.000Z',
    updatedAt: '2026-07-15T00:00:00.000Z',
    notes: '',
    deletedAt: null,
  };
}

function manifest(overrides: Partial<MapArtifactManifest> = {}): MapArtifactManifest {
  return {
    schemaVersion: 1,
    profileSchemaVersion: 2,
    parserVersion: 'parser-1',
    mapId: 'map-1',
    mapSha256: 'a'.repeat(64),
    sourceFile: 'test.w3x',
    parsedAt: '2026-07-15T01:00:00.000Z',
    status: 'ready',
    counts: { heroTowers: 34, growthTowers: 17, skills: 100 },
    completeness: {
      towerInventory: true,
      skillText: true,
      skillValues: true,
    },
    ...overrides,
  };
}

async function writeManifest(directory: string, value: MapArtifactManifest): Promise<void> {
  const artifactDirectory = path.join(directory, 'artifacts');
  await mkdir(artifactDirectory, { recursive: true });
  await writeFile(
    path.join(artifactDirectory, 'manifest.json'),
    JSON.stringify(value),
    'utf8',
  );
}

describe('地图解析工件服务', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'green-circle-artifact-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  function createService(run = vi.fn(async () => manifest())) {
    const map = mapRecord(directory);
    const repository = {
      listMaps: () => [map],
      getByIds: (ids: string[]) =>
        new Map(ids.includes(map.id) ? [[map.id, map]] : []),
    };
    const logs: unknown[] = [];
    const service = new MapArtifactService({
      repository,
      runner: { run },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: (entry) => logs.push(entry),
    });
    return { service, run, logs };
  }

  it('拒绝不存在的地图编号', async () => {
    const { service, run } = createService();

    await expect(service.ensureParsed('missing-map')).rejects.toThrow('地图不存在');
    expect(run).not.toHaveBeenCalled();
  });

  it('允许读取和重新解析已经从地图库移除的历史地图', async () => {
    const map = {
      ...mapRecord(directory),
      deletedAt: '2026-07-19T00:00:00.000Z',
    };
    const getByIds = vi.fn(() => new Map([[map.id, map]]));
    const run = vi.fn(async () => manifest());
    const service = new MapArtifactService({
      repository: { listMaps: () => [], getByIds },
      runner: { run },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    await service.ensureParsed(map.id, true);

    expect(getByIds).toHaveBeenCalledWith([map.id], 'withArchived');
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ mapId: map.id }));
  });

  it('复用地图哈希和解析版本都一致的已发布工件', async () => {
    await writeManifest(directory, manifest());
    const { service, run } = createService();

    const status = await service.ensureParsed('map-1');

    expect(run).not.toHaveBeenCalled();
    expect(status).toMatchObject({ mapId: 'map-1', status: 'ready', cacheHit: true });
  });

  it('有效工件会清除上一次失败遗留的状态文件', async () => {
    await writeManifest(directory, manifest());
    const statusPath = path.join(directory, 'parse-status.json');
    await writeFile(
      statusPath,
      JSON.stringify({ status: 'failed', message: '地图解析失败，请重试' }),
      'utf8',
    );
    const { service } = createService();

    await service.listStatuses();

    await expect(readFile(statusPath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('已发布工件和新解析工件都会触发塔目录同步', async () => {
    const map = mapRecord(directory);
    const onArtifactReady = vi.fn(async () => undefined);
    const run = vi.fn(async () => manifest());
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [map],
        getByIds: () => new Map([[map.id, map]]),
      },
      runner: { run },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
      onArtifactReady,
    });
    await writeManifest(directory, manifest());

    await service.ensureParsed(map.id);
    await service.ensureParsed(map.id, true);

    expect(onArtifactReady).toHaveBeenCalledTimes(2);
    expect(onArtifactReady).toHaveBeenNthCalledWith(1, map);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('解析器版本变化时重新运行固定解析入口', async () => {
    await writeManifest(directory, manifest({ parserVersion: 'parser-old' }));
    const { service, run } = createService();

    await service.ensureParsed('map-1');

    expect(run).toHaveBeenCalledWith({
      mapId: 'map-1',
      mapPath: 'C:\\app_data\\maps\\map-1\\source\\test.w3x',
      outputDirectory: directory,
      expectedSha256: 'a'.repeat(64),
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      force: false,
    });
  });

  it('新地图解析完成后把地图内真实版本号写回地图仓库', async () => {
    const map = mapRecord(directory);
    const updateVersion = vi.fn();
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [map],
        getByIds: () => new Map([[map.id, map]]),
        updateVersion,
      },
      runner: { run: vi.fn(async () => manifest({ mapVersion: 'V8.7.4' })) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    const summary = await service.ensureParsed(map.id, true);

    expect(updateVersion).toHaveBeenCalledWith(map.id, 'V8.7.4');
    expect(summary.mapVersion).toBe('V8.7.4');
  });

  it('forwards an explicit reparse request through the runner boundary', async () => {
    await writeManifest(directory, manifest({ status: 'needs_review' }));
    const { service, run } = createService();

    await service.ensureParsed('map-1', true);

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ mapId: 'map-1', force: true }),
    );
  });

  it('旧记录尚未补齐仓库副本时暂时回退到原始路径', async () => {
    const map = { ...mapRecord(directory), repositoryFilePath: null };
    const run = vi.fn(async () => manifest());
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [map],
        getByIds: () => new Map([[map.id, map]]),
      },
      runner: { run },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    await service.ensureParsed(map.id, true);

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ mapPath: 'C:\\maps\\test.w3x' }),
    );
  });

  it('同一地图并发解析只启动一个任务', async () => {
    let resolveRun: ((value: MapArtifactManifest) => void) | undefined;
    const run = vi.fn(
      () =>
        new Promise<MapArtifactManifest>((resolve) => {
          resolveRun = resolve;
        }),
    );
    const { service } = createService(run);

    const first = service.ensureParsed('map-1');
    const second = service.ensureParsed('map-1');
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    resolveRun?.(manifest());

    await expect(first).resolves.toMatchObject({ status: 'ready' });
    await expect(second).resolves.toMatchObject({ status: 'ready' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('解析失败只保存安全中文状态并把内部错误写入日志', async () => {
    const run = vi.fn(async () => {
      throw new Error('SQL C:\\secret\\green-circle.db stack trace');
    });
    const { service, logs } = createService(run);

    await expect(service.ensureParsed('map-1')).rejects.toThrow(
      '地图解析失败，请重试',
    );

    const status = JSON.parse(
      await readFile(path.join(directory, 'parse-status.json'), 'utf8'),
    ) as { status: string; message: string };
    expect(status).toEqual({
      status: 'failed',
      message: '地图解析失败，请重试',
    });
    expect(JSON.stringify(logs)).toContain('green-circle.db');
    expect(JSON.stringify(status)).not.toContain('green-circle.db');
  });
});
