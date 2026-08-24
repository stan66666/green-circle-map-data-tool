import { ipcChannels } from '../channels.js';
import { registerPetsIpc } from '../pets-ipc.js';

function harness() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const removeHandler = vi.fn((channel: string) => handlers.delete(channel));
  const service = {
    listMaps: vi.fn(async () => []),
    getMapData: vi.fn(async () => ({
      pets: [],
      commonRules: { ordinaryTalentRequired: true, maximumLevel: 4, targetDeathChanceText: '', extraLevelChanceText: '', heroEffectNote: '', associationActivationNote: '', randomCaptureAssociationNote: '', stages: [] },
      summary: { petCount: 0, merchantPetCount: 0, randomPetCount: 0, manualReviewCount: 0 },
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

describe('宠物数据 IPC', () => {
  it('校验地图编号并只调用宠物服务', async () => {
    const value = harness();
    registerPetsIpc(value);
    const get = value.handlers.get(ipcChannels.petsGetMapData);

    expect(await get?.({}, 'map-1')).toMatchObject({ ok: true });
    expect(value.service.getMapData).toHaveBeenCalledWith('map-1');
    expect(await get?.({}, 'C:\\secret\\map.w3x')).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
    expect(value.service.getMapData).toHaveBeenCalledTimes(1);
  });

  it('重复注册不叠加处理器且内部错误不发送给页面', async () => {
    const value = harness();
    value.service.getMapData.mockRejectedValue(new Error('SQL war3map.j stack'));
    registerPetsIpc(value);
    registerPetsIpc(value);
    const result = await value.handlers.get(ipcChannels.petsGetMapData)?.({}, 'map-1');

    expect(value.removeHandler).toHaveBeenCalledTimes(4);
    expect(result).toMatchObject({ ok: false, error: { code: 'PET_DATA_FAILED', message: '宠物数据读取失败，请重试' } });
    expect(JSON.stringify(result)).not.toContain('war3map.j');
    expect(JSON.stringify(result)).not.toContain('SQL');
  });
});
