import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown) => unknown): void;
  removeHandler(channel: string): void;
}

interface WindowControlTarget {
  close(): void;
  isMaximized(): boolean;
  maximize(): void;
  minimize(): void;
  unmaximize(): void;
}

interface Dependencies {
  ipc: IpcRegistrar;
  resolveWindow: (event: unknown) => WindowControlTarget | null;
}

export function registerWindowControlsIpc({ ipc, resolveWindow }: Dependencies): void {
  const register = (channel: string, listener: (event: unknown) => unknown) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };

  register(ipcChannels.windowMinimize, (event) => {
    resolveWindow(event)?.minimize();
  });
  register(ipcChannels.windowToggleMaximize, (event) => {
    const window = resolveWindow(event);
    if (!window) return false;
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
    return window.isMaximized();
  });
  register(ipcChannels.windowClose, (event) => {
    resolveWindow(event)?.close();
  });
}
