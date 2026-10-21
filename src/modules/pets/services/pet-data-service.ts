import { formatGameDataText } from '../../../shared/utils/game-data-text.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import type {
  PetBodyView,
  PetCandyLevelView,
  PetCandyStageView,
  PetCommonRulesView,
  PetDataView,
  PetMapOption,
  PetSkillReviewView,
  PetTowerAssociationDetailView,
  PetTowerAssociationView,
  PetView,
} from '../types/pet-data.js';

interface PetMapRepository {
  listMaps(): MapRecord[];
  getByIds(ids: string[]): Map<string, MapRecord>;
}

interface InternalPetRepository {
  schemaVersion: number;
  mapSha256: string;
  generatedFrom: string;
  commonRules: Record<string, unknown>;
  pets: Record<string, unknown>[];
  audit: Record<string, unknown>;
}

export class PetDataServiceError extends Error {
  constructor(public readonly code: 'MAP_NOT_FOUND' | 'PET_DATA_NOT_READY' | 'PET_DATA_INVALID', message: string) {
    super(message);
    this.name = 'PetDataServiceError';
  }
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? formatGameDataText(value.trim()) : fallback;
}

function integer(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function nullableInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((entry): entry is string => typeof entry === 'string')
      .map((entry) => text(entry)).filter(Boolean))]
    : [];
}

function skillReview(row: Record<string, unknown>): PetSkillReviewView {
  return {
    configurationStatus: row.configurationStatus === 'read' || row.configurationStatus === 'partial'
      ? row.configurationStatus : undefined,
    missingParameters: stringList(row.missingParameters),
    tooltipConflict: typeof row.tooltipConflict === 'boolean' ? row.tooltipConflict : undefined,
    reviewReasons: stringList(row.reviewReasons),
  };
}

function needsSkillReview(row: Record<string, unknown>, review: PetSkillReviewView): boolean {
  return row.needsManualReview === true || review.configurationStatus === 'partial'
    || review.tooltipConflict === true || Boolean(review.missingParameters?.length)
    || Boolean(review.reviewReasons?.length);
}

function body(value: unknown): PetBodyView {
  const row = record(value);
  return {
    attackEnabled: row.attackEnabled !== false,
    health: text(row.health, '未找到'),
    armorType: text(row.armorType, '未找到'),
    armorValue: text(row.armorValue, '未找到'),
    moveSpeed: text(row.moveSpeed, '未找到'),
    attackDamage: text(row.attackDamage, '未找到'),
    attackType: text(row.attackType, '未找到'),
    attackInterval: text(row.attackInterval, '未找到'),
    attackRange: text(row.attackRange, '未找到'),
    attackTargets: text(row.attackTargets, '未找到'),
  };
}

function candyLevels(value: unknown): PetCandyLevelView[] {
  return Array.isArray(value)
    ? value.map((entry) => {
      const row = record(entry);
      return { level: text(row.level, '未找到'), effect: text(row.effect, '未找到') };
    })
    : [];
}

function towerAssociations(value: unknown): PetTowerAssociationView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const row = record(entry);
    const towerName = text(row.towerName);
    const towerCategory = row.towerCategory === '英雄塔' || row.towerCategory === '成长塔'
      ? row.towerCategory
      : null;
    const direction = row.direction === '宠物强化塔' || row.direction === '英雄强化宠物'
      ? row.direction
      : null;
    const effect = text(row.effect);
    const activationCondition = text(row.activationCondition, '生效条件未找到');
    const details: PetTowerAssociationDetailView[] = Array.isArray(row.details)
      ? row.details.flatMap((entry) => {
        const detail = record(entry);
        const label = text(detail.label);
        const detailEffect = text(detail.effect);
        return label && detailEffect ? [{ label, effect: detailEffect }] : [];
      })
      : [];
    return towerName && towerCategory && direction && effect
      ? [{ towerName, towerCategory, direction, effect, activationCondition, details, needsManualReview: row.needsManualReview === true }]
      : [];
  });
}

function pet(value: unknown, index: number): PetView {
  const row = record(value);
  const name = text(row.name, `宠物${index + 1}`);
  const sourceType = row.sourceType === '随机宠物' ? '随机宠物' : '宠物商店';
  const review = skillReview(row);
  const branches = Array.isArray(row.skillBranches) ? row.skillBranches.map((value) => {
    const branch = record(value);
    const branchReview = skillReview(branch);
    return {
      abilityId: text(branch.abilityId),
      skillName: text(branch.skillName, '技能名称未找到'),
      ordinaryTalentEffect: text(branch.ordinaryTalentEffect, '未找到'),
      candyLevels: candyLevels(branch.candyLevels),
      conditionalEffect: text(branch.conditionalEffect),
      ...branchReview,
      needsManualReview: needsSkillReview(branch, branchReview),
    };
  }) : [];
  const associations = towerAssociations(row.towerAssociations);
  return {
    key: `${index + 1}-${name}`,
    portraitKey: name,
    name,
    sourceType,
    body: body(row.body),
    skillName: text(row.skillName, '技能名称未找到'),
    effectStageLabel: text(row.effectStageLabel, '普通天赋'),
    ordinaryTalentEffect: text(row.ordinaryTalentEffect, '普通天赋效果未找到'),
    candyLevels: candyLevels(row.candyLevels),
    skillBranches: branches,
    towerAssociations: associations,
    conditionalEffect: text(row.conditionalEffect),
    candyEnhancesLinkedHero: false,
    ...review,
    needsManualReview: needsSkillReview(row, review) || branches.some((branch) => branch.needsManualReview)
      || associations.some((association) => association.needsManualReview),
  };
}

function stages(value: unknown): PetCandyStageView[] {
  return Array.isArray(value)
    ? value.map((entry) => {
      const row = record(entry);
      return {
        level: text(row.level, '未找到'),
        randomChance: text(row.randomChance, '未找到'),
        pity: text(row.pity, '未找到'),
      };
    })
    : [];
}

function commonRules(value: unknown): PetCommonRulesView {
  const row = record(value);
  return {
    ordinaryTalentRequired: row.ordinaryTalentRequired === true,
    maximumLevel: nullableInteger(row.maximumLevel),
    targetDeathChanceText: text(row.targetDeathChanceText, '目标死亡概率未找到'),
    extraLevelChanceText: text(row.extraLevelChanceText, '跳级概率未找到'),
    heroEffectNote: text(row.heroEffectNote, '英雄联动规则未找到'),
    associationActivationNote: text(row.associationActivationNote, '固定联动生效条件未找到'),
    randomCaptureAssociationNote: text(row.randomCaptureAssociationNote, '随机捕获联动规则未找到'),
    stages: stages(row.stages),
  };
}

async function readJson(filePath: string): Promise<unknown> {
  return JSON.parse(await readFile(filePath, 'utf8')) as unknown;
}

function parseRepository(value: unknown): InternalPetRepository {
  const row = record(value);
  if (
    row.schemaVersion !== 2
    || typeof row.mapSha256 !== 'string'
    || row.generatedFrom !== 'fresh_map_unpack'
    || !Array.isArray(row.pets)
  ) {
    throw new PetDataServiceError('PET_DATA_INVALID', '这张地图的宠物数据格式无效');
  }
  return {
    schemaVersion: 2,
    mapSha256: row.mapSha256,
    generatedFrom: row.generatedFrom,
    commonRules: record(row.commonRules),
    pets: row.pets.map(record),
    audit: record(row.audit),
  };
}

function toView(document: InternalPetRepository, expectedHash: string): PetDataView {
  if (document.mapSha256 !== expectedHash) {
    throw new PetDataServiceError('PET_DATA_INVALID', '宠物数据与当前地图版本不一致');
  }
  const pets = document.pets.map(pet);
  return {
    pets,
    commonRules: commonRules(document.commonRules),
    summary: {
      petCount: integer(document.audit.petCount) || pets.length,
      merchantPetCount: integer(document.audit.merchantPetCount),
      randomPetCount: integer(document.audit.randomPetCount),
      manualReviewCount: pets.filter((entry) => entry.needsManualReview).length,
    },
  };
}

export class PetDataService {
  constructor(private readonly repository: PetMapRepository) {}

  async listMaps(): Promise<PetMapOption[]> {
    const availableMaps = this.repository.listMaps()
      .filter((map) => (map.dataRole ?? 'user') !== 'bundled_history');
    const userMaps = availableMaps.filter((map) => (map.dataRole ?? 'user') === 'user');
    const maps = userMaps.length > 0
      ? userMaps
      : availableMaps.filter((map) => map.dataRole === 'baseline');
    return Promise.all(maps.map(async (map, index) => {
      try {
        const document = parseRepository(await readJson(
          path.join(map.dataDirectory, 'artifacts', 'pets', 'pet_repository.json'),
        ));
        if (document.mapSha256 !== map.fileHash) throw new Error('mismatch');
        return {
          mapId: map.id,
          mapName: map.name,
          mapVersion: map.version,
          fileModifiedAt: map.fileModifiedAt,
          isLatest: index === 0,
          status: 'ready' as const,
          petCount: integer(document.audit.petCount) || document.pets.length,
        };
      } catch {
        return {
          mapId: map.id,
          mapName: map.name,
          mapVersion: map.version,
          fileModifiedAt: map.fileModifiedAt,
          isLatest: index === 0,
          status: 'not_ready' as const,
          petCount: 0,
        };
      }
    }));
  }

  async getMapData(mapId: string): Promise<PetDataView> {
    const map = this.repository.getByIds([mapId]).get(mapId);
    if (!map) throw new PetDataServiceError('MAP_NOT_FOUND', '地图不存在或已经归档');
    try {
      const document = parseRepository(await readJson(
        path.join(map.dataDirectory, 'artifacts', 'pets', 'pet_repository.json'),
      ));
      return toView(document, map.fileHash);
    } catch (error) {
      if (error instanceof PetDataServiceError) throw error;
      throw new PetDataServiceError('PET_DATA_NOT_READY', '这张地图的宠物数据尚未生成');
    }
  }
}
