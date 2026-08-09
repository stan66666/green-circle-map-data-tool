import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import type {
  GrowthTower,
  PersistedGrowthTowerInput,
} from '@/modules/growth-towers/types/growth-tower.js';
import type {
  HeroTower,
  PersistedHeroTowerInput,
} from '@/modules/hero-towers/types/hero-tower.js';
import type { MapDeletionScope, MapRecord } from '../types/map.js';

const profileSourceFile = 'artifacts/player_profiles/player_profiles.json';

interface TowerCatalogMapRepository {
  listMaps(scope?: MapDeletionScope): MapRecord[];
}

interface TowerCatalogHeroRepository {
  findByIdentity(mapId: string, identityKey: string, scope?: 'active' | 'withDeleted' | 'deletedOnly'): HeroTower | null;
  create(input: PersistedHeroTowerInput): HeroTower;
  replaceFromArtifact(id: string, input: PersistedHeroTowerInput): HeroTower;
}

interface TowerCatalogGrowthRepository {
  findByIdentity(mapId: string, identityKey: string, scope?: 'active' | 'withDeleted' | 'deletedOnly'): GrowthTower | null;
  create(input: PersistedGrowthTowerInput): GrowthTower;
  replaceFromArtifact(id: string, input: PersistedGrowthTowerInput): GrowthTower;
}

interface ParsedTowerStats {
  level?: unknown;
  cost?: unknown;
  attack?: unknown;
  attackInterval?: unknown;
  range?: unknown;
}

interface ParsedTowerProfile {
  tower_id: string;
  tower_name: string;
  tower_type: string;
  stats: ParsedTowerStats;
  skills: unknown[];
}

interface ParsedTowerProfileDocument {
  schema_version: number;
  map_sha256: string;
  hero_towers: ParsedTowerProfile[];
  growth_towers: ParsedTowerProfile[];
}

export interface MapTowerCatalogSyncFailure {
  mapId: string;
  mapVersion: string;
  reason: string;
}

export interface MapTowerCatalogSyncResult {
  mapsScanned: number;
  mapsSynced: number;
  heroInserted: number;
  growthInserted: number;
  heroUpdated: number;
  growthUpdated: number;
  skipped: number;
  unresolved: number;
  failed: number;
  failures: MapTowerCatalogSyncFailure[];
}

interface MapTowerCatalogSyncDependencies {
  database: DatabaseSync;
  maps: TowerCatalogMapRepository;
  heroes: TowerCatalogHeroRepository;
  growth: TowerCatalogGrowthRepository;
  createId: () => string;
  now: () => string;
  readTextFile?: (filePath: string) => Promise<string>;
}

interface SyncMapResult {
  heroInserted: number;
  growthInserted: number;
  heroUpdated: number;
  growthUpdated: number;
  skipped: number;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function parseFirstNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const match = value.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseInteger(value: unknown): number | null {
  const parsed = parseFirstNumber(value);
  return parsed !== null && Number.isInteger(parsed) ? parsed : null;
}

function parseAttack(value: unknown): {
  attack: number | null;
  attackMin: number | null;
  attackMax: number | null;
} {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { attack: value, attackMin: value, attackMax: value };
  }
  if (typeof value !== 'string') {
    return { attack: null, attackMin: null, attackMax: null };
  }
  const values = value.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (values.length === 0 || values.some((item) => !Number.isFinite(item))) {
    return { attack: null, attackMin: null, attackMax: null };
  }
  const attackMin = values[0] ?? null;
  const attackMax = values[1] ?? attackMin;
  return {
    attack: attackMin === attackMax ? attackMin : null,
    attackMin,
    attackMax,
  };
}

function parseTower(value: unknown, category: string, index: number): ParsedTowerProfile {
  if (!isObject(value)) throw new Error(`${category}第 ${index + 1} 条不是有效对象`);
  const towerId = nonEmptyText(value.tower_id);
  const towerName = nonEmptyText(value.tower_name);
  const towerType = nonEmptyText(value.tower_type);
  if (!towerId || !towerName || !towerType) {
    throw new Error(`${category}第 ${index + 1} 条缺少塔 ID、塔名或塔类型`);
  }
  if (!isObject(value.stats)) throw new Error(`${category} ${towerId} 缺少基础数据`);
  if (!Array.isArray(value.skills)) throw new Error(`${category} ${towerId} 的技能数组无效`);
  return {
    tower_id: towerId,
    tower_name: towerName,
    tower_type: towerType,
    stats: value.stats,
    skills: value.skills,
  };
}

function assertUniqueIds(towers: ParsedTowerProfile[], category: string): void {
  const seen = new Set<string>();
  for (const tower of towers) {
    if (seen.has(tower.tower_id)) throw new Error(`${category}存在重复塔 ID：${tower.tower_id}`);
    seen.add(tower.tower_id);
  }
}

function parseDocument(text: string, map: MapRecord): ParsedTowerProfileDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('玩家档案不是有效 JSON');
  }
  if (!isObject(raw)) throw new Error('玩家档案根结构无效');
  if (raw.schema_version !== 4) throw new Error('玩家档案结构版本不是 4');
  if (raw.map_sha256 !== map.fileHash) throw new Error('玩家档案哈希与登记地图哈希不一致');
  if (!Array.isArray(raw.hero_towers) || !Array.isArray(raw.growth_towers)) {
    throw new Error('玩家档案缺少英雄塔或成长塔数组');
  }
  const heroTowers = raw.hero_towers.map((tower, index) => parseTower(tower, '英雄塔', index));
  const growthTowers = raw.growth_towers.map((tower, index) => parseTower(tower, '成长塔', index));
  assertUniqueIds(heroTowers, '英雄塔');
  assertUniqueIds(growthTowers, '成长塔');
  return {
    schema_version: raw.schema_version,
    map_sha256: raw.map_sha256,
    hero_towers: heroTowers,
    growth_towers: growthTowers,
  };
}

function commonTowerValues(tower: ParsedTowerProfile, categoryTag: '英雄塔' | '成长塔') {
  const attack = parseAttack(tower.stats.attack);
  return {
    level: parseInteger(tower.stats.level),
    ...attack,
    attackSpeed: null,
    attackInterval: parseFirstNumber(tower.stats.attackInterval),
    sourceFile: profileSourceFile,
    needsManualReview: true,
    range: parseFirstNumber(tower.stats.range),
    cost: parseFirstNumber(tower.stats.cost),
    tags: ['自动解析', '地图独立档案', categoryTag],
  };
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sameCommonValues(
  existing: HeroTower | GrowthTower,
  input: PersistedHeroTowerInput | PersistedGrowthTowerInput,
): boolean {
  return existing.mapId === input.mapId
    && existing.internalId === (input.internalId ?? null)
    && existing.legacyId === (input.legacyId ?? null)
    && existing.identityKey === input.identityKey
    && existing.level === input.level
    && existing.attack === input.attack
    && existing.attackMin === input.attackMin
    && existing.attackMax === input.attackMax
    && existing.attackSpeed === input.attackSpeed
    && existing.attackInterval === input.attackInterval
    && existing.sourceFile === input.sourceFile
    && existing.needsManualReview === input.needsManualReview
    && existing.range === input.range
    && existing.cost === input.cost
    && sameJson(existing.skillData, input.skillData)
    && sameJson(existing.tags, input.tags);
}

function sameHeroValues(existing: HeroTower, input: PersistedHeroTowerInput): boolean {
  return sameCommonValues(existing, input)
    && existing.heroName === input.heroName
    && existing.heroType === input.heroType;
}

function sameGrowthValues(existing: GrowthTower, input: PersistedGrowthTowerInput): boolean {
  return sameCommonValues(existing, input)
    && existing.towerName === input.towerName
    && existing.towerType === input.towerType;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class MapTowerCatalogSyncService {
  private readonly readTextFile: (filePath: string) => Promise<string>;

  constructor(private readonly dependencies: MapTowerCatalogSyncDependencies) {
    this.readTextFile = dependencies.readTextFile ?? ((filePath) => readFile(filePath, 'utf8'));
  }

  async run(): Promise<MapTowerCatalogSyncResult> {
    const maps = this.dependencies.maps.listMaps('withArchived');
    const result: MapTowerCatalogSyncResult = {
      mapsScanned: maps.length,
      mapsSynced: 0,
      heroInserted: 0,
      growthInserted: 0,
      heroUpdated: 0,
      growthUpdated: 0,
      skipped: 0,
      unresolved: 0,
      failed: 0,
      failures: [],
    };

    for (const map of maps) {
      try {
        const synced = await this.syncMap(map);
        result.mapsSynced += 1;
        result.heroInserted += synced.heroInserted;
        result.growthInserted += synced.growthInserted;
        result.heroUpdated += synced.heroUpdated;
        result.growthUpdated += synced.growthUpdated;
        result.skipped += synced.skipped;
      } catch (error) {
        const reason = errorMessage(error);
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') result.unresolved += 1;
        else result.failed += 1;
        result.failures.push({ mapId: map.id, mapVersion: map.version, reason });
      }
    }
    return result;
  }

  async syncMap(map: MapRecord): Promise<SyncMapResult> {
    const profilePath = path.join(map.dataDirectory, profileSourceFile);
    const document = parseDocument(await this.readTextFile(profilePath), map);
    const timestamp = this.dependencies.now();
    const result: SyncMapResult = {
      heroInserted: 0,
      growthInserted: 0,
      heroUpdated: 0,
      growthUpdated: 0,
      skipped: 0,
    };

    this.dependencies.database.exec('BEGIN IMMEDIATE');
    try {
      for (const tower of document.hero_towers) {
        const identityKey = `internal:${tower.tower_id}`;
        const existing = this.dependencies.heroes.findByIdentity(
          map.id,
          identityKey,
          'withDeleted',
        );
        const input: PersistedHeroTowerInput = {
          id: existing?.id ?? this.dependencies.createId(),
          mapId: map.id,
          internalId: tower.tower_id,
          legacyId: null,
          identityKey,
          heroName: tower.tower_name,
          heroType: tower.tower_type,
          ...commonTowerValues(tower, '英雄塔'),
          skillData: { schemaVersion: document.schema_version, items: tower.skills },
          timestamp,
        };
        if (!existing) {
          this.dependencies.heroes.create(input);
          result.heroInserted += 1;
        } else if (sameHeroValues(existing, input)) {
          result.skipped += 1;
        } else {
          this.dependencies.heroes.replaceFromArtifact(existing.id, input);
          result.heroUpdated += 1;
        }
      }

      for (const tower of document.growth_towers) {
        const identityKey = `internal:${tower.tower_id}`;
        const existing = this.dependencies.growth.findByIdentity(
          map.id,
          identityKey,
          'withDeleted',
        );
        const input: PersistedGrowthTowerInput = {
          id: existing?.id ?? this.dependencies.createId(),
          mapId: map.id,
          internalId: tower.tower_id,
          legacyId: null,
          identityKey,
          towerName: tower.tower_name,
          towerType: tower.tower_type,
          ...commonTowerValues(tower, '成长塔'),
          skillData: { schemaVersion: document.schema_version, items: tower.skills },
          timestamp,
        };
        if (!existing) {
          this.dependencies.growth.create(input);
          result.growthInserted += 1;
        } else if (sameGrowthValues(existing, input)) {
          result.skipped += 1;
        } else {
          this.dependencies.growth.replaceFromArtifact(existing.id, input);
          result.growthUpdated += 1;
        }
      }

      this.reclassifyStoredGrowthTowers(
        map.id,
        new Set(document.growth_towers.map((tower) => `internal:${tower.tower_id}`)),
        timestamp,
      );

      this.dependencies.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.dependencies.database.exec('ROLLBACK');
      throw error;
    }
  }

  private reclassifyStoredGrowthTowers(
    mapId: string,
    growthIdentityKeys: Set<string>,
    timestamp: string,
  ): void {
    const rows = this.dependencies.database.prepare(`
      SELECT id, identity_key AS identityKey, tags
      FROM growth_towers
      WHERE map_id = ?
    `).all(mapId) as Array<{ id: string; identityKey: string; tags: string }>;
    const update = this.dependencies.database.prepare(
      'UPDATE growth_towers SET tags = ?, updated_at = ? WHERE id = ?',
    );
    for (const row of rows) {
      let tags: string[] = [];
      try {
        const parsed = JSON.parse(row.tags) as unknown;
        if (Array.isArray(parsed)) tags = parsed.filter((item): item is string => typeof item === 'string');
      } catch {
        tags = [];
      }
      const classification = growthIdentityKeys.has(row.identityKey) ? '成长塔' : '分类塔';
      const nextTags = [...new Set([
        ...tags.filter((tag) => tag !== '成长塔' && tag !== '分类塔'),
        classification,
      ])];
      if (JSON.stringify(nextTags) !== JSON.stringify(tags)) {
        update.run(JSON.stringify(nextTags), timestamp, row.id);
      }
    }
  }
}
