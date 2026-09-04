import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import type {
  CommonFactLayerDocument,
  CommonFactRecord,
} from '@/shared/types/common-fact-layer.js';
import {
  buildCommonFactComparisonReport,
  createCommonFactLayerReader,
  readCommonFactLayer,
} from '../common-fact-comparison-service.js';

const MAP_HASH = 'a'.repeat(64);

function hash(value: Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function fact(
  id: string,
  subjectId: string,
  fieldPath: string,
  value: unknown,
  sourceId = 'source:artifact',
): CommonFactRecord {
  return {
    id,
    subjectKind: 'entity',
    subjectId,
    fieldPath,
    valueType: typeof value === 'number' ? 'integer' : 'string',
    status: 'confirmed',
    comparable: true,
    comparisonClass: fieldPath.startsWith('artifact.') ? 'technical' : 'player',
    displayPolicy: fieldPath.startsWith('artifact.') ? 'hidden' : 'summary',
    sourceIds: [sourceId],
    reviewReasons: [],
    value,
  };
}

function document(
  artifactHash: string,
  attack: number,
  rawAttack: number,
): CommonFactLayerDocument {
  const facts = [
    fact('fact:digest', 'artifact:tower', 'artifact.payloadDigest', artifactHash),
    fact('fact:raw-attack', 'artifact:tower', 'artifact.raw/tower/attack', rawAttack),
    fact('fact:attack', 'unit:h001', 'tower.actual.attack', attack),
  ];
  return {
    schemaVersion: 1,
    identityVersion: 1,
    builderVersion: '2',
    mapSha256: MAP_HASH,
    generatedFrom: 'normalized_runtime_artifacts',
    sourceArtifacts: [{
      id: 'artifact:tower',
      kind: 'tower_module',
      path: 'tower_database/hero/h001.json',
      sha256: artifactHash,
      comparableSha256: artifactHash,
      sourceId: 'source:artifact',
      rawFactCount: 1,
    }],
    sources: [{
      id: 'source:artifact',
      sourceType: 'derived_artifact',
      sourceFile: 'tower_database/hero/h001.json',
      sourceLine: '',
      rawField: '',
      evidenceId: '',
    }],
    entities: [
      {
        id: 'artifact:tower',
        kind: 'source_artifact',
        nativeId: 'tower_database/hero/h001.json',
        name: 'tower_database/hero/h001.json',
        aliases: [],
        roles: ['tower_module'],
        status: 'confirmed',
        sourceIds: ['source:artifact'],
      },
      {
        id: 'unit:h001',
        kind: 'unit',
        nativeId: 'h001',
        name: '测试塔',
        aliases: [],
        roles: ['tower'],
        status: 'confirmed',
        sourceIds: ['source:artifact'],
      },
    ],
    relations: [],
    facts,
    coverage: {
      sourceCoverageComplete: true,
      semanticCoverageStatus: 'diff_ready',
      sourceArtifactCount: 1,
      sourceArtifactKindCounts: { tower_module: 1 },
      entityCount: 2,
      entityKindCounts: { source_artifact: 1, unit: 1 },
      relationCount: 0,
      relationTypeCounts: {},
      factCount: facts.length,
      factStatusCounts: {
        confirmed: facts.length,
        inferred: 0,
        conflicting: 0,
        unresolved: 0,
        unsupported: 0,
      },
      comparableFactCount: facts.length,
      rawCoverageArtifactCount: 1,
      rawCoverageFactCount: 1,
      issues: [],
      rules: [],
    },
  };
}

describe('公共事实统一差异引擎', () => {
  it('同时保留领域变化和隐藏原始字段变化', () => {
    const report = buildCommonFactComparisonReport(
      document('1'.repeat(64), 100, 100),
      document('2'.repeat(64), 150, 150),
    );

    expect(report.availability).toBe('complete');
    expect(report.coverageComplete).toBe(true);
    expect(report.summary).toMatchObject({
      semanticChanges: 1,
      rawChanges: 2,
      changedArtifacts: 1,
      unresolvedArtifacts: 0,
    });
    expect(report.changes[0]).toMatchObject({
      subjectId: 'unit:h001',
      fieldPath: 'tower.actual.attack',
      oldValue: 100,
      newValue: 150,
      sourceArtifactIds: ['artifact:tower'],
    });
    expect(report.artifacts[0]).toMatchObject({
      coverageStatus: 'covered',
      semanticChangeCount: 1,
      rawChangeCount: 2,
    });
  });

  it('推断事实的变化必须标记为需要核对', () => {
    const baseline = document('1'.repeat(64), 100, 100);
    const current = document('2'.repeat(64), 150, 150);
    current.facts.find(
      (item) => item.fieldPath === 'tower.actual.attack',
    )!.status = 'inferred';

    const report = buildCommonFactComparisonReport(baseline, current);
    const attackChange = report.changes.find(
      (change) => change.fieldPath === 'tower.actual.attack',
    );

    expect(attackChange?.certainty).toBe('uncertain');
    expect(report.summary.uncertain).toBe(1);
  });

  it('只改变核对状态时不冒充地图玩法变化', () => {
    const baseline = document('1'.repeat(64), 100, 100);
    const current = document('1'.repeat(64), 100, 100);
    current.entities.find((item) => item.id === 'unit:h001')!.status = 'conflicting';
    current.facts.find(
      (item) => item.fieldPath === 'tower.actual.attack',
    )!.status = 'unresolved';

    const report = buildCommonFactComparisonReport(baseline, current);

    expect(report.summary.semanticChanges).toBe(0);
    expect(report.summary.structureChanges).toBe(0);
    expect(report.changes).toEqual([]);
  });

  it('只增加解析归属标签时不冒充实体变化', () => {
    const baseline = document('1'.repeat(64), 100, 100);
    const current = document('1'.repeat(64), 100, 100);
    current.entities.find((item) => item.id === 'unit:h001')!.roles.push(
      'conditional_capture_target',
    );

    const report = buildCommonFactComparisonReport(baseline, current);

    expect(report.summary.structureChanges).toBe(0);
    expect(report.structureChanges).toEqual([]);
  });

  it('源文件哈希变化却没有原始字段事实时明确报漏项', () => {
    const baseline = document('1'.repeat(64), 100, 100);
    const current = document('2'.repeat(64), 100, 100);
    current.facts.find(
      (item) => item.fieldPath === 'artifact.payloadDigest',
    )!.value = '1'.repeat(64);

    const report = buildCommonFactComparisonReport(baseline, current);

    expect(report.coverageComplete).toBe(false);
    expect(report.summary.unresolvedArtifacts).toBe(1);
    expect(report.issues[0]).toContain('没有对应的原始字段事实');
  });

  it('兼容尚未生成公共事实层的历史地图', () => {
    expect(buildCommonFactComparisonReport(null, null).availability).toBe('legacy');
    expect(
      buildCommonFactComparisonReport(document('1'.repeat(64), 100, 100), null)
        .availability,
    ).toBe('partial');
  });
});

describe('公共事实压缩工件读取', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'common-fact-reader-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function writeArtifact(tamper = false, attack = 100) {
    const commonRoot = path.join(root, 'common_facts');
    await mkdir(commonRoot, { recursive: true });
    const graph = Buffer.from(JSON.stringify(document('1'.repeat(64), attack, attack)));
    const archive = gzipSync(graph);
    await writeFile(
      path.join(commonRoot, 'manifest.json'),
      JSON.stringify({
        schemaVersion: 1,
        identityVersion: 1,
        builderVersion: '2',
        mapSha256: MAP_HASH,
        graphFile: 'common_fact_layer.json.gz',
        graphEncoding: 'gzip+json',
        graphSha256: hash(graph),
        archiveSha256: hash(archive),
        sourceCoverageComplete: true,
        semanticCoverageStatus: 'diff_ready',
        counts: {
          sourceArtifacts: 1,
          entities: 2,
          relations: 0,
          facts: 3,
          comparableFacts: 3,
          rawCoverageFacts: 1,
        },
        factStatusCounts: {
          confirmed: 3,
          inferred: 0,
          conflicting: 0,
          unresolved: 0,
          unsupported: 0,
        },
        issues: [],
      }),
    );
    await writeFile(
      path.join(commonRoot, 'common_fact_layer.json.gz'),
      tamper ? Buffer.concat([archive, Buffer.from('tampered')]) : archive,
    );
  }

  it('校验清单、压缩包和事实图后读取', async () => {
    await writeArtifact();
    await expect(readCommonFactLayer(root, MAP_HASH)).resolves.toMatchObject({
      builderVersion: '2',
      mapSha256: MAP_HASH,
    });
  });

  it('拒绝被篡改的压缩包', async () => {
    await writeArtifact(true);
    await expect(readCommonFactLayer(root, MAP_HASH)).rejects.toThrow('哈希校验失败');
  });

  it('复用已验证的图，但缓存命中后仍拒绝压缩包篡改', async () => {
    const reader = createCommonFactLayerReader();
    await writeArtifact();
    const first = await reader(root, MAP_HASH);
    expect(await reader(root, MAP_HASH)).toBe(first);
    await writeArtifact(true);
    await expect(reader(root, MAP_HASH)).rejects.toThrow('哈希校验失败');
  });

  it('同一地图重新解析后读取新图，不沿用旧数值', async () => {
    const reader = createCommonFactLayerReader();
    await writeArtifact();
    const first = await reader(root, MAP_HASH);
    await writeArtifact(false, 200);
    const second = await reader(root, MAP_HASH);
    expect(second).not.toBe(first);
    expect(second?.facts.find((item) => item.id === 'fact:attack')?.value).toBe(200);
  });

  it('缓存不掩盖清单计数损坏、地图身份错误或文件移除', async () => {
    const reader = createCommonFactLayerReader();
    await writeArtifact();
    await reader(root, MAP_HASH);
    await expect(reader(root, 'b'.repeat(64))).rejects.toThrow('地图身份无效');
    const manifestPath = path.join(root, 'common_facts', 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.counts.facts += 1;
    await writeFile(manifestPath, JSON.stringify(manifest));
    await expect(reader(root, MAP_HASH)).rejects.toThrow('计数不一致');
    await rm(manifestPath);
    await expect(reader(root, MAP_HASH)).resolves.toBeNull();
  });

  it('每个读取器最多缓存两份图', async () => {
    const reader = createCommonFactLayerReader();
    await writeArtifact(false, 100);
    const first = await reader(root, MAP_HASH);
    await writeArtifact(false, 200);
    await reader(root, MAP_HASH);
    await writeArtifact(false, 300);
    await reader(root, MAP_HASH);
    await writeArtifact(false, 100);
    expect(await reader(root, MAP_HASH)).not.toBe(first);
  });
});
