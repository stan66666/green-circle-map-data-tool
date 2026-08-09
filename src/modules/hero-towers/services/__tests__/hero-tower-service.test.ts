import { createTestDatabase, insertTestMap } from '@/test/database-fixture.js';
import { HeroTowerRepository } from '../../repository/hero-tower-repository.js';
import { HeroTowerService } from '../hero-tower-service.js';

const validInput = {
  mapId: 'map-1',
  internalId: 'h08O',
  legacyId: '',
  heroName: '地狱火',
  heroType: 'hero',
  level: 1,
  attack: 9,
  attackMin: 9,
  attackMax: 9,
  attackSpeed: 1.1,
  attackInterval: 1.4,
  sourceFile: 'hero_towers/hero_towers.json',
  needsManualReview: true,
  range: 700,
  skillData: { skills: [] },
  cost: 1500,
  tags: ['召唤'],
};

function fixture() {
  const database = createTestDatabase();
  insertTestMap(database);
  insertTestMap(database, 'map-2', 'series-1', '绿色循环圈外传', '1.1');
  const repository = new HeroTowerRepository(database);
  const ids = ['hero-1', 'hero-2', 'snapshot-1', 'snapshot-2'];
  const service = new HeroTowerService({
    repository,
    createId: () => ids.shift() ?? 'fallback',
    now: () => '2026-07-11T10:00:00.000Z',
  });
  return { database, repository, service };
}

describe('HeroTowerService', () => {
  it('按内部 ID 去重并允许不同地图版本复用同一英雄塔 ID', () => {
    const { database, service } = fixture();
    expect(service.create(validInput).identityKey).toBe('internal:h08O');
    expect(() => service.create(validInput)).toThrow('同一地图版本中已存在相同英雄塔');
    expect(() => service.create({ ...validInput, mapId: 'map-2' })).not.toThrow();
    database.close();
  });

  it('内部 ID 缺失时使用旧编号或复合身份', () => {
    const { database, service } = fixture();
    expect(
      service.create({ ...validInput, internalId: '', legacyId: 'hero-old-1' }).identityKey,
    ).toBe('legacy:hero-old-1');
    expect(
      service.create({
        ...validInput,
        mapId: 'map-2',
        internalId: '',
        legacyId: '',
        heroName: '无编号英雄',
        heroType: '元素',
        level: 2,
      }).identityKey,
    ).toBe('composite:无编号英雄|元素|2');
    database.close();
  });

  it('校验地图、名称、数值和技能 JSON', () => {
    const { database, service } = fixture();
    expect(() => service.create({ ...validInput, mapId: 'missing' })).toThrow('地图版本不存在');
    expect(() => service.create({ ...validInput, heroName: '' })).toThrow('英雄塔名称不能为空');
    expect(() => service.create({ ...validInput, range: -1 })).toThrow('射程不能小于 0');
    expect(() => service.create({ ...validInput, attackMin: null, attackMax: 9 })).toThrow('攻击下限和攻击上限必须同时填写或同时留空');
    expect(() => service.create({ ...validInput, attackInterval: -1 })).toThrow('攻击间隔必须大于 0');
    expect(() => service.create({ ...validInput, skillData: '不是对象' })).toThrow('技能数据必须是 JSON 对象');
    database.close();
  });

  it('更新写快照，删除必须二次确认', () => {
    const { database, repository, service } = fixture();
    const created = service.create(validInput);
    expect(service.update(created.id, { ...validInput, cost: 1600 }).cost).toBe(1600);
    expect(() => service.delete(created.id, false)).toThrow('删除前必须二次确认');
    service.delete(created.id, true);
    expect(repository.getById(created.id)).toBeNull();
    expect(database.prepare('SELECT COUNT(*) AS count FROM data_snapshots').get()).toMatchObject({ count: 2 });
    database.close();
  });
});
