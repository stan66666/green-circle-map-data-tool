import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { ClassifiedTowerService } from '../../src/modules/classified-towers/services/classified-tower-service.js';
import { buildClassifiedTowerComparisonReport } from '../../src/modules/comparison/services/classified-tower-comparison-service.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
import {
  buildMonsterComparisonCoverage,
  buildMonsterComparisonReport,
} from '../../src/modules/comparison/services/monster-comparison-service.js';
import { buildTowerComparisonReport } from '../../src/modules/comparison/services/tower-comparison-service.js';
import type {
  ActualMapEvidenceDocument,
  InternalPlayerProfileDocument,
  MapArtifactManifest,
  TowerDatabaseModuleDocument,
} from '../../src/modules/comparison/types/map-artifact.js';
import type {
  ClassifiedTowerComparisonReport,
  ComparisonChangeKind,
  MonsterComparisonReport,
  PlayerChangeDirection,
  TowerComparisonReport,
} from '../../src/modules/comparison/types/comparison.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import type { MapRecord } from '../../src/modules/maps/types/map.js';
import {
  buildVersionAuditPlan,
  parseVersionAuditMode,
  validateVersionAuditPolicy,
  type VersionAuditPolicy,
} from './version-audit-policy.js';

type JsonObject = Record<string, unknown>;

interface AuditIssue {
  severity: 'FAIL' | 'WARNING';
  version: string;
  check: string;
  details: string;
}

interface LoadedVersion {
  map: MapRecord;
  manifest: MapArtifactManifest;
  profiles: InternalPlayerProfileDocument;
  evidence: ActualMapEvidenceDocument;
  monsterRepository: JsonObject;
  monsterIds: Set<string>;
  monsterNames: Map<string, string>;
  heroIds: Set<string>;
  growthIds: Set<string>;
  classifiedIds: Set<string>;
  artifactFingerprint: string;
}

function jsonObject(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function sha256Buffer(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex');
}

function sha256File(filePath: string): string {
  return sha256Buffer(readFileSync(filePath));
}

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function unique(values: string[]): Set<string> {
  return new Set(values.filter(Boolean));
}

function difference(left: Set<string>, right: Set<string>): string[] {
  return [...left].filter((item) => !right.has(item)).sort();
}

function addIssue(
  issues: AuditIssue[],
  severity: AuditIssue['severity'],
  version: string,
  check: string,
  details: string,
): void {
  issues.push({ severity, version, check, details });
}

function monsterInventory(document: JsonObject): {
  ids: Set<string>;
  names: Map<string, string>;
  valueConflictCount: number;
  missingNameCount: number;
  missingCoreStatsCount: number;
  waveNumbers: Set<number>;
} {
  const records = new Map<string, { signature: string; name: string }>();
  const waveNumbers = new Set<number>();
  let valueConflictCount = 0;
  let missingNameCount = 0;
  let missingCoreStatsCount = 0;

  const ingest = (raw: unknown, waveNumber?: number) => {
    const monster = jsonObject(raw);
    const id = text(monster.monsterId) || text(monster.unitId);
    if (!id) return;
    const name = text(monster.name);
    if (!name || name === '中文名称未找到') missingNameCount += 1;
    if (!text(monster.health) || !text(monster.armorType) || !text(monster.armorValue)) {
      missingCoreStatsCount += 1;
    }
    const attacks = list(monster.attackForms).map((rawAttack) => {
      const attack = jsonObject(rawAttack);
      return [attack.slot, text(attack.damage)];
    });
    const signature = JSON.stringify({
      health: text(monster.health),
      armorType: text(monster.armorType),
      armorValue: text(monster.armorValue),
      attacks,
    });
    const existing = records.get(id);
    if (existing && existing.signature !== signature) valueConflictCount += 1;
    if (!existing) records.set(id, { signature, name });
    if (waveNumber && Number.isInteger(waveNumber) && waveNumber > 0) {
      waveNumbers.add(waveNumber);
    }
  };

  for (const rawWave of list(document.waves)) {
    const wave = jsonObject(rawWave);
    const waveNumber = Number(wave.waveNumber);
    if (Number.isInteger(waveNumber) && waveNumber > 0) waveNumbers.add(waveNumber);
    for (const rawMonster of list(wave.candidates)) ingest(rawMonster, waveNumber);
  }
  for (const field of ['beastmasterPets', 'fumoPets']) {
    for (const rawMonster of list(document[field])) ingest(rawMonster);
  }

  return {
    ids: new Set(records.keys()),
    names: new Map([...records].map(([id, value]) => [id, value.name])),
    valueConflictCount,
    missingNameCount,
    missingCoreStatsCount,
    waveNumbers,
  };
}

function indexIds(index: JsonObject, field: string): Set<string> {
  return unique(list(index[field]).map((raw) => text(jsonObject(raw).tower_id)));
}

function verifyIndexedFiles(
  issues: AuditIssue[],
  version: string,
  databaseRoot: string,
  index: JsonObject,
): number {
  let verified = 0;
  for (const field of ['hero_towers', 'growth_towers', 'classified_towers']) {
    for (const rawEntry of list(index[field])) {
      const entry = jsonObject(rawEntry);
      const relativePath = text(entry.path);
      const expectedHash = text(entry.sha256);
      const fullPath = path.join(databaseRoot, relativePath);
      if (!relativePath || !expectedHash || !existsSync(fullPath)) {
        addIssue(issues, 'FAIL', version, '塔档案文件', `${field} 存在缺失文件或哈希`);
        continue;
      }
      if (sha256File(fullPath) !== expectedHash) {
        addIssue(issues, 'FAIL', version, '塔档案哈希', `${relativePath} 与索引哈希不一致`);
        continue;
      }
      verified += 1;
    }
  }
  return verified;
}

function requireEqual(
  issues: AuditIssue[],
  version: string,
  check: string,
  actual: unknown,
  expected: unknown,
): void {
  if (actual !== expected) {
    addIssue(issues, 'FAIL', version, check, `实际 ${String(actual)}，应为 ${String(expected)}`);
  }
}

function requireJsonEqual(
  issues: AuditIssue[],
  version: string,
  check: string,
  actual: unknown,
  expected: unknown,
): void {
  const actualJson = JSON.stringify(actual);
  const expectedJson = JSON.stringify(expected);
  if (actualJson !== expectedJson) {
    addIssue(
      issues,
      'FAIL',
      version,
      check,
      `实际 ${actualJson}，应为 ${expectedJson}`,
    );
  }
}

function reversedKind(kind: ComparisonChangeKind): ComparisonChangeKind {
  if (kind === 'added') return 'removed';
  if (kind === 'removed') return 'added';
  return kind;
}

function reversedDirection(direction: PlayerChangeDirection): PlayerChangeDirection {
  if (direction === 'buff') return 'nerf';
  if (direction === 'nerf') return 'buff';
  return direction;
}

function sorted(values: string[]): string[] {
  return [...values].sort((left, right) => left.localeCompare(right, 'zh-CN'));
}

function towerStatusNames(
  report: TowerComparisonReport,
  status: 'added' | 'removed',
): string[] {
  return sorted(report.towers
    .filter((tower) => tower.status === status)
    .map((tower) => `${tower.category}|${tower.towerName}`));
}

function classifiedStatusNames(
  report: ClassifiedTowerComparisonReport,
  status: 'added' | 'removed',
): string[] {
  return sorted(report.towers
    .filter((tower) => tower.status === status)
    .map((tower) => `${tower.categoryId}|${tower.subgroup}|${tower.towerName}`));
}

function monsterStatusNames(
  report: MonsterComparisonReport,
  status: 'added' | 'removed',
): string[] {
  return sorted(report.monsters
    .filter((monster) => monster.status === status)
    .map((monster) => monster.key));
}

function monsterChangeFingerprint(
  report: MonsterComparisonReport,
  reverseToForward = false,
): string[] {
  return sorted(report.monsters
    .filter((monster) => monster.status === 'modified')
    .flatMap((monster) => monster.changes.map((change) => [
      monster.key,
      change.field,
      reverseToForward ? change.newValue : change.oldValue,
      reverseToForward ? change.oldValue : change.newValue,
    ].join('|'))));
}

function modifiedClassifiedFieldFingerprint(
  report: ClassifiedTowerComparisonReport,
  reverseToForward = false,
): string[] {
  return sorted(report.towers
    .filter((tower) => tower.status === 'modified')
    .flatMap((tower) => tower.changes.map((change) => [
      tower.categoryId,
      tower.subgroup,
      tower.towerName,
      change.subjectName,
      change.field,
      reverseToForward ? reversedKind(change.kind) : change.kind,
      reverseToForward ? reversedDirection(change.direction) : change.direction,
    ].join('|'))));
}

function assertSummaryArithmetic(
  issues: AuditIssue[],
  pairName: string,
  towerReport: TowerComparisonReport,
  classifiedReport: ClassifiedTowerComparisonReport,
  monsterReport: MonsterComparisonReport,
): void {
  requireEqual(
    issues,
    pairName,
    '英雄成长塔汇总算术',
    towerReport.summary.added
      + towerReport.summary.removed
      + towerReport.summary.modified
      + towerReport.summary.uncertain
      + towerReport.summary.unchanged,
    towerReport.summary.total,
  );
  requireEqual(
    issues,
    pairName,
    '分类塔汇总算术',
    classifiedReport.summary.added
      + classifiedReport.summary.removed
      + classifiedReport.summary.modified
      + classifiedReport.summary.uncertain
      + classifiedReport.summary.unchanged,
    classifiedReport.summary.total,
  );
  requireEqual(
    issues,
    pairName,
    '怪物汇总算术',
    monsterReport.summary.added
      + monsterReport.summary.removed
      + monsterReport.summary.modified
      + monsterReport.summary.unchanged
      + (monsterReport.summary.ruleModified ?? 0),
    monsterReport.monsters.length,
  );
}

function assertReverseSymmetry(
  issues: AuditIssue[],
  pairName: string,
  forward: {
    towers: TowerComparisonReport;
    classified: ClassifiedTowerComparisonReport;
    monsters: MonsterComparisonReport;
  },
  reverse: {
    towers: TowerComparisonReport;
    classified: ClassifiedTowerComparisonReport;
    monsters: MonsterComparisonReport;
  },
): void {
  requireJsonEqual(issues, pairName, '英雄成长塔反向汇总', reverse.towers.summary, {
    ...forward.towers.summary,
    added: forward.towers.summary.removed,
    removed: forward.towers.summary.added,
  });
  requireJsonEqual(issues, pairName, '分类塔反向汇总', reverse.classified.summary, {
    ...forward.classified.summary,
    added: forward.classified.summary.removed,
    removed: forward.classified.summary.added,
  });
  requireJsonEqual(issues, pairName, '怪物反向汇总', reverse.monsters.summary, {
    ...forward.monsters.summary,
    baselineTotal: forward.monsters.summary.currentTotal,
    currentTotal: forward.monsters.summary.baselineTotal,
    added: forward.monsters.summary.removed,
    removed: forward.monsters.summary.added,
  });
  requireJsonEqual(
    issues,
    pairName,
    '英雄成长塔新增删除反向身份',
    towerStatusNames(forward.towers, 'added'),
    towerStatusNames(reverse.towers, 'removed'),
  );
  requireJsonEqual(
    issues,
    pairName,
    '英雄成长塔删除新增反向身份',
    towerStatusNames(forward.towers, 'removed'),
    towerStatusNames(reverse.towers, 'added'),
  );
  requireJsonEqual(
    issues,
    pairName,
    '分类塔新增删除反向身份',
    classifiedStatusNames(forward.classified, 'added'),
    classifiedStatusNames(reverse.classified, 'removed'),
  );
  requireJsonEqual(
    issues,
    pairName,
    '分类塔删除新增反向身份',
    classifiedStatusNames(forward.classified, 'removed'),
    classifiedStatusNames(reverse.classified, 'added'),
  );
  requireJsonEqual(
    issues,
    pairName,
    '怪物新增删除反向身份',
    monsterStatusNames(forward.monsters, 'added'),
    monsterStatusNames(reverse.monsters, 'removed'),
  );
  requireJsonEqual(
    issues,
    pairName,
    '怪物删除新增反向身份',
    monsterStatusNames(forward.monsters, 'removed'),
    monsterStatusNames(reverse.monsters, 'added'),
  );
  requireJsonEqual(
    issues,
    pairName,
    '英雄成长塔修改身份反向一致',
    sorted(forward.towers.towers
      .filter((tower) => tower.status === 'modified')
      .map((tower) => `${tower.category}|${tower.towerName}`)),
    sorted(reverse.towers.towers
      .filter((tower) => tower.status === 'modified')
      .map((tower) => `${tower.category}|${tower.towerName}`)),
  );
  requireJsonEqual(
    issues,
    pairName,
    '分类塔修改字段与方向反向一致',
    modifiedClassifiedFieldFingerprint(forward.classified),
    modifiedClassifiedFieldFingerprint(reverse.classified, true),
  );
  requireJsonEqual(
    issues,
    pairName,
    '怪物字段旧新值反向一致',
    monsterChangeFingerprint(forward.monsters),
    monsterChangeFingerprint(reverse.monsters, true),
  );
}

function isApprovedLegacyMoonReview(
  artifactRoot: string,
  manifest: MapArtifactManifest,
): boolean {
  if (manifest.status !== 'needs_review') return false;
  const reviewPath = path.join(artifactRoot, 'audit', 'unknown_content.json');
  if (!existsSync(reviewPath)) return false;
  const review = readJson<JsonObject>(reviewPath);
  const potentialTowers = list(review.potentialTowers).map(jsonObject);
  const unresolvedMonsters = list(review.unresolvedMonsters);
  const unresolvedAbilities = list(review.unresolvedAbilities).map(jsonObject);
  return potentialTowers.length === 1
    && text(potentialTowers[0].unitId) === 'h097'
    && unresolvedMonsters.length === 0
    && unresolvedAbilities.length > 0
    && unresolvedAbilities.every((ability) => {
      const attached = list(ability.attachedUnitIds).map(text).filter(Boolean);
      return attached.length > 0 && attached.every((unitId) => unitId === 'h097');
    });
}

function loadVersion(map: MapRecord, issues: AuditIssue[]): LoadedVersion {
  const artifactRoot = path.join(map.dataDirectory, 'artifacts');
  const manifestPath = path.join(artifactRoot, 'manifest.json');
  const profilePath = path.join(artifactRoot, 'player_profiles', 'player_profiles.json');
  const evidencePath = path.join(artifactRoot, 'player_profiles', 'comparison_evidence.json');
  const monsterPath = path.join(artifactRoot, 'monsters', 'monster_repository.json');
  const databaseRoot = path.join(artifactRoot, 'tower_database');
  const indexPath = path.join(databaseRoot, 'index.json');

  for (const filePath of [manifestPath, profilePath, evidencePath, monsterPath, indexPath]) {
    if (!existsSync(filePath)) {
      throw new Error(`${map.version} 缺少核心版本文件：${filePath}`);
    }
  }

  const manifest = readJson<MapArtifactManifest>(manifestPath);
  const profiles = readJson<InternalPlayerProfileDocument>(profilePath);
  const evidence = readJson<ActualMapEvidenceDocument>(evidencePath);
  const monsterRepository = readJson<JsonObject>(monsterPath);
  const index = readJson<JsonObject>(indexPath);
  const inventory = monsterInventory(monsterRepository);
  const heroIds = indexIds(index, 'hero_towers');
  const growthIds = indexIds(index, 'growth_towers');
  const classifiedIds = indexIds(index, 'classified_towers');
  const heroEntries = list(index.hero_towers);
  const growthEntries = list(index.growth_towers);
  const classifiedEntries = list(index.classified_towers);
  const profileHeroIds = unique(profiles.hero_towers.map((tower) => tower.tower_id));
  const profileGrowthIds = unique(profiles.growth_towers.map((tower) => tower.tower_id));
  const evidenceHeroIds = unique(evidence.hero_towers.map((tower) => tower.tower_key));
  const evidenceGrowthIds = unique(evidence.growth_towers.map((tower) => tower.tower_key));

  requireEqual(issues, map.version, 'manifest.mapId', manifest.mapId, map.id);
  requireEqual(issues, map.version, 'manifest.mapSha256', manifest.mapSha256, map.fileHash);
  if (manifest.status !== 'ready' && !isApprovedLegacyMoonReview(artifactRoot, manifest)) {
    addIssue(
      issues,
      'FAIL',
      map.version,
      'manifest.status',
      `实际 ${manifest.status}，且待确认内容不属于已批准的早期月之女神例外`,
    );
  }
  requireEqual(issues, map.version, '塔索引地图哈希', text(index.map_sha256), map.fileHash);
  requireEqual(issues, map.version, '玩家档案地图哈希', profiles.map_sha256, map.fileHash);
  requireEqual(issues, map.version, '对比证据地图哈希', evidence.map_sha256, map.fileHash);
  requireEqual(issues, map.version, '怪物仓库地图哈希', text(monsterRepository.mapSha256), map.fileHash);
  requireEqual(issues, map.version, '英雄塔索引数量', heroIds.size, heroEntries.length);
  requireEqual(issues, map.version, '成长塔索引数量', growthIds.size, growthEntries.length);
  requireEqual(issues, map.version, '分类塔索引数量', classifiedIds.size, classifiedEntries.length);
  requireEqual(issues, map.version, '英雄塔档案数量', profiles.hero_towers.length, heroIds.size);
  requireEqual(issues, map.version, '成长塔档案数量', profiles.growth_towers.length, growthIds.size);
  requireEqual(issues, map.version, '英雄塔档案身份', difference(heroIds, profileHeroIds).length, 0);
  requireEqual(issues, map.version, '成长塔档案身份', difference(growthIds, profileGrowthIds).length, 0);
  requireEqual(issues, map.version, '英雄塔对比证据身份', difference(heroIds, evidenceHeroIds).length, 0);
  requireEqual(issues, map.version, '成长塔对比证据身份', difference(growthIds, evidenceGrowthIds).length, 0);
  requireEqual(issues, map.version, 'manifest 英雄塔数量', manifest.counts.heroTowers, heroIds.size);
  requireEqual(issues, map.version, 'manifest 成长塔数量', manifest.counts.growthTowers, growthIds.size);
  requireEqual(issues, map.version, 'manifest 分类塔数量', manifest.counts.classifiedTowers, classifiedIds.size);
  requireEqual(issues, map.version, 'manifest 怪物数量', manifest.counts.monsters, inventory.ids.size);
  requireEqual(issues, map.version, 'manifest 波次数量', manifest.counts.waves, inventory.waveNumbers.size);
  requireEqual(issues, map.version, '怪物身份数值冲突', inventory.valueConflictCount, 0);
  requireEqual(issues, map.version, '怪物中文名称缺失', inventory.missingNameCount, 0);
  requireEqual(issues, map.version, '怪物核心数值缺失', inventory.missingCoreStatsCount, 0);
  requireEqual(issues, map.version, '英雄塔与成长塔身份交叉', [...heroIds].filter((id) => growthIds.has(id)).length, 0);
  requireEqual(issues, map.version, '剑圣误入英雄塔', heroIds.has('h02S'), false);
  requireEqual(issues, map.version, '剑圣成长塔身份', growthIds.has('h02S'), true);
  requireEqual(
    issues,
    map.version,
    '技能中文说明缺失',
    [...profiles.hero_towers, ...profiles.growth_towers]
      .flatMap((tower) => tower.skills)
      .filter((skill) => !text(skill.name) || skill.descriptions.length === 0).length,
    0,
  );
  requireEqual(
    issues,
    map.version,
    '建造小人技能混入塔档案',
    [...profiles.hero_towers, ...profiles.growth_towers]
      .flatMap((tower) => tower.skills)
      .filter((skill) => ['随机建造', '回收', '查询'].includes(text(skill.name))).length,
    0,
  );
  requireEqual(issues, map.version, '完整塔清单标记', manifest.completeness.towerInventory, true);
  requireEqual(issues, map.version, '完整技能文本标记', manifest.completeness.skillText, true);
  requireEqual(issues, map.version, '完整技能数值标记', manifest.completeness.skillValues, true);
  requireEqual(issues, map.version, '完整怪物数据标记', manifest.completeness.monsterData, true);

  const sourcePath = map.repositoryFilePath || map.filePath;
  if (!sourcePath || !existsSync(sourcePath) || !statSync(sourcePath).isFile()) {
    addIssue(issues, 'FAIL', map.version, '地图只读副本', '地图仓库副本不存在');
  } else {
    requireEqual(issues, map.version, '地图只读副本哈希', sha256File(sourcePath), map.fileHash);
  }

  const indexedFileCount = verifyIndexedFiles(issues, map.version, databaseRoot, index);
  requireEqual(
    issues,
    map.version,
    '塔索引文件验收数量',
    indexedFileCount,
    heroEntries.length + growthEntries.length + classifiedEntries.length,
  );

  const artifactFingerprint = sha256Buffer([
    sha256File(profilePath),
    sha256File(evidencePath),
    sha256File(monsterPath),
    sha256File(indexPath),
  ].join('|'));

  // The indexed modules include source decisions and supplemented fields that
  // are not present in the intermediate comparison_evidence document.
  // Audit the same complete data contract as the application entry point.
  const moduleEvidence = (entries: unknown[]): ActualMapEvidenceDocument['hero_towers'] =>
    entries.map((entry) => {
      const module = readJson<TowerDatabaseModuleDocument>(
        path.join(databaseRoot, text(jsonObject(entry).path)),
      );
      return {
        tower_key: module.tower.tower_id,
        tower_name: module.tower.tower_name,
        fields: module.tower.actual_fields ?? {},
        skills: module.skills.map((skill) => ({
          skill_key: skill.skill_id,
          name: skill.name,
          fields: skill.comparison_fields,
          sources: skill.sources,
        })),
      };
    });

  return {
    map,
    manifest,
    profiles,
    evidence: {
      ...evidence,
      hero_towers: moduleEvidence(heroEntries),
      growth_towers: moduleEvidence(growthEntries),
    },
    monsterRepository,
    monsterIds: inventory.ids,
    monsterNames: inventory.names,
    heroIds,
    growthIds,
    classifiedIds,
    artifactFingerprint,
  };
}

function displayNames(ids: string[], names: Map<string, string>): string[] {
  return ids.map((id) => names.get(id) || `中文名称未找到(${id})`);
}

const projectRoot = process.cwd();
function auditArgument(name: string, fallback: string): string {
  const inline = process.argv.find((value) => value.startsWith(`--${name}=`));
  if (inline) return inline.slice(name.length + 3);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1]! : fallback;
}
const databasePath = path.resolve(projectRoot, auditArgument('database', 'app_data/database/green-circle.db'));
const databaseSha256Before = sha256File(databasePath);
const database = new DatabaseSync(databasePath, { readOnly: true, timeout: 5_000 });
database.exec('PRAGMA foreign_keys = ON');
const mapRepository = new MapRepository(database);
const classifiedTowerService = new ClassifiedTowerService(mapRepository);
const issues: AuditIssue[] = [];

const policyPath = path.resolve(
  projectRoot,
  auditArgument('policy', 'config/version-audit-policy.json'),
);
const auditPolicy = validateVersionAuditPolicy(readJson<VersionAuditPolicy>(policyPath));
const auditMode = parseVersionAuditMode(auditArgument('mode', auditPolicy.defaultMode));
const auditPlan = buildVersionAuditPlan(
  mapRepository.listMaps('withArchived'),
  auditPolicy,
  auditMode,
);
const maps = auditPlan.orderedMaps;
if (maps.length < 12) {
  addIssue(
    issues,
    'FAIL',
    '全部版本',
    '地图版本数量',
    `实际 ${maps.length}，不得少于已验收的 12 个版本`,
  );
}
requireEqual(
  issues,
  '全部版本',
  '版本目录独立',
  new Set(maps.map((map) => realpathSync(map.dataDirectory))).size,
  maps.length,
);
requireEqual(
  issues,
  '全部版本',
  '地图哈希唯一',
  new Set(maps.map((map) => map.fileHash)).size,
  maps.length,
);

const versions = maps.map((map) => loadVersion(map, issues));
const versionsById = new Map(versions.map((version) => [version.map.id, version]));
const versionIndexById = new Map(versions.map((version, index) => [version.map.id, index]));
const classifiedViews = new Map<string, Awaited<ReturnType<ClassifiedTowerService['getComparableMapData']>>>();
for (const version of versions) {
  const view = await classifiedTowerService.getComparableMapData(version.map.id);
  classifiedViews.set(version.map.id, view);
  requireEqual(issues, version.map.version, '分类塔完整清单', view.inventory?.isComplete, true);
  requireEqual(issues, version.map.version, '分类塔页面数量', view.inventory?.actualTowerCount, version.classifiedIds.size);
}

const pairAudits: Array<Record<string, unknown>> = [];
for (const plannedPair of auditPlan.pairs) {
    const baseline = versionsById.get(plannedPair.baseline.id)!;
    const current = versionsById.get(plannedPair.current.id)!;
    const oldIndex = versionIndexById.get(baseline.map.id)!;
    const newIndex = versionIndexById.get(current.map.id)!;
    const towerReport = buildTowerComparisonReport({
      baselineLabel: baseline.map.version,
      currentLabel: current.map.version,
      baselineManifest: baseline.manifest,
      currentManifest: current.manifest,
      baselineProfiles: baseline.profiles,
      currentProfiles: current.profiles,
      baselineEvidence: baseline.evidence,
      currentEvidence: current.evidence,
    });
    const monsterReport = buildMonsterComparisonReport(
      baseline.monsterRepository,
      current.monsterRepository,
    );
    const monsterCoverage = buildMonsterComparisonCoverage(
      baseline.monsterRepository,
      current.monsterRepository,
    );
    const classifiedReport = buildClassifiedTowerComparisonReport(
      classifiedViews.get(baseline.map.id)!,
      classifiedViews.get(current.map.id)!,
    );
    const reverseTowerReport = buildTowerComparisonReport({
      baselineLabel: current.map.version,
      currentLabel: baseline.map.version,
      baselineManifest: current.manifest,
      currentManifest: baseline.manifest,
      baselineProfiles: current.profiles,
      currentProfiles: baseline.profiles,
      baselineEvidence: current.evidence,
      currentEvidence: baseline.evidence,
    });
    const reverseMonsterReport = buildMonsterComparisonReport(
      current.monsterRepository,
      baseline.monsterRepository,
    );
    const reverseClassifiedReport = buildClassifiedTowerComparisonReport(
      classifiedViews.get(current.map.id)!,
      classifiedViews.get(baseline.map.id)!,
    );
    const oldTowerIds = new Set([...baseline.heroIds, ...baseline.growthIds]);
    const newTowerIds = new Set([...current.heroIds, ...current.growthIds]);
    const expectedMonsterAdded = difference(current.monsterIds, baseline.monsterIds);
    const expectedMonsterRemoved = difference(baseline.monsterIds, current.monsterIds);
    const expectedTowerAdded = difference(newTowerIds, oldTowerIds);
    const expectedTowerRemoved = difference(oldTowerIds, newTowerIds);
    const expectedClassifiedAdded = difference(current.classifiedIds, baseline.classifiedIds);
    const expectedClassifiedRemoved = difference(baseline.classifiedIds, current.classifiedIds);
    const pairName = `${baseline.map.version} → ${current.map.version}`;
    const expectedHeroAdded = difference(current.heroIds, baseline.heroIds);
    const expectedHeroRemoved = difference(baseline.heroIds, current.heroIds);
    const expectedGrowthAdded = difference(current.growthIds, baseline.growthIds);
    const expectedGrowthRemoved = difference(baseline.growthIds, current.growthIds);

    requireEqual(
      issues,
      pairName,
      '怪物新增无遗漏',
      monsterReport.summary.added + monsterCoverage.absorbedCurrentInternalVariants,
      expectedMonsterAdded.length,
    );
    requireEqual(
      issues,
      pairName,
      '怪物删除无遗漏',
      monsterReport.summary.removed + monsterCoverage.absorbedBaselineInternalVariants,
      expectedMonsterRemoved.length,
    );
    requireEqual(issues, pairName, '旧版怪物原始身份覆盖', monsterCoverage.baselineRawTotal, baseline.monsterIds.size);
    requireEqual(issues, pairName, '新版怪物原始身份覆盖', monsterCoverage.currentRawTotal, current.monsterIds.size);
    requireEqual(issues, pairName, '英雄成长塔新增无遗漏', towerReport.summary.added, expectedTowerAdded.length);
    requireEqual(issues, pairName, '英雄成长塔删除无遗漏', towerReport.summary.removed, expectedTowerRemoved.length);
    requireEqual(
      issues,
      pairName,
      '英雄塔新增无遗漏',
      towerReport.towers.filter((tower) => tower.category === '英雄塔' && tower.status === 'added').length,
      expectedHeroAdded.length,
    );
    requireEqual(
      issues,
      pairName,
      '英雄塔删除无遗漏',
      towerReport.towers.filter((tower) => tower.category === '英雄塔' && tower.status === 'removed').length,
      expectedHeroRemoved.length,
    );
    requireEqual(
      issues,
      pairName,
      '成长塔新增无遗漏',
      towerReport.towers.filter((tower) => tower.category === '成长塔' && tower.status === 'added').length,
      expectedGrowthAdded.length,
    );
    requireEqual(
      issues,
      pairName,
      '成长塔删除无遗漏',
      towerReport.towers.filter((tower) => tower.category === '成长塔' && tower.status === 'removed').length,
      expectedGrowthRemoved.length,
    );
    requireEqual(issues, pairName, '分类塔新增无遗漏', classifiedReport.summary.added, expectedClassifiedAdded.length);
    requireEqual(issues, pairName, '分类塔删除无遗漏', classifiedReport.summary.removed, expectedClassifiedRemoved.length);
    requireEqual(issues, pairName, '分类塔隐藏差异', classifiedReport.summary.coverageOnly, 0);
    requireEqual(
      issues,
      pairName,
      '怪物汇总算术',
      monsterReport.summary.comparable + monsterReport.summary.added,
      monsterReport.summary.currentTotal,
    );
    requireEqual(
      issues,
      pairName,
      '怪物旧版汇总算术',
      monsterReport.summary.comparable + monsterReport.summary.removed,
      monsterReport.summary.baselineTotal,
    );
    assertSummaryArithmetic(
      issues,
      pairName,
      towerReport,
      classifiedReport,
      monsterReport,
    );
    assertSummaryArithmetic(
      issues,
      `${current.map.version} → ${baseline.map.version}`,
      reverseTowerReport,
      reverseClassifiedReport,
      reverseMonsterReport,
    );
    assertReverseSymmetry(
      issues,
      pairName,
      {
        towers: towerReport,
        classified: classifiedReport,
        monsters: monsterReport,
      },
      {
        towers: reverseTowerReport,
        classified: reverseClassifiedReport,
        monsters: reverseMonsterReport,
      },
    );

    pairAudits.push({
      pair: pairName,
      adjacent: newIndex === oldIndex + 1,
      auditSources: plannedPair.sources,
      ...(plannedPair.regressionReason
        ? { regressionReason: plannedPair.regressionReason }
        : {}),
      reverseVerified: true,
      towers: towerReport.summary,
      towerAdded: towerReport.towers
        .filter((tower) => tower.status === 'added')
        .map((tower) => `${tower.category}·${tower.towerName}`),
      towerRemoved: towerReport.towers
        .filter((tower) => tower.status === 'removed')
        .map((tower) => `${tower.category}·${tower.towerName}`),
      classifiedTowers: classifiedReport.summary,
      classifiedTowerAdded: classifiedReport.towers
        .filter((tower) => tower.status === 'added')
        .map((tower) => `${tower.categoryLabel}·${tower.towerName}`),
      classifiedTowerRemoved: classifiedReport.towers
        .filter((tower) => tower.status === 'removed')
        .map((tower) => `${tower.categoryLabel}·${tower.towerName}`),
      monsters: monsterReport.summary,
      monsterAdded: monsterReport.monsters
        .filter((monster) => monster.status === 'added')
        .map((monster) => monster.monsterName),
      monsterRemoved: monsterReport.monsters
        .filter((monster) => monster.status === 'removed')
        .map((monster) => monster.monsterName),
      monsterRawAdded: displayNames(expectedMonsterAdded, current.monsterNames),
      monsterRawRemoved: displayNames(expectedMonsterRemoved, baseline.monsterNames),
      monsterInternalVariants: {
        baseline: monsterCoverage.absorbedBaselineInternalVariants,
        current: monsterCoverage.absorbedCurrentInternalVariants,
      },
    });
}

const strongBanditPair = pairAudits.find((pair) => pair.pair === 'V8.5.8 → V8.6.5');
const strongBanditAdded = list(strongBanditPair?.monsterAdded).map(text);
requireEqual(issues, 'V8.5.8 → V8.6.5', '强盗领主新增已显示', strongBanditAdded.includes('强盗领主'), true);

const comparisonService = new ComparisonService({ repository: mapRepository });
const entryPointPairs: Array<{
  baseline: LoadedVersion;
  current: LoadedVersion;
}> = [];
for (const plannedPair of auditPlan.pairs) {
  entryPointPairs.push({
    baseline: versionsById.get(plannedPair.baseline.id)!,
    current: versionsById.get(plannedPair.current.id)!,
  });
}
const entryPointAudits: Array<Record<string, unknown>> = [];
for (const pair of entryPointPairs) {
  const pairName = `${pair.baseline.map.version} → ${pair.current.map.version}`;
  const forward = await comparisonService.compare({
    baselineMapId: pair.baseline.map.id,
    currentMapId: pair.current.map.id,
  });
  const monsterCoverage = buildMonsterComparisonCoverage(
    pair.baseline.monsterRepository,
    pair.current.monsterRepository,
  );
  const direct = pairAudits.find((candidate) => candidate.pair === pairName);
  requireEqual(issues, pairName, '实际入口存在底层对比基准', Boolean(direct), true);
  if (direct) {
    requireJsonEqual(issues, pairName, '实际入口英雄成长塔汇总', forward.summary, direct.towers);
    requireJsonEqual(
      issues,
      pairName,
      '实际入口分类塔汇总',
      forward.classifiedTowerSummary,
      direct.classifiedTowers,
    );
    requireJsonEqual(
      issues,
      pairName,
      '实际入口怪物汇总',
      forward.monsterSummary,
      direct.monsters,
    );
  }
  requireEqual(
    issues,
    pairName,
    '实际入口旧地图标签',
    forward.baselineLabel,
    `${pair.baseline.map.name} ${pair.baseline.map.version}`.trim(),
  );
  requireEqual(
    issues,
    pairName,
    '实际入口新地图标签',
    forward.currentLabel,
    `${pair.current.map.name} ${pair.current.map.version}`.trim(),
  );
  requireEqual(
    issues,
    pairName,
    '实际入口只使用所选旧版怪物',
    forward.monsterSummary.baselineTotal,
    monsterCoverage.baselinePlayerTotal,
  );
  requireEqual(
    issues,
    pairName,
    '实际入口只使用所选新版怪物',
    forward.monsterSummary.currentTotal,
    monsterCoverage.currentPlayerTotal,
  );
  requireEqual(
    issues,
    pairName,
    '公告保留实际对比',
    forward.announcementAudit.actualComparisonPreserved,
    true,
  );
  const announcementRows = forward.announcementAudit.checks.flatMap((check) =>
    check.actualChanges.map((change) => [
      check.index,
      change.entityType,
      change.entityName,
      change.skillName ?? '',
      change.field,
      change.oldValue,
      change.newValue,
    ].join('|')),
  );
  requireEqual(
    issues,
    pairName,
    '公告实际变化无重复行',
    new Set(announcementRows).size,
    announcementRows.length,
  );
  requireEqual(
    issues,
    pairName,
    '公告未提及塔名去重',
    new Set(forward.announcementAudit.unannouncedTowerNames).size,
    forward.announcementAudit.unannouncedTowerNames.length,
  );
  requireEqual(
    issues,
    pairName,
    '公告未提及怪物名去重',
    new Set(forward.announcementAudit.unannouncedMonsterNames).size,
    forward.announcementAudit.unannouncedMonsterNames.length,
  );

  entryPointAudits.push({
    pair: pairName,
    matchesDirectComparison: true,
    announcementDuplicateRows: announcementRows.length - new Set(announcementRows).size,
  });
}

const databaseSha256After = sha256File(databasePath);
requireEqual(issues, '正式数据库', '只读审计未修改数据库', databaseSha256After, databaseSha256Before);
const integrityCheck = text(jsonObject(database.prepare('PRAGMA integrity_check').get()).integrity_check);
const foreignKeyIssues = database.prepare('PRAGMA foreign_key_check').all().length;
database.close();
requireEqual(issues, '正式数据库', 'integrity_check', integrityCheck, 'ok');
requireEqual(issues, '正式数据库', 'foreign_key_check', foreignKeyIssues, 0);

const adjacentPairs = pairAudits.filter((pair) => pair.adjacent);
const rollingPairs = pairAudits.filter((pair) =>
  list(pair.auditSources).map(text).includes('rolling-window'));
const fixedRegressionPairs = pairAudits.filter((pair) =>
  list(pair.auditSources).map(text).includes('fixed-regression'));
const comparisonMapIds = new Set(auditPlan.pairs.flatMap((pair) => [
  pair.baseline.id,
  pair.current.id,
]));
const reportBody = {
  database: {
    path: databasePath,
    sha256Before: databaseSha256Before,
    sha256After: databaseSha256After,
    integrityCheck,
    foreignKeyIssues,
  },
  summary: {
    mapVersionCount: versions.length,
    comparisonMapVersionCount: comparisonMapIds.size,
    rollingWindowVersionCount: auditPlan.rollingWindow.length,
    pairCount: pairAudits.length,
    rollingPairCount: rollingPairs.length,
    fixedRegressionPairCount: fixedRegressionPairs.length,
    directedPairCount: pairAudits.length * 2,
    adjacentPairCount: adjacentPairs.length,
    entryPointPairCount: entryPointAudits.length,
    entryPointComparisonCount: entryPointAudits.length,
    failureCount: issues.filter((issue) => issue.severity === 'FAIL').length,
    warningCount: issues.filter((issue) => issue.severity === 'WARNING').length,
  },
  auditPolicy: {
    mode: auditMode,
    policyPath,
    dateBasis: auditPolicy.dateBasis,
    rollingWindowSize: auditPolicy.rollingWindowSize,
    rollingWindowVersions: auditPlan.rollingWindow.map((map) => map.version),
    fixedRegressionPairs: auditPolicy.regressionPairs,
  },
  versions: versions.map((version) => ({
    version: version.map.version,
    mapId: version.map.id,
    mapName: version.map.name,
    mapSha256: version.map.fileHash,
    parserVersion: version.manifest.parserVersion,
    profileSchemaVersion: version.manifest.profileSchemaVersion,
    counts: version.manifest.counts,
    artifactFingerprint: version.artifactFingerprint,
  })),
  adjacentPairs,
  rollingPairs,
  fixedRegressionPairs,
  entryPointAudits,
  allPairs: pairAudits,
  strongBanditCheck: {
    pair: 'V8.5.8 → V8.6.5',
    addedMonsters: strongBanditAdded,
    passed: strongBanditAdded.includes('强盗领主'),
  },
  issues,
};

const outputDirectory = path.resolve(projectRoot, auditArgument('output-directory', 'docs/audits'));
mkdirSync(outputDirectory, { recursive: true });
const jsonPath = path.join(outputDirectory, 'version-data-integrity.json');
const markdownPath = path.join(outputDirectory, 'version-data-integrity.md');
let generatedAt = new Date().toISOString();
if (existsSync(jsonPath)) {
  try {
    const existing = JSON.parse(readFileSync(jsonPath, 'utf8')) as Record<string, unknown>;
    const existingGeneratedAt = text(existing.generatedAt);
    const { generatedAt: _ignored, ...existingBody } = existing;
    if (
      existingGeneratedAt &&
      JSON.stringify(existingBody) === JSON.stringify(reportBody)
    ) generatedAt = existingGeneratedAt;
  } catch {
    // Invalid previous output is replaced by the current complete report.
  }
}
const report = { generatedAt, ...reportBody };
writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

const markdown = [
  '# 地图版本数据完整性审计',
  '',
  `- 正式地图库版本：${report.summary.mapVersionCount}`,
  `- 审计模式：${report.auditPolicy.mode}`,
  `- 最新日期滚动窗口：${report.auditPolicy.rollingWindowVersions.join('、')}`,
  `- 滚动窗口组合：${report.summary.rollingPairCount} 组`,
  `- 固定历史回归：${report.summary.fixedRegressionPairCount} 组`,
  `- 本次去重后组合：${report.summary.pairCount} 组`,
  `- 正反向字段回归：${report.summary.directedPairCount} 次`,
  `- 相邻版本：${report.summary.adjacentPairCount} 组`,
  `- 软件实际入口：${report.summary.entryPointPairCount} 组、${report.summary.entryPointComparisonCount} 次`,
  `- FAIL：${report.summary.failureCount}`,
  `- WARNING：${report.summary.warningCount}`,
  `- 正式数据库审计前 SHA-256：${databaseSha256Before}`,
  `- 正式数据库审计后 SHA-256：${databaseSha256After}`,
  '',
  '## 版本清单',
  '',
  '| 版本 | 英雄塔 | 成长塔 | 分类塔 | 怪物 | 波次 | 解析器 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
  ...report.versions.map((version) => (
    `| ${version.version} | ${version.counts.heroTowers} | ${version.counts.growthTowers} | ${version.counts.classifiedTowers} | ${version.counts.monsters} | ${version.counts.waves} | ${version.parserVersion} |`
  )),
  '',
  '## 相邻版本全数据差异',
  '',
  '| 对比 | 英雄/成长塔 | 分类塔 | 怪物 |',
  '| --- | --- | --- | --- |',
  ...adjacentPairs.map((pair) => {
    const towers = pair.towers as { added: number; removed: number; modified: number };
    const classified = pair.classifiedTowers as { added: number; removed: number; modified: number };
    const monsters = pair.monsters as { modified: number };
    const towerAdded = (pair.towerAdded as string[]).join('、') || '无';
    const towerRemoved = (pair.towerRemoved as string[]).join('、') || '无';
    const classifiedAdded = (pair.classifiedTowerAdded as string[]).join('、') || '无';
    const classifiedRemoved = (pair.classifiedTowerRemoved as string[]).join('、') || '无';
    const monsterAdded = (pair.monsterAdded as string[]).join('、') || '无';
    const monsterRemoved = (pair.monsterRemoved as string[]).join('、') || '无';
    return `| ${pair.pair} | 新增 ${towerAdded}；删除 ${towerRemoved}；修改 ${towers.modified} | 新增 ${classifiedAdded}；删除 ${classifiedRemoved}；修改 ${classified.modified} | 新增 ${monsterAdded}；删除 ${monsterRemoved}；数值修改 ${monsters.modified} |`;
  }),
  '',
  '## 强盗领主专项',
  '',
  `V8.5.8 → V8.6.5 的新增怪物为：${strongBanditAdded.join('、')}。`,
  `强盗领主新增展示校验：${report.strongBanditCheck.passed ? 'PASS' : 'FAIL'}。`,
  '',
  '## 异常',
  '',
  ...(issues.length === 0
    ? ['未发现数据完整性异常或对比漏项。']
    : issues.map((issue) => `- ${issue.severity} ${issue.version} ${issue.check}：${issue.details}`)),
  '',
].join('\n');
writeFileSync(markdownPath, markdown, 'utf8');

console.log(JSON.stringify({
  jsonPath,
  markdownPath,
  summary: report.summary,
  auditPolicy: report.auditPolicy,
  strongBanditCheck: report.strongBanditCheck,
}, null, 2));

if (report.summary.failureCount > 0) process.exitCode = 1;
