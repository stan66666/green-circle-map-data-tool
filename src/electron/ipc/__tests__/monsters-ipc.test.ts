import { ipcChannels } from '../channels.js';
import { registerMonsterIpc } from '../monsters-ipc.js';

function harness() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const removeHandler = vi.fn((channel: string) => handlers.delete(channel));
  const service = {
    listMaps: vi.fn(async () => []),
    getMapData: vi.fn(async () => ({
      mapSha256: 'a'.repeat(64), waves: [], beastmasterPets: [], fumoPets: [],
      captureRules: {
        beastmaster: { name: '', tooltip: '', boundTowerNames: [], maximumTargetLevel: 12, maximumPets: 3, randomSkills: [], conditionalBonusSkills: [], randomTalents: [], commonTraits: [], captureCostText: '', upkeepText: '', growthText: '', statScalingText: '', controlText: '', attackChoiceText: '', baseAttackNote: '', needsManualReview: false },
        fumo: { name: '', tooltip: '', boundTowerNames: [], maximumTargetLevel: 12, maximumPets: 3, randomSkills: [], conditionalBonusSkills: [], randomTalents: [], commonTraits: [], captureCostText: '', upkeepText: '', growthText: '', statScalingText: '', controlText: '', attackChoiceText: '', baseAttackNote: '', needsManualReview: false },
      },
      summary: { waveCount: 0, scenarioCount: 0, waveMonsterRecordCount: 0, uniqueMonsterCount: 0, beastmasterPetCount: 0, fumoPetCount: 0, multiAttackMonsterCount: 0, petWithRetainedAbilityCount: 0, retainedAbilityBindingCount: 0, randomizedPetAttackVariantCount: 0 },
    })),
  };
  return {
    handlers, removeHandler, service, log: vi.fn(),
    ipc: {
      removeHandler,
      handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => {
        if (handlers.has(channel)) throw new Error('duplicate handler');
        handlers.set(channel, handler);
      },
    },
  };
}

describe('怪物数据 IPC', () => {
  it('校验地图编号并只调用怪物服务', async () => {
    const value = harness();
    registerMonsterIpc(value);
    const get = value.handlers.get(ipcChannels.monstersGetMapData);

    expect(await get?.({}, 'map-1')).toMatchObject({ ok: true });
    expect(value.service.getMapData).toHaveBeenCalledWith('map-1');
    expect(await get?.({}, 'C:\\secret\\map.w3x')).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
    expect(value.service.getMapData).toHaveBeenCalledTimes(1);
  });

  it('重复注册不叠加处理器且内部错误不发送给页面', async () => {
    const value = harness();
    value.service.getMapData.mockRejectedValue(new Error('SQL war3map.j stack'));
    registerMonsterIpc(value);
    registerMonsterIpc(value);
    const result = await value.handlers.get(ipcChannels.monstersGetMapData)?.({}, 'map-1');

    expect(value.removeHandler).toHaveBeenCalledTimes(4);
    expect(result).toMatchObject({ ok: false, error: { code: 'MONSTER_DATA_FAILED', message: '怪物数据读取失败，请重试' } });
    expect(JSON.stringify(result)).not.toContain('war3map.j');
    expect(JSON.stringify(result)).not.toContain('SQL');
  });
});
