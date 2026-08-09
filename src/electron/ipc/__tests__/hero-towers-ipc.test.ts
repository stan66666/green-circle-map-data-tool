import { ipcChannels } from '../channels.js';
import { registerHeroTowerIpc } from '../hero-towers-ipc.js';

describe('英雄塔 IPC', () => {
  it('注册与成长塔不同的独立 CRUD 通道', () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, handler) };
    const service = {
      list: vi.fn(() => []),
      get: vi.fn(() => null),
      create: vi.fn(() => ({ id: 'hero-1' })),
      update: vi.fn(() => ({ id: 'hero-1' })),
      delete: vi.fn(),
    };
    registerHeroTowerIpc({ ipc, service });

    expect([...handlers.keys()].sort()).toEqual(
      [
        ipcChannels.heroTowersList,
        ipcChannels.heroTowersGet,
        ipcChannels.heroTowersCreate,
        ipcChannels.heroTowersUpdate,
        ipcChannels.heroTowersDelete,
      ].sort(),
    );
    expect([...handlers.keys()].some((channel) => channel.startsWith('growth-towers:'))).toBe(false);
  });
});
