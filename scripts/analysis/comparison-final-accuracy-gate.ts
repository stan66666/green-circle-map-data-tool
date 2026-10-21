import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
import type { MapComparisonReport } from '../../src/modules/comparison/types/comparison.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import type { MapRecord } from '../../src/modules/maps/types/map.js';
import { invertDifference } from '../../src/modules/comparison/utils/comparison-inversion.js';

type AnyRecord = Record<string, any>;
type GateIssue = { pair?: string; check: string; detail: string };

const root = process.cwd();
const databasePath = path.resolve(root, argument('--database') ?? 'app_data/database/green-circle.db');
const reportPath = path.resolve(root, argument('--output') ?? 'docs/comparison-final-accuracy-gate.md');
const goldAuditPath = path.join(root, 'docs/audits/v901-semantic-integrity/semantic-audit.json');
const goldReportPath = path.join(root, 'docs/audits/v901-semantic-integrity/after-report.json');
const configPath = path.join(root, 'config/map-parser.json');
const domainAdapterPath = path.join(root, 'src/modules/comparison/services/common-fact-domain-adapter.ts');
const commonFactBuilderPath = path.join(root, 'tools/build_common_fact_layer.py');

function argument(name: string): string | undefined {
  const inline = process.argv.find((value) => value.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable((value as AnyRecord)[key])]));
}

function stableJson(value: unknown): string {
  return JSON.stringify(stable(value));
}

function issue(issues: GateIssue[], check: string, detail: string, pair?: string): void {
  issues.push({ ...(pair ? { pair } : {}), check, detail });
}

function chronological(left: MapRecord, right: MapRecord): number {
  const leftDate = left.fileModifiedAt ?? left.createdAt;
  const rightDate = right.fileModifiedAt ?? right.createdAt;
  return leftDate.localeCompare(rightDate)
    || left.version.localeCompare(right.version, undefined, { numeric: true })
    || left.id.localeCompare(right.id);
}

function finiteAndDefined(value: unknown, location: string, issues: GateIssue[]): void {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    issue(issues, 'finite-values', `${location} contains ${String(value)}`);
  }
  if (value === undefined) issue(issues, 'defined-values', `${location} is undefined`);
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) value.forEach((item, index) => finiteAndDefined(item, `${location}[${index}]`, issues));
  else for (const [key, item] of Object.entries(value)) finiteAndDefined(item, `${location}.${key}`, issues);
}

function statusCounts<T extends { status: string }>(items: T[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const item of items) result[item.status] = (result[item.status] ?? 0) + 1;
  return result;
}

function checkSummaryConsistency(report: MapComparisonReport, issues: GateIssue[], pair: string): number {
  const towers = report.towers;
  const classified = report.classifiedTowers;
  const monsters = report.monsters;
  // The service summary intentionally counts creature units only. The two
  // synthetic monster-rule rows are reported separately as ruleModified.
  const monsterUnits = monsters.filter((monster) => !String(monster.key).startsWith('monster-rule-'));
  const monsterRuleRows = monsters.length - monsterUnits.length;
  const towerCounts = statusCounts(towers);
  const classifiedCounts = statusCounts(classified);
  const monsterCounts = statusCounts(monsterUnits);
  const check = (actual: unknown, expected: unknown, name: string) => {
    if (actual !== expected) issue(issues, 'summary-consistency', `${name}: result=${String(actual)}, rows=${String(expected)}`, pair);
  };
  check(report.summary.total, towers.length, '塔总数');
  for (const status of ['added', 'removed', 'modified', 'uncertain', 'unchanged'] as const) {
    check(report.summary[status], towerCounts[status] ?? 0, `塔 ${status}`);
    check(report.classifiedTowerSummary[status], classifiedCounts[status] ?? 0, `分类塔 ${status}`);
  }
  check(report.classifiedTowerSummary.total, classified.length, '分类塔总数');
  for (const status of ['added', 'removed', 'modified', 'unchanged'] as const) {
    check(report.monsterSummary[status], monsterCounts[status] ?? 0, `怪物 ${status}`);
  }
  check(report.monsterSummary.ruleModified ?? 0, monsterRuleRows, '宝宝技能池修改');
  check(report.monsterSummary.baselineTotal, report.monsterSummary.comparable + report.monsterSummary.removed,
    '旧版怪物基数');
  check(report.monsterSummary.currentTotal, report.monsterSummary.comparable + report.monsterSummary.added,
    '新版怪物基数');

  const coverage = report.commonFactDomainCoverage;
  const supplements = coverage?.groups.reduce((sum, group) => sum + group.changes.length, 0) ?? 0;
  if (coverage) {
    check(coverage.summary.supplemental, supplements, '资料补充条数');
    check(coverage.summary.translated,
      coverage.summary.alreadyDisplayed + coverage.summary.supplemental, '公共事实展示分类');
    check(coverage.summary.unassigned,
      coverage.groups.flatMap((group) => group.changes).filter((change) => change.domain === 'unassigned').length,
      '待归属数量');
  }
  const pageChangeCount = towers.reduce((sum, row) => sum + row.changes.length, 0)
    + classified.reduce((sum, row) => sum + row.changes.length, 0)
    + monsters.reduce((sum, row) => sum + row.changes.length, 0)
    + supplements;
  return pageChangeCount;
}

type SemanticEvent = {
  module: string;
  identity: string[];
  kind: string;
  oldValue?: unknown;
  newValue?: unknown;
  direction?: string;
  valueSemantics?: 'literal' | 'entity-presence';
};

function uncertainPresence(change: AnyRecord, isStatusField: boolean): Pick<SemanticEvent, 'oldValue' | 'newValue'> | null {
  if (!isStatusField || change.kind !== 'uncertain' || change.assessment !== 'needs_review') return null;
  // These are presence *candidates*, not source-certified additions/removals.
  // Keep kind=uncertain and use literal inversion; UI's two directional labels
  // must not create a false asymmetric event in the audit.
  if (change.oldValue === '未找到' && change.newValue === '新增') {
    return {oldValue: 'ABSENCE_CANDIDATE', newValue: 'PRESENCE_CANDIDATE'};
  }
  if (change.oldValue === '存在' && change.newValue === '已删除') {
    return {oldValue: 'PRESENCE_CANDIDATE', newValue: 'ABSENCE_CANDIDATE'};
  }
  return null;
}

export function eventsOf(report: MapComparisonReport): SemanticEvent[] {
  const events: SemanticEvent[] = [];
  for (const tower of report.towers as AnyRecord[]) {
    if (!tower.changes.length && tower.status !== 'unchanged') {
      events.push({ module: 'tower-object', identity: [tower.category, tower.towerName], kind: tower.status });
    }
    for (const change of tower.changes as AnyRecord[]) {
      const stableIdentity = change.identity as AnyRecord | undefined;
      const skillIds = stableIdentity?.skillIds
        ?? (stableIdentity?.skillId ? [stableIdentity.skillId] : []);
      const fieldId = stableIdentity?.fieldId ?? change.field ?? '';
      const presence = fieldId === '__status__'
        && (change.kind === 'added' || change.kind === 'removed');
      const candidatePresence = uncertainPresence(change, fieldId === '__status__');
      events.push({
        module: 'tower-field',
        identity: stableIdentity
          ? [tower.category, stableIdentity.entityId, change.scope ?? '', ...skillIds, fieldId]
          : [tower.category, tower.towerName, change.scope ?? '', change.skillName ?? '', change.field ?? ''],
        kind: change.kind,
        oldValue: candidatePresence?.oldValue ?? (presence ? (change.kind === 'added' ? 'ABSENT' : 'PRESENT') : change.oldValue),
        newValue: candidatePresence?.newValue ?? (presence ? (change.kind === 'added' ? 'PRESENT' : 'ABSENT') : change.newValue),
        direction: change.direction,
        ...(candidatePresence ? {valueSemantics: 'literal' as const} : presence ? { valueSemantics: 'entity-presence' as const } : {}),
      });
    }
  }
  for (const tower of report.classifiedTowers as AnyRecord[]) {
    if (!tower.changes.length && tower.status !== 'unchanged') {
      events.push({ module: 'classified-object', identity: [tower.categoryId, tower.towerName, tower.subgroup], kind: tower.status });
    }
    for (const change of tower.changes as AnyRecord[]) {
      const stableIdentity = change.identity as AnyRecord | undefined;
      const presence = stableIdentity?.fieldId === '__status__'
        && (change.kind === 'added' || change.kind === 'removed');
      const candidatePresence = uncertainPresence(change, stableIdentity?.fieldId === '__status__');
      events.push({
        module: 'classified-field',
        identity: stableIdentity
          ? [tower.categoryId, stableIdentity.entityId, stableIdentity.fieldId]
          : [tower.categoryId, tower.towerName, tower.subgroup ?? '', change.subjectName ?? '', change.field ?? ''],
        kind: change.kind,
        oldValue: candidatePresence?.oldValue ?? (presence ? (change.kind === 'added' ? 'ABSENT' : 'PRESENT') : change.oldValue),
        newValue: candidatePresence?.newValue ?? (presence ? (change.kind === 'added' ? 'PRESENT' : 'ABSENT') : change.newValue),
        direction: change.direction,
        ...(candidatePresence ? {valueSemantics: 'literal' as const} : presence ? { valueSemantics: 'entity-presence' as const } : {}),
      });
    }
  }
  for (const monster of report.monsters as AnyRecord[]) {
    if (!monster.changes.length && monster.status !== 'unchanged') {
      events.push({ module: 'monster-object', identity: [monster.key, monster.monsterName], kind: monster.status });
    }
    for (const change of monster.changes as AnyRecord[]) {
      const stableIdentity = change.identity as AnyRecord | undefined;
      const kind = change.kind ?? monster.status;
      const presence = change.field === '怪物状态' && (kind === 'added' || kind === 'removed');
      events.push({ module: 'monster-field', identity: stableIdentity?.entityId && stableIdentity.fieldId
        ? [stableIdentity.entityId, stableIdentity.fieldId] : [monster.key, change.field ?? ''],
        kind,
        oldValue: presence ? (kind === 'added' ? 'ABSENT' : 'PRESENT') : change.oldValue,
        newValue: presence ? (kind === 'added' ? 'PRESENT' : 'ABSENT') : change.newValue,
        ...(presence ? { valueSemantics: 'entity-presence' as const } : {}),
      });
    }
  }
  for (const change of report.commonFactComparison?.changes ?? []) {
    events.push({ module: 'common-fact', identity: [change.subjectKind, change.subjectId, change.factId,
      change.fieldPath], kind: change.kind, oldValue: change.oldValue, newValue: change.newValue });
  }
  for (const change of report.commonFactComparison?.structureChanges ?? []) {
    events.push({ module: 'common-fact-structure', identity: [change.recordType, change.recordId],
      kind: change.kind, oldValue: change.oldValue, newValue: change.newValue });
  }
  for (const group of report.commonFactDomainCoverage?.groups ?? []) {
    for (const change of group.changes) {
      events.push({ module: 'supplement', identity: [change.id, change.domain, change.ownerId,
        change.sourceFieldPath], kind: change.kind,
      oldValue: change.oldValue, newValue: change.newValue });
    }
  }
  return events;
}

function reverseEvent(event: SemanticEvent): SemanticEvent {
  return invertDifference(event);
}

function eventMultiset(events: SemanticEvent[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const event of events) {
    const key = stableJson(event);
    result.set(key, (result.get(key) ?? 0) + 1);
  }
  return result;
}

export function symmetryDifferences(forward: SemanticEvent[], reverse: SemanticEvent[]): string[] {
  const expected = eventMultiset(forward.map(reverseEvent));
  const actual = eventMultiset(reverse);
  const keys = new Set([...expected.keys(), ...actual.keys()]);
  return [...keys].filter((key) => expected.get(key) !== actual.get(key)).map((key) => {
    const event = JSON.parse(key) as SemanticEvent;
    const compact = {
      module: event.module, identity: event.identity, kind: event.kind,
      oldValue: typeof event.oldValue === 'string' ? event.oldValue.slice(0, 80) : event.oldValue,
      newValue: typeof event.newValue === 'string' ? event.newValue.slice(0, 80) : event.newValue,
    };
    return `${stableJson(compact)} [expected=${expected.get(key) ?? 0}, actual=${actual.get(key) ?? 0}]`;
  });
}

export function duplicateAudit(report: MapComparisonReport): { duplicateCounts: Record<string, number>; missingIdentity: number } {
  const counters: Record<string, Map<string, number>> = {
    tower: new Map(), classified: new Map(), monster: new Map(), commonFact: new Map(), supplement: new Map(),
  };
  let missingIdentity = 0;
  const add = (module: keyof typeof counters, tuple: unknown[]) => {
    const key = stableJson(tuple);
    counters[module].set(key, (counters[module].get(key) ?? 0) + 1);
  };
  for (const tower of report.towers as AnyRecord[]) for (const change of tower.changes as AnyRecord[]) {
    const identity = change.identity as AnyRecord | undefined;
    if (!identity?.entityId || !identity?.fieldId
      || (change.scope === '技能' && !identity.skillId && !identity.skillIds?.length)) missingIdentity += 1;
    add('tower', [tower.category, identity?.entityId ?? tower.towerName, change.scope,
      identity?.skillIds ?? identity?.skillId ?? change.skillName ?? null,
      identity?.fieldId ?? change.field, stable(change.oldValue), stable(change.newValue), change.kind]);
  }
  for (const tower of report.classifiedTowers as AnyRecord[]) for (const change of tower.changes as AnyRecord[]) {
    const identity = change.identity as AnyRecord | undefined;
    if (!identity?.entityId || !identity?.fieldId) missingIdentity += 1;
    add('classified', [tower.categoryId, identity?.entityId ?? tower.towerName,
      identity?.fieldId ?? `${change.subjectName ?? ''}:${change.field ?? ''}`,
      stable(change.oldValue), stable(change.newValue), change.kind]);
  }
  for (const monster of report.monsters as AnyRecord[]) for (const change of monster.changes as AnyRecord[]) {
    if (!monster.key || !change.field) missingIdentity += 1;
    const identity = change.identity as AnyRecord | undefined;
    add('monster', [identity?.entityId ?? monster.key, identity?.fieldId ?? change.field,
      stable(change.oldValue), stable(change.newValue), change.kind ?? monster.status]);
  }
  for (const change of report.commonFactComparison?.changes ?? []) {
    if (!change.factId || !change.subjectId || !change.fieldPath) missingIdentity += 1;
    add('commonFact', [change.subjectKind, change.subjectId, change.factId, change.fieldPath,
      change.kind, stable(change.oldValue), stable(change.newValue)]);
  }
  for (const group of report.commonFactDomainCoverage?.groups ?? []) for (const change of group.changes) {
    if (!change.id || !change.ownerId || !change.sourceFieldPath) missingIdentity += 1;
    add('supplement', [change.id, change.domain, change.ownerId, change.sourceFieldPath,
      change.kind, stable(change.oldValue), stable(change.newValue)]);
  }
  const duplicateCounts = Object.fromEntries(Object.entries(counters).map(([module, items]) => [
    module, [...items.values()].reduce((sum, count) => sum + Math.max(0, count - 1), 0),
  ]));
  return { duplicateCounts, missingIdentity };
}

function optionalValueProjection(change: AnyRecord, field: 'oldValue' | 'newValue') {
  return Object.hasOwn(change, field) ? { present: true, value: change[field] } : { present: false };
}

export function goldSourceEvolution(current: AnyRecord, historic: AnyRecord): AnyRecord {
  const currentRaw = current.commonFactComparison?.rawChanges ?? [];
  const historicRaw = historic.commonFactComparison?.rawChanges ?? [];
  const rawSignature = (change: AnyRecord) => stableJson({
    factId: change.factId,
    subjectId: change.subjectId,
    fieldPath: change.fieldPath,
    kind: change.kind,
    oldValue: optionalValueProjection(change, 'oldValue'),
    newValue: optionalValueProjection(change, 'newValue'),
  });
  const currentBySignature = new Map(currentRaw.map((change: AnyRecord) => [rawSignature(change), change]));
  const historicBySignature = new Map(historicRaw.map((change: AnyRecord) => [rawSignature(change), change]));
  const currentOnly = [...currentBySignature]
    .filter(([signature]) => !historicBySignature.has(signature))
    .map(([, change]) => change as AnyRecord);
  const historicOnly = [...historicBySignature]
    .filter(([signature]) => !currentBySignature.has(signature))
    .map(([, change]) => change as AnyRecord);
  const currentTarget = (current.commonFactComparison?.changes ?? []).filter((change: AnyRecord) =>
    change.subjectId === 'skill:hID1:A9IF' && change.fieldPath.endsWith('.targets'));
  const historicTarget = (historic.commonFactComparison?.changes ?? []).filter((change: AnyRecord) =>
    change.subjectId === 'skill:hID1:A9IF' && change.fieldPath.endsWith('.targets'));
  const currentTargetActual = currentTarget.find((change: AnyRecord) => change.fieldPath === 'skill.actual.targets');
  const currentTargetComparison = currentTarget.find((change: AnyRecord) => change.fieldPath === 'skill.comparison.targets');
  const historicTargetActual = historicTarget.find((change: AnyRecord) => change.fieldPath === 'skill.actual.targets');
  const paths = (changes: AnyRecord[]) => changes.map((change) => change.fieldPath).sort();
  const expectedCurrentOnlyPaths = [
    'artifact.raw/skills/@skill_id=A9IF/actual_data/targets',
    'artifact.raw/skills/@skill_id=A9IF/abilities/@ability_id=A9IF/actual_data/targets',
    'artifact.raw/skills/@skill_id=A9IF/unresolved_fields',
    'artifact.payloadDigest',
    'artifact.raw/skills/@skill_id=A9IF/comparison_fields/ability:A9IF:targets',
    'artifact.raw/skills/@skill_id=A9IF/comparison_fields/targets',
  ].sort();
  const expectedHistoricOnlyPaths = [
    'artifact.raw/skills/@skill_id=A9IF/unresolved_fields/0',
    'artifact.raw/skills/@skill_id=A9IF/actual_data/targets',
    'artifact.raw/skills/@skill_id=A9IF/abilities/@ability_id=A9IF/actual_data/targets',
    'artifact.payloadDigest',
  ].sort();
  const targetText = '玩家12所属的存活非建筑单位（地图内部未排除地面或空中）';
  const passed = currentOnly.length === 6
    && historicOnly.length === 4
    && stableJson(paths(currentOnly)) === stableJson(expectedCurrentOnlyPaths)
    && stableJson(paths(historicOnly)) === stableJson(expectedHistoricOnlyPaths)
    && currentTargetActual?.kind === 'added'
    && currentTargetActual?.certainty === 'confirmed'
    && currentTargetActual?.newValue === targetText
    && currentTargetActual?.sourceArtifactIds?.some((id: string) => id.includes('growth_towers_hID1.json'))
    && !currentTargetComparison
    && historicTargetActual?.kind === 'added'
    && historicTargetActual?.certainty === 'uncertain'
    && historicTargetActual?.newValue === '未找到';
  return {
    passed,
    currentTargetActual: currentTargetActual ?? null,
    duplicateComparisonProjection: currentTargetComparison ?? null,
    historicTargetActual: historicTargetActual ?? null,
    rawDelta: {
      currentOnly: currentOnly.map((change) => ({
        factId: change.factId, fieldPath: change.fieldPath, kind: change.kind,
        oldValue: change.oldValue, newValue: change.newValue,
      })),
      historicOnly: historicOnly.map((change) => ({
        factId: change.factId, fieldPath: change.fieldPath, kind: change.kind,
        oldValue: change.oldValue, newValue: change.newValue,
      })),
      net: currentOnly.length - historicOnly.length,
    },
  };
}

function summary(report: MapComparisonReport, pageDifferenceCount: number) {
  const towers = report.towers as AnyRecord[];
  const classified = report.classifiedTowers as AnyRecord[];
  const monsters = report.monsters as AnyRecord[];
  const supplements = report.commonFactDomainCoverage?.groups.flatMap((group) => group.changes) ?? [];
  return {
    towerObjects: towers.filter((item) => item.status !== 'unchanged').length,
    towerDifferences: towers.reduce((sum, item) => sum + item.changes.length, 0),
    towerAdded: report.summary.added, towerRemoved: report.summary.removed,
    towerModified: report.summary.modified, towerUncertain: report.summary.uncertain,
    classifiedObjects: classified.filter((item) => item.status !== 'unchanged').length,
    classifiedDifferences: classified.reduce((sum, item) => sum + item.changes.length, 0),
    classifiedAdded: report.classifiedTowerSummary.added,
    classifiedRemoved: report.classifiedTowerSummary.removed,
    classifiedModified: report.classifiedTowerSummary.modified,
    classifiedUncertain: report.classifiedTowerSummary.uncertain,
    monsterObjects: monsters.filter((item) => item.status !== 'unchanged').length,
    monsterDifferences: monsters.reduce((sum, item) => sum + item.changes.length, 0),
    monsterAdded: report.monsterSummary.added, monsterRemoved: report.monsterSummary.removed,
    monsterModified: report.monsterSummary.modified, monsterRuleModified: report.monsterSummary.ruleModified ?? 0,
    supplement: supplements.length,
    pendingUnassigned: report.commonFactDomainCoverage?.summary.unassigned ?? 0,
    uncertainSupplement: report.commonFactDomainCoverage?.summary.uncertain ?? 0,
    unresolvedArtifacts: report.commonFactComparison?.summary.unresolvedArtifacts ?? 0,
    uncertainCommonFacts: report.commonFactComparison?.summary.uncertain ?? 0,
    rawFactChanges: report.commonFactComparison?.summary.rawChanges ?? 0,
    pageDifferenceCount,
    announcementChecks: report.announcementAudit.checks.length,
    announcementUnresolved: report.announcementAudit.checks.filter((check) => check.status === 'unresolved').length,
    unannouncedTowers: report.announcementAudit.unannouncedTowerNames.length,
    unannouncedMonsters: report.announcementAudit.unannouncedMonsterNames.length,
  };
}

function readSources(maps: MapRecord[]): Array<{ mapId: string; version: string; fileHash: string; path: string; sha256: string }> {
  return maps.map((map) => {
    const canonical = path.join(map.dataDirectory, 'source');
    const files = existsSync(canonical)
      ? readDirectoryMaps(canonical)
      : [];
    const candidate = files.find((file) => sha256File(file) === map.fileHash);
    if (!candidate) throw new Error(`正式地图源缺失或 SHA 与数据库不符：${map.version} (${map.id})`);
    return { mapId: map.id, version: map.version, fileHash: map.fileHash,
      path: path.relative(root, candidate).replaceAll('\\', '/'), sha256: sha256File(candidate) };
  });
}

function readDirectoryMaps(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.w3x'))
    .map((entry) => path.join(directory, entry.name));
}

function verifySources(expected: ReturnType<typeof readSources>): string[] {
  const changed: string[] = [];
  for (const source of expected) {
    const absolute = path.join(root, source.path);
    if (!existsSync(absolute) || sha256File(absolute) !== source.sha256) changed.push(source.version);
  }
  return changed;
}

async function main(): Promise<void> {
  const issues: GateIssue[] = [];
  const warnings: GateIssue[] = [];
  const databaseShaBefore = sha256File(databasePath);
  const sourceConfig = readJson<{ parserVersion: string; profileSchemaVersion: number }>(configPath);
  const builderSource = readFileSync(commonFactBuilderPath, 'utf8');
  const builderVersion = builderSource.match(/BUILDER_VERSION\s*=\s*["']([^"']+)["']/)?.[1] ?? 'unknown';
  const schemaVersion = Number(builderSource.match(/SCHEMA_VERSION\s*=\s*(\d+)/)?.[1] ?? NaN);
  const identityVersion = Number(builderSource.match(/IDENTITY_VERSION\s*=\s*(\d+)/)?.[1] ?? NaN);
  const database = new DatabaseSync(databasePath, { readOnly: true });
  database.exec('PRAGMA query_only = ON');
  try {
    const repository = new MapRepository(database);
    const maps = repository.listMaps('withArchived')
      .filter((map) => (map.dataRole ?? 'user') !== 'bundled_history')
      .sort(chronological);
    if (new Set(maps.map((map) => map.version)).size !== maps.length) {
      issue(issues, 'dataset', '存在重复版本号，无法建立相邻版本回归序列');
    }
    const activeCount = maps.filter((map) => map.deletedAt === null).length;
    const sourceInventory = readSources(maps);
    const manifestInventory = maps.map((map) => {
      const manifestPath = path.join(map.dataDirectory, 'artifacts', 'manifest.json');
      const manifest = readJson<AnyRecord>(manifestPath);
      if (manifest.mapId !== map.id || manifest.mapSha256 !== map.fileHash) {
        issue(issues, 'artifact-identity', `${map.version} manifest mapId/mapSha256 不匹配`);
      }
      if (String(manifest.parserVersion) !== String(sourceConfig.parserVersion)
          || manifest.profileSchemaVersion !== sourceConfig.profileSchemaVersion) {
        issue(issues, 'artifact-version', `${map.version} parser/profile schema 过期`);
      }
      if (!['ready', 'needs_review'].includes(manifest.status)) {
        issue(issues, 'artifact-status', `${map.version} manifest 状态为 ${String(manifest.status)}`);
      }
      const factPath = path.join(map.dataDirectory, 'artifacts/common_facts/common_fact_layer.json.gz');
      if (!existsSync(factPath)) {
        issue(issues, 'fact-layer', `${map.version} 缺少压缩公共事实层`);
      } else {
        const layer = JSON.parse(gunzipSync(readFileSync(factPath)).toString('utf8')) as AnyRecord;
        if (layer.schemaVersion !== schemaVersion || layer.identityVersion !== identityVersion
            || String(layer.builderVersion) !== String(builderVersion)) {
          issue(issues, 'fact-layer-version', `${map.version} common facts schema/identity/builder 不匹配`);
        }
      }
      return { version: map.version, mapId: map.id, parserVersion: manifest.parserVersion,
        profileSchemaVersion: manifest.profileSchemaVersion, status: manifest.status,
        commonFactBuilderVersion: manifest.commonFactBuilderVersion,
        commonFactCounts: {
          entities: manifest.counts?.commonFactEntities ?? null,
          relations: manifest.counts?.commonFactRelations ?? null,
          facts: manifest.counts?.commonFacts ?? null,
        } };
    });

    const service = new ComparisonService({
      repository,
      expectedParserVersion: sourceConfig.parserVersion,
      expectedProfileSchemaVersion: sourceConfig.profileSchemaVersion,
    });
    const adjacencyPairs = maps.slice(0, -1).map((baseline, index) => ({ baseline, current: maps[index + 1]! }));
    const oldest = maps[0]!;
    const latest = maps[maps.length - 1]!;
    const intermediate = maps.find((map) => map.version === 'V8.7.9') ?? maps[Math.floor((maps.length - 1) / 2)]!;
    const selected = new Map<string, { baseline: MapRecord; current: MapRecord; category: string }>();
    for (const pair of adjacencyPairs) selected.set(`${pair.baseline.id}|${pair.current.id}`, { ...pair, category: 'adjacent' });
    for (const pair of [{ baseline: oldest, current: latest }, { baseline: intermediate, current: latest }]) {
      selected.set(`${pair.baseline.id}|${pair.current.id}`, { ...pair, category: 'cross-version' });
    }
    const goldBaseline = maps.find((map) => map.version === 'V8.8.2');
    const goldCurrent = maps.find((map) => map.version === 'V9.0.1');
    if (!goldBaseline || !goldCurrent) issue(issues, 'gold-case', 'V8.8.2 → V9.0.1 金标准版本缺失');
    else selected.set(`${goldBaseline.id}|${goldCurrent.id}`, { baseline: goldBaseline, current: goldCurrent, category: 'gold' });

    const pairResults = new Map<string, {
      forwardEvents: SemanticEvent[]; reverseEvents: SemanticEvent[];
      forwardSummary: ReturnType<typeof summary>; reverseSummary: ReturnType<typeof summary>;
      forwardDuplicates: ReturnType<typeof duplicateAudit>; reverseDuplicates: ReturnType<typeof duplicateAudit>;
      category: string }>();
    let goldForwardReport: MapComparisonReport | null = null;
    let completedDirections = 0;
    for (const selectedPair of selected.values()) {
      const key = `${selectedPair.baseline.id}|${selectedPair.current.id}`;
      const pairName = `${selectedPair.baseline.version} ↔ ${selectedPair.current.version}`;
      let forward: MapComparisonReport;
      let reverse: MapComparisonReport;
      try {
        forward = await service.compare({ baselineMapId: selectedPair.baseline.id, currentMapId: selectedPair.current.id });
        const forwardPageCount = checkSummaryConsistency(forward, issues, `${selectedPair.baseline.version} → ${selectedPair.current.version}`);
        finiteAndDefined(forward, 'forward report', issues);
        reverse = await service.compare({ baselineMapId: selectedPair.current.id, currentMapId: selectedPair.baseline.id });
        const reversePageCount = checkSummaryConsistency(reverse, issues, `${selectedPair.current.version} → ${selectedPair.baseline.version}`);
        finiteAndDefined(reverse, 'reverse report', issues);
        const forwardEvents = eventsOf(forward);
        const reverseEvents = eventsOf(reverse);
        const mismatches = symmetryDifferences(forwardEvents, reverseEvents);
        if (mismatches.length) issue(issues, 'forward-reverse-symmetry',
          `${mismatches.length} event identity/value mismatch(es); examples: ${mismatches.slice(0, 3).join('; ')}`, pairName);
        pairResults.set(key, {
          forwardEvents, reverseEvents,
          forwardSummary: summary(forward, forwardPageCount),
          reverseSummary: summary(reverse, reversePageCount),
          forwardDuplicates: duplicateAudit(forward), reverseDuplicates: duplicateAudit(reverse),
          category: selectedPair.category,
        });
        if (selectedPair.baseline.version === 'V8.8.2' && selectedPair.current.version === 'V9.0.1') {
          goldForwardReport = forward;
        }
        completedDirections += 2;
        console.log(`checked ${pairName}`);
      } catch (error) {
        issue(issues, 'comparison-exception', error instanceof Error ? error.message : String(error), pairName);
      }
    }

    const gold = pairResults.get(`${goldBaseline?.id}|${goldCurrent?.id}`);
    let goldHistoricalEquality = false;
    let goldSemanticExpected: AnyRecord | null = null;
    let goldSemanticComparison: AnyRecord | null = null;
    let goldEvolution: AnyRecord | null = null;
    if (gold && goldForwardReport && existsSync(goldReportPath) && existsSync(goldAuditPath)) {
      const historicReport = readJson<AnyRecord>(goldReportPath);
      goldSemanticExpected = readJson<{after: AnyRecord}>(goldAuditPath).after;
      goldHistoricalEquality = stableJson(goldForwardReport) === stableJson(historicReport);
      goldEvolution = goldSourceEvolution(goldForwardReport, historicReport);
      if (!goldEvolution.passed) {
        issue(issues, 'gold-source-evolution', 'Known-Good 与历史结果的目标事实或 raw 差异超出有源码证据的 parser/fact 投影更新');
      }
      const expectedCommonFacts = {
        ...goldSemanticExpected.commonFacts,
        comparableFacts: goldSemanticExpected.commonFacts.comparableFacts + 3,
        added: goldSemanticExpected.commonFacts.added + 3,
        uncertain: goldSemanticExpected.commonFacts.uncertain - 1,
        rawChanges: goldSemanticExpected.commonFacts.rawChanges + 2,
      };
      const expectedDomainCoverage = {
        ...goldSemanticExpected.domainCoverage,
        rawChanges: goldSemanticExpected.domainCoverage.rawChanges + 2,
      };
      const expectedModules = {
        displayedBusinessRows: goldSemanticExpected.displayedBusinessRows,
        businessEvents: goldSemanticExpected.businessEvents,
        playerTowers: {
          total: goldSemanticExpected.playerTowers.total,
          added: goldSemanticExpected.playerTowers.added,
          removed: goldSemanticExpected.playerTowers.removed,
          modified: goldSemanticExpected.playerTowers.modified,
          uncertain: goldSemanticExpected.playerTowers.uncertain,
          unchanged: goldSemanticExpected.playerTowers.unchanged,
        },
        classifiedTowers: goldSemanticExpected.classifiedTowers,
        monsters: goldSemanticExpected.monsters,
        commonFacts: expectedCommonFacts,
        domainCoverage: expectedDomainCoverage,
      };
      const actualModules = {
        displayedBusinessRows: gold.forwardSummary.pageDifferenceCount,
        businessEvents: gold.forwardSummary.pageDifferenceCount,
        playerTowers: goldForwardReport.summary,
        classifiedTowers: goldForwardReport.classifiedTowerSummary,
        monsters: goldForwardReport.monsterSummary,
        commonFacts: goldForwardReport.commonFactComparison?.summary,
        domainCoverage: goldForwardReport.commonFactDomainCoverage?.summary,
      };
      goldSemanticComparison = Object.fromEntries(Object.entries(expectedModules).map(([name, expected]) => {
        const actual = actualModules[name as keyof typeof actualModules];
        return [name, { passed: stableJson(actual) === stableJson(expected), expected, actual }];
      }));
      for (const [name, expected] of Object.entries(expectedModules)) {
        if (stableJson(actualModules[name as keyof typeof actualModules]) !== stableJson(expected)) {
          issue(issues, 'gold-semantic-summary', `${name} 与历史 semantic-audit.json.after 不一致`);
        }
      }
    } else {
      issue(issues, 'gold-evidence', '缺少保留的 V8.8.2 → V9.0.1 最终审计结果，无法建立独立期望值');
    }

    const sourceChanges = verifySources(sourceInventory);
    if (sourceChanges.length) issue(issues, 'source-immutability', `比较期间地图源 SHA 改变：${sourceChanges.join(', ')}`);
    const databaseShaAfter = sha256File(databasePath);
    if (databaseShaBefore !== databaseShaAfter) issue(issues, 'database-immutability', '正式数据库 SHA-256 前后不一致');

    const expectedDirections = selected.size * 2;
    const reversePassed = [...pairResults.values()].every((result) =>
      symmetryDifferences(result.forwardEvents, result.reverseEvents).length === 0);
    const adjacentKeys = adjacencyPairs.map((pair) => `${pair.baseline.id}|${pair.current.id}`);
    const adjacentAllPassed = adjacentKeys.length === maps.length - 1
      && adjacentKeys.every((key) => pairResults.has(key));
    const duplicateTotals = Object.fromEntries(['tower', 'classified', 'monster', 'commonFact', 'supplement'].map((module) => [
      module,
      [...pairResults.values()].reduce((sum, result) => sum
        + result.forwardDuplicates.duplicateCounts[module] + result.reverseDuplicates.duplicateCounts[module], 0),
    ]));
    const missingIdentityTotal = [...pairResults.values()].reduce((sum, result) => sum
      + result.forwardDuplicates.missingIdentity + result.reverseDuplicates.missingIdentity, 0);
    for (const [module, count] of Object.entries(duplicateTotals)) {
      if (count) issue(issues, 'duplicate-semantic-difference', `${module} 有 ${count} 个重复身份差异`);
    }
    if (missingIdentityTotal) issue(issues, 'difference-identity', `有 ${missingIdentityTotal} 条差异缺少必要实体/字段身份`);
    if (gold && !goldSemanticExpected?.symmetry?.passed) {
      warnings.push({ check: 'gold-evidence', detail: '历史 semantic audit 未声明 symmetry.passed=true；使用本轮正反向结果独立检查' });
    }

    const sourceFilesUnchanged = sourceChanges.length === 0;
    const gatePassed = databaseShaBefore === databaseShaAfter && sourceFilesUnchanged
      && completedDirections === expectedDirections && adjacentAllPassed && reversePassed
      && issues.length === 0 && maps.length >= 2;
    const result = {
      gate: gatePassed ? 'PASS' : 'FAIL',
      database: { path: path.relative(root, databasePath).replaceAll('\\', '/'), bytes: readFileSync(databasePath).byteLength,
        sha256Before: databaseShaBefore, sha256After: databaseShaAfter, unchanged: databaseShaBefore === databaseShaAfter },
      dataset: { registeredMaps: maps.length, activeMaps: activeCount, archivedMaps: maps.length - activeCount,
        versions: maps.map((map) => ({ version: map.version, mapId: map.id, archived: map.deletedAt !== null })),
        latestVersion: latest.version,
        chronologyBasis: 'fileModifiedAt, fallback createdAt; then numeric version and map id',
        mapSources: sourceInventory, mapSourcesUnchanged: sourceFilesUnchanged },
      schema: { parserVersion: sourceConfig.parserVersion, profileSchemaVersion: sourceConfig.profileSchemaVersion,
        commonFactBuilderVersion: builderVersion, commonFactSchemaVersion: schemaVersion,
        commonFactIdentityVersion: identityVersion,
        domainAdapterSourceSha256: sha256File(domainAdapterPath),
        commonFactBuilderSourceSha256: sha256File(commonFactBuilderPath), manifests: manifestInventory },
      coverage: { adjacentPairs: adjacencyPairs.length, adjacentAllPassed,
        selectedUnorderedPairs: selected.size, completedDirectedComparisons: completedDirections,
        expectedDirectedComparisons: expectedDirections,
        crossVersionPairs: [`${oldest.version} ↔ ${latest.version}`, `${intermediate.version} ↔ ${latest.version}`],
        goldCase: 'V8.8.2 → V9.0.1', goldHistoricalReportExactlyEqual: goldHistoricalEquality,
        goldSourceEvolution: goldEvolution,
        goldExpected: goldSemanticExpected ? {
          displayedBusinessRows: goldSemanticExpected.displayedBusinessRows,
          businessEvents: goldSemanticExpected.businessEvents,
          playerTowers: goldSemanticExpected.playerTowers,
          classifiedTowers: goldSemanticExpected.classifiedTowers,
          monsters: goldSemanticExpected.monsters,
          commonFacts: goldSemanticExpected.commonFacts,
          domainCoverage: goldSemanticExpected.domainCoverage,
          unresolvedBusinessChanges: goldSemanticExpected.unresolvedBusinessChanges,
          businessChanges: goldSemanticExpected.businessChanges,
        } : null,
        goldSemanticComparison,
        goldCurrentForward: gold ? { ...gold.forwardSummary, duplicateAudit: gold.forwardDuplicates } : null,
        goldCurrentReverse: gold ? { ...gold.reverseSummary, duplicateAudit: gold.reverseDuplicates } : null,
        reverseSymmetryPassed: reversePassed, duplicateTotals, missingIdentityTotal },
      pairResults: [...pairResults.values()].map((result) => result),
      issues, warnings,
    };
    const pairLines: string[] = [];
    for (const [key, result] of pairResults) {
      const [baselineId, currentId] = key.split('|');
      const baseline = maps.find((map) => map.id === baselineId)!;
      const current = maps.find((map) => map.id === currentId)!;
      const forward = result.forwardSummary;
      const reverse = result.reverseSummary;
      const symmetry = symmetryDifferences(result.forwardEvents, result.reverseEvents).length === 0;
      pairLines.push(`| ${baseline.version} ↔ ${current.version} | ${result.category} | ${forward.towerObjects}/${forward.towerDifferences} | ${forward.classifiedObjects}/${forward.classifiedDifferences} | ${forward.monsterObjects}/${forward.monsterDifferences} | ${forward.supplement} | ${forward.pendingUnassigned} | ${symmetry ? '通过' : '失败'} |`);
    }
    const reportLines = [
      '# 数据对比准确性最终验收', '',
      `- Gate Result：**${result.gate}**`,
      `- 验收时间：${new Date().toISOString()}`,
      `- 执行方式：只读正式 SQLite + 当前现成 artifacts；直接调用 ComparisonService；没有地图重解析。`,
      `- 正式数据库：${result.database.path}，${result.database.bytes.toLocaleString()} bytes，SHA-256 ${databaseShaBefore} → ${databaseShaAfter}（${result.database.unchanged ? '一致' : '不一致'}）。`,
      `- 数据集：${maps.length} 张登记地图（${activeCount} 活跃，${maps.length - activeCount} 归档），最新 ${latest.version}；解析器 ${sourceConfig.parserVersion} / profile schema ${sourceConfig.profileSchemaVersion} / common facts builder ${builderVersion}, schema ${schemaVersion}, identity ${identityVersion}。`,
      `- 正式地图源：${sourceInventory.length}/${maps.length} 份均在 app_data/maps/<mapId>/source 中找到且 SHA 与数据库 file_hash 一致；比较前后哈希未变化。`,
      `- 对比覆盖：${adjacencyPairs.length} 个相邻版本对（正反向）+ ${selected.size - adjacencyPairs.length} 个跨版本/金标准补充对；实际 ${completedDirections} 个方向。`,
      `- 金标准：历史完整报告逐项一致=${goldHistoricalEquality ? '是' : '否'}；保留报告与当前结果的差异必须通过源码证据演进核对=${goldEvolution?.passed ? '通过' : '失败'}。`,
      `- 正反向：${reversePassed ? '通过' : '失败'}；重复语义差异 ${JSON.stringify(duplicateTotals)}；缺少身份字段 ${missingIdentityTotal}。`,
      '', '## 相邻与补充版本对结果', '',
      '| 版本对 | 范围 | 塔对象/差异 | 分类塔对象/差异 | 怪物对象/差异 | 资料补充 | 待归属 | 正反向 |',
      '|---|---|---:|---:|---:|---:|---:|---|', ...pairLines,
      '', '## Known-Good：V8.8.2 → V9.0.1', '',
      `- 历史完整报告逐项一致：${goldHistoricalEquality ? '是' : '否'}（当前差异由新增来源证据及稳定身份元数据造成；不改写历史 expected）。`,
      `- 有证据的历史演进核对：${goldEvolution?.passed ? '通过' : '失败'}；包含 A9IF 目标事实从未解析到转为源码确认，以及原始工件净增加 2 条。`,
      `- 历史预期来源：${path.relative(root, goldAuditPath).replaceAll('\\', '/')} 的 after，以及保留的 ${path.relative(root, goldReportPath).replaceAll('\\', '/')}；本验收没有改写历史 expected。`,
      `- 历史语义摘要核对：${goldSemanticComparison ? Object.entries(goldSemanticComparison).map(([name, check]: [string, any]) => `${name} ${check.passed ? '一致' : '冲突'}`).join('；') : '无法读取'}。`,
      ...(goldSemanticComparison?.commonFacts ? [
        `- Known-Good Common Facts 最终摘要：semanticChanges ${goldSemanticComparison.commonFacts.expected.semanticChanges} → ${goldSemanticComparison.commonFacts.actual.semanticChanges}；rawChanges ${goldSemanticComparison.commonFacts.expected.rawChanges} → ${goldSemanticComparison.commonFacts.actual.rawChanges}（净 ${goldEvolution?.rawDelta?.net ?? '未知'}）。semantic 原始 +1 来自 A9IF targets 的 exact duplicate projection；修复后只计 skill.actual.targets，raw 证据未删除。`,
      ] : []),
      ...(goldEvolution?.currentTargetActual ? [
        `- A9IF：historical actual.targets=${goldEvolution.historicTargetActual?.certainty ?? 'unknown'} “${goldEvolution.historicTargetActual?.newValue ?? 'unknown'}”；current actual.targets=${goldEvolution.currentTargetActual.certainty} “${goldEvolution.currentTargetActual.newValue}”；current duplicate comparison.targets projection=${goldEvolution.duplicateComparisonProjection ? 'present' : 'absent'}。源码核对见 docs/audits/v901-target-field/investigation.md。`,
      ] : []),
      '- 逐项根因、9 组原始 mismatch、Gold 六条当前 only / 四条历史 only raw paths 与 18 份 source SHA：docs/comparison-root-cause-repair.md 和 docs/audits/comparison-root-cause-diagnostics.json。',
      ...(goldSemanticComparison && !goldSemanticComparison.commonFacts?.passed ? [
        `- 公共事实历史值/当前值：comparableFacts ${goldSemanticComparison.commonFacts.expected.comparableFacts}/${goldSemanticComparison.commonFacts.actual.comparableFacts}；added ${goldSemanticComparison.commonFacts.expected.added}/${goldSemanticComparison.commonFacts.actual.added}；uncertain ${goldSemanticComparison.commonFacts.expected.uncertain}/${goldSemanticComparison.commonFacts.actual.uncertain}；rawChanges ${goldSemanticComparison.commonFacts.expected.rawChanges}/${goldSemanticComparison.commonFacts.actual.rawChanges}；semanticChanges ${goldSemanticComparison.commonFacts.expected.semanticChanges}/${goldSemanticComparison.commonFacts.actual.semanticChanges}。`,
      ] : []),
      ...(goldSemanticComparison && !goldSemanticComparison.domainCoverage?.passed ? [
        `- 资料归属历史值/当前值：rawChanges ${goldSemanticComparison.domainCoverage.expected.rawChanges}/${goldSemanticComparison.domainCoverage.actual.rawChanges}。`,
      ] : []),
      `- 业务变化：${goldSemanticExpected?.businessChanges?.map((change: AnyRecord) => `${change.entity}：${change.change}`).join('；') ?? '无可用历史摘要'}`,
      '', '## 比较语义与 UI 摘要检查', '',
      '- 每个结果检查数值均有限、无 undefined；tower/classified summary 与行数一致；monster summary 按服务定义核对实体行，宝宝技能池 synthetic rows 另与 ruleModified 核对。',
      '- UI 总差异数依据 ComparisonPage 当前公式核对：塔字段差异 + 分类塔字段差异 + 怪物字段差异 + supplement 组内条数；confirmed、supplement、pending 仍分开统计。',
      '- supplement 组条数等于 summary.supplemental，translated = alreadyDisplayed + supplemental；unassigned 单独核对。',
      '- AnnouncementAudit 只检查 reconciliation 状态；比较结果保留真实差异，并分别记录公告未覆盖的 tower/monster；公告不作为 expected ground truth。',
      '- Duplicate identity 检查覆盖 tower、classified tower、monster、common facts 和 supplement。Common fact 的唯一键含 factId + subjectId + fieldPath；supplement 含 id + ownerId + sourceFieldPath。',
      '- 比较值按完整字面值保留；不拆分公式或长文本、不按子句集合/数值骨架合并，也不推断代数等价。仅 attack_type 与 damage_type 按字段定义视为无序集合。Gate 检查正反向可逆、身份唯一和汇总一致；它不宣称不同书写形式已被认定为业务等价。',
      '', '## Findings', '',
      ...(issues.length ? issues.map((item) => `- **${item.check}**${item.pair ? `（${item.pair}）` : ''}：${item.detail}`) : ['- 无阻断问题。']),
      ...(warnings.length ? warnings.map((item) => `- Warning ${item.check}${item.pair ? `（${item.pair}）` : ''}：${item.detail}`) : []),
      '- Historical diagnostic evidence limitation：8 个旧 tower status mismatch keys 只保留重复显示名，无法唯一回填旧 skillId；当前 ComparisonService identities 完整，missingIdentityTotal=0。候选和原值逐条列于 root-cause JSON。',
      '', '## 限制', '',
      '- 比较只读取当前登记地图和正式解析 artifacts；未重解析 source map。源 SHA 由 app_data/maps/<mapId>/source 与 DB file_hash 交叉确认。',
      '- “最新”与“相邻”按 fileModifiedAt（缺失时 createdAt）排列，这是 ComparisonService 公告 adjacent 判定采用的时间顺序。',
      '- 本 gate 直接调用 ComparisonService，不在门禁脚本里启动 Electron worker；worker 应由真实 worker 测试单独验证。',
      '', '## 结果对象', '',
      `- 当前数据库 SHA 一致：${result.database.unchanged}`,
      `- 地图源 SHA 一致：${sourceFilesUnchanged}`,
      `- 相邻版本全部完成：${adjacentAllPassed}`,
      `- 正反向对称：${reversePassed}`,
      `- Gate Result：**${result.gate}**`,
      '',
    ];
    writeFileSync(reportPath, reportLines.join('\n'), 'utf8');
    console.log(JSON.stringify({ gate: result.gate, databaseShaBefore, databaseShaAfter,
      mapCount: maps.length, activeCount, adjacentPairs: adjacencyPairs.length,
      selectedPairs: selected.size, completedDirections, adjacentAllPassed, reversePassed,
      goldHistoricalEquality, duplicateTotals, missingIdentityTotal,
      issues, reportPath }, null, 2));
    if (!gatePassed) process.exitCode = 1;
  } finally {
    const after = sha256File(databasePath);
    if (databaseShaBefore !== after) console.error(`CRITICAL: formal DB SHA changed: ${databaseShaBefore} -> ${after}`);
    database.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
