import type { PetDataClient } from '../../services/pet-data-client.js';
import { createPetDataStore } from '../pet-data-store.js';

const maps = [
  { mapId: 'map-new', mapName: '新版', mapVersion: 'V8.7.9', fileModifiedAt: null, isLatest: true, status: 'ready' as const, petCount: 12 },
  { mapId: 'map-old', mapName: '旧版', mapVersion: 'V8.7.8', fileModifiedAt: null, isLatest: false, status: 'not_ready' as const, petCount: 0 },
];
const data = {
  pets: [{ key: '1-浣熊', portraitKey: '浣熊', name: '浣熊', sourceType: '宠物商店' as const, body: { attackEnabled: true, health: '15', armorType: '抗性', armorValue: '0', moveSpeed: '100', attackDamage: '29-29', attackType: '通用', attackInterval: '0.6', attackRange: '300', attackTargets: '地面、敌人、空中' }, skillName: '重击', effectStageLabel: '普通天赋', ordinaryTalentEffect: '25%概率眩晕2秒', candyLevels: [], towerAssociations: [], conditionalEffect: '', candyEnhancesLinkedHero: false as const, needsManualReview: false }],
  commonRules: { ordinaryTalentRequired: true, maximumLevel: 4, targetDeathChanceText: '', extraLevelChanceText: '', heroEffectNote: '', associationActivationNote: '', randomCaptureAssociationNote: '', stages: [] },
  summary: { petCount: 12, merchantPetCount: 11, randomPetCount: 1, manualReviewCount: 0 },
};

describe('宠物数据 Store', () => {
  it('初始化后选择最新可用地图并加载宠物', async () => {
    const client: PetDataClient = { listMaps: vi.fn(async () => maps), getMapData: vi.fn(async () => data) };
    const store = createPetDataStore(client);

    await store.getState().initialize();

    expect(store.getState()).toMatchObject({ selectedMapId: 'map-new', selectedPetKey: '1-浣熊', data });
    expect(client.getMapData).toHaveBeenCalledWith('map-new');
  });

  it('地图切换会清空旧选择并重新读取', async () => {
    const client: PetDataClient = { listMaps: vi.fn(async () => maps), getMapData: vi.fn(async () => data) };
    const store = createPetDataStore(client);
    store.setState({ selectedPetKey: 'old-pet' });

    await store.getState().selectMap('map-new');

    expect(store.getState().selectedPetKey).toBe('1-浣熊');
  });

  it('筛选状态与重置互不混入怪物模块', () => {
    const client: PetDataClient = { listMaps: vi.fn(), getMapData: vi.fn() };
    const store = createPetDataStore(client);
    store.getState().setSearch('青蛙');
    store.getState().setSourceFilter('random');
    store.getState().selectPet('12-青蛙');

    expect(store.getState()).toMatchObject({ search: '青蛙', sourceFilter: 'random', selectedPetKey: '12-青蛙' });
    store.getState().reset();
    expect(store.getState()).toMatchObject({ search: '', sourceFilter: 'all', selectedPetKey: '' });
  });
});
