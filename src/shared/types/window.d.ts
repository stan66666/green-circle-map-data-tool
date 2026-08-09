import type { DesktopApi } from './desktop-api.js';

declare global {
  interface Window {
    desktopApi: DesktopApi;
  }
}

export {};
