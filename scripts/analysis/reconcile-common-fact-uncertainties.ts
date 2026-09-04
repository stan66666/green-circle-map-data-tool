import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { readCommonFactLayer } from '../../src/modules/comparison/services/common-fact-comparison-service.js';
import {
  commonFactUncertaintyDigest,
  type CommonFactReleaseAuditReport,
  type CommonFactReleaseUncertainty,
} from '../../src/modules/comparison/services/common-fact-release-audit-service.js';
import type { CommonFactEntity, CommonFactRecord, CommonFactRelation, CommonFactSource } from '../../src/shared/types/common-fact-layer.js';

interface HistoricalRecord extends CommonFactReleaseUncertainty {
  baselineEvidence?: unknown;
  currentEvidence?: unknown;
}
interface Cohort {
  inputSummary: { uncertainChanges: number; uncertaintyDigest: string };
  groups: Array<{
    id: string;
    metadata: { name?: string; ownerName?: string };
    records: HistoricalRecord[];
  }>;
}
interface StageReport {
  finishedAt?: string;
  parserVersion: string;
  maps: Array<{
    version: string;
    mapId: string;
    manifest: { mapSha256: string; commonFactBuilderVersion: string };
  }>;
}
interface Evidence {
  fact: CommonFactRecord | null;
  structure?: CommonFactEntity | CommonFactRelation;
  name: string;
  sources: Array<CommonFactSource & { excerpt?: string }>;
}

function argument(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value || value.startsWith('--')) throw new Error(`Missing --${name}`);
  return value;
}
function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
function identity(record: Pick<CommonFactReleaseUncertainty, 'subjectId' | 'fieldPath'>): string {
  return `${record.subjectId}|${record.fieldPath}`;
}

async function main(): Promise<void> {
  const stage = path.resolve(argument('stage'));
  const auditPath = path.resolve(argument('audit'));
  const outputPath = path.resolve(argument('output'));
  const releaseBaseline = JSON.parse(
    await readFile('config/common-fact-release-baseline.json', 'utf8'),
  ) as { expectedMaps: Array<{ version: string; fileHash: string }> };
  const expectedMapCount = releaseBaseline.expectedMaps.length;
  const cohortText = await readFile('docs/audits/common-fact-uncertainty-groups.json', 'utf8');
  const cohort = JSON.parse(cohortText) as Cohort;
  const sourceReview = JSON.parse(await readFile('docs/audits/common-fact-uncertainty-source-resolution.json', 'utf8')) as {
    cohortSha256: string;
    groups: Array<{ id: string; disposition: string; conclusion: string }>;
  };
  if (digest(cohortText) !== sourceReview.cohortSha256) throw new Error('Frozen cohort hash changed');
  const staging = JSON.parse(await readFile(path.join(stage, 'reparse-report.json'), 'utf8')) as StageReport;
  if (!staging.finishedAt || staging.maps.length !== expectedMapCount) {
    throw new Error('Stage is incomplete');
  }
  const audit = JSON.parse(await readFile(auditPath, 'utf8')) as CommonFactReleaseAuditReport;
  if (audit.summary.completePairCount !== expectedMapCount - 1
    || audit.summary.unassignedChanges
    || audit.summary.unexplainedArtifacts) {
    throw new Error('Current comparison coverage is incomplete');
  }
  const old = new Map(cohort.groups.flatMap((group) => group.records.map((record) => [record.signature, { ...record, groupId: group.id, metadata: group.metadata }] as const)));
  const current = new Map(audit.uncertainties.map((record) => [record.signature, record]));
  if (old.size !== cohort.inputSummary.uncertainChanges
    || commonFactUncertaintyDigest(old.keys()) !== cohort.inputSummary.uncertaintyDigest
    || current.size !== audit.summary.uncertainChanges
    || commonFactUncertaintyDigest(current.keys()) !== audit.summary.uncertaintyDigest) {
    throw new Error('Uncertainty inventory or digest mismatch');
  }
  const wanted = new Map<string, Set<string>>();
  for (const record of [...old.values(), ...current.values()]) {
    for (const version of [record.baselineVersion, record.currentVersion]) {
      const keys = wanted.get(version) ?? new Set<string>();
      keys.add(identity(record));
      wanted.set(version, keys);
    }
  }
  const evidence = new Map<string, Map<string, Evidence>>();
  const manifests = [];
  for (const map of staging.maps) {
    const root = path.join(stage, map.mapId, 'artifacts');
    const graph = await readCommonFactLayer(root, map.manifest.mapSha256);
    if (!graph || graph.builderVersion !== map.manifest.commonFactBuilderVersion) throw new Error(`Invalid graph ${map.version}`);
    const sources = new Map(graph.sources.map((source) => [source.id, source]));
    const names = new Map(graph.entities.map((entity) => [entity.id, entity.name]));
    const lines = (await readFile(path.join(root, 'raw/war3map.j'), 'utf8')).split(/\r?\n/);
    const selected = new Map<string, Evidence>();
    const resolveSources = (ids: string[]) => ids.map((id) => {
      const source = sources.get(id);
      if (!source) throw new Error(`Missing source ${id}`);
      const line = Number(source.sourceLine);
      const scriptSource = ['raw/war3map.j', 'war3map.j'].includes(source.sourceFile);
      const excerpt = scriptSource && Number.isInteger(line) && line > 0 ? lines[line - 1] : undefined;
      if (scriptSource && line > 0 && excerpt === undefined) throw new Error('Source line out of range');
      return { ...source, ...(excerpt !== undefined ? { excerpt } : {}) };
    });
    for (const fact of graph.facts) {
      const key = identity(fact);
      if (!wanted.get(map.version)?.has(key)) continue;
      selected.set(key, {
        fact,
        name: names.get(fact.subjectId) ?? fact.subjectId,
        sources: resolveSources(fact.sourceIds),
      });
    }
    for (const [type, records] of [['entity', graph.entities], ['relation', graph.relations]] as const) {
      for (const record of records) {
        const key = identity({ subjectId: record.id, fieldPath: type });
        if (wanted.get(map.version)?.has(key)) selected.set(key, {
          fact: null, structure: record, name: names.get(record.id) ?? record.id,
          sources: resolveSources(record.sourceIds),
        });
      }
    }
    evidence.set(map.version, selected);
    manifests.push({ version: map.version, mapSha256: map.manifest.mapSha256, builderVersion: graph.builderVersion });
  }
  const reviews = new Map(sourceReview.groups.map((group) => [group.id, group]));
  function describe(record: CommonFactReleaseUncertainty) {
    const key = identity(record);
    return {
      ...record,
      reparsedBaseline: evidence.get(record.baselineVersion)?.get(key) ?? null,
      reparsedCurrent: evidence.get(record.currentVersion)?.get(key) ?? null,
    };
  }
  const retained = [...old.values()].filter((record) => current.has(record.signature)).map((record) => ({
    ...describe(record), priorReview: reviews.get(record.groupId), disposition: 'tracked_uncertainty_retained',
  }));
  const removed = [...old.values()].filter((record) => !current.has(record.signature)).map((record) => {
    const described = describe(record);
    const priorReview = reviews.get(record.groupId);
    if (!priorReview) throw new Error(`Missing source review: ${record.signature}`);
    const sides = [described.reparsedBaseline, described.reparsedCurrent];
    const project = (item: Evidence | null) => {
      if (item?.fact) {
        const fact = item.fact;
        return { value: 'values' in fact ? fact.values : fact.value, status: fact.status,
          comparisonClass: fact.comparisonClass, displayPolicy: fact.displayPolicy };
      }
      if (item?.structure) {
        const { sourceIds: _sourceIds, ...stable } = item.structure;
        return stable;
      }
      return null;
    };
    const present = sides.filter((item) => item !== null);
    const equal = present.length === 2 && isDeepStrictEqual(project(sides[0]!), project(sides[1]!));
    const confirmed = present.length > 0 && present.every((item) => (item.fact ?? item.structure)?.status === 'confirmed');
    if (!equal && !confirmed) throw new Error(`Unexplained removed signature: ${record.signature}`);
    return { ...described, priorReview, disposition: equal
      ? 'same_after_source_correction' : 'source_resolved_change_retained_as_confirmed' };
  });
  const added = [...current.values()].filter((record) => !old.has(record.signature)).map((record) => {
    const described = describe(record);
    if (/^(skill|tower)\.mechanism/.test(record.fieldPath)) {
      const present = [described.reparsedBaseline, described.reparsedCurrent].filter((item) => item !== null);
      if (!present.length || present.some((item) => item.fact?.status !== 'inferred')) {
        throw new Error(`Source operation certainty changed: ${record.signature}`);
      }
      return { ...described, disposition: 'new_source_operation_contract_not_gameplay_confirmation' };
    }
    const latestCost = record.baselineVersion === 'V8.7.9' && record.currentVersion === 'V8.8.1'
      && ['skill:n00W:A06W|skill.actual.resource_cost', 'relation:66d158d2da5e2f7a2761f195|ability.actual.resource_cost'].includes(identity(record))
      && described.reparsedBaseline?.fact?.status === 'unresolved'
      && described.reparsedCurrent?.fact?.status === 'confirmed'
      && described.reparsedCurrent.fact.value === '0点魔法（用户确认）';
    return { ...described, disposition: latestCost
      ? 'user_confirmed_latest_cost_with_unknown_historical_boundary' : 'new_or_corrected_fact_requires_review' };
  });
  const output = {
    schemaVersion: 1, generatedAt: new Date().toISOString(),
    scope: 'Reconciliation only. Does not approve a baseline or relabel inferred facts as confirmed.',
    cohortSha256: digest(cohortText), parserVersion: staging.parserVersion,
    oldDigest: cohort.inputSummary.uncertaintyDigest, newDigest: audit.summary.uncertaintyDigest,
    summary: { old: old.size, current: current.size, retained: retained.length, removed: removed.length, added: added.length },
    manifests, retained, removed, added,
  };
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ outputPath, summary: output.summary }, null, 2));
}

await main();
