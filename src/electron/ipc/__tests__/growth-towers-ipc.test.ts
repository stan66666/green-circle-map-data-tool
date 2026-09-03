import { ipcChannels } from '../channels.js';
import { registerGrowthTowerIpc } from '../growth-towers-ipc.js';

describe('成长塔 IPC', () => {
  it('只注册成长塔只读列表通道', () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, handler) };
    const service = {
      list: vi.fn(() => []),
    };
    registerGrowthTowerIpc({ ipc, service });

    expect([...handlers.keys()]).toEqual([ipcChannels.growthTowersList]);
  });
});
