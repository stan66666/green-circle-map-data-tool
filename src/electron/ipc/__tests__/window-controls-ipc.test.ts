import { ipcChannels } from '../channels.js';
import { registerWindowControlsIpc } from '../window-controls-ipc.js';

describe('无边框窗口控制 IPC', () => {
  it('只注册三个固定通道并正确控制当前窗口', async () => {
    const handlers = new Map<string, (event: unknown) => unknown>();
    const ipc = {
      removeHandler: vi.fn((channel: string) => handlers.delete(channel)),
      handle: vi.fn((channel: string, listener: (event: unknown) => unknown) => {
        handlers.set(channel, listener);
      }),
    };
    let maximizedState = false;
    const window = {
      minimize: vi.fn(),
      maximize: vi.fn(() => { maximizedState = true; }),
      unmaximize: vi.fn(() => { maximizedState = false; }),
      isMaximized: vi.fn(() => maximizedState),
      close: vi.fn(),
    };
    registerWindowControlsIpc({ ipc, resolveWindow: () => window });

    handlers.get(ipcChannels.windowMinimize)?.({});
    const maximized = handlers.get(ipcChannels.windowToggleMaximize)?.({});
    handlers.get(ipcChannels.windowClose)?.({});

    expect([...handlers.keys()]).toEqual([
      ipcChannels.windowMinimize,
      ipcChannels.windowToggleMaximize,
      ipcChannels.windowClose,
    ]);
    expect(window.minimize).toHaveBeenCalledOnce();
    expect(window.maximize).toHaveBeenCalledOnce();
    expect(maximized).toBe(true);
    expect(window.close).toHaveBeenCalledOnce();
  });

  it('重复注册时替换旧 handler', () => {
    const ipc = { removeHandler: vi.fn(), handle: vi.fn() };
    const dependencies = { ipc, resolveWindow: () => null };

    registerWindowControlsIpc(dependencies);
    registerWindowControlsIpc(dependencies);

    expect(ipc.removeHandler).toHaveBeenCalledTimes(6);
    expect(ipc.handle).toHaveBeenCalledTimes(6);
  });
});
