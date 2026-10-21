import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import type { MapRecord } from '../../types/map.js';
import { MapArtifactService } from '../map-artifact-service.js';
import { currentSnapshotRules } from '@/modules/comparison/services/snapshot-identity.js';
import * as snapshotIdentity from '@/modules/comparison/services/snapshot-identity.js';
import storageReaderCompatibility from '../../../../../config/storage-reader-compatibility.json' with {type:'json'};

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
  const result: MapArtifactManifest = {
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
  result.snapshotIdentity = { ...currentSnapshotRules(), parserVersion: result.parserVersion,
    parserConfigVersion: String(result.profileSchemaVersion), sourceSha256: result.mapSha256 };
  return result;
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

async function writeIdentityArtifacts(
  directory: string,
  input: {
    heroes: string[];
    growth: string[];
    classified: string[];
    monsters: string[];
  },
): Promise<void> {
  const artifactDirectory = path.join(directory, 'artifacts');
  await mkdir(path.join(artifactDirectory, 'player_profiles'), { recursive: true });
  await mkdir(path.join(artifactDirectory, 'monsters'), { recursive: true });
  await writeFile(
    path.join(artifactDirectory, 'player_profiles', 'player_profiles.json'),
    JSON.stringify({
      hero_towers: input.heroes.map((towerId) => ({ tower_id: towerId })),
      growth_towers: input.growth.map((towerId) => ({ tower_id: towerId })),
      classified_towers: input.classified.map((towerId) => ({ tower_id: towerId })),
    }),
    'utf8',
  );
  await writeFile(
    path.join(artifactDirectory, 'monsters', 'monster_repository.json'),
    JSON.stringify({
      waves: [{
        waveNumber: 1,
        scenario: 1,
        candidates: input.monsters.map((unitId) => ({ unitId, monsterId: unitId })),
      }],
    }),
    'utf8',
  );
}

describe('地图解析工件服务', () => {
  it('keeps post-parser verification running and cancellable without publishing a completed status',async()=>{
    const map=mapRecord(directory),ready=vi.fn();let rejectValidation!:(e:Error)=>void;
    const service=new MapArtifactService({repository:{listMaps:()=>[map],getByIds:()=>new Map([[map.id,map]])},runner:{run:vi.fn(async()=>manifest()),getTaskStatus:()=>({state:'completed',phase:'安全提交解析结果',elapsedMs:10,timeoutMs:30000,noProgressTimeoutMs:30000,pending:0}),cancel:()=>false},parserVersion:'parser-1',profileSchemaVersion:2,log:()=>{},validateReadyArtifact:()=>new Promise<void>((_resolve,reject)=>{rejectValidation=reject;}),cancelAdditionalTask:()=>{rejectValidation(new Error('validation cancelled'));return true;},onArtifactReady:ready});
    await service.startParsing(map.id,true);await vi.waitFor(()=>expect(service.getTaskStatus(map.id)).toMatchObject({state:'running',phase:'核对完整来源与解析结果',pending:1}));
    expect(service.cancel(map.id)).toBe(true);await vi.waitFor(()=>expect(service.getTaskStatus(map.id)).toMatchObject({state:'cancelled',pending:0}));expect(ready).not.toHaveBeenCalled();expect(JSON.parse(await readFile(path.join(directory,'parse-status.json'),'utf8')).message).toContain('取消');
  });
  it('tracks the real catalog-sync phase through completion',async()=>{
    const map=mapRecord(directory);let finish!:()=>void;
    const service=new MapArtifactService({repository:{listMaps:()=>[map],getByIds:()=>new Map([[map.id,map]])},runner:{run:vi.fn(async()=>manifest()),getTaskStatus:()=>({state:'completed',phase:'安全提交解析结果',elapsedMs:10,timeoutMs:30000,noProgressTimeoutMs:30000,pending:0})},parserVersion:'parser-1',profileSchemaVersion:2,log:()=>{},onArtifactReady:()=>new Promise<void>(resolve=>{finish=resolve;})});
    const task=service.ensureParsed(map.id,true);await vi.waitFor(()=>expect(service.getTaskStatus(map.id)).toMatchObject({state:'running',phase:'同步塔目录与资料'}));finish();await task;expect(service.getTaskStatus(map.id)).toMatchObject({state:'completed',phase:'解析完成',pending:0});
  });
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'green-circle-artifact-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  function createService(run = vi.fn(async () => manifest())) {
    const ensureCoverage = vi.fn(async () => undefined);
    const map = mapRecord(directory);
    const repository = {
      listMaps: () => [map],
      getByIds: (ids: string[]) =>
        new Map(ids.includes(map.id) ? [[map.id, map]] : []),
    };
    const logs: unknown[] = [];
    const service = new MapArtifactService({
      repository,
      runner: { run, ensureCoverage },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: (entry) => logs.push(entry),
    });
    return { service, run, logs, ensureCoverage };
  }

  it('拒绝不存在的地图编号', async () => {
    const { service, run } = createService();

    await expect(service.ensureParsed('missing-map')).rejects.toThrow('地图不存在');
    expect(run).not.toHaveBeenCalled();
  });

  it('coalesces simultaneous status lists and keeps validation within the worker queue bound', async () => {
    const maps = await Promise.all(Array.from({length:7}, async (_, index) => {
      const map = {...mapRecord(path.join(directory,String(index))),id:`map-${index}`};
      await writeManifest(map.dataDirectory,manifest({mapId:map.id}));
      return map;
    }));
    let active=0,maximum=0;
    const validate=vi.fn(async()=>{active++;maximum=Math.max(maximum,active);await new Promise(resolve=>setImmediate(resolve));active--;});
    const service=new MapArtifactService({repository:{listMaps:()=>maps,getByIds:()=>new Map(maps.map(map=>[map.id,map]))},
      runner:{run:vi.fn()},parserVersion:'parser-1',profileSchemaVersion:2,log:()=>undefined,validateReadyArtifact:validate});
    const [first,second]=await Promise.all([service.listStatuses(),service.listStatuses()]);
    expect(first).toBe(second);expect(first).toHaveLength(7);
    expect(first.every(status=>status.status==='ready')).toBe(true);
    expect(validate).toHaveBeenCalledTimes(7);expect(maximum).toBe(1);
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
    const { service, run, ensureCoverage } = createService();

    const status = await service.ensureParsed('map-1');

    expect(ensureCoverage).toHaveBeenCalledWith(expect.objectContaining({mapId:'map-1',force:false}));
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

  it('retains original extraction identity when only the current read adapter changes', async () => {
    const value = manifest(); value.snapshotIdentity!.adapterSha256 = 'b'.repeat(64);
    await writeManifest(directory, value);
    const { service, run } = createService();
    expect(await service.ensureParsed('map-1')).toMatchObject({ cacheHit: true });
    expect(run).not.toHaveBeenCalled();
  });

  it('reuses the explicitly frozen old reader transition without reparsing or relabeling (synthetic sample)', async () => {
    const rules = { ...currentSnapshotRules(), parserBuildSha256: storageReaderCompatibility.afterParserBuildSha256 };
    const frozenRules = vi.spyOn(snapshotIdentity, 'currentSnapshotRules').mockReturnValue(rules);
    try {
    const value = manifest();
    value.snapshotIdentity!.parserBuildSha256 = storageReaderCompatibility.beforeParserBuildSha256;
    await writeManifest(directory, value);
    const { service, run, ensureCoverage } = createService();
    expect(await service.getStatus('map-1')).toMatchObject({status:'ready',cacheHit:true});
    expect(await service.ensureParsed('map-1')).toMatchObject({status:'ready',cacheHit:true});
    expect(ensureCoverage).toHaveBeenCalledWith(expect.objectContaining({force:false}));
    expect(run).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(path.join(directory,'artifacts','manifest.json'),'utf8'))).toEqual(value);
    } finally { frozenRules.mockRestore(); }
  });

  it('still refuses an extraction build mismatch even when a read adapter is compatible', async () => {
    const value = manifest(); value.snapshotIdentity!.parserBuildSha256 = 'b'.repeat(64);
    await writeManifest(directory, value);
    const { service, run } = createService();
    await service.ensureParsed('map-1'); expect(run).toHaveBeenCalledOnce();
  });

  it('does not hide a failed post-parse runtime verification behind valid legacy artifacts',async()=>{
    await writeManifest(directory,manifest());const statusPath=path.join(directory,'parse-status.json');await writeFile(statusPath,JSON.stringify({status:'failed',message:'运行契约验证失败',failureScope:'post_parse_verification'}));
    const {service}=createService();const statuses=await service.listStatuses();expect(statuses[0]).toMatchObject({status:'failed',message:'运行契约验证失败'});expect(await readFile(statusPath,'utf8')).toContain('post_parse_verification');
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
      mapVersion: '1.0',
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

  it('与同系列上一版本相比数据断崖式下降时标记为需要确认', async () => {
    const currentDirectory = path.join(directory, 'current');
    const previousDirectory = path.join(directory, 'previous');
    const current = { ...mapRecord(currentDirectory), version: 'V8.8.0' };
    const previous: MapRecord = {
      ...mapRecord(previousDirectory),
      id: 'map-previous',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
      deletedAt: '2026-07-14T00:00:00.000Z',
    };
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(previousDirectory, manifest({
      mapId: previous.id,
      mapSha256: previous.fileHash,
      counts: {
        heroTowers: 34,
        growthTowers: 17,
        classifiedTowers: 51,
        skills: 210,
        monsters: 207,
        waves: 48,
      },
    }));
    const collapsed = manifest({
      counts: {
        heroTowers: 5,
        growthTowers: 2,
        classifiedTowers: 8,
        skills: 24,
        monsters: 31,
        waves: 6,
      },
      completeness: {
        towerInventory: true,
        skillText: true,
        skillValues: true,
        monsterData: true,
      },
      review: {
        potentialTowerCount: 2,
        unresolvedMonsterCount: 1,
        unresolvedAbilityCount: 3,
      },
    });
    const service = new MapArtifactService({
      repository: {
        listMaps: (scope) => {
          expect(scope).toBe('withArchived');
          return [current, previous];
        },
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => collapsed) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    const summary = await service.ensureParsed(current.id, true);

    expect(summary).toMatchObject({
      status: 'needs_review',
      message: '解析完成，但数据结构变化较大，需要确认',
      review: {
        potentialTowerCount: 2,
        unresolvedMonsterCount: 1,
        unresolvedAbilityCount: 3,
        structuralAnomalyCount: 6,
      },
    });
    const saved = JSON.parse(await readFile(
      path.join(currentDirectory, 'artifacts', 'manifest.json'),
      'utf8',
    )) as MapArtifactManifest;
    expect(saved.status).toBe('needs_review');
    expect(saved.review?.structuralAnomalies).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'heroTowers', previousCount: 34, currentCount: 5 }),
      expect.objectContaining({ field: 'waves', previousCount: 48, currentCount: 6 }),
    ]));
    await expect(readFile(
      path.join(currentDirectory, 'artifacts', 'version_info.json'),
      'utf8',
    )).resolves.toContain('structuralAnomalyCount');
  });

  it('uses the packaged baseline when the first user map belongs to a new series', async () => {
    const currentDirectory = path.join(directory, 'friend-first-map');
    const baselineDirectory = path.join(directory, 'packaged-baseline');
    const current: MapRecord = {
      ...mapRecord(currentDirectory),
      seriesId: 'friend-series',
      version: 'V8.8.0',
      dataRole: 'user',
    };
    const baseline: MapRecord = {
      ...mapRecord(baselineDirectory),
      id: 'map-baseline',
      seriesId: 'baseline-series',
      name: 'packaged baseline',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
      dataRole: 'baseline',
    };
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(baselineDirectory, manifest({
      mapId: baseline.id,
      mapSha256: baseline.fileHash,
      counts: {
        heroTowers: 34,
        growthTowers: 17,
        classifiedTowers: 51,
        skills: 210,
        monsters: 207,
        waves: 48,
      },
    }));
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [current, baseline],
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => manifest({
        counts: {
          heroTowers: 5,
          growthTowers: 2,
          classifiedTowers: 8,
          skills: 24,
          monsters: 31,
          waves: 6,
        },
      })) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    await expect(service.ensureParsed(current.id, true)).resolves.toMatchObject({
      status: 'needs_review',
      review: { structuralAnomalyCount: 6 },
    });
  });

  it('does not use a different user series as a structural reference', async () => {
    const currentDirectory = path.join(directory, 'independent-current');
    const otherDirectory = path.join(directory, 'independent-other');
    const current: MapRecord = {
      ...mapRecord(currentDirectory),
      seriesId: 'current-series',
      version: 'V8.8.0',
      dataRole: 'user',
    };
    const other: MapRecord = {
      ...mapRecord(otherDirectory),
      id: 'map-other-user',
      seriesId: 'other-user-series',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
      dataRole: 'user',
    };
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(otherDirectory, manifest({
      mapId: other.id,
      mapSha256: other.fileHash,
      counts: {
        heroTowers: 34,
        growthTowers: 17,
        classifiedTowers: 51,
        skills: 210,
        monsters: 207,
        waves: 48,
      },
    }));
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [current, other],
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => manifest({
        counts: {
          heroTowers: 5,
          growthTowers: 2,
          classifiedTowers: 8,
          skills: 24,
          monsters: 31,
          waves: 6,
        },
      })) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    await expect(service.ensureParsed(current.id, true)).resolves.toMatchObject({
      status: 'ready',
      message: '解析完成',
    });
  });

  it('同系列版本只有正常小幅删减时保持解析完整', async () => {
    const currentDirectory = path.join(directory, 'current-small-change');
    const previousDirectory = path.join(directory, 'previous-small-change');
    const current = { ...mapRecord(currentDirectory), version: 'V8.8.0' };
    const previous: MapRecord = {
      ...mapRecord(previousDirectory),
      id: 'map-previous',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
    };
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(previousDirectory, manifest({
      mapId: previous.id,
      mapSha256: previous.fileHash,
      counts: {
        heroTowers: 34,
        growthTowers: 17,
        classifiedTowers: 51,
        skills: 210,
        monsters: 207,
        waves: 48,
      },
    }));
    const ordinaryChange = manifest({
      counts: {
        heroTowers: 33,
        growthTowers: 16,
        classifiedTowers: 49,
        skills: 202,
        monsters: 198,
        waves: 47,
      },
    });
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [current, previous],
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => ordinaryChange) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    const summary = await service.ensureParsed(current.id, true);

    expect(summary).toMatchObject({ status: 'ready', message: '解析完成' });
    expect(summary.review?.structuralAnomalyCount ?? 0).toBe(0);
  });

  it('导入较老版本时不会拿更新版本反向触发结构报警', async () => {
    const currentDirectory = path.join(directory, 'older-current');
    const newerDirectory = path.join(directory, 'newer-reference');
    const current = {
      ...mapRecord(currentDirectory),
      version: 'V8.0.0',
      fileModifiedAt: '2026-07-01T08:07:48.000Z',
    };
    const newer: MapRecord = {
      ...mapRecord(newerDirectory),
      id: 'map-newer',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
    };
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(newerDirectory, manifest({
      mapId: newer.id,
      mapSha256: newer.fileHash,
      counts: {
        heroTowers: 34,
        growthTowers: 17,
        classifiedTowers: 51,
        skills: 210,
        monsters: 207,
        waves: 48,
      },
    }));
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [newer, current],
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => manifest({
        counts: {
          heroTowers: 5,
          growthTowers: 2,
          classifiedTowers: 8,
          skills: 24,
          monsters: 31,
          waves: 6,
        },
      })) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    await expect(service.ensureParsed(current.id, true)).resolves.toMatchObject({
      status: 'ready',
      message: '解析完成',
    });
  });

  it('数量相同但大部分稳定身份被替换时标记为需要确认', async () => {
    const currentDirectory = path.join(directory, 'identity-current');
    const previousDirectory = path.join(directory, 'identity-previous');
    const current = { ...mapRecord(currentDirectory), version: 'V8.8.0' };
    const previous: MapRecord = {
      ...mapRecord(previousDirectory),
      id: 'map-previous',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
    };
    const oldIdentities = {
      heroes: Array.from({ length: 34 }, (_, index) => `old-hero-${index}`),
      growth: Array.from({ length: 17 }, (_, index) => `old-growth-${index}`),
      classified: Array.from({ length: 51 }, (_, index) => `old-classified-${index}`),
      monsters: Array.from({ length: 207 }, (_, index) => `old-monster-${index}`),
    };
    const newIdentities = {
      heroes: Array.from({ length: 34 }, (_, index) => `new-hero-${index}`),
      growth: Array.from({ length: 17 }, (_, index) => `new-growth-${index}`),
      classified: Array.from({ length: 51 }, (_, index) => `new-classified-${index}`),
      monsters: Array.from({ length: 207 }, (_, index) => `new-monster-${index}`),
    };
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(previousDirectory, manifest({
      mapId: previous.id,
      mapSha256: previous.fileHash,
      counts: {
        heroTowers: 34,
        growthTowers: 17,
        classifiedTowers: 51,
        skills: 210,
        monsters: 207,
        waves: 48,
      },
    }));
    await writeIdentityArtifacts(previousDirectory, oldIdentities);
    await writeIdentityArtifacts(currentDirectory, newIdentities);
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [current, previous],
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => manifest({
        counts: {
          heroTowers: 34,
          growthTowers: 17,
          classifiedTowers: 51,
          skills: 210,
          monsters: 207,
          waves: 48,
        },
      })) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    const summary = await service.ensureParsed(current.id, true);

    expect(summary).toMatchObject({
      status: 'needs_review',
      review: { structuralAnomalyCount: 4 },
    });
    expect(summary.review?.structuralAnomalies).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'identity_replacement',
        field: 'heroTowers',
        previousCount: 34,
        currentCount: 34,
        retainedCount: 0,
        retainedPercent: 0,
      }),
      expect.objectContaining({
        kind: 'identity_replacement',
        field: 'monsters',
        previousCount: 207,
        currentCount: 207,
        retainedCount: 0,
      }),
    ]));
  });

  it('稳定身份只有少量正常增删时不触发整体替换报警', async () => {
    const currentDirectory = path.join(directory, 'identity-small-current');
    const previousDirectory = path.join(directory, 'identity-small-previous');
    const current = { ...mapRecord(currentDirectory), version: 'V8.8.0' };
    const previous: MapRecord = {
      ...mapRecord(previousDirectory),
      id: 'map-previous',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
    };
    const oldHeroes = Array.from({ length: 34 }, (_, index) => `hero-${index}`);
    const oldGrowth = Array.from({ length: 17 }, (_, index) => `growth-${index}`);
    const oldClassified = Array.from({ length: 51 }, (_, index) => `classified-${index}`);
    const oldMonsters = Array.from({ length: 207 }, (_, index) => `monster-${index}`);
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(previousDirectory, manifest({
      mapId: previous.id,
      mapSha256: previous.fileHash,
      counts: {
        heroTowers: 34,
        growthTowers: 17,
        classifiedTowers: 51,
        skills: 210,
        monsters: 207,
        waves: 48,
      },
    }));
    await writeIdentityArtifacts(previousDirectory, {
      heroes: oldHeroes,
      growth: oldGrowth,
      classified: oldClassified,
      monsters: oldMonsters,
    });
    await writeIdentityArtifacts(currentDirectory, {
      heroes: [...oldHeroes.slice(2), 'hero-new-1', 'hero-new-2'],
      growth: [...oldGrowth.slice(1), 'growth-new-1'],
      classified: [...oldClassified.slice(3), 'classified-new-1', 'classified-new-2', 'classified-new-3'],
      monsters: [...oldMonsters.slice(8), ...Array.from({ length: 8 }, (_, index) => `monster-new-${index}`)],
    });
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [current, previous],
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => manifest({
        counts: {
          heroTowers: 34,
          growthTowers: 17,
          classifiedTowers: 51,
          skills: 210,
          monsters: 207,
          waves: 48,
        },
      })) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      log: () => undefined,
    });

    await expect(service.ensureParsed(current.id, true)).resolves.toMatchObject({
      status: 'ready',
      message: '解析完成',
    });
  });

  it('身份工件缺失时不猜测整体替换并交由完整性校验处理', async () => {
    const currentDirectory = path.join(directory, 'identity-missing-current');
    const previousDirectory = path.join(directory, 'identity-missing-previous');
    const current = { ...mapRecord(currentDirectory), version: 'V8.8.0' };
    const previous: MapRecord = {
      ...mapRecord(previousDirectory),
      id: 'map-previous',
      version: 'V8.7.9',
      fileHash: 'b'.repeat(64),
      fileModifiedAt: '2026-07-13T08:07:48.000Z',
    };
    await mkdir(currentDirectory, { recursive: true });
    await writeManifest(previousDirectory, manifest({
      mapId: previous.id,
      mapSha256: previous.fileHash,
    }));
    const validateReadyArtifact = vi.fn(async () => undefined);
    const service = new MapArtifactService({
      repository: {
        listMaps: () => [current, previous],
        getByIds: () => new Map([[current.id, current]]),
      },
      runner: { run: vi.fn(async () => manifest()) },
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      validateReadyArtifact,
      log: () => undefined,
    });

    const summary = await service.ensureParsed(current.id, true);

    expect(summary.status).toBe('ready');
    expect(summary.review?.structuralAnomalyCount ?? 0).toBe(0);
    expect(validateReadyArtifact).toHaveBeenCalledWith(current);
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

  it('后台解析入队后立即返回且调用页面离开后任务继续完成', async () => {
    let releaseRun: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseRun = resolve;
    });
    const run = vi.fn(async () => {
      await gate;
      await writeManifest(directory, manifest());
      return manifest();
    });
    const { service } = createService(run);

    await expect(service.startParsing('map-1', true)).resolves.toMatchObject({
      mapId: 'map-1',
      status: 'parsing',
      message: '已转入后台解析',
    });
    await expect(readFile(path.join(directory, 'parse-status.json'), 'utf8')).resolves.toContain(
      '"status":"parsing"',
    );
    await expect(service.getStatus('map-1')).resolves.toMatchObject({ status: 'parsing' });
    releaseRun?.();

    await vi.waitFor(async () => {
      await expect(service.getStatus('map-1')).resolves.toMatchObject({ status: 'ready' });
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('后台解析重复入队只启动一次且失败状态可以重新读取', async () => {
    const run = vi.fn(async () => {
      throw new Error('internal parser failure');
    });
    const { service } = createService(run);

    await Promise.all([
      service.startParsing('map-1', true),
      service.startParsing('map-1', true),
    ]);

    await vi.waitFor(async () => {
      await expect(service.getStatus('map-1')).resolves.toMatchObject({
        status: 'failed',
        message: '地图解析失败，请重试',
      });
    });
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
