import { buildTowerIdentity } from '@/shared/utils/tower-identity.js';
import type { GrowthTowerRepository } from '../repository/growth-tower-repository.js';
import type {
  GrowthTower,
  GrowthTowerInput,
  GrowthTowerQuery,
  PersistedGrowthTowerInput,
} from '../types/growth-tower.js';

interface GrowthTowerServiceDependencies {
  repository: GrowthTowerRepository;
  createId: () => string;
  now: () => string;
}

function validateNumber(
  value: number | null,
  label: string,
  options: { integer?: boolean; positive?: boolean } = {},
): void {
  if (value === null) return;
  if (!Number.isFinite(value)) throw new Error(`${label}必须是有效数字`);
  if (options.integer && !Number.isInteger(value)) throw new Error(`${label}必须是整数`);
  if (options.positive ? value <= 0 : value < 0) {
    throw new Error(options.positive ? `${label}必须大于 0` : `${label}不能小于 0`);
  }
}

function normalizeInput(input: GrowthTowerInput): Omit<PersistedGrowthTowerInput, 'id' | 'timestamp'> {
  const towerName = input.towerName.trim();
  const towerType = input.towerType.trim();
  if (!towerName) throw new Error('成长塔名称不能为空');
  if (!towerType) throw new Error('成长塔类型不能为空');
  if (!input.skillData || typeof input.skillData !== 'object' || Array.isArray(input.skillData)) {
    throw new Error('技能数据必须是 JSON 对象');
  }
  validateNumber(input.level, '等级', { integer: true });
  validateNumber(input.attack, '攻击');
  validateNumber(input.attackMin, '攻击下限');
  validateNumber(input.attackMax, '攻击上限');
  validateNumber(input.attackSpeed, '攻击速度', { positive: true });
  validateNumber(input.attackInterval, '攻击间隔', { positive: true });
  validateNumber(input.range, '射程');
  validateNumber(input.cost, '费用');
  if ((input.attackMin === null) !== (input.attackMax === null)) {
    throw new Error('攻击下限和攻击上限必须同时填写或同时留空');
  }
  if (input.attackMin !== null && input.attackMax !== null) {
    if (input.attackMin > input.attackMax) throw new Error('攻击下限不能大于攻击上限');
    if (input.attackMin !== input.attackMax && input.attack !== null) {
      throw new Error('攻击上下限不同时攻击单值必须留空');
    }
    if (input.attackMin === input.attackMax && input.attack !== null && input.attack !== input.attackMin) {
      throw new Error('攻击单值必须与相同的攻击上下限一致');
    }
  }

  const internalId = input.internalId?.trim() || null;
  const legacyId = input.legacyId?.trim() || null;
  return {
    mapId: input.mapId.trim(),
    internalId,
    legacyId,
    identityKey: buildTowerIdentity({
      internalId,
      legacyId,
      name: towerName,
      type: towerType,
      level: input.level,
    }),
    towerName,
    towerType,
    level: input.level,
    attack: input.attack,
    attackMin: input.attackMin,
    attackMax: input.attackMax,
    attackSpeed: input.attackSpeed,
    attackInterval: input.attackInterval,
    sourceFile: input.sourceFile.trim(),
    needsManualReview: input.needsManualReview,
    range: input.range,
    skillData: input.skillData as Record<string, unknown>,
    cost: input.cost,
    tags: [...new Set(input.tags.map((tag) => tag.trim()).filter(Boolean))],
  };
}

export class GrowthTowerService {
  constructor(private readonly dependencies: GrowthTowerServiceDependencies) {}

  create(input: GrowthTowerInput): GrowthTower {
    const normalized = normalizeInput(input);
    this.ensureMap(normalized.mapId);
    this.ensureUnique(normalized.mapId, normalized.identityKey);
    return this.dependencies.repository.create({
      ...normalized,
      id: this.dependencies.createId(),
      timestamp: this.dependencies.now(),
    });
  }

  update(id: string, input: GrowthTowerInput): GrowthTower {
    const existing = this.dependencies.repository.getById(id);
    if (!existing) throw new Error('未找到成长塔');
    const normalized = normalizeInput(input);
    this.ensureMap(normalized.mapId);
    const duplicate = this.dependencies.repository.findByIdentity(
      normalized.mapId,
      normalized.identityKey,
    );
    if (duplicate && duplicate.id !== id) {
      throw new Error('同一地图版本中已存在相同成长塔');
    }
    return this.dependencies.repository.updateWithSnapshot(
      id,
      {
        ...normalized,
        id,
        timestamp: this.dependencies.now(),
      },
      this.dependencies.createId(),
    );
  }

  delete(id: string, confirmed: boolean): void {
    if (!confirmed) throw new Error('删除前必须二次确认');
    this.dependencies.repository.deleteWithSnapshot(
      id,
      this.dependencies.createId(),
      this.dependencies.now(),
    );
  }

  get(id: string): GrowthTower | null {
    return this.dependencies.repository.getById(id);
  }

  list(query: GrowthTowerQuery = {}): GrowthTower[] {
    return this.dependencies.repository.list(query);
  }

  private ensureMap(mapId: string): void {
    if (!mapId || !this.dependencies.repository.mapExists(mapId)) {
      throw new Error('地图版本不存在');
    }
  }

  private ensureUnique(mapId: string, identityKey: string): void {
    if (this.dependencies.repository.findByIdentity(mapId, identityKey)) {
      throw new Error('同一地图版本中已存在相同成长塔');
    }
  }
}
