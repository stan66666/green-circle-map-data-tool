import { ipcChannels } from '../channels.js';
import { registerHeroTowerIpc } from '../hero-towers-ipc.js';

describe('英雄塔 IPC', () => {
  it('只注册英雄塔只读列表通道', () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, handler) };
    const service = {
      list: vi.fn(() => []),
    };
    registerHeroTowerIpc({ ipc, service });

    expect([...handlers.keys()]).toEqual([ipcChannels.heroTowersList]);
    expect([...handlers.keys()].some((channel) => channel.startsWith('growth-towers:'))).toBe(false);
  });
});
