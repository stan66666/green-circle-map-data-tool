import { contextBridge, ipcRenderer } from 'electron';

import { createDesktopApi } from './preload-api.js';

const desktopApi = createDesktopApi((channel, ...args) => ipcRenderer.invoke(channel, ...args));

contextBridge.exposeInMainWorld('desktopApi', desktopApi);
