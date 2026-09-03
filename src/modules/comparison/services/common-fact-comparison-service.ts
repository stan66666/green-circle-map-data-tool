import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

import type {
  CommonFactEntity,
  CommonFactLayerDocument,
  CommonFactLayerManifest,
  CommonFactRecord,
  CommonFactRelation,
  CommonFactSourceArtifact,
  CommonFactStatus,
} from '@/shared/types/common-fact-layer.js';
import type {
  CommonFactArtifactChange,
  CommonFactChangeKind,
  CommonFactComparisonReport,
  CommonFactStructureChange,
  CommonFactValueChange,
} from '../types/comparison.js';

const gunzipAsync = promisify(gunzip);
const MAX_GRAPH_BYTES = 256 * 1024 * 1024;
const UNCERTAIN_STATUSES = new Set<CommonFactStatus>([
  'inferred',
  'conflicting',
  'unresolved',
  'unsupported',
]);

function sha256(value: Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, canonicalize(item)]),
  );
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

function factValue(fact: CommonFactRecord | undefined): unknown {
  return fact && 'values' in fact ? fact.values : fact?.value;
}

function isUncertain(status: CommonFactStatus | undefined): boolean {
  return status !== undefined && UNCERTAIN_STATUSES.has(status);
}

function isRawCoverageFact(fact: CommonFactRecord): boolean {
  return fact.fieldPath === 'artifact.payloadDigest'
    || fact.fieldPath.startsWith('artifact.raw/');
}

function isArtifactFact(fact: CommonFactRecord): boolean {
  return fact.subjectKind === 'entity' && fact.subjectId.startsWith('artifact:');
}

function comparableFactChanged(
  baseline: CommonFactRecord | undefined,
  current: CommonFactRecord | undefined,
): boolean {
  if (!baseline || !current) return true;
  return !sameValue(factValue(baseline), factValue(current))
    || baseline.status !== current.status
    || baseline.comparisonClass !== current.comparisonClass
    || baseline.displayPolicy !== current.displayPolicy;
}

function changeKind(
  baseline: unknown | undefined,
  current: unknown | undefined,
): CommonFactChangeKind {
  if (baseline === undefined) return 'added';
  if (current === undefined) return 'removed';
  return 'modified';
}

function recordProjection(record: CommonFactEntity | CommonFactRelation): unknown {
  const { sourceIds: _sourceIds, ...stable } = record;
  return stable;
}

function zeroReport(
  availability: CommonFactComparisonReport['availability'],
  issues: string[],
): CommonFactComparisonReport {
  return {
    availability,
    coverageComplete: false,
    summary: {
      comparableFacts: 0,
      added: 0,
      removed: 0,
      modified: 0,
      uncertain: 0,
      rawChanges: 0,
      semanticChanges: 0,
      structureChanges: 0,
      changedArtifacts: 0,
      unresolvedArtifacts: 0,
    },
    changes: [],
    rawChanges: [],
    structureChanges: [],
    artifacts: [],
    issues,
  };
}

function artifactIndexes(
  baseline: CommonFactLayerDocument,
  current: CommonFactLayerDocument,
) {
  const artifacts = new Map<string, CommonFactSourceArtifact>();
  const sourceToArtifacts = new Map<string, Set<string>>();
  for (const artifact of [...baseline.sourceArtifacts, ...current.sourceArtifacts]) {
    artifacts.set(artifact.id, artifact);
    const ids = sourceToArtifacts.get(artifact.sourceId) ?? new Set<string>();
    ids.add(artifact.id);
    sourceToArtifacts.set(artifact.sourceId, ids);
  }
  return { artifacts, sourceToArtifacts };
}

function sourceArtifactIds(
  subjectId: string,
  sourceIds: string[],
  artifacts: Map<string, CommonFactSourceArtifact>,
  sourceToArtifacts: Map<string, Set<string>>,
): string[] {
  const result = new Set<string>();
  if (artifacts.has(subjectId)) result.add(subjectId);
  for (const sourceId of sourceIds) {
    for (const artifactId of sourceToArtifacts.get(sourceId) ?? []) {
      result.add(artifactId);
    }
  }
  return [...result].sort();
}

function subjectIdentity(
  fact: CommonFactRecord,
  entities: Map<string, CommonFactEntity>,
  relations: Map<string, CommonFactRelation>,
): { subjectType: string; subjectName: string } {
  if (fact.subjectKind === 'entity') {
    const entity = entities.get(fact.subjectId);
    return {
      subjectType: entity?.kind ?? 'entity',
      subjectName: entity?.name || entity?.nativeId || fact.subjectId,
    };
  }
  const relation = relations.get(fact.subjectId);
  const from = relation ? entities.get(relation.fromEntityId) : undefined;
  const to = relation ? entities.get(relation.toEntityId) : undefined;
  return {
    subjectType: relation?.type ?? 'relation',
    subjectName: relation
      ? `${from?.name || relation.fromEntityId} -> ${to?.name || relation.toEntityId}`
      : fact.subjectId,
  };
}

function buildFactChange(
  baseline: CommonFactRecord | undefined,
  current: CommonFactRecord | undefined,
  entities: Map<string, CommonFactEntity>,
  relations: Map<string, CommonFactRelation>,
  artifacts: Map<string, CommonFactSourceArtifact>,
  sourceToArtifacts: Map<string, Set<string>>,
): CommonFactValueChange {
  const fact = current ?? baseline!;
  const identity = subjectIdentity(fact, entities, relations);
  return {
    factId: fact.id,
    subjectKind: fact.subjectKind,
    subjectId: fact.subjectId,
    ...identity,
    fieldPath: fact.fieldPath,
    kind: changeKind(baseline, current),
    certainty: isUncertain(baseline?.status) || isUncertain(current?.status)
      ? 'uncertain'
      : 'confirmed',
    comparisonClass: current?.comparisonClass ?? baseline!.comparisonClass,
    displayPolicy: current?.displayPolicy ?? baseline!.displayPolicy,
    baselineStatus: baseline?.status ?? null,
    currentStatus: current?.status ?? null,
    ...(baseline ? { oldValue: factValue(baseline) } : {}),
    ...(current ? { newValue: factValue(current) } : {}),
    sourceArtifactIds: sourceArtifactIds(
      fact.subjectId,
      [...(baseline?.sourceIds ?? []), ...(current?.sourceIds ?? [])],
      artifacts,
      sourceToArtifacts,
    ),
  };
}

function compareStructures(
  baseline: CommonFactLayerDocument,
  current: CommonFactLayerDocument,
  artifacts: Map<string, CommonFactSourceArtifact>,
  sourceToArtifacts: Map<string, Set<string>>,
): CommonFactStructureChange[] {
  const changes: CommonFactStructureChange[] = [];
  const compare = <T extends CommonFactEntity | CommonFactRelation>(
    recordType: CommonFactStructureChange['recordType'],
    baselineRecords: T[],
    currentRecords: T[],
  ) => {
    const oldById = new Map(baselineRecords.map((item) => [item.id, item]));
    const newById = new Map(currentRecords.map((item) => [item.id, item]));
    for (const id of [...new Set([...oldById.keys(), ...newById.keys()])].sort()) {
      const oldRecord = oldById.get(id);
      const newRecord = newById.get(id);
      if (oldRecord && newRecord
        && sameValue(recordProjection(oldRecord), recordProjection(newRecord))) continue;
      if (recordType === 'entity'
        && (newRecord ?? oldRecord)?.id.startsWith('artifact:')) continue;
      const record = newRecord ?? oldRecord!;
      changes.push({
        recordType,
        recordId: id,
        kind: changeKind(oldRecord, newRecord),
        certainty: isUncertain(oldRecord?.status) || isUncertain(newRecord?.status)
          ? 'uncertain'
          : 'confirmed',
        ...(oldRecord ? { oldValue: recordProjection(oldRecord) } : {}),
        ...(newRecord ? { newValue: recordProjection(newRecord) } : {}),
        sourceArtifactIds: sourceArtifactIds(
          record.id,
          [...(oldRecord?.sourceIds ?? []), ...(newRecord?.sourceIds ?? [])],
          artifacts,
          sourceToArtifacts,
        ),
      });
    }
  };
  compare('entity', baseline.entities, current.entities);
  compare('relation', baseline.relations, current.relations);
  return changes;
}

export function buildCommonFactComparisonReport(
  baseline: CommonFactLayerDocument | null,
  current: CommonFactLayerDocument | null,
): CommonFactComparisonReport {
  if (!baseline && !current) {
    return zeroReport('legacy', ['两张地图均未生成公共事实差异层，继续使用旧对比结果']);
  }
  if (!baseline || !current) {
    return zeroReport('partial', ['只有一张地图具备公共事实差异层，无法执行统一事实对比']);
  }
  if (baseline.identityVersion !== current.identityVersion) {
    return zeroReport('partial', ['公共事实身份版本不一致，无法稳定配对']);
  }

  const { artifacts, sourceToArtifacts } = artifactIndexes(baseline, current);
  const entities = new Map(
    [...baseline.entities, ...current.entities].map((item) => [item.id, item]),
  );
  const relations = new Map(
    [...baseline.relations, ...current.relations].map((item) => [item.id, item]),
  );
  const oldFacts = new Map(baseline.facts.map((fact) => [fact.id, fact]));
  const newFacts = new Map(current.facts.map((fact) => [fact.id, fact]));
  const factChanges: CommonFactValueChange[] = [];
  for (const id of [...new Set([...oldFacts.keys(), ...newFacts.keys()])].sort()) {
    const oldFact = oldFacts.get(id);
    const newFact = newFacts.get(id);
    if (!(oldFact?.comparable || newFact?.comparable)) continue;
    if (!comparableFactChanged(oldFact, newFact)) continue;
    factChanges.push(buildFactChange(
      oldFact,
      newFact,
      entities,
      relations,
      artifacts,
      sourceToArtifacts,
    ));
  }
  const rawChanges = factChanges.filter((change) => {
    const fact = newFacts.get(change.factId) ?? oldFacts.get(change.factId)!;
    return isRawCoverageFact(fact);
  });
  const changes = factChanges.filter((change) => {
    const fact = newFacts.get(change.factId) ?? oldFacts.get(change.factId)!;
    return !isRawCoverageFact(fact) && !isArtifactFact(fact);
  });
  const structureChanges = compareStructures(
    baseline,
    current,
    artifacts,
    sourceToArtifacts,
  );

  const oldArtifacts = new Map(baseline.sourceArtifacts.map((item) => [item.id, item]));
  const newArtifacts = new Map(current.sourceArtifacts.map((item) => [item.id, item]));
  const artifactChanges: CommonFactArtifactChange[] = [];
  for (const id of [...new Set([...oldArtifacts.keys(), ...newArtifacts.keys()])].sort()) {
    const oldArtifact = oldArtifacts.get(id);
    const newArtifact = newArtifacts.get(id);
    const changed = !oldArtifact || !newArtifact
      || oldArtifact.comparableSha256 !== newArtifact.comparableSha256;
    const rawChangeCount = rawChanges.filter(
      (change) => change.sourceArtifactIds.includes(id),
    ).length;
    const semanticChangeCount = changes.filter(
      (change) => change.sourceArtifactIds.includes(id),
    ).length + structureChanges.filter(
      (change) => change.sourceArtifactIds.includes(id),
    ).length;
    artifactChanges.push({
      artifactId: id,
      path: newArtifact?.path ?? oldArtifact!.path,
      kind: changed ? changeKind(oldArtifact, newArtifact) : 'unchanged',
      coverageStatus: changed
        ? (rawChangeCount > 0 ? 'covered' : 'unresolved')
        : 'unchanged',
      rawChangeCount,
      semanticChangeCount,
    });
  }

  const changedArtifacts = artifactChanges.filter((item) => item.kind !== 'unchanged');
  const unresolvedArtifacts = changedArtifacts.filter(
    (item) => item.coverageStatus === 'unresolved',
  );
  const issues = [
    ...baseline.coverage.issues.map((issue) => `基线：${issue}`),
    ...current.coverage.issues.map((issue) => `当前：${issue}`),
  ];
  if (baseline.coverage.semanticCoverageStatus !== 'diff_ready'
    || current.coverage.semanticCoverageStatus !== 'diff_ready') {
    issues.push('至少一张地图仍是第一层事实工件，缺少逐字段原始变化兜底');
  }
  for (const artifact of unresolvedArtifacts) {
    issues.push(`源工件 ${artifact.path} 已变化，但没有对应的原始字段事实`);
  }

  return {
    availability: 'complete',
    coverageComplete: baseline.coverage.sourceCoverageComplete
      && current.coverage.sourceCoverageComplete
      && baseline.coverage.semanticCoverageStatus === 'diff_ready'
      && current.coverage.semanticCoverageStatus === 'diff_ready'
      && unresolvedArtifacts.length === 0,
    summary: {
      comparableFacts: new Set([
        ...baseline.facts.filter((fact) => fact.comparable).map((fact) => fact.id),
        ...current.facts.filter((fact) => fact.comparable).map((fact) => fact.id),
      ]).size,
      added: factChanges.filter((change) => change.kind === 'added').length,
      removed: factChanges.filter((change) => change.kind === 'removed').length,
      modified: factChanges.filter((change) => change.kind === 'modified').length,
      uncertain: factChanges.filter((change) => change.certainty === 'uncertain').length,
      rawChanges: rawChanges.length,
      semanticChanges: changes.length,
      structureChanges: structureChanges.length,
      changedArtifacts: changedArtifacts.length,
      unresolvedArtifacts: unresolvedArtifacts.length,
    },
    changes,
    rawChanges,
    structureChanges,
    artifacts: artifactChanges,
    issues: [...new Set(issues)],
  };
}

function asManifest(value: unknown): CommonFactLayerManifest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const manifest = value as Partial<CommonFactLayerManifest>;
  if (manifest.schemaVersion !== 1
    || manifest.identityVersion !== 1
    || typeof manifest.builderVersion !== 'string'
    || typeof manifest.mapSha256 !== 'string'
    || manifest.graphFile !== 'common_fact_layer.json.gz'
    || manifest.graphEncoding !== 'gzip+json'
    || typeof manifest.graphSha256 !== 'string'
    || typeof manifest.archiveSha256 !== 'string') return null;
  return manifest as CommonFactLayerManifest;
}

function validateDocument(
  value: unknown,
  expectedMapSha256: string,
): CommonFactLayerDocument {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('公共事实图根节点无效');
  }
  const document = value as Partial<CommonFactLayerDocument>;
  if (document.schemaVersion !== 1
    || document.identityVersion !== 1
    || document.mapSha256 !== expectedMapSha256
    || document.generatedFrom !== 'normalized_runtime_artifacts'
    || !Array.isArray(document.sourceArtifacts)
    || !Array.isArray(document.sources)
    || !Array.isArray(document.entities)
    || !Array.isArray(document.relations)
    || !Array.isArray(document.facts)
    || !document.coverage) {
    throw new Error('公共事实图结构或地图身份无效');
  }
  const uniqueIds = (items: Array<{ id: string }>, label: string) => {
    const ids = items.map((item) => item?.id);
    if (ids.some((id) => typeof id !== 'string' || id.length === 0)
      || new Set(ids).size !== ids.length) throw new Error(`公共事实图 ${label} ID 无效`);
    return new Set(ids);
  };
  const entityIds = uniqueIds(document.entities, '实体');
  const relationIds = uniqueIds(document.relations, '关系');
  const sourceIds = uniqueIds(document.sources, '来源');
  const artifactIds = uniqueIds(document.sourceArtifacts, '源工件');
  uniqueIds(document.facts, '事实');
  for (const relation of document.relations) {
    if (!entityIds.has(relation.fromEntityId) || !entityIds.has(relation.toEntityId)) {
      throw new Error('公共事实图存在悬空关系');
    }
  }
  for (const fact of document.facts) {
    const subjects = fact.subjectKind === 'entity' ? entityIds : relationIds;
    if (!subjects.has(fact.subjectId)
      || fact.sourceIds.some((sourceId) => !sourceIds.has(sourceId))) {
      throw new Error('公共事实图存在悬空事实');
    }
  }
  if (document.coverage.sourceArtifactCount !== artifactIds.size
    || document.coverage.entityCount !== entityIds.size
    || document.coverage.relationCount !== relationIds.size
    || document.coverage.factCount !== document.facts.length) {
    throw new Error('公共事实图覆盖计数不一致');
  }
  if (document.coverage.semanticCoverageStatus === 'diff_ready') {
    const rawFacts = document.facts.filter(
      (fact) => fact.fieldPath.startsWith('artifact.raw/'),
    );
    if (document.coverage.rawCoverageArtifactCount !== artifactIds.size
      || document.coverage.rawCoverageFactCount !== rawFacts.length
      || document.sourceArtifacts.some(
        (artifact) => !Number.isInteger(artifact.rawFactCount) || artifact.rawFactCount! <= 0,
      )) throw new Error('公共事实图逐字段兜底覆盖不完整');
  }
  return document as CommonFactLayerDocument;
}

export function createCommonFactLayerReader(): typeof readCommonFactLayer {
  const cache = new Map<string, CommonFactLayerDocument>();
  return (artifactRoot, expectedMapSha256) => loadCommonFactLayer(
    artifactRoot, expectedMapSha256, cache,
  );
}

export function readCommonFactLayer(
  artifactRoot: string,
  expectedMapSha256: string,
): Promise<CommonFactLayerDocument | null> {
  return loadCommonFactLayer(artifactRoot, expectedMapSha256);
}

async function loadCommonFactLayer(
  artifactRoot: string,
  expectedMapSha256: string,
  cache?: Map<string, CommonFactLayerDocument>,
): Promise<CommonFactLayerDocument | null> {
  const commonRoot = path.join(artifactRoot, 'common_facts');
  let manifestRaw: Buffer;
  let archive: Buffer;
  try {
    [manifestRaw, archive] = await Promise.all([
      readFile(path.join(commonRoot, 'manifest.json')),
      readFile(path.join(commonRoot, 'common_fact_layer.json.gz')),
    ]);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  let manifestValue: unknown;
  try {
    manifestValue = JSON.parse(manifestRaw.toString('utf8')) as unknown;
  } catch {
    throw new Error('公共事实清单不是有效 JSON');
  }
  const manifest = asManifest(manifestValue);
  if (!manifest || manifest.mapSha256 !== expectedMapSha256) {
    throw new Error('公共事实清单结构或地图身份无效');
  }
  if (sha256(archive) !== manifest.archiveSha256) {
    throw new Error('公共事实压缩包哈希校验失败');
  }
  // Recheck both files before reuse; map identity alone cannot detect a reparse.
  const cacheKey = `${expectedMapSha256}:${sha256(manifestRaw)}`;
  const cached = cache?.get(cacheKey);
  if (cached) {
    cache!.delete(cacheKey);
    cache!.set(cacheKey, cached);
    return cached;
  }
  const raw = await gunzipAsync(archive, { maxOutputLength: MAX_GRAPH_BYTES });
  if (sha256(raw) !== manifest.graphSha256) {
    throw new Error('公共事实图哈希校验失败');
  }
  let value: unknown;
  try {
    value = JSON.parse(raw.toString('utf8')) as unknown;
  } catch {
    throw new Error('公共事实图不是有效 JSON');
  }
  const document = validateDocument(value, expectedMapSha256);
  if (manifest.counts.sourceArtifacts !== document.sourceArtifacts.length
    || manifest.counts.entities !== document.entities.length
    || manifest.counts.relations !== document.relations.length
    || manifest.counts.facts !== document.facts.length) {
    throw new Error('公共事实清单与事实图计数不一致');
  }
  if (cache) {
    cache.set(cacheKey, document);
    while (cache.size > 2) cache.delete(cache.keys().next().value!);
  }
  return document;
}
