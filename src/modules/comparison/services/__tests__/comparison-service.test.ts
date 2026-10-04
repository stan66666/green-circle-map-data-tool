import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import type {
  ActualMapEvidenceDocument,
  InternalPlayerProfileDocument,
  MapArtifactManifest,
  UpdateAnnouncementDocument,
} from '../../types/map-artifact.js';
import { ComparisonService } from '../comparison-service.js';
import { currentSnapshotRules } from '../snapshot-identity.js';

function map(id: string, dataDirectory: string, hash: string): MapRecord {
  return {
    id,
    seriesId: `series-${id}`,
    name: id === 'old' ? '旧地图' : '新地图',
    version: id === 'old' ? '1.0' : '2.0',
    filePath: `C:\\maps\\${id}.w3x`,
    repositoryFilePath: `C:\\warehouse\\${id}\\source\\${id}.w3x`,
    fileHash: hash,
    fileSize: 100,
    fileModifiedAt:
      id === 'old' ? '2026-07-02T06:46:50.000Z' : '2026-07-13T08:07:48.000Z',
    dataDirectory,
    createdAt: '2026-07-15T00:00:00.000Z',
    updatedAt: '2026-07-15T00:00:00.000Z',
    notes: '',
    deletedAt: null,
  };
}

async function writeArtifact(
  mapRecord: MapRecord,
  towerName: string,
  monsterSchemaVersion: 1 | 2 | 3 | 4 = 1,
  parserVersion = '1',
): Promise<void> {
  const directory = path.join(mapRecord.dataDirectory, 'artifacts');
  await mkdir(path.join(directory, 'player_profiles'), { recursive: true });
  await mkdir(path.join(directory, 'tower_database', 'hero_towers'), { recursive: true });
  await mkdir(path.join(directory, 'monsters'), { recursive: true });
  await mkdir(path.join(directory, 'announcements'), { recursive: true });
  const manifest: MapArtifactManifest = {
    schemaVersion: 1,
    profileSchemaVersion: 3,
    parserVersion,
    mapId: mapRecord.id,
    mapSha256: mapRecord.fileHash,
    sourceFile: `${mapRecord.id}.w3x`,
    parsedAt: '2026-07-15T01:00:00.000Z',
    status: 'ready',
    counts: { heroTowers: 1, growthTowers: 0, skills: 0, monsters: 1, waves: 1 },
    completeness: { towerInventory: true, skillText: true, skillValues: true, monsterData: true },
  };
  const profiles: InternalPlayerProfileDocument = {
    schema_version: 3,
    map_sha256: mapRecord.fileHash,
    hero_towers: [
      {
        tower_id: 'h001',
        tower_name: towerName,
        tower_type: '英雄塔',
        direct_only: false,
        direct_only_note: '',
        stats: {
          type: '英雄塔',
          level: '1',
          cost: '1500 金币',
          life: '80000',
          armor: '5',
          attack: towerName === '旧英雄' ? '8 至 10' : '10 至 12',
          attackType: '普通',
          attackInterval: '1 秒',
          range: '700',
          description: '说明',
        },
        skills: [],
      },
    ],
    growth_towers: [],
  };
  const evidence: ActualMapEvidenceDocument = {
    schema_version: 1,
    map_sha256: mapRecord.fileHash,
    hero_towers: [
      {
        tower_key: 'h001',
        tower_name: towerName,
        fields: { 'unit.attack': towerName === '旧英雄' ? '8 至 10' : '10 至 12' },
        skills: [],
      },
    ],
    growth_towers: [],
  };
  await writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest), 'utf8');
  await writeFile(
    path.join(directory, 'player_profiles', 'player_profiles.json'),
    JSON.stringify(profiles),
    'utf8',
  );
  const announcement: UpdateAnnouncementDocument = {
    schemaVersion: 1,
    mapSha256: mapRecord.fileHash,
    sourceFile: 'war3map.w3i',
    sourceField: 'loadingScreenText',
    sourceFileSha256: 'f'.repeat(64),
    w3iFormatVersion: 25,
    noticeFound: mapRecord.id === 'new',
    title: mapRecord.id === 'new' ? '更新简介' : null,
    rawText: mapRecord.id === 'new' ? '【更新简介】\n1.新英雄加强' : '',
    entries: mapRecord.id === 'new' ? [{ index: 1, text: '新英雄加强' }] : [],
  };
  await writeFile(
    path.join(directory, 'announcements', 'update_announcement.json'),
    JSON.stringify(announcement),
    'utf8',
  );
  await writeFile(
    path.join(directory, 'player_profiles', 'comparison_evidence.json'),
    JSON.stringify(evidence),
    'utf8',
  );
  const towerModule = JSON.stringify({
    schema_version: 2,
    map_sha256: mapRecord.fileHash,
    category: 'hero',
    tower: {
      tower_id: 'h001',
      tower_name: towerName,
      tower_type: '英雄塔',
      actual_fields: evidence.hero_towers[0].fields,
    },
    skills: [],
  });
  await writeFile(
    path.join(directory, 'tower_database', 'hero_towers', 'h001.json'),
    towerModule,
    'utf8',
  );
  await writeFile(
    path.join(directory, 'tower_database', 'index.json'),
    JSON.stringify({
      schema_version: 2,
      map_sha256: mapRecord.fileHash,
      hero_towers: [{
        tower_id: 'h001',
        tower_name: towerName,
        path: 'hero_towers/h001.json',
        sha256: createHash('sha256').update(towerModule).digest('hex'),
      }],
      growth_towers: [],
    }),
    'utf8',
  );
  await writeFile(
    path.join(directory, 'monsters', 'monster_repository.json'),
    JSON.stringify({
      schemaVersion: monsterSchemaVersion,
      mapSha256: mapRecord.fileHash,
      generatedFrom: 'fresh_map_unpack',
      waves: [
        {
          waveNumber: 1,
          label: '第1波',
          scenario: 1,
          candidates: [
            {
              monsterId: 'n001',
              unitId: 'n001',
              name: '测试怪物',
              health: towerName === '旧英雄' ? '100' : '150',
              armorType: '物理',
              armorValue: '5',
              attackForms: [{ slot: 1, label: '攻击方式一', damage: '10-12' }],
            },
          ],
        },
      ],
    }),
    'utf8',
  );
}

describe('地图对比应用服务', () => {
  it('即使没有指定当前解析器也拒绝混用两种解析规则', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄', 1, '45');
      await writeArtifact(newMap, '新英雄', 1, '46');
      const service = new ComparisonService({ repository: {
        listMaps: () => [oldMap, newMap], getByIds: () => new Map([[oldMap.id, oldMap], [newMap.id, newMap]]),
      } });
      await expect(service.compare({ baselineMapId: 'old', currentMapId: 'new' })).rejects.toThrow('解析规则不同');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it('地图正在后台解析时列表返回 parsing 状态', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-background-parse-'));
    try {
      const parsingMap = map('new', root, 'b'.repeat(64));
      await writeFile(
        path.join(root, 'parse-status.json'),
        JSON.stringify({ status: 'parsing', message: '正在解析地图' }),
        'utf8',
      );
      const service = new ComparisonService({
        repository: {
          listMaps: () => [parsingMap],
          getByIds: () => new Map([[parsingMap.id, parsingMap]]),
        },
      });

      await expect(service.listComparableMaps()).resolves.toEqual([
        expect.objectContaining({ mapId: 'new', status: 'parsing' }),
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('接受当前正式地图使用的第四版怪物仓库', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄', 4);
      await writeArtifact(newMap, '新英雄', 4);
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(report.monsterSummary).toMatchObject({ comparable: 1, modified: 1 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('接受当前真实地图使用的第三版怪物仓库', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄', 3);
      await writeArtifact(newMap, '新英雄', 3);
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(report.monsterSummary).toMatchObject({ comparable: 1, modified: 1 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('只读取两张登记地图自己的已发布工件并返回中文差异', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      oldMap.deletedAt = '2026-07-14T02:00:00.000Z';
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const maps = new Map([
        [oldMap.id, oldMap],
        [newMap.id, newMap],
      ]);
      const service = new ComparisonService({
        repository: {
          listMaps: (scope = 'active') =>
            scope === 'withArchived' ? [oldMap, newMap] : [newMap],
          getByIds: (ids, scope = 'active') => new Map(
            ids.flatMap((id) => {
              const item = maps.get(id);
              return item && (scope === 'withArchived' || item.deletedAt === null)
                ? [[id, item]]
                : [];
            }),
          ),
        },
      });

      const options = await service.listComparableMaps();
      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(options.map((option) => option.mapId)).toEqual(['new', 'old']);
      expect(options[0]).toEqual(
        expect.objectContaining({
          mapId: 'new',
          fileModifiedAt: '2026-07-13T08:07:48.000Z',
          isLatest: true,
          status: 'ready',
          isArchived: false,
        }),
      );
      expect(options[1]).toEqual(
        expect.objectContaining({ mapId: 'old', isArchived: true, status: 'ready' }),
      );
      expect(report.baselineLabel).toBe('旧地图 1.0');
      expect(report.currentLabel).toBe('新地图 2.0');
      expect(report.monsterSummary).toMatchObject({ comparable: 1, modified: 1 });
      expect(report.monsters[0]).toMatchObject({
        monsterName: '测试怪物',
        changes: [{ field: '生命', oldValue: '100', newValue: '150' }],
      });
      expect(report.announcementAudit).toMatchObject({
        noticeFound: true,
        isLikelyAdjacentVersion: true,
        checks: [{ status: 'matched', mentionedEntities: ['新英雄'] }],
        unannouncedMonsterNames: ['测试怪物'],
        actualComparisonPreserved: true,
      });
      expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toContain('h001');
      expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toContain('n001');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('仓库中的第三个版本不会参与所选两版的实际数据比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      const thirdMap = map('third', path.join(root, 'third-without-artifacts'), 'c'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const maps = new Map([
        [oldMap.id, oldMap],
        [newMap.id, newMap],
        [thirdMap.id, thirdMap],
      ]);
      const requestedIds: string[][] = [];
      const service = new ComparisonService({
        repository: {
          listMaps: () => [thirdMap, newMap, oldMap],
          getByIds: (ids) => {
            requestedIds.push([...ids]);
            return new Map(
              ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : []),
            );
          },
        },
      });

      const report = await service.compare({
        baselineMapId: oldMap.id,
        currentMapId: newMap.id,
      });

      expect(report.baselineLabel).toBe('旧地图 1.0');
      expect(report.currentLabel).toBe('新地图 2.0');
      expect(report.towers[0]).toMatchObject({
        towerName: '新英雄',
        status: 'modified',
      });
      expect(requestedIds.flat()).not.toContain(thirdMap.id);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('塔对比读取版本塔数据仓库而不是旧的页面证据副本', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const emptyEvidence: ActualMapEvidenceDocument = {
        schema_version: 1,
        map_sha256: newMap.fileHash,
        hero_towers: [],
        growth_towers: [],
      };
      await writeFile(
        path.join(newMap.dataDirectory, 'artifacts', 'player_profiles', 'comparison_evidence.json'),
        JSON.stringify(emptyEvidence),
        'utf8',
      );
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(report.towers[0]).toMatchObject({ towerName: '新英雄', status: 'modified' });
      expect(report.towers[0].changes).toContainEqual(
        expect.objectContaining({ field: '攻击', oldValue: '8 至 10', newValue: '10 至 12' }),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('拒绝工件地图哈希与数据库记录不一致的比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const manifestPath = path.join(newMap.dataDirectory, 'artifacts', 'manifest.json');
      const invalid = JSON.parse(await (await import('node:fs/promises')).readFile(manifestPath, 'utf8')) as MapArtifactManifest;
      invalid.mapSha256 = 'c'.repeat(64);
      await writeFile(manifestPath, JSON.stringify(invalid), 'utf8');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('解析工件与登记地图不一致');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('拒绝塔数据仓库模块哈希不一致的比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const evidencePath = path.join(
        newMap.dataDirectory,
        'artifacts',
        'tower_database',
        'hero_towers',
        'h001.json',
      );
      const invalid = JSON.parse(
        await (await import('node:fs/promises')).readFile(evidencePath, 'utf8'),
      ) as { map_sha256: string };
      invalid.map_sha256 = 'c'.repeat(64);
      await writeFile(evidencePath, JSON.stringify(invalid), 'utf8');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('塔数据仓库缺失或校验失败');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('拒绝更新公告工件哈希与登记地图不一致的比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const announcementPath = path.join(
        newMap.dataDirectory,
        'artifacts',
        'announcements',
        'update_announcement.json',
      );
      const invalid = JSON.parse(
        await (await import('node:fs/promises')).readFile(announcementPath, 'utf8'),
      ) as UpdateAnnouncementDocument;
      invalid.mapSha256 = 'c'.repeat(64);
      await writeFile(announcementPath, JSON.stringify(invalid), 'utf8');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('解析工件与登记地图不一致');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('无原图的内置基座可比，但用户地图缺失或篡改原图仍拒绝', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-packaged-baseline-'));
    try {
      const original = Buffer.from('current user source');
      const oldMap: MapRecord = { ...map('old', path.join(root, 'old'), 'a'.repeat(64)),
        dataRole: 'baseline', filePath: '内置数据基座', repositoryFilePath: null };
      const newMap = map('new', path.join(root, 'new'), createHash('sha256').update(original).digest('hex'));
      newMap.repositoryFilePath = path.join(root, 'user.w3x');
      await writeFile(newMap.repositoryFilePath, original);
      for (const m of [oldMap, newMap]) {
        await writeArtifact(m, m.id === 'old' ? '旧英雄' : '新英雄');
        const p = path.join(m.dataDirectory, 'artifacts', 'manifest.json');
        const manifest = JSON.parse(await readFile(p, 'utf8'));
        manifest.snapshotIdentity = { sourceSha256: m.fileHash, ...currentSnapshotRules() };
        await writeFile(p, JSON.stringify(manifest));
      }
      const service = new ComparisonService({ repository: {
        listMaps: () => [oldMap, newMap],
        getByIds: () => new Map([[oldMap.id, oldMap], [newMap.id, newMap]]),
      } });
      const request = { baselineMapId: oldMap.id, currentMapId: newMap.id };
      const report = await service.compare(request);
      expect(report.commonFactComparison?.coverageComplete).toBe(false);
      expect(report.commonFactComparison?.issues.some(i => i.includes('内置基座不含原图'))).toBe(true);
      await expect(service.compare({ baselineMapId: newMap.id, currentMapId: oldMap.id })).resolves.toBeDefined();
      oldMap.dataRole = 'user';
      await expect(service.compare(request)).rejects.toThrow();
      oldMap.dataRole = 'baseline';
      await writeFile(newMap.repositoryFilePath, 'tampered');
      await expect(service.compare(request)).rejects.toThrow('当前源地图与 Snapshot Identity 不一致');
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('过期身份不会显示解析完成，正式就绪检查同样拒绝', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-stale-rules-'));
    try {
      const m = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(m, '新英雄');
      const file = path.join(m.dataDirectory, 'artifacts', 'manifest.json');
      const manifest = JSON.parse(await readFile(file, 'utf8'));
      manifest.snapshotIdentity = { ...currentSnapshotRules(), sourceSha256: m.fileHash, parserBuildSha256: 'a'.repeat(64) };
      await writeFile(file, JSON.stringify(manifest));
      const service = new ComparisonService({ repository: {
        listMaps: () => [m], getByIds: () => new Map([[m.id, m]]),
      } });
      expect((await service.listComparableMaps())[0].status).toBe('not_parsed');
      await expect(service.assertMapReadyForComparison(m)).rejects.toThrow('解析规则已更新');
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('旧解析器工件不会进入可对比状态', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
        expectedParserVersion: '2',
        expectedProfileSchemaVersion: 3,
      });

      await expect(service.listComparableMaps()).resolves.toEqual([
        expect.objectContaining({ mapId: 'new', status: 'not_parsed' }),
        expect.objectContaining({ mapId: 'old', status: 'not_parsed' }),
      ]);
      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('解析工件版本已过期');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
