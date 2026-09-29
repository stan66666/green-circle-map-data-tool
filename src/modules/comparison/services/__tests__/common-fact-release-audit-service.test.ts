import type { MapComparisonReport } from '../../types/comparison.js';
import type { CommonFactReleaseMap } from '../common-fact-release-audit-service.js';
import {
  buildCommonFactReleaseAudit,
  commonFactReleaseMapSignature,
  commonFactUncertaintyDigest,
  commonFactUncertaintySignature,
} from '../common-fact-release-audit-service.js';

function map(id: string, version: string, modified: string): CommonFactReleaseMap {
  return {
    id,
    seriesId: 'series',
    name: version,
    version,
    filePath: `${version}.w3x`,
    repositoryFilePath: null,
    fileHash: id.padEnd(64, '0'),
    fileSize: 1,
    fileModifiedAt: modified,
    dataDirectory: version,
    createdAt: modified,
    updatedAt: modified,
    notes: '',
    deletedAt: null,
    dataRole: 'user',
    factCoverageDeclared: true,
    commonFactBuilderVersion: '2',
  };
}

function completeReport(): MapComparisonReport {
  return {
    commonFactComparison: {
      availability: 'complete',
      coverageComplete: true,
      summary: {
        comparableFacts: 10,
        added: 0,
        removed: 0,
        modified: 1,
        uncertain: 0,
        rawChanges: 2,
        semanticChanges: 1,
        structureChanges: 0,
        changedArtifacts: 1,
        unresolvedArtifacts: 0,
      },
      changes: [],
      rawChanges: [],
      structureChanges: [],
      artifacts: [{
        artifactId: 'artifact:tower',
        path: 'tower_database/hero/h001.json',
        kind: 'modified',
        coverageStatus: 'covered',
        rawChangeCount: 2,
        semanticChangeCount: 1,
      }],
      issues: [],
    },
    commonFactDomainCoverage: {
      availability: 'complete',
      coverageComplete: true,
      summary: {
        translated: 1,
        alreadyDisplayed: 1,
        supplemental: 0,
        uncertain: 0,
        unassigned: 0,
        rawChanges: 2,
        byDomain: {
          hero_tower: 1,
          growth_tower: 0,
          classified_tower: 0,
          monster: 0,
          pet: 0,
          unassigned: 0,
        },
      },
      groups: [],
      issues: [],
    },
  } as unknown as MapComparisonReport;
}

const maps = [
  map('old', 'V1', '2026-01-01T00:00:00.000Z'),
  map('new', 'V2', '2026-02-01T00:00:00.000Z'),
];

describe('公共事实第四层发布审计', () => {
  it('完整相邻版本链可以通过', async () => {
    const audit = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set(),
      compare: async () => completeReport(),
    });

    expect(audit.passed).toBe(true);
    expect(audit.summary).toMatchObject({
      mapCount: 2,
      comparisonMapCount: 2,
      pairCount: 1,
      completePairCount: 1,
      failureCount: 0,
    });
  });

  it('只比较滚动窗口，同时继续核对全部正式地图的构建状态', async () => {
    const history = [
      map('one', 'V1', '2026-01-01T00:00:00.000Z'),
      map('two', 'V2', '2026-02-01T00:00:00.000Z'),
      map('three', 'V3', '2026-03-01T00:00:00.000Z'),
    ];
    const compared: string[] = [];
    const audit = await buildCommonFactReleaseAudit({
      maps: history,
      comparisonMaps: history.slice(-2),
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set(),
      compare: async (baselineMapId, currentMapId) => {
        compared.push(`${baselineMapId}->${currentMapId}`);
        return completeReport();
      },
    });

    expect(audit.passed).toBe(true);
    expect(audit.summary).toMatchObject({
      mapCount: 3,
      comparisonMapCount: 2,
      pairCount: 1,
    });
    expect(audit.comparisonVersions).toEqual(['V2', 'V3']);
    expect(compared).toEqual(['two->three']);
  });

  it('地图未声明事实覆盖时阻止发布', async () => {
    const incomplete = maps.map((item) => ({ ...item }));
    incomplete[0].factCoverageDeclared = false;

    const audit = await buildCommonFactReleaseAudit({
      maps: incomplete,
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set(),
      compare: async () => completeReport(),
    });

    expect(audit.passed).toBe(false);
    expect(audit.failures.join('\n')).toContain('未声明公共事实覆盖完成');
  });

  it('正式版本身份必须与基线完全一致', async () => {
    const audit = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      expectedMapSignatures: new Set([
        commonFactReleaseMapSignature(maps[0]),
        'V9|'.concat('f'.repeat(64)),
      ]),
      allowedUncertaintySignatures: new Set(),
      compare: async () => completeReport(),
    });

    expect(audit.passed).toBe(false);
    expect(audit.failures.join('\n')).toContain('未经基线确认的版本');
    expect(audit.failures.join('\n')).toContain('版本基线缺失');
  });

  it('只有原始变化却没有语义解释的工件阻止发布', async () => {
    const report = completeReport();
    report.commonFactComparison!.artifacts[0].semanticChangeCount = 0;

    const audit = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set(),
      compare: async () => report,
    });

    expect(audit.passed).toBe(false);
    expect(audit.summary.unexplainedArtifacts).toBe(1);
    expect(audit.failures.join('\n')).toContain('没有语义变化解释');
  });

  it('已明确归类为隐藏技术事实的原始变化不冒充业务变化，也不阻止发布', async () => {
    const report = completeReport();
    report.commonFactComparison!.artifacts[0].semanticChangeCount = 0;
    report.commonFactComparison!.rawChanges = [{
      factId: 'fact:script-fingerprint',
      subjectKind: 'entity',
      subjectId: 'artifact:tower',
      subjectType: 'source_artifact',
      subjectName: 'tower_database/hero/h001.json',
      fieldPath: 'artifact.raw/script.fingerprint',
      kind: 'modified',
      certainty: 'confirmed',
      comparisonClass: 'technical',
      displayPolicy: 'hidden',
      baselineStatus: 'confirmed',
      currentStatus: 'confirmed',
      oldValue: 'old',
      newValue: 'new',
      sourceArtifactIds: ['artifact:tower'],
    }];

    const audit = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set(),
      compare: async () => report,
    });

    expect(audit.passed).toBe(true);
    expect(audit.summary.unexplainedArtifacts).toBe(0);
  });

  it('未归属业务变化阻止发布', async () => {
    const report = completeReport();
    report.commonFactDomainCoverage!.coverageComplete = false;
    report.commonFactDomainCoverage!.summary.unassigned = 1;
    report.commonFactDomainCoverage!.issues = ['有 1 条变化尚未归属到业务对象'];

    const audit = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set(),
      compare: async () => report,
    });

    expect(audit.passed).toBe(false);
    expect(audit.summary.unassignedChanges).toBe(1);
    expect(audit.failures.join('\n')).toContain('尚未归属到业务对象');
  });

  it('覆盖标记为真也不能放过未归属变化', async () => {
    const report = completeReport();
    report.commonFactDomainCoverage!.summary.unassigned = 1;
    const audit = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      compare: async () => report,
    });
    expect(audit.passed).toBe(false);
    expect(audit.pairs[0].coverageComplete).toBe(false);
  });

  it('读取失败的地图保留在审计清单中并阻止发布', async () => {
    const audit = await buildCommonFactReleaseAudit({
      maps: maps.map((item) => ({ ...item, artifactReadError: 'EPERM' })),
      requiredBuilderVersion: '2',
      compare: async () => completeReport(),
    });
    expect(audit.passed).toBe(false);
    expect(audit.summary.mapCount).toBe(2);
    expect(audit.failures.join('\n')).toContain('工件读取失败：EPERM');
  });

  it('推断变化必须与精确基线完全一致', async () => {
    const report = completeReport();
    report.commonFactComparison!.changes = [{
      factId: 'fact:wolf',
      subjectKind: 'entity',
      subjectId: 'relation:wolf',
      subjectType: 'pet_association',
      subjectName: '小狼',
      fieldPath: 'association.details',
      kind: 'removed',
      certainty: 'uncertain',
      comparisonClass: 'player',
      displayPolicy: 'summary',
      baselineStatus: 'inferred',
      currentStatus: null,
      oldValue: '风行联动',
      sourceArtifactIds: ['artifact:pet'],
    }];
    const allowed = commonFactUncertaintySignature({
      baselineVersion: 'V1',
      currentVersion: 'V2',
      changeType: 'fact',
      subjectId: 'relation:wolf',
      fieldPath: 'association.details',
      kind: 'removed',
      baselineStatus: 'inferred',
      currentStatus: null,
    });

    const accepted = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set([allowed]),
      compare: async () => report,
    });
    const rejected = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      allowedUncertaintySignatures: new Set(),
      compare: async () => report,
    });

    expect(accepted.passed).toBe(true);
    expect(rejected.passed).toBe(false);
    expect(rejected.failures.join('\n')).toContain('未经确认的新推断变化');
  });

  it('不确定变化的数量和摘要必须与发布基线一致', async () => {
    const report = completeReport();
    report.commonFactComparison!.changes = [{
      factId: 'fact:review',
      subjectKind: 'entity',
      subjectId: 'skill:review',
      subjectType: 'skill',
      subjectName: '核对技能',
      fieldPath: 'skill.actual.damage',
      kind: 'modified',
      certainty: 'uncertain',
      comparisonClass: 'player',
      displayPolicy: 'summary',
      baselineStatus: 'unresolved',
      currentStatus: 'confirmed',
      oldValue: '未找到',
      newValue: '100',
      sourceArtifactIds: ['artifact:tower'],
    }];
    const signature = commonFactUncertaintySignature({
      baselineVersion: 'V1',
      currentVersion: 'V2',
      changeType: 'fact',
      subjectId: 'skill:review',
      fieldPath: 'skill.actual.damage',
      kind: 'modified',
      baselineStatus: 'unresolved',
      currentStatus: 'confirmed',
    });

    const accepted = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      expectedUncertainty: {
        count: 1,
        digest: commonFactUncertaintyDigest([signature]),
      },
      compare: async () => report,
    });
    const rejected = await buildCommonFactReleaseAudit({
      maps,
      requiredBuilderVersion: '2',
      expectedUncertainty: {
        count: 1,
        digest: '0'.repeat(64),
      },
      compare: async () => report,
    });

    expect(accepted.passed).toBe(true);
    expect(rejected.passed).toBe(false);
    expect(rejected.failures.join('\n')).toContain('不确定变化基线漂移');
  });
});
