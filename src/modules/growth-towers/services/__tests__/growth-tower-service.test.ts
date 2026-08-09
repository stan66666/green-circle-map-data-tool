import { createTestDatabase, insertTestMap } from '@/test/database-fixture.js';
import { GrowthTowerRepository } from '../../repository/growth-tower-repository.js';
import { GrowthTowerService } from '../growth-tower-service.js';

const validInput = {
  mapId: 'map-1',
  internalId: 'n041',
  legacyId: '',
  towerName: '风行塔1级',
  towerType: 'growth',
  level: 1,
  attack: 90,
  attackMin: 90,
  attackMax: 90,
  attackSpeed: 1.2,
  attackInterval: 1.6,
  sourceFile: 'growth_towers/growth_towers.json',
  needsManualReview: true,
  range: 1000,
  skillData: { skills: [] },
  cost: 1000,
  tags: ['远程'],
};

function fixture() {
  const database = createTestDatabase();
  insertTestMap(database);
  insertTestMap(database, 'map-2', 'series-1', '绿色循环圈外传', '1.1');
  const repository = new GrowthTowerRepository(database);
  const ids = ['growth-1', 'growth-2', 'snapshot-1', 'snapshot-2'];
  const service = new GrowthTowerService({
    repository,
    createId: () => ids.shift() ?? 'fallback',
    now: () => '2026-07-11T10:00:00.000Z',
  });
  return { database, repository, service };
}

describe('GrowthTowerService', () => {
  it('按地图内部 ID 生成稳定身份键并阻止同地图重复', () => {
    const { database, service } = fixture();

    const created = service.create(validInput);
    expect(created.identityKey).toBe('internal:n041');
    expect(() => service.create(validInput)).toThrow('同一地图版本中已存在相同成长塔');
    expect(() => service.create({ ...validInput, mapId: 'map-2' })).not.toThrow();
    database.close();
  });

  it('没有内部 ID 时依次使用旧编号和复合字段', () => {
    const { database, service } = fixture();

    const legacy = service.create({
      ...validInput,
      internalId: '',
      legacyId: 'legacy-7',
    });
    expect(legacy.identityKey).toBe('legacy:legacy-7');

    const composite = service.create({
      ...validInput,
      mapId: 'map-2',
      internalId: '',
      legacyId: '',
      towerName: '无编号成长塔',
      towerType: '元素',
      level: 3,
    });
    expect(composite.identityKey).toBe('composite:无编号成长塔|元素|3');
    database.close();
  });

  it('校验地图、名称、数值和技能 JSON', () => {
    const { database, service } = fixture();

    expect(() => service.create({ ...validInput, mapId: 'missing' })).toThrow('地图版本不存在');
    expect(() => service.create({ ...validInput, towerName: ' ' })).toThrow('成长塔名称不能为空');
    expect(() => service.create({ ...validInput, attack: -1 })).toThrow('攻击不能小于 0');
    expect(() => service.create({ ...validInput, attackMin: 100, attackMax: 90, attack: null })).toThrow('攻击下限不能大于攻击上限');
    expect(() => service.create({ ...validInput, attackMin: 80, attackMax: 100, attack: 90 })).toThrow('攻击上下限不同时攻击单值必须留空');
    expect(() => service.create({ ...validInput, attackInterval: 0 })).toThrow('攻击间隔必须大于 0');
    expect(() => service.create({ ...validInput, skillData: [] })).toThrow('技能数据必须是 JSON 对象');
    database.close();
  });

  it('更新写快照，删除必须二次确认', () => {
    const { database, repository, service } = fixture();
    const created = service.create(validInput);

    const updated = service.update(created.id, { ...validInput, cost: 1200 });
    expect(updated.cost).toBe(1200);
    expect(() => service.delete(created.id, false)).toThrow('删除前必须二次确认');
    service.delete(created.id, true);
    expect(repository.getById(created.id)).toBeNull();
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM data_snapshots').get(),
    ).toMatchObject({ count: 2 });
    database.close();
  });
});
