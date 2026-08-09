import { ipcChannels } from '../channels.js';
import { registerGrowthTowerIpc } from '../growth-towers-ipc.js';

describe('成长塔 IPC', () => {
  it('注册独立 CRUD 通道并传递确认删除', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, handler) };
    const service = {
      list: vi.fn(() => []),
      get: vi.fn(() => null),
      create: vi.fn(() => ({ id: 'growth-1' })),
      update: vi.fn(() => ({ id: 'growth-1' })),
      delete: vi.fn(),
    };
    registerGrowthTowerIpc({ ipc, service });

    expect([...handlers.keys()].sort()).toEqual(
      [
        ipcChannels.growthTowersList,
        ipcChannels.growthTowersGet,
        ipcChannels.growthTowersCreate,
        ipcChannels.growthTowersUpdate,
        ipcChannels.growthTowersDelete,
      ].sort(),
    );
    await handlers.get(ipcChannels.growthTowersDelete)?.({}, { id: 'growth-1', confirmed: true });
    expect(service.delete).toHaveBeenCalledWith('growth-1', true);
  });
});
