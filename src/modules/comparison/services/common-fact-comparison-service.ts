import {performanceSpan} from '../../maps/services/performance-trace.js';
import {readActiveReconstruction} from '../../maps/services/reconstruction-snapshot-store.js';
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
  ComparisonKnowledgeEvent,
} from '../types/comparison.js';
import { isKnownState, knowledgeState } from '../utils/fact-knowledge.js';
import { requiresFormulaProof } from '../utils/change-magnitude.js';
import { compareScriptSemantics, hasNestedFormula, semanticBindingsChanged } from '../utils/script-semantic-comparison.js';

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
  return !sameValue(factValue(baseline), factValue(current));
}

function sameOptionalValue(
  left: CommonFactValueChange,
  right: CommonFactValueChange,
  field: 'oldValue' | 'newValue',
): boolean {
  return Object.hasOwn(left, field) === Object.hasOwn(right, field)
    && sameValue(left[field], right[field]);
}

function removeExactTargetProjectionDuplicates(
  changes: CommonFactValueChange[],
): CommonFactValueChange[] {
  const actualTargets = new Map(
    changes
      .filter((change) => change.fieldPath === 'skill.actual.targets')
      .map((change) => [change.subjectId, change]),
  );
  return changes.filter((change) => {
    if (change.fieldPath !== 'skill.comparison.targets') return true;
    const actual = actualTargets.get(change.subjectId);
    if (!actual) return true;
    // These paths are two projections of the same skill target. Suppress one
    // semantic row only when the complete before/after facts and certainty
    // agree. The artifact.raw facts remain in rawChanges as source evidence.
    return !(change.kind === actual.kind
      && change.certainty === actual.certainty
      && change.baselineStatus === actual.baselineStatus
      && change.currentStatus === actual.currentStatus
      && sameOptionalValue(change, actual, 'oldValue')
      && sameOptionalValue(change, actual, 'newValue'));
  });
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
  const { sourceIds: _sourceIds, status: _status, ...stable } = record;
  if ('roles' in stable) {
    const { roles: _roles, ...entityIdentity } = stable;
    return entityIdentity;
  }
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
      gameplaySemanticChanges:0,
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
  const provenPresence = baseline?.sourcePresence?.evidenceId && current?.sourcePresence?.evidenceId;
  const sourceAddition = provenPresence && baseline.sourcePresence!.state === 'absent' && current.sourcePresence!.state === 'present';
  const sourceRemoval = provenPresence && baseline.sourcePresence!.state === 'present' && current.sourcePresence!.state === 'absent';
  return {
    factId: fact.id,
    semanticEventId: fact.lineage?.semanticEventId ?? fact.id,
    runtimeEffectState: /description|effect|mechanism/iu.test(fact.fieldPath)
      || [factValue(baseline), factValue(current)].some(hasNestedFormula)
      || [factValue(baseline), factValue(current)].some(value => typeof value === 'string' && requiresFormulaProof(value))
      ? 'unknown' : 'scalar_field_known',
    lineageRole: fact.lineage?.role ?? 'canonical',
    derivedFrom: fact.lineage?.derivedFrom ?? [],
    assessment: sourceAddition || sourceRemoval ? 'confirmed_change' : !baseline || !current
      ? (!baseline ? 'data_supplement' : 'needs_review')
      : !isKnownState(knowledgeState(baseline)) || !isKnownState(knowledgeState(current))
        ? (!isKnownState(knowledgeState(baseline)) && isKnownState(knowledgeState(current)) ? 'data_supplement' : 'needs_review')
        : 'confirmed_change',
    evidenceAxis: provenPresence ? 'source_change' : 'unknown',
    subjectKind: fact.subjectKind,
    subjectId: fact.subjectId,
    ...identity,
    fieldPath: fact.fieldPath,
    kind: sourceAddition ? 'added' : sourceRemoval ? 'removed' : changeKind(baseline, current),
    certainty: !(sourceAddition || sourceRemoval) && (!baseline || !current || !isKnownState(knowledgeState(baseline)) || !isKnownState(knowledgeState(current)))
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

  if (/^[a-f0-9]{64}$/u.test(baseline.mapSha256) && baseline.mapSha256 === current.mapSha256) {
    const report=zeroReport('complete', ['原地图哈希相同；解析、证据和解释修订只计知识变化。']);
    const oldFacts=new Map(baseline.facts.map(f=>[f.id,f]));const newFacts=new Map(current.facts.map(f=>[f.id,f]));
    report.knowledgeEvents=[];
    for(const id of new Set([...oldFacts.keys(),...newFacts.keys()])) {
      const old=oldFacts.get(id),now=newFacts.get(id);
      if(!sameValue(old?.value,now?.value)||old?.status!==now?.status)report.knowledgeEvents.push({factId:id,type:'KNOWLEDGE_STATUS_CHANGE',baselineState:knowledgeState(old),currentState:knowledgeState(now),gameplayDirection:'unknown',oldValue:old?.value,newValue:now?.value});
    }
    return report;
  }
  if(Boolean(baseline.reconstructionSnapshot)!==Boolean(current.reconstructionSnapshot)
    ||baseline.reconstructionSnapshot&&baseline.reconstructionSnapshot.adapterRevision!==current.reconstructionSnapshot?.adapterRevision) {
    return zeroReport('partial',['两侧塔事实的解释契约不同；缺少独立语义配对证明，不能将纠正或识别能力变化报告成地图变化。']);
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
  const knowledgeEvents: ComparisonKnowledgeEvent[] = [];
  for (const id of [...new Set([...oldFacts.keys(), ...newFacts.keys()])].sort()) {
    const oldFact = oldFacts.get(id);
    const newFact = newFacts.get(id);
    if (!(oldFact?.comparable || newFact?.comparable)) continue;
    const oldState = knowledgeState(oldFact);
    const newState = knowledgeState(newFact);
    if (!isRawCoverageFact(newFact ?? oldFact!) && (oldState !== newState || !oldFact || !newFact)) {
      knowledgeEvents.push({
        factId: id,
        type: isKnownState(oldState) && !isKnownState(newState) ? 'PARSER_COVERAGE_REGRESSION'
          : !isKnownState(oldState) && isKnownState(newState) ? 'KNOWLEDGE_GAIN'
          : !oldFact || !newFact ? 'SOURCE_PRESENCE_UNPROVEN' : 'KNOWLEDGE_STATUS_CHANGE',
        baselineState: oldState, currentState: newState, gameplayDirection: 'unknown',
        ...(oldFact ? { oldValue: factValue(oldFact) } : {}),
        ...(newFact ? { newValue: factValue(newFact) } : {}),
      });
    }
    const trustedBinding = (fact: CommonFactRecord, sha: string) => fact.semanticProof?.sourceSha256 === sha
      ? fact : { ...fact, semanticProof: undefined };
    const bindingChanged = oldFact && newFact && semanticBindingsChanged(trustedBinding(oldFact, baseline.mapSha256), trustedBinding(newFact, current.mapSha256));
    if (!comparableFactChanged(oldFact, newFact) && !bindingChanged) continue;
    const change = buildFactChange(
      oldFact,
      newFact,
      entities,
      relations,
      artifacts,
      sourceToArtifacts,
    );
    const reviewed = (f: CommonFactRecord | undefined, doc: CommonFactLayerDocument) =>
      f?.reviewedExecution?.mapSha256 === doc.mapSha256 && f.reviewedExecution.sourceIds.length > 0
      && f.reviewedExecution.sourceIds.every(id => doc.sources.some(s => s.id === id
        && s.sourceType === 'reviewed_script_calculation' && s.sourceFile === 'war3map.j'
        && s.sourceLine && s.rawField === f.fieldPath.replace(/^skill\.(?:actual|comparison)\./u, '')));
    if (reviewed(oldFact, baseline) && reviewed(newFact, current)
      && change.assessment === 'confirmed_change') change.runtimeEffectState = 'scalar_field_known';
    factChanges.push(change);
  }
  const semanticFactChanges = removeExactTargetProjectionDuplicates(factChanges);
  const rawChanges = semanticFactChanges.filter((change) => {
    const fact = newFacts.get(change.factId) ?? oldFacts.get(change.factId)!;
    return isRawCoverageFact(fact);
  });
  const legacyChanges = semanticFactChanges.filter((change) => {
    const fact = newFacts.get(change.factId) ?? oldFacts.get(change.factId)!;
    return !isRawCoverageFact(fact) && !isArtifactFact(fact);
  });
  const provenanceChanges: CommonFactValueChange[] = [];
  const projections: CommonFactValueChange[] = [];
  const changes: CommonFactValueChange[] = [];
  const descriptionChanges: CommonFactValueChange[] = [];
  // Prefer the proven bound-level aggregate over its engine/level projections.
  // Complete values for every state are retained in the aggregate; no matching
  // by numeric coincidence across abilities, forms or conditions is permitted.
  const aggregates = new Map<string, CommonFactValueChange>();
  const aggregateParents = new Set<string>();
  for (const change of legacyChanges) {
    const old = oldFacts.get(change.factId)?.lineage, now = newFacts.get(change.factId)?.lineage;
    if (old?.role !== 'aggregate' || now?.role !== 'aggregate'
      || old.proof !== 'bound_engine_level_values_renderer' || old.proof !== now.proof
      || !sameValue(old.derivedFrom, now.derivedFrom) || !now.derivedFrom.length
      || !now.derivedFrom.every(id => oldFacts.has(id) && newFacts.has(id))
      || !now.derivedFrom.some(id => comparableFactChanged(oldFacts.get(id), newFacts.get(id)))) continue;
    const key = JSON.stringify(now.derivedFrom);
    if (!aggregates.has(key) || change.fieldPath.startsWith('skill.actual.')) aggregates.set(key, change);
    now.derivedFrom.forEach(id => aggregateParents.add(id));
  }
  const byEvent = new Map<string, CommonFactValueChange>();
  for (const change of legacyChanges) {
    const oldFact = oldFacts.get(change.factId), newFact = newFacts.get(change.factId);
    const trusted = (fact: CommonFactRecord, sourceSha: string) => fact.semanticProof?.sourceSha256 === sourceSha
      ? fact : { ...fact, semanticProof: undefined };
    const semantic = oldFact && newFact ? compareScriptSemantics(trusted(oldFact, baseline.mapSha256), trusted(newFact, current.mapSha256)) : 'changed';
    const provenOperands = (fact: CommonFactRecord | undefined, sha: string) =>
      fact?.semanticProof?.sourceSha256 === sha && Object.values(fact.semanticProof.operands).length > 0
      && Object.values(fact.semanticProof.operands).every(p => p.state === 'proven');
    if (semantic === 'changed' && !hasNestedFormula(change.oldValue) && !hasNestedFormula(change.newValue)
      && provenOperands(oldFact, baseline.mapSha256) && provenOperands(newFact, current.mapSha256)
      && change.assessment === 'confirmed_change') change.runtimeEffectState = 'scalar_field_known';
    if (change.comparisonClass === 'technical'
      || change.kind === 'modified' && semantic === 'equal') {
      provenanceChanges.push({ ...change, evidenceAxis: 'provenance_change' });
      continue;
    }
    const lineage = newFacts.get(change.factId)?.lineage;
    const oldLineageForAggregate = oldFacts.get(change.factId)?.lineage;
    const aggregateKey = lineage?.proof === 'bound_engine_level_values_renderer' ? JSON.stringify(lineage.derivedFrom) : null;
    const canonicalAggregate = aggregateKey ? aggregates.get(aggregateKey) : undefined;
    if (aggregateKey && oldLineageForAggregate && oldLineageForAggregate.proof === lineage?.proof
      && sameValue(oldLineageForAggregate.derivedFrom, lineage?.derivedFrom)
      && lineage!.derivedFrom.length > 0
      && lineage!.derivedFrom.every(id => oldFacts.has(id) && newFacts.has(id)
        && !comparableFactChanged(oldFacts.get(id), newFacts.get(id)))) {
      provenanceChanges.push({ ...change, evidenceAxis: 'provenance_change', runtimeEffectState: 'unknown' }); continue;
    }
    if (aggregateParents.has(change.factId) || canonicalAggregate && canonicalAggregate !== change
      || lineage?.proof === 'bound_ability_level_engine_field' && oldLineageForAggregate?.proof === lineage.proof
        && lineage.derivedFrom.some(id => aggregateParents.has(id))) {
      projections.push(change); continue;
    }
    if (semantic === 'unknown') {
      change.assessment = 'needs_review';
      change.certainty = 'uncertain';
      change.runtimeEffectState = 'unknown';
      change.evidenceAxis = 'unknown';
      const oldOperands = Object.values(oldFact?.semanticProof?.operands ?? {}), newOperands = Object.values(newFact?.semanticProof?.operands ?? {});
      const oldProven = oldOperands.length > 0 && oldOperands.every(p => p.state === 'proven');
      const newProven = newOperands.length > 0 && newOperands.every(p => p.state === 'proven');
      knowledgeEvents.push({ factId: change.factId, type: oldProven && !newProven ? 'PARSER_COVERAGE_REGRESSION'
        : !oldProven && newProven ? 'KNOWLEDGE_GAIN' : 'KNOWLEDGE_STATUS_CHANGE',
        baselineState: 'semantic_binding_unproven', currentState: 'semantic_binding_unproven',
        gameplayDirection: 'unknown', oldValue: change.oldValue, newValue: change.newValue });
    }
    const oldLineage = oldFacts.get(change.factId)?.lineage;
    const newLineage = newFacts.get(change.factId)?.lineage;
    // Both sides must prove the same lineage, not just share displayed numbers.
    const proven = oldLineage && newLineage && oldLineage.semanticEventId === newLineage.semanticEventId
      && oldLineage.proof === newLineage.proof;
    const primary = proven ? byEvent.get(change.semanticEventId!) : undefined;
    const parentsChanged = (change.derivedFrom?.length ?? 0) > 0
      && change.derivedFrom!.some(id => legacyChanges.some(parent => parent.factId === id))
      && change.derivedFrom!.every(id => oldFacts.has(id) && newFacts.has(id));
    if (proven && parentsChanged && ['projection', 'raw'].includes(change.lineageRole!)
      || primary && sameValue(primary.oldValue, change.oldValue) && sameValue(primary.newValue, change.newValue)) {
      projections.push(change);
      continue;
    }
    if (proven) byEvent.set(change.semanticEventId!, change);
    if (/(?:^|[.:])(?:description|descriptions|tip|ubertip)$/iu.test(change.fieldPath)) {
      descriptionChanges.push({ ...change, evidenceAxis: 'description_change', runtimeEffectState: 'unknown' });
      continue;
    }
    changes.push(change);
  }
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
  if (baseline.mapSha256 !== current.mapSha256) {
    knowledgeEvents.push({ factId: 'coverage:original-map', type: 'UNINTERPRETED_SOURCE_CHANGE',
      baselineState: baseline.mapSha256, currentState: current.mapSha256, gameplayDirection: 'unknown' });
    issues.push('原地图内容不同；已提取工件之外的脚本与未知区域尚未证明完整覆盖。');
  }

  return {
    availability: 'complete',
    // This is not full-map coverage. KnownCoverage explicitly describes the
    // bounded scope; unextracted original source is never silently certified.
    coverageComplete: false,
    knownCoverage: {
      scope: 'normalized_runtime_artifacts', originalMapCoverageComplete: false,
      runtimeArtifactCoverageComplete: baseline.coverage.sourceCoverageComplete
      && current.coverage.sourceCoverageComplete
      && baseline.coverage.semanticCoverageStatus === 'diff_ready'
      && current.coverage.semanticCoverageStatus === 'diff_ready'
      && unresolvedArtifacts.length === 0,
      baselineSnapshotIdentity: 'legacy_unverified', currentSnapshotIdentity: 'legacy_unverified',
      knownFacts: current.facts.filter(fact => !isArtifactFact(fact) && fact.comparisonClass !== 'technical' && isKnownState(knowledgeState(fact))).length,
      uncertainFacts: current.facts.filter(fact => !isArtifactFact(fact) && fact.comparisonClass !== 'technical' && !isKnownState(knowledgeState(fact))).length,
      coverageRegressions: knowledgeEvents.filter(event => event.type === 'PARSER_COVERAGE_REGRESSION').length,
      unknownRegions: [...new Set([
        ...(baseline.coverage.uninterpretedSourceRegions ?? []), ...(current.coverage.uninterpretedSourceRegions ?? []),
        '未解释的脚本函数、调用链和绑定条件', '未提取的地图成员与未知机制',
      ])].sort(),
    },
    legacySummary: {
      comparableFacts: new Set([...baseline.facts.filter(f => f.comparable).map(f => f.id), ...current.facts.filter(f => f.comparable).map(f => f.id)]).size,
      added: factChanges.filter(c => c.kind === 'added').length,
      removed: factChanges.filter(c => c.kind === 'removed').length,
      modified: factChanges.filter(c => c.kind === 'modified').length,
      uncertain: factChanges.filter(c => isUncertain(c.baselineStatus ?? undefined) || isUncertain(c.currentStatus ?? undefined)).length,
      rawChanges: rawChanges.length, semanticChanges: legacyChanges.length,
      structureChanges: structureChanges.length, changedArtifacts: changedArtifacts.length, unresolvedArtifacts: unresolvedArtifacts.length,
    },
    summary: {
      legacySemanticChanges: legacyChanges.length,
      rawCandidates: factChanges.length + structureChanges.length,
      needsReview: changes.filter(c => c.assessment === 'needs_review').length,
      explanationDowngrades: knowledgeEvents.filter(e => e.type === 'PARSER_COVERAGE_REGRESSION').length,
      descriptionChanges: descriptionChanges.length,
      gameplaySemanticChanges: changes.filter(c => c.assessment === 'confirmed_change' && c.runtimeEffectState === 'scalar_field_known').length,
      projectionChanges: projections.length, provenanceChanges: provenanceChanges.length,
      knowledgeEvents: knowledgeEvents.length,
      comparableFacts: new Set([
        ...baseline.facts.filter((fact) => fact.comparable).map((fact) => fact.id),
        ...current.facts.filter((fact) => fact.comparable).map((fact) => fact.id),
      ]).size,
      added: factChanges.filter((change) => change.kind === 'added').length,
      removed: factChanges.filter((change) => change.kind === 'removed').length,
      modified: factChanges.filter((change) => change.kind === 'modified').length,
      uncertain: factChanges.filter((change) => change.certainty === 'uncertain').length,
      rawChanges: rawChanges.length,
      semanticChanges: changes.length + descriptionChanges.length,
      structureChanges: structureChanges.length,
      changedArtifacts: changedArtifacts.length,
      unresolvedArtifacts: unresolvedArtifacts.length,
    },
    changes,
    descriptionChanges,
    legacyChanges,
    projections,
    provenanceChanges,
    knowledgeEvents,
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
  const factIds = uniqueIds(document.facts, '事实');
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
    if (fact.lineage && (!factIds.has(fact.lineage.semanticEventId)
      || fact.lineage.derivedFrom.some(id => !factIds.has(id))
      || !['canonical', 'projection', 'aggregate', 'raw'].includes(fact.lineage.role)
      || !fact.lineage.proof)) throw new Error('公共事实图 lineage 无效');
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
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      const active=await readActiveReconstruction(path.dirname(artifactRoot),expectedMapSha256,'comparison');
      return active?.common??null;
    }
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
    return effectiveReconstruction(cached,artifactRoot,expectedMapSha256);
  }
  const endDecode=performanceSpan('common.legacy.decompress',{map:expectedMapSha256});const raw = await gunzipAsync(archive, { maxOutputLength: MAX_GRAPH_BYTES });endDecode();
  if (sha256(raw) !== manifest.graphSha256) {
    throw new Error('公共事实图哈希校验失败');
  }
  let value: unknown;
  try {
    const endParse=performanceSpan('common.legacy.parse',{map:expectedMapSha256,bytes:raw.length});value = JSON.parse(raw.toString('utf8')) as unknown;endParse();
  } catch {
    throw new Error('公共事实图不是有效 JSON');
  }
  const endValidation=performanceSpan('common.legacy.validate_index',{map:expectedMapSha256});const document = validateDocument(value, expectedMapSha256);endValidation();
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
  return effectiveReconstruction(document,artifactRoot,expectedMapSha256);
}

async function effectiveReconstruction(document:CommonFactLayerDocument,artifactRoot:string,expectedMapSha256:string):Promise<CommonFactLayerDocument>{
  const reconstruction=await readActiveReconstruction(path.dirname(artifactRoot),expectedMapSha256,'comparison');
  if(!reconstruction)return document;
  const endMerge=performanceSpan('common.effective_overlay');const fresh=reconstruction.common;const roots=new Set(fresh.entities.map(e=>e.id));
  // Follow only the legacy tower presentation relationships. Preserve every old record,
  // but none of its skill/configuration projections can override new source authority.
  const projectionRelations=new Set(['tower_has_skill','skill_has_level','skill_binds_ability','unit_has_weapon','unit_has_attack_variant','variant_enables_weapon','unit_retains_ability','unit_gains_capture_ability']);
  let expanded=true;while(expanded){expanded=false;for(const r of document.relations)if(projectionRelations.has(r.type)&&roots.has(r.fromEntityId)&&!roots.has(r.toEntityId)){roots.add(r.toEntityId);expanded=true;}}
  for(const a of document.sourceArtifacts)if(a.kind==='tower_module')roots.add(a.id);
  const oldFacts=document.facts.map(f=>roots.has(f.subjectId)?{...f,comparable:false,comparisonClass:'technical' as const,displayPolicy:'hidden' as const,reviewReasons:[...f.reviewReasons,'历史存储投影；有效事实由本原图的重建快照提供。']}:f);
  const facts=[...oldFacts,...fresh.facts],entities=[...new Map([...document.entities,...fresh.entities].map(e=>[e.id,e])).values()];
  const statuses={confirmed:0,inferred:0,conflicting:0,unresolved:0,unsupported:0};for(const f of facts)statuses[f.status]++;
  endMerge();return {...document,generatedFrom:'tower_reconstruction',reconstructionSnapshot:fresh.reconstructionSnapshot,facts,entities,relations:[...document.relations,...fresh.relations],sources:[...document.sources,...fresh.sources],coverage:{...document.coverage,semanticCoverageStatus:'foundation',sourceCoverageComplete:false,entityCount:entities.length,relationCount:document.relations.length+fresh.relations.length,relationTypeCounts:Object.fromEntries([...new Set([...document.relations,...fresh.relations].map(r=>r.type))].map(type=>[type,[...document.relations,...fresh.relations].filter(r=>r.type===type).length])),factCount:facts.length,factStatusCounts:statuses,comparableFactCount:facts.filter(f=>f.comparable).length,issues:[...document.coverage.issues,'塔事实采用版本隔离的重建快照；旧投影保留审计。']}};
}
