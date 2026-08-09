import { ipcChannels } from '../channels.js';
import { registerClassifiedTowersIpc } from '../classified-towers-ipc.js';

function harness() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const service = {
    listMaps: vi.fn(async () => []),
    getMapData: vi.fn(async () => ({
      mapSha256: 'a'.repeat(64),
      sourceMode: 'verified_audit' as const,
      categories: [],
      summary: { primaryTowerCount: 0, displayTowerCount: 0, categoryCount: 0 },
    })),
  };
  return {
    handlers,
    service,
    log: vi.fn(),
    ipc: {
      removeHandler: vi.fn((channel: string) => handlers.delete(channel)),
      handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => {
        if (handlers.has(channel)) throw new Error('duplicate handler');
        handlers.set(channel, handler);
      },
    },
  };
}

describe('分类塔 IPC', () => {
  it('校验地图编号并只调用分类塔服务', async () => {
    const value = harness();
    registerClassifiedTowersIpc(value);
    const handler = value.handlers.get(ipcChannels.classifiedTowersGetMapData);

    expect(await handler?.({}, 'map-1')).toMatchObject({ ok: true });
    expect(value.service.getMapData).toHaveBeenCalledWith('map-1');
    expect(await handler?.({}, 'C:\\secret\\map.w3x')).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(value.service.getMapData).toHaveBeenCalledTimes(1);
  });

  it('重复注册不叠加处理器且不泄露内部错误', async () => {
    const value = harness();
    value.service.getMapData.mockRejectedValue(new Error('SQL source line stack'));
    registerClassifiedTowersIpc(value);
    registerClassifiedTowersIpc(value);
    const result = await value.handlers.get(ipcChannels.classifiedTowersGetMapData)?.({}, 'map-1');

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'CLASSIFIED_TOWER_DATA_FAILED', message: '分类塔数据读取失败，请重试' },
    });
    expect(JSON.stringify(result)).not.toContain('SQL');
    expect(JSON.stringify(result)).not.toContain('stack');
  });
});
