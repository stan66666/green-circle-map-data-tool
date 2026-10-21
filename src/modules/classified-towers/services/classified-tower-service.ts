import {readActiveReconstruction} from '../../maps/services/reconstruction-snapshot-store.js';
import {projectReconstructionTower} from '../../maps/services/reconstruction-tower-reader.js';
import { formatGameDataText } from '../../../shared/utils/game-data-text.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { MapDeletionScope, MapRecord } from '../../maps/types/map.js';
import {
  compactSkillDescriptionLines,
  compactSkillDescriptionText,
} from '../../../shared/utils/compact-skill-description.js';
import type {
  ClassifiedTower,
  ClassifiedTowerBodyLevel,
  ClassifiedTowerCategory,
  ClassifiedTowerCategoryId,
  ClassifiedTowerDataView,
  ClassifiedTowerInteraction,
  ClassifiedTowerMapOption,
  ClassifiedTowerSkill,
} from '../types/classified-tower.js';

interface ClassifiedTowerMapRepository {
  listMaps(): MapRecord[];
  getByIds(ids: string[], scope?: MapDeletionScope): Map<string, MapRecord>;
}

interface TowerSpec {
  displayName: string;
  artifactName: string;
  subgroup: string;
}

interface CategorySpec {
  id: ClassifiedTowerCategoryId;
  label: string;
  towers: TowerSpec[];
}

const names = (values: string[], subgroup = '主分类'): TowerSpec[] =>
  values.map((displayName) => ({ displayName, artifactName: displayName, subgroup }));

const categorySpecs: CategorySpec[] = [
  {
    id: 'original',
    label: '原始塔',
    towers: names(['群攻塔', '毒塔', '混乱塔', '破坏塔', '箭塔', '闪电塔', '通灵塔', '牛头塔']),
  },
  {
    id: 'alternative',
    label: '另类塔',
    towers: names([
      '死亡塔',
      '科技塔',
      '燃烧塔',
      '炎魔塔',
      '灵魂塔',
      '魔石塔',
      '巨箭塔',
      '地精塔',
      '深渊塔',
      '精灵塔',
    ]),
  },
  {
    id: 'aura',
    label: '光环塔',
    towers: names([
      '减速光环塔',
      '攻击光环塔',
      '减防光环塔',
      '加速光环塔',
      '神力塔',
      '火速塔',
      '冰封塔',
      '恐惧塔',
      '荣誉光环',
      '银行塔',
      '魔法塔',
    ]),
  },
  {
    id: 'divine',
    label: '神塔',
    towers: [
      ...names(['圣灵塔', '暗牧塔', '驱魔塔', '海妖塔', '猎人塔']),
      { displayName: '小鹿塔', artifactName: '树妖塔', subgroup: '主分类' },
    ],
  },
  {
    id: 'support',
    label: '辅助塔',
    towers: [
      ...names(['萨满塔', '缓速塔', '兽人塔', '驱逐塔', '巫医塔', '巫法塔', '巫术塔', '巫魔塔'], '辅助塔'),
      ...names(['冰霜塔', '重击塔', '腐蚀塔', '暴击塔'], '联动塔'),
      { displayName: '小熊猫塔（风）', artifactName: '小熊猫塔（风）', subgroup: '联动进化结果' },
      { displayName: '巫师塔（暗黑）', artifactName: '巫师塔（暗黑）', subgroup: '联动进化结果' },
      { displayName: '小熊猫塔（火）', artifactName: '小熊猫塔（火）', subgroup: '联动进化结果' },
      { displayName: '巫师塔（光明）', artifactName: '巫师塔（光明）', subgroup: '联动进化结果' },
    ],
  },
  {
    id: 'unclassified',
    label: '待归类',
    towers: [],
  },
];

const primarySubgroups = new Set(['主分类', '辅助塔']);
const auditedCategoryIds = new Set<ClassifiedTowerCategoryId>([
  'original',
  'alternative',
  'aura',
  'divine',
  'support',
]);

export class ClassifiedTowerServiceError extends Error {
  constructor(
    readonly code: 'MAP_NOT_FOUND' | 'CLASSIFIED_TOWER_DATA_NOT_READY' | 'CLASSIFIED_TOWER_DATA_INVALID',
    message: string,
  ) {
    super(message);
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? formatGameDataText(value.trim()) : fallback;
}

function knownText(value: unknown): string {
  const valueText = text(value);
  return valueText === '未找到' || valueText.startsWith('未找到可') ? '' : valueText;
}

function sentence(value: string): string {
  return value
    .replace(/,\s*/gu, '，')
    .replace(/\.([^\d]|$)/gu, '。$1')
    .replace(/\s+/gu, ' ')
    .trim();
}

function normalizeAttack(value: string): string {
  const match = value.match(/^\s*(-?[\d.]+)\s*[-至]\s*(-?[\d.]+)\s*$/);
  return match ? `${match[1]} 至 ${match[2]}` : value || '未找到';
}

function bodyLevel(value: unknown): ClassifiedTowerBodyLevel {
  const item = record(value);
  return {
    level: text(item.level, '本体'),
    attack: normalizeAttack(text(item.attack, '未找到')),
    attackType: text(item.attackType, '未找到'),
    attackInterval: text(item.attackInterval, '未找到'),
    range: text(item.range, '未找到'),
    cost: text(item.cost, '未找到'),
  };
}

function skill(value: unknown, fallbackKey: string): ClassifiedTowerSkill {
  const item = record(value);
  return {
    key: text(item.key, fallbackKey),
    name: text(item.name, '技能名称未找到'),
    scope: text(item.scope),
    effect: compactSkillDescriptionText(text(item.effect, '技能效果未找到')),
    levelOne: compactSkillDescriptionText(text(item.levelOne)),
    maximum: compactSkillDescriptionText(text(item.maximum)),
    talents: compactSkillDescriptionText(text(item.talents)),
    damage: text(item.damage),
    damageType: text(item.damageType),
    cooldown: text(item.cooldown),
    range: text(item.range),
    probability: text(item.probability),
    trigger: text(item.trigger),
    restrictions: compactSkillDescriptionText(text(item.restrictions)),
  };
}

function tower(value: unknown, fallbackKey: string): ClassifiedTower {
  const item = record(value);
  const name = text(item.name, '塔名称未找到');
  return {
    key: text(item.key, fallbackKey),
    internalId: knownText(item.internalId) || knownText(item.towerId) || undefined,
    name,
    subgroup: text(item.subgroup, '主分类'),
    bodyLevels: list(item.bodyLevels).map(bodyLevel),
    skills: list(item.skills).map((entry, index) => skill(entry, `${name}:${index}`)),
  };
}

function interaction(value: unknown, fallbackKey: string): ClassifiedTowerInteraction {
  const item = record(value);
  return {
    key: text(item.key, fallbackKey),
    name: text(item.name, '联动名称未找到'),
    requirements: list(item.requirements).map((entry) => text(entry)).filter(Boolean),
    result: text(item.result),
    effect: compactSkillDescriptionText(text(item.effect, '联动效果未找到')),
  };
}

function category(value: unknown): ClassifiedTowerCategory | null {
  const item = record(value);
  const id = text(item.id) as ClassifiedTowerCategoryId;
  if (!categorySpecs.some((spec) => spec.id === id)) return null;
  const towers = list(item.towers).map((entry, index) => tower(entry, `${id}:${index}`));
  return {
    id,
    label: text(item.label, categorySpecs.find((spec) => spec.id === id)?.label ?? id),
    towerCount: towers.length,
    towers,
    interactions: list(item.interactions).map((entry, index) => interaction(entry, `${id}:link:${index}`)),
  };
}

function verifiedView(value: unknown, expectedHash: string): ClassifiedTowerDataView {
  const document = record(value);
  if (
    Number(document.schemaVersion) !== 1 ||
    text(document.mapSha256) !== expectedHash ||
    document.sourceMode !== 'verified_audit'
  ) {
    throw new ClassifiedTowerServiceError(
      'CLASSIFIED_TOWER_DATA_INVALID',
      '分类塔数据与当前地图不一致',
    );
  }
  const categories = list(document.categories)
    .map(category)
    .filter((item): item is ClassifiedTowerCategory => item !== null);
  if (
    categories.length !== auditedCategoryIds.size
    || categories.some((item) => !auditedCategoryIds.has(item.id))
  ) {
    throw new ClassifiedTowerServiceError(
      'CLASSIFIED_TOWER_DATA_INVALID',
      '分类塔数据分类不完整',
    );
  }
  const primaryTowerCount = categories.flatMap((item) => item.towers)
    .filter((item) => primarySubgroups.has(item.subgroup)).length;
  return {
    mapSha256: expectedHash,
    sourceMode: 'verified_audit',
    categories,
    summary: {
      primaryTowerCount,
      displayTowerCount: categories.reduce((total, item) => total + item.towers.length, 0),
      categoryCount: categories.length,
    },
  };
}

async function readJson(filePath: string): Promise<unknown> {
  return JSON.parse(await readFile(filePath, 'utf8')) as unknown;
}

function profileSkill(value: unknown, towerName: string, index: number): ClassifiedTowerSkill {
  const item = record(value);
  const actual = record(item.actual_data);
  const summaryLines = list(item.summary_lines).map((entry) => text(entry)).filter(Boolean);
  const usefulSummaryLines = summaryLines.filter((line) => {
    const normalized = line.replace(/\s+/gu, '');
    return normalized !== `${text(item.name)}()`
      && normalized !== `${text(item.name)}（）`
      && !/^[一满\d]+级：?[^；，。]+$/u.test(normalized);
  });
  const levelText = (label: '1级' | '满级'): string => {
    const playerLevels = list(item.player_levels).map(record);
    const exactLevel = playerLevels.find((entry) => text(entry.label) === label);
    const selectedLevel = exactLevel ?? (label === '满级'
      ? playerLevels.find((entry) => /^(?:max|满级|最高等级)$/iu.test(text(entry.label)))
        ?? playerLevels.at(-1)
      : playerLevels.find((entry) => /^(?:1级|一级|初始)$/u.test(text(entry.label)))
        ?? playerLevels[0]);
    const selectedLines = list(selectedLevel?.summary_lines)
      .map((entry) => sentence(text(entry)))
      .filter(Boolean);
    const labeledLines = usefulSummaryLines
      .filter((line) => line.startsWith(`${label}：`))
      .map((line) => sentence(line.slice(`${label}：`.length)));
    const candidates = exactLevel
      ? [...selectedLines, ...labeledLines]
      : selectedLines.length > 0
        ? selectedLines
        : labeledLines;
    const unique = [...new Set(candidates)];
    if (unique.length <= 1) return unique[0] ?? '';
    const cooldowns = unique.map((line) =>
      /^(.*?)(?:冷却|CD)([\d.]+)秒[。]?$/iu.exec(line),
    );
    if (cooldowns.every(Boolean)) {
      const first = cooldowns[0]!;
      const last = cooldowns.at(-1)!;
      if (first[1] === last[1]) {
        return `${first[1]}冷却${first[2]}秒（捷技${last[2]}秒）。`;
      }
    }
    return compactSkillDescriptionLines(unique, []).join('；');
  };
  const levelOne = levelText('1级');
  const maximum = levelText('满级');
  const hasLevelSummary = Boolean(levelOne || maximum);
  const description = usefulSummaryLines
    .filter((line) => !line.startsWith('1级：') && !line.startsWith('满级：'))
    .sort((left, right) => right.length - left.length)[0];
  let result: ClassifiedTowerSkill = {
    sourceDetails: list(item.detail_rows).map((value) => {
      const row = record(value);
      return text(row.value) ? `${text(row.label)}：${text(row.value)}` : '';
    }).filter(Boolean).join('；'),
    key: `${towerName}:${index}`,
    name: text(item.name, '技能名称未找到'),
    scope: '',
    effect: hasLevelSummary
      ? ''
      : compactSkillDescriptionText(
          sentence(description ?? knownText(actual.effect)) || '技能效果未找到',
        ),
    levelOne,
    maximum,
    talents: '',
    damage: hasLevelSummary ? '' : knownText(actual.damage),
    damageType: knownText(actual.damage_type),
    cooldown: hasLevelSummary ? '' : knownText(actual.cooldown),
    range: hasLevelSummary ? '' : knownText(actual.range),
    probability: knownText(actual.probability),
    trigger: knownText(actual.trigger),
    restrictions: '',
  };

  const hasAuditedDarkPriestSignature = towerName === '暗牧塔'
    && usefulSummaryLines.some((line) =>
      line.includes('60%') && line.includes('12%') && line.includes('8次'));
  if (hasAuditedDarkPriestSignature) {
    result = {
      ...result,
      effect: '每次普通攻击自动尝试施放：目标移动速度和攻击速度降低60%，持续6秒。前8次成功施放只减速；第9次起同时扣除目标当前生命的12%。',
      damage: '第9次成功施放起，扣除目标当前生命的12%',
      damageType: '直接扣除生命，不按普通攻击伤害结算',
      cooldown: '1秒',
      range: '800',
      probability: '冷却就绪并成功施放时必定生效',
      trigger: '普通攻击时自动尝试施放',
      restrictions: '前8次成功施放不扣血；出售暗牧塔后计数归零',
    };
  }
  if (
    towerName === '魔法塔'
    && result.name === '补充魔法'
    && usefulSummaryLines.some((line) => line.includes('每次转移20点魔法'))
  ) {
    result = {
      ...result,
      effect: '每次向成长塔转移20点魔法。',
      cooldown: '1秒',
      range: '600',
      trigger: '主动施放',
    };
  }
  return result;
}

function enemyWeapon(
  fields: Record<string, unknown>,
  prefix: string,
): Record<string, string> | null {
  const slots = new Set<string>();
  for (const key of Object.keys(fields)) {
    const match = key.match(new RegExp(`^${prefix}:weapon:(\\d+):`));
    if (match) slots.add(match[1]);
  }
  const ordered = [...slots].sort();
  const selected = ordered.find((slot) =>
    text(fields[`${prefix}:weapon:${slot}:targets`]).split(',').includes('enemies'),
  ) ?? ordered[0];
  if (!selected) return null;
  return {
    attack: text(fields[`${prefix}:weapon:${selected}:attack`], '未找到'),
    attackType: text(fields[`${prefix}:weapon:${selected}:attack_type`], '未找到'),
    attackInterval: text(fields[`${prefix}:weapon:${selected}:attack_interval`], '未找到'),
    range: text(fields[`${prefix}:weapon:${selected}:attack_range`], '未找到'),
  };
}

function directWeapon(
  fields: Record<string, unknown>,
  prefix: string,
): Record<string, string> | null {
  const values = {
    attack: knownText(fields[`${prefix}:attack`]),
    attackType: knownText(fields[`${prefix}:attack_type`]),
    attackInterval: knownText(fields[`${prefix}:attack_interval`]),
    range: knownText(fields[`${prefix}:attack_range`]),
  };
  return Object.values(values).some(Boolean)
    ? {
        attack: values.attack || '未找到',
        attackType: values.attackType || '未找到',
        attackInterval: values.attackInterval || '未找到',
        range: values.range || '未找到',
      }
    : null;
}

function fallbackBodyLevels(profile: Record<string, unknown>): ClassifiedTowerBodyLevel[] {
  const towerData = record(profile.tower);
  const stats = record(towerData.stats);
  const fields = record(towerData.actual_fields);
  const baseWeapon = directWeapon(fields, 'unit') ?? enemyWeapon(fields, 'unit');
  const result: ClassifiedTowerBodyLevel[] = [
    {
      level: '1级',
      attack: normalizeAttack(baseWeapon?.attack ?? text(stats.attack, '未找到')),
      attackType: baseWeapon?.attackType ?? text(stats.attackType, '未找到'),
      attackInterval: baseWeapon?.attackInterval ?? text(stats.attackInterval, '未找到').replace(/\s*秒$/, ''),
      range: baseWeapon?.range ?? text(stats.range, '未找到'),
      cost: text(stats.cost, '未找到'),
    },
  ];

  const formIds = Object.keys(fields)
    .map((key) => key.match(/^unit\.form:([^:]+):name$/)?.[1] ?? '')
    .filter(Boolean);
  const maximumId = formIds.find((unitId) => /max|满级/i.test(text(fields[`unit.form:${unitId}:name`])))
    ?? formIds.at(-1);
  if (maximumId) {
    const prefix = `unit.form:${maximumId}`;
    const weapon = directWeapon(fields, prefix) ?? enemyWeapon(fields, prefix);
    result.push({
      level: '满级',
      attack: normalizeAttack(weapon?.attack ?? '未找到'),
      attackType: weapon?.attackType ?? '未找到',
      attackInterval: weapon?.attackInterval ?? '未找到',
      range: weapon?.range ?? '未找到',
      cost: text(fields[`${prefix}:cost`], '未找到'),
    });
  }
  return result;
}

function supplementalTowerSkills(
  profile: Record<string, unknown>,
  towerName: string,
): ClassifiedTowerSkill[] {
  if (towerName !== '魔法塔') return [];
  const description = knownText(record(record(profile.tower).stats).description);
  if (!description.includes('每秒增加0.7点魔法')) return [];
  return [{
    key: `${towerName}:tower-effect`,
    name: '塔本体效果',
    scope: '被动',
    effect: sentence(description),
    levelOne: '',
    maximum: '',
    talents: '',
    damage: '',
    damageType: '',
    cooldown: '',
    range: '',
    probability: '',
    trigger: '',
    restrictions: '',
  }];
}

async function fallbackView(map: MapRecord): Promise<ClassifiedTowerDataView> {
  const databaseRoot = path.join(map.dataDirectory, 'artifacts', 'tower_database');
  const index = record(await readJson(path.join(databaseRoot, 'index.json')));
  if (text(index.map_sha256) !== map.fileHash) {
    throw new ClassifiedTowerServiceError(
      'CLASSIFIED_TOWER_DATA_INVALID',
      '塔档案与当前地图不一致',
    );
  }
  const classifiedEntries = list(index.classified_towers);
  const hasClassifiedInventory = Array.isArray(index.classified_towers);
  const entries = (classifiedEntries.length > 0
    ? classifiedEntries
    : list(index.growth_towers)).map(record);
  let inventory: ClassifiedTowerDataView['inventory'];
  try {
    const manifest = record(
      await readJson(path.join(map.dataDirectory, 'artifacts', 'manifest.json')),
    );
    const counts = record(manifest.counts);
    const completeness = record(manifest.completeness);
    const declaredTowerCount = Number(counts.classifiedTowers);
    const actualTowerCount = classifiedEntries.length;
    inventory = {
      isComplete:
        hasClassifiedInventory
        && (manifest.status === 'ready' || manifest.status === 'needs_review')
        && text(manifest.mapSha256) === map.fileHash
        && completeness.towerInventory === true
        && Number.isInteger(declaredTowerCount)
        && declaredTowerCount === actualTowerCount,
      parserVersion: text(manifest.parserVersion),
      profileSchemaVersion: Number(manifest.profileSchemaVersion),
      declaredTowerCount: Number.isInteger(declaredTowerCount)
        ? declaredTowerCount
        : -1,
      actualTowerCount,
    };
  } catch {
    inventory = undefined;
  }
  const byName = new Map(entries.map((entry) => [text(entry.tower_name), entry]));
  const categories: ClassifiedTowerCategory[] = [];
  const matchedArtifactNames = new Set<string>();

  for (const spec of categorySpecs) {
    if (spec.id === 'unclassified') continue;
    const towers: ClassifiedTower[] = [];
    for (const towerSpec of spec.towers) {
      const entry = byName.get(towerSpec.artifactName);
      if (!entry) continue;
      matchedArtifactNames.add(towerSpec.artifactName);
      const relativePath = text(entry.path);
      if (!relativePath) continue;
      const profile = record(await readJson(path.join(databaseRoot, relativePath)));
      const bodyLevels = spec.id === 'divine' ? [] : fallbackBodyLevels(profile);
      const skills = [
        ...supplementalTowerSkills(profile, towerSpec.displayName),
        ...list(profile.skills).map((item, index) =>
          profileSkill(item, towerSpec.displayName, index),
        ),
      ];
      towers.push({
        key: `${towerSpec.subgroup}:${towerSpec.displayName}`,
        internalId: knownText(entry.tower_id) || undefined,
        name: towerSpec.displayName,
        subgroup: towerSpec.subgroup,
        bodyLevels,
        skills,
      });
    }
    categories.push({
      id: spec.id,
      label: spec.label,
      towerCount: towers.length,
      towers,
      interactions: [],
    });
  }
  const unclassifiedTowers: ClassifiedTower[] = [];
  const seenUnclassifiedNames = new Set<string>();
  for (const entry of entries) {
    const artifactName = text(entry.tower_name);
    if (
      !artifactName
      || matchedArtifactNames.has(artifactName)
      || seenUnclassifiedNames.has(artifactName)
    ) {
      continue;
    }
    seenUnclassifiedNames.add(artifactName);
    const relativePath = text(entry.path);
    const profile = relativePath
      ? record(await readJson(path.join(databaseRoot, relativePath)))
      : {};
    unclassifiedTowers.push({
      key: `自动发现:${artifactName}`,
      internalId: knownText(entry.tower_id) || undefined,
      name: artifactName,
      subgroup: '自动发现',
      bodyLevels: fallbackBodyLevels(profile),
      skills: list(profile.skills).map((item, index) =>
        profileSkill(item, artifactName, index),
      ),
    });
  }
  if (unclassifiedTowers.length > 0) {
    categories.push({
      id: 'unclassified',
      label: '待归类',
      towerCount: unclassifiedTowers.length,
      towers: unclassifiedTowers,
      interactions: [],
    });
  }
  const primaryTowerCount = categories.flatMap((item) => item.towers)
    .filter((item) => primarySubgroups.has(item.subgroup)).length;
  return {
    mapSha256: map.fileHash,
    sourceMode: 'parsed_profile',
    inventory,
    categories,
    summary: {
      primaryTowerCount,
      displayTowerCount: categories.reduce((total, item) => total + item.towers.length, 0),
      categoryCount: categories.length,
    },
  };
}

export class ClassifiedTowerService {
  constructor(private readonly repository: ClassifiedTowerMapRepository) {}

  private requireMap(mapId: string): MapRecord {
    const map = this.repository.getByIds([mapId], 'withArchived').get(mapId);
    if (!map) {
      throw new ClassifiedTowerServiceError('MAP_NOT_FOUND', '地图不存在');
    }
    return map;
  }

  async listMaps(): Promise<ClassifiedTowerMapOption[]> {
    const availableMaps = this.repository.listMaps()
      .filter((map) => (map.dataRole ?? 'user') !== 'bundled_history');
    const userMaps = availableMaps.filter((map) => (map.dataRole ?? 'user') === 'user');
    const maps = userMaps.length > 0
      ? userMaps
      : availableMaps.filter((map) => map.dataRole === 'baseline');
    return Promise.all(maps.map(async (map, index) => {
      const catalogPath = path.join(map.dataDirectory, 'artifacts', 'classified_towers', 'catalog.json');
      const indexPath = path.join(map.dataDirectory, 'artifacts', 'tower_database', 'index.json');
      let status: ClassifiedTowerMapOption['status'] = 'not_ready';
      try {
        await readFile(catalogPath);
        status = 'ready';
      } catch {
        try {
          await readFile(indexPath);
          status = 'ready';
        } catch {
          status = 'not_ready';
        }
      }
      return {
        mapId: map.id,
        mapName: map.name,
        mapVersion: map.version,
        fileModifiedAt: map.fileModifiedAt,
        isLatest: index === 0,
        status,
      };
    }));
  }

  async getMapData(mapId: string): Promise<ClassifiedTowerDataView> {
    const map=this.requireMap(mapId),view=await this.getLegacyMapData(mapId),snapshot=await readActiveReconstruction(map.dataDirectory,map.fileHash,'tower');
    if(snapshot)for(const category of view.categories)for(const tower of category.towers){if(tower.internalId){const reconstruction=projectReconstructionTower(snapshot,'classified',tower.internalId);if(reconstruction)tower.reconstruction={...reconstruction,sourceRuleCount:reconstruction.sourceRules.length,issueCount:reconstruction.issues.length,sourceRules:[],issues:[],relationships:null,supplementaryNodes:{},definitions:{},detailRequest:{mapId,towerId:tower.internalId}};}}
    return view;
  }
  async getReconstruction(mapId:string,towerId:string){
    const map=this.requireMap(mapId),snapshot=await readActiveReconstruction(map.dataDirectory,map.fileHash,'tower');
    return snapshot?projectReconstructionTower(snapshot,'classified',towerId):null;
  }
  private async getLegacyMapData(mapId: string): Promise<ClassifiedTowerDataView> {
    const map = this.requireMap(mapId);
    const catalogPath = path.join(
      map.dataDirectory,
      'artifacts',
      'classified_towers',
      'catalog.json',
    );
    try {
      const verified = verifiedView(await readJson(catalogPath), map.fileHash);
      try {
        const parsed = await fallbackView(map);
        const parsedById = new Map(parsed.categories.map((item) => [item.id, item]));
        const verifiedCategoryIds = new Set(
          verified.categories.map((item) => item.id),
        );
        const categories = verified.categories.map((verifiedCategory) => {
          const parsedCategory = parsedById.get(verifiedCategory.id);
          if (!parsedCategory) return verifiedCategory;
          const existingNames = new Set(verifiedCategory.towers.map((tower) => tower.name));
          const additions = parsedCategory.towers.filter((tower) => !existingNames.has(tower.name));
          return additions.length > 0
            ? {
                ...verifiedCategory,
                towers: [...verifiedCategory.towers, ...additions],
                towerCount: verifiedCategory.towerCount + additions.length,
              }
            : verifiedCategory;
        });
        categories.push(
          ...parsed.categories.filter(
            (parsedCategory) => !verifiedCategoryIds.has(parsedCategory.id),
          ),
        );
        const displayTowerCount = categories.reduce(
          (total, item) => total + item.towers.length,
          0,
        );
        if (displayTowerCount === verified.summary.displayTowerCount) return verified;
        const primaryTowerCount = categories
          .flatMap((item) => item.towers)
          .filter((item) => primarySubgroups.has(item.subgroup)).length;
        return {
          ...verified,
          categories,
          summary: {
            primaryTowerCount,
            displayTowerCount,
            categoryCount: categories.length,
          },
        };
      } catch {
        return verified;
      }
    } catch (error) {
      if (
        error instanceof ClassifiedTowerServiceError &&
        error.code === 'CLASSIFIED_TOWER_DATA_INVALID'
      ) {
        throw error;
      }
    }
    try {
      return await fallbackView(map);
    } catch (error) {
      if (error instanceof ClassifiedTowerServiceError) throw error;
      throw new ClassifiedTowerServiceError(
        'CLASSIFIED_TOWER_DATA_NOT_READY',
        '这张地图的分类塔数据尚未生成',
      );
    }
  }

  async getComparableMapData(mapId: string): Promise<ClassifiedTowerDataView> {
    const map = this.requireMap(mapId);
    try {
      return await fallbackView(map);
    } catch (error) {
      if (error instanceof ClassifiedTowerServiceError) throw error;
      throw new ClassifiedTowerServiceError(
        'CLASSIFIED_TOWER_DATA_NOT_READY',
        '这张地图的分类塔对比数据尚未生成',
      );
    }
  }
}
