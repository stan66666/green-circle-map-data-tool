import { ipcChannels } from '../channels.js';
import { registerTowerPlayerProfilesIpc } from '../tower-player-profiles-ipc.js';

describe('中文塔档案 IPC', () => {
  it('校验参数并只把固定字段交给读取器', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, handler) };
    const reader = { get: vi.fn(async () => null) };
    registerTowerPlayerProfilesIpc({ ipc, reader, log: vi.fn() });
    const handler = handlers.get(ipcChannels.towerPlayerProfilesGet)!;

    await handler(null, {
      mapHash: 'a'.repeat(64), category: 'hero', towerId: 'hero-a',
      filePath: 'C:\\secret\\other.json',
    });

    expect(reader.get).toHaveBeenCalledWith({
      mapHash: 'a'.repeat(64), category: 'hero', towerId: 'hero-a',
    });
  });

  it('拒绝非法分类且不调用读取器', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, handler) };
    const reader = { get: vi.fn() };
    registerTowerPlayerProfilesIpc({ ipc, reader, log: vi.fn() });

    await expect(
      handlers.get(ipcChannels.towerPlayerProfilesGet)!(null, {
        mapHash: 'a'.repeat(64), category: 'monster', towerId: 'hero-a',
      }),
    ).rejects.toThrow('塔分类无效');
    expect(reader.get).not.toHaveBeenCalled();
  });

  it('读取失败只返回安全中文错误', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const ipc = { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => handlers.set(channel, handler) };
    const log = vi.fn();
    const reader = { get: vi.fn(async () => { throw new Error('C:\\secret\\player_profiles.json'); }) };
    registerTowerPlayerProfilesIpc({ ipc, reader, log });

    await expect(
      handlers.get(ipcChannels.towerPlayerProfilesGet)!(null, {
        mapHash: 'a'.repeat(64), category: 'growth', towerId: 'growth-a',
      }),
    ).rejects.toThrow('中文塔资料读取失败');
    expect(log).toHaveBeenCalledOnce();
  });
});
