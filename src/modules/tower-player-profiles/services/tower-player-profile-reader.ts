import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type {
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
  TowerPlayerFiveElement,
  TowerPlayerFiveElementBranch,
  TowerPlayerSkill,
  TowerPlayerSkillLevel,
  TowerPlayerStats,
} from '../types/tower-player-profile.js';

interface StoredTowerProfile extends TowerPlayerProfile {
  towerId: string;
}

interface ProfileMapRecord {
  fileHash: string;
  dataDirectory: string;
  deletedAt: string | null;
}

interface ProfileMapRepository {
  listMaps(): ProfileMapRecord[];
}

type ProfileSource = string | ProfileMapRepository;

function invalidFormat(): never {
  throw new Error('中文塔档案格式无效');
}

function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidFormat();
  return value as Record<string, unknown>;
}

function stringValue(value: unknown): string {
  if (typeof value !== 'string') invalidFormat();
  return value;
}

function booleanValue(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidFormat();
  return value;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) invalidFormat();
  return value.map(stringValue);
}

function parseDetailRows(value: unknown): Array<{ label: string; value: string }> {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalidFormat();
  return value.map((item) => {
    const data = objectValue(item);
    return {
      label: stringValue(data.label),
      value: stringValue(data.value),
    };
  });
}

function parseStats(value: unknown): TowerPlayerStats {
  const data = objectValue(value);
  return {
    type: stringValue(data.type),
    level: stringValue(data.level),
    cost: stringValue(data.cost),
    life: stringValue(data.life),
    armor: stringValue(data.armor),
    attack: stringValue(data.attack),
    attackType: stringValue(data.attackType),
    attackInterval: stringValue(data.attackInterval),
    range: stringValue(data.range),
    description: stringValue(data.description),
  };
}

function parseSkill(value: unknown): TowerPlayerSkill {
  const data = objectValue(value);
  const descriptions = stringArray(data.descriptions);
  const summaryLines = data.summary_lines === undefined
    ? descriptions
    : stringArray(data.summary_lines);
  const levels = data.levels === undefined
    ? []
    : Array.isArray(data.levels)
      ? data.levels.map(parseSkillLevel)
      : invalidFormat();
  return {
    name: stringValue(data.name),
    relatedNames: stringArray(data.related_names),
    summaryLines,
    detailRows: parseDetailRows(data.detail_rows),
    descriptions,
    effect: stringValue(data.effect),
    damage: stringValue(data.damage),
    damageType: stringValue(data.damage_type),
    cooldown: stringValue(data.cooldown),
    range: stringValue(data.range),
    probability: stringValue(data.probability),
    trigger: stringValue(data.trigger),
    levels,
    fiveElementBranches: parseFiveElementBranches(data.five_element_branches),
  };
}

function parseFiveElementBranches(value: unknown): TowerPlayerFiveElementBranch[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalidFormat();
  return value.map((item) => {
    const data = objectValue(item);
    const element = stringValue(data.element);
    if (!['金', '木', '水', '火', '土'].includes(element)) invalidFormat();
    if (!Array.isArray(data.levels)) invalidFormat();
    return {
      element: element as TowerPlayerFiveElement,
      name: stringValue(data.name),
      levels: data.levels.map(parseSkillLevel),
    };
  });
}

function parseSkillLevel(value: unknown): TowerPlayerSkillLevel {
  const data = objectValue(value);
  return {
    key: stringValue(data.key),
    label: stringValue(data.label),
    summaryLines: stringArray(data.summary_lines),
    descriptions: stringArray(data.descriptions),
    effect: stringValue(data.effect),
    damage: stringValue(data.damage),
    damageType: stringValue(data.damage_type),
    cooldown: stringValue(data.cooldown),
    range: stringValue(data.range),
    probability: stringValue(data.probability),
    trigger: stringValue(data.trigger),
  };
}

function parseProfile(value: unknown): StoredTowerProfile {
  const data = objectValue(value);
  if (!Array.isArray(data.skills)) invalidFormat();
  return {
    towerId: stringValue(data.tower_id),
    towerName: stringValue(data.tower_name),
    towerType: stringValue(data.tower_type),
    directOnly: booleanValue(data.direct_only),
    directOnlyNote: stringValue(data.direct_only_note),
    stats: parseStats(data.stats),
    skills: data.skills.map(parseSkill),
  };
}

function withoutIdentity(profile: StoredTowerProfile): TowerPlayerProfile {
  const { towerId: _towerId, ...playerProfile } = profile;
  return playerProfile;
}

export class TowerPlayerProfileReader {
  constructor(private readonly source: ProfileSource) {}

  private filePath(input: TowerPlayerProfileRequest): string | null {
    if (typeof this.source === 'string') return this.source;
    const map = this.source
      .listMaps()
      .find(
        (item) =>
          item.deletedAt === null
          && item.fileHash.toLowerCase() === input.mapHash.toLowerCase(),
      );
    return map
      ? path.join(
          map.dataDirectory,
          'artifacts',
          'player_profiles',
          'player_profiles.json',
        )
      : null;
  }

  async get(input: TowerPlayerProfileRequest): Promise<TowerPlayerProfile | null> {
    const filePath = this.filePath(input);
    if (!filePath) return null;
    let raw: string;
    try {
      raw = await readFile(filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      invalidFormat();
    }
    const document = objectValue(parsed);
    if (
      (document.schema_version !== 1
        && document.schema_version !== 2
        && document.schema_version !== 3
        && document.schema_version !== 4)
      || typeof document.map_sha256 !== 'string'
      || !Array.isArray(document.hero_towers)
      || !Array.isArray(document.growth_towers)
    ) {
      invalidFormat();
    }
    if (document.map_sha256.toLowerCase() !== input.mapHash.toLowerCase()) return null;

    const source = input.category === 'hero' ? document.hero_towers : document.growth_towers;
    const profile = source.map(parseProfile).find((item) => item.towerId === input.towerId);
    return profile ? withoutIdentity(profile) : null;
  }
}
