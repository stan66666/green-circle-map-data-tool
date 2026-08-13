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
import { buildMonsterComparisonReport } from '../../src/modules/comparison/services/monster-comparison-service.js';
import { buildTowerComparisonReport } from '../../src/modules/comparison/services/tower-comparison-service.js';
import type {
  ActualMapEvidenceDocument,
  InternalPlayerProfileDocument,
  MapArtifactManifest,
} from '../../src/modules/comparison/types/map-artifact.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import type { MapRecord } from '../../src/modules/maps/types/map.js';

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

  return {
    map,
    manifest,
    profiles,
    evidence,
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
const databasePath = path.join(projectRoot, 'app_data', 'database', 'green-circle.db');
const databaseSha256Before = sha256File(databasePath);
const database = new DatabaseSync(databasePath, { readOnly: true, timeout: 5_000 });
database.exec('PRAGMA foreign_keys = ON');
const mapRepository = new MapRepository(database);
const classifiedTowerService = new ClassifiedTowerService(mapRepository);
const issues: AuditIssue[] = [];

const maps = mapRepository.listMaps('withArchived').sort((left, right) => {
  const leftDate = left.fileModifiedAt || left.createdAt;
  const rightDate = right.fileModifiedAt || right.createdAt;
  return leftDate.localeCompare(rightDate) || left.version.localeCompare(right.version);
});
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
const classifiedViews = new Map<string, Awaited<ReturnType<ClassifiedTowerService['getComparableMapData']>>>();
for (const version of versions) {
  const view = await classifiedTowerService.getComparableMapData(version.map.id);
  classifiedViews.set(version.map.id, view);
  requireEqual(issues, version.map.version, '分类塔完整清单', view.inventory?.isComplete, true);
  requireEqual(issues, version.map.version, '分类塔页面数量', view.inventory?.actualTowerCount, version.classifiedIds.size);
}

const pairAudits: Array<Record<string, unknown>> = [];
for (let oldIndex = 0; oldIndex < versions.length - 1; oldIndex += 1) {
  for (let newIndex = oldIndex + 1; newIndex < versions.length; newIndex += 1) {
    const baseline = versions[oldIndex]!;
    const current = versions[newIndex]!;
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
    const classifiedReport = buildClassifiedTowerComparisonReport(
      classifiedViews.get(baseline.map.id)!,
      classifiedViews.get(current.map.id)!,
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

    requireEqual(issues, pairName, '怪物新增无遗漏', monsterReport.summary.added, expectedMonsterAdded.length);
    requireEqual(issues, pairName, '怪物删除无遗漏', monsterReport.summary.removed, expectedMonsterRemoved.length);
    requireEqual(issues, pairName, '英雄成长塔新增无遗漏', towerReport.summary.added, expectedTowerAdded.length);
    requireEqual(issues, pairName, '英雄成长塔删除无遗漏', towerReport.summary.removed, expectedTowerRemoved.length);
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

    pairAudits.push({
      pair: pairName,
      adjacent: newIndex === oldIndex + 1,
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
      monsterAdded: displayNames(expectedMonsterAdded, current.monsterNames),
      monsterRemoved: displayNames(expectedMonsterRemoved, baseline.monsterNames),
    });
  }
}

const strongBanditPair = pairAudits.find((pair) => pair.pair === 'V8.5.8 → V8.6.5');
const strongBanditAdded = list(strongBanditPair?.monsterAdded).map(text);
requireEqual(issues, 'V8.5.8 → V8.6.5', '强盗领主新增已显示', strongBanditAdded.includes('强盗领主'), true);

const databaseSha256After = sha256File(databasePath);
requireEqual(issues, '正式数据库', '只读审计未修改数据库', databaseSha256After, databaseSha256Before);
const integrityCheck = text(jsonObject(database.prepare('PRAGMA integrity_check').get()).integrity_check);
const foreignKeyIssues = database.prepare('PRAGMA foreign_key_check').all().length;
database.close();
requireEqual(issues, '正式数据库', 'integrity_check', integrityCheck, 'ok');
requireEqual(issues, '正式数据库', 'foreign_key_check', foreignKeyIssues, 0);

const adjacentPairs = pairAudits.filter((pair) => pair.adjacent);
const report = {
  generatedAt: new Date().toISOString(),
  database: {
    path: databasePath,
    sha256Before: databaseSha256Before,
    sha256After: databaseSha256After,
    integrityCheck,
    foreignKeyIssues,
  },
  summary: {
    mapVersionCount: versions.length,
    pairCount: pairAudits.length,
    adjacentPairCount: adjacentPairs.length,
    failureCount: issues.filter((issue) => issue.severity === 'FAIL').length,
    warningCount: issues.filter((issue) => issue.severity === 'WARNING').length,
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
  allPairs: pairAudits,
  strongBanditCheck: {
    pair: 'V8.5.8 → V8.6.5',
    addedMonsters: strongBanditAdded,
    passed: strongBanditAdded.includes('强盗领主'),
  },
  issues,
};

const outputDirectory = path.join(projectRoot, 'docs', 'audits');
mkdirSync(outputDirectory, { recursive: true });
const jsonPath = path.join(outputDirectory, 'version-data-integrity.json');
const markdownPath = path.join(outputDirectory, 'version-data-integrity.md');
writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

const markdown = [
  '# 地图版本数据完整性审计',
  '',
  `- 地图版本：${report.summary.mapVersionCount}`,
  `- 两两对比：${report.summary.pairCount} 组`,
  `- 相邻版本：${report.summary.adjacentPairCount} 组`,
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
  strongBanditCheck: report.strongBanditCheck,
}, null, 2));

if (report.summary.failureCount > 0) process.exitCode = 1;
