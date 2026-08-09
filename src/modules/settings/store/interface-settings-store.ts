import { create } from 'zustand';

import type { InterfaceTheme } from '../types/interface-settings.js';

const storageKey = 'green-circle.interface-theme';

function isInterfaceTheme(value: unknown): value is InterfaceTheme {
  return value === 'minimal' || value === 'anime' || value === 'technology';
}

function initialTheme(): InterfaceTheme {
  try {
    const stored = window.localStorage.getItem(storageKey);
    return isInterfaceTheme(stored) ? stored : 'technology';
  } catch {
    return 'technology';
  }
}

interface InterfaceSettingsState {
  theme: InterfaceTheme;
  setTheme: (theme: InterfaceTheme) => void;
}

export const useInterfaceSettingsStore = create<InterfaceSettingsState>((set) => ({
  theme: initialTheme(),
  setTheme: (theme) => {
    try {
      window.localStorage.setItem(storageKey, theme);
    } catch {
      // 本地存储不可用时仍允许当前会话切换主题。
    }
    set({ theme });
  },
}));
