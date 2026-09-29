import { createHash } from 'node:crypto';

import type { MapComparisonReport } from '../types/comparison.js';
import type { MapRecord } from '@/modules/maps/types/map.js';

export interface CommonFactReleaseMap extends MapRecord {
  factCoverageDeclared: boolean;
  commonFactBuilderVersion: string | null;
  artifactReadError?: string;
}

export interface CommonFactReleaseUncertainty {
  signature: string;
  baselineVersion: string;
  currentVersion: string;
  changeType: 'fact' | 'structure';
  subjectId: string;
  fieldPath: string;
  kind: string;
  baselineStatus: string | null;
  currentStatus: string | null;
}

export interface CommonFactReleasePair {
  baselineMapId: string;
  baselineVersion: string;
  currentMapId: string;
  currentVersion: string;
  rawChanges: number;
  semanticChanges: number;
  structureChanges: number;
  translatedChanges: number;
  supplementalChanges: number;
  uncertainChanges: number;
  changedArtifacts: number;
  unexplainedArtifacts: string[];
  unassignedChanges: number;
  unassignedDetails: Array<{
    id: string;
    ownerName: string;
    subjectName: string;
    field: string;
    sourceFieldPath: string;
  }>;
  coverageComplete: boolean;
  issues: string[];
}

export interface CommonFactReleaseAuditReport {
  schemaVersion: 1;
  requiredBuilderVersion: string;
  passed: boolean;
  summary: {
    mapCount: number;
    comparisonMapCount: number;
    pairCount: number;
    completePairCount: number;
    rawChanges: number;
    semanticChanges: number;
    translatedChanges: number;
    supplementalChanges: number;
    uncertainChanges: number;
    uncertaintyDigest: string;
    unexplainedArtifacts: number;
    unassignedChanges: number;
    failureCount: number;
  };
  maps: Array<{
    mapId: string;
    version: string;
    factCoverageDeclared: boolean;
    commonFactBuilderVersion: string | null;
    artifactReadError?: string;
  }>;
  comparisonVersions: string[];
  pairs: CommonFactReleasePair[];
  uncertainties: CommonFactReleaseUncertainty[];
  failures: string[];
}

interface AuditInput {
  maps: CommonFactReleaseMap[];
  comparisonMaps?: CommonFactReleaseMap[];
  requiredBuilderVersion: string;
  expectedMapSignatures?: ReadonlySet<string>;
  allowedUncertaintySignatures?: ReadonlySet<string>;
  expectedUncertainty?: { count: number; digest: string };
  compare: (baselineMapId: string, currentMapId: string) => Promise<MapComparisonReport>;
}

export function commonFactUncertaintyDigest(signatures: Iterable<string>): string {
  return createHash('sha256')
    .update([...new Set(signatures)].sort().join('\n'), 'utf8')
    .digest('hex');
}

export function commonFactReleaseMapSignature(
  map: Pick<MapRecord, 'version' | 'fileHash'>,
): string {
  return `${map.version}|${map.fileHash}`;
}

function chronological(left: MapRecord, right: MapRecord): number {
  if (left.fileModifiedAt && right.fileModifiedAt) {
    const byDate = left.fileModifiedAt.localeCompare(right.fileModifiedAt);
    if (byDate !== 0) return byDate;
  } else if (left.fileModifiedAt) {
    return 1;
  } else if (right.fileModifiedAt) {
    return -1;
  }
  return left.version.localeCompare(right.version, undefined, { numeric: true });
}

export function commonFactUncertaintySignature(
  value: Omit<CommonFactReleaseUncertainty, 'signature'>,
): string {
  return [
    value.baselineVersion,
    value.currentVersion,
    value.changeType,
    value.subjectId,
    value.fieldPath,
    value.kind,
    value.baselineStatus ?? '',
    value.currentStatus ?? '',
  ].join('|');
}

function uncertaintiesFromReport(
  baselineVersion: string,
  currentVersion: string,
  report: MapComparisonReport,
): CommonFactReleaseUncertainty[] {
  const common = report.commonFactComparison;
  if (!common) return [];
  const values: Array<Omit<CommonFactReleaseUncertainty, 'signature'>> = [];
  for (const change of common.changes) {
    if (change.certainty !== 'uncertain') continue;
    values.push({
      baselineVersion,
      currentVersion,
      changeType: 'fact',
      subjectId: change.subjectId,
      fieldPath: change.fieldPath,
      kind: change.kind,
      baselineStatus: change.baselineStatus,
      currentStatus: change.currentStatus,
    });
  }
  for (const change of common.structureChanges) {
    if (change.certainty !== 'uncertain') continue;
    values.push({
      baselineVersion,
      currentVersion,
      changeType: 'structure',
      subjectId: change.recordId,
      fieldPath: change.recordType,
      kind: change.kind,
      baselineStatus: null,
      currentStatus: null,
    });
  }
  return values.map((value) => ({
    signature: commonFactUncertaintySignature(value),
    ...value,
  }));
}

export async function buildCommonFactReleaseAudit(
  input: AuditInput,
): Promise<CommonFactReleaseAuditReport> {
  const maps = [...input.maps].sort(chronological);
  const comparisonMaps = [...(input.comparisonMaps ?? maps)].sort(chronological);
  const failures: string[] = [];
  const pairs: CommonFactReleasePair[] = [];
  const uncertainties: CommonFactReleaseUncertainty[] = [];

  if (maps.length < 2) failures.push('正式地图库少于两个版本，无法执行相邻版本闭环审计');
  if (comparisonMaps.length < 2) failures.push('公共事实审计范围少于两个版本');
  if (input.expectedMapSignatures) {
    const actualMapSignatures = new Set(maps.map(commonFactReleaseMapSignature));
    for (const signature of actualMapSignatures) {
      if (!input.expectedMapSignatures.has(signature)) {
        failures.push(`正式地图库出现未经基线确认的版本：${signature}`);
      }
    }
    for (const signature of input.expectedMapSignatures) {
      if (!actualMapSignatures.has(signature)) {
        failures.push(`正式地图版本基线缺失：${signature}`);
      }
    }
  }
  for (const map of maps) {
    if (map.artifactReadError) {
      failures.push(`${map.version || map.name} 工件读取失败：${map.artifactReadError}`);
    }
    if (!map.factCoverageDeclared) {
      failures.push(`${map.version || map.name} 未声明公共事实覆盖完成`);
    }
    if (map.commonFactBuilderVersion !== input.requiredBuilderVersion) {
      failures.push(
        `${map.version || map.name} 公共事实构建器版本为 ${map.commonFactBuilderVersion ?? '缺失'}，要求 ${input.requiredBuilderVersion}`,
      );
    }
  }

  const registeredMapIds = new Set(maps.map((map) => map.id));
  if (new Set(comparisonMaps.map((map) => map.id)).size !== comparisonMaps.length) {
    failures.push('公共事实审计范围包含重复地图');
  }
  for (const map of comparisonMaps) {
    if (!registeredMapIds.has(map.id)) {
      failures.push(`${map.version || map.name} 不属于正式地图库，不能进入公共事实审计范围`);
    }
  }

  for (let index = 1; index < comparisonMaps.length; index += 1) {
    const baseline = comparisonMaps[index - 1];
    const current = comparisonMaps[index];
    const label = `${baseline.version || baseline.name} → ${current.version || current.name}`;
    try {
      const report = await input.compare(baseline.id, current.id);
      const common = report.commonFactComparison;
      const domains = report.commonFactDomainCoverage;
      const issues: string[] = [];
      if (!common || common.availability !== 'complete') {
        issues.push('至少一个版本缺少公共事实图');
      } else if (!common.coverageComplete) {
        issues.push(...common.issues, '原始变化覆盖不完整');
      }
      if (!domains || domains.availability !== 'complete') {
        issues.push('公共事实变化未进入领域归属层');
      } else if (!domains.coverageComplete) {
        issues.push(...domains.issues, '领域归属覆盖不完整');
      }
      if ((domains?.summary.unassigned ?? 0) > 0) {
        issues.push('存在尚未归属到业务对象的变化');
      }

      const unexplainedArtifacts = common?.artifacts
        .filter((artifact) => {
          if (artifact.kind === 'unchanged' || artifact.semanticChangeCount > 0) return false;
          const rawChanges = common.rawChanges.filter((change) =>
            change.sourceArtifactIds.includes(artifact.artifactId));
          const explicitlyTechnical = rawChanges.length > 0 && rawChanges.every((change) =>
            change.comparisonClass === 'technical' && change.displayPolicy === 'hidden');
          return !explicitlyTechnical;
        })
        .map((artifact) => artifact.path) ?? [];
      if (unexplainedArtifacts.length > 0) {
        issues.push(
          `${unexplainedArtifacts.length} 个变化工件只有原始字段变化，没有语义变化解释`,
        );
      }
      const pairUncertainties = uncertaintiesFromReport(
        baseline.version || baseline.name,
        current.version || current.name,
        report,
      );
      uncertainties.push(...pairUncertainties);
      const unassignedDetails = domains?.groups
        .filter((group) => group.domain === 'unassigned')
        .flatMap((group) => group.changes.map((change) => ({
          id: change.id,
          ownerName: change.ownerName,
          subjectName: change.subjectName,
          field: change.field,
          sourceFieldPath: change.sourceFieldPath,
        }))) ?? [];
      const pair: CommonFactReleasePair = {
        baselineMapId: baseline.id,
        baselineVersion: baseline.version,
        currentMapId: current.id,
        currentVersion: current.version,
        rawChanges: common?.summary.rawChanges ?? 0,
        semanticChanges: common?.summary.semanticChanges ?? 0,
        structureChanges: common?.summary.structureChanges ?? 0,
        translatedChanges: domains?.summary.translated ?? 0,
        supplementalChanges: domains?.summary.supplemental ?? 0,
        uncertainChanges: pairUncertainties.length,
        changedArtifacts: common?.summary.changedArtifacts ?? 0,
        unexplainedArtifacts,
        unassignedChanges: domains?.summary.unassigned ?? 0,
        unassignedDetails,
        coverageComplete: Boolean(
          common?.coverageComplete
          && domains?.coverageComplete
          && domains.summary.unassigned === 0
          && unexplainedArtifacts.length === 0,
        ),
        issues: [...new Set(issues)],
      };
      pairs.push(pair);
      for (const issue of pair.issues) failures.push(`${label}：${issue}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${label}：对比执行失败：${message}`);
      pairs.push({
        baselineMapId: baseline.id,
        baselineVersion: baseline.version,
        currentMapId: current.id,
        currentVersion: current.version,
        rawChanges: 0,
        semanticChanges: 0,
        structureChanges: 0,
        translatedChanges: 0,
        supplementalChanges: 0,
        uncertainChanges: 0,
        changedArtifacts: 0,
        unexplainedArtifacts: [],
        unassignedChanges: 0,
        unassignedDetails: [],
        coverageComplete: false,
        issues: [message],
      });
    }
  }

  const actualUncertainties = new Set(uncertainties.map((item) => item.signature));
  const uncertaintyDigest = commonFactUncertaintyDigest(actualUncertainties);
  if (input.expectedUncertainty) {
    if (actualUncertainties.size !== input.expectedUncertainty.count
      || uncertaintyDigest !== input.expectedUncertainty.digest) {
      failures.push(
        `不确定变化基线漂移：实际 ${actualUncertainties.size} 条/${uncertaintyDigest}，`
        + `基线 ${input.expectedUncertainty.count} 条/${input.expectedUncertainty.digest}`,
      );
    }
  } else if (input.allowedUncertaintySignatures) {
    for (const signature of actualUncertainties) {
      if (!input.allowedUncertaintySignatures.has(signature)) {
        failures.push(`出现未经确认的新推断变化：${signature}`);
      }
    }
    for (const signature of input.allowedUncertaintySignatures) {
      if (!actualUncertainties.has(signature)) {
        failures.push(`推断变化基线已经漂移，需要复核并更新：${signature}`);
      }
    }
  }

  const uniqueFailures = [...new Set(failures)];
  return {
    schemaVersion: 1,
    requiredBuilderVersion: input.requiredBuilderVersion,
    passed: uniqueFailures.length === 0,
    summary: {
      mapCount: maps.length,
      comparisonMapCount: comparisonMaps.length,
      pairCount: pairs.length,
      completePairCount: pairs.filter((pair) => pair.coverageComplete).length,
      rawChanges: pairs.reduce((total, pair) => total + pair.rawChanges, 0),
      semanticChanges: pairs.reduce((total, pair) => total + pair.semanticChanges, 0),
      translatedChanges: pairs.reduce((total, pair) => total + pair.translatedChanges, 0),
      supplementalChanges: pairs.reduce((total, pair) => total + pair.supplementalChanges, 0),
      uncertainChanges: uncertainties.length,
      uncertaintyDigest,
      unexplainedArtifacts: pairs.reduce(
        (total, pair) => total + pair.unexplainedArtifacts.length,
        0,
      ),
      unassignedChanges: pairs.reduce((total, pair) => total + pair.unassignedChanges, 0),
      failureCount: uniqueFailures.length,
    },
    maps: maps.map((map) => ({
      mapId: map.id,
      version: map.version,
      factCoverageDeclared: map.factCoverageDeclared,
      commonFactBuilderVersion: map.commonFactBuilderVersion,
      ...(map.artifactReadError ? { artifactReadError: map.artifactReadError } : {}),
    })),
    comparisonVersions: comparisonMaps.map((map) => map.version),
    pairs,
    uncertainties,
    failures: uniqueFailures,
  };
}
