import { create } from 'zustand';

import type {
  InterfaceMotionPreference,
  InterfaceTheme,
} from '../types/interface-settings.js';

const themeStorageKey = 'green-circle.interface-theme';
const motionStorageKey = 'green-circle.interface-motion';

function isInterfaceTheme(value: unknown): value is InterfaceTheme {
  return value === 'minimal' || value === 'anime' || value === 'technology';
}

function initialTheme(): InterfaceTheme {
  try {
    const stored = window.localStorage.getItem(themeStorageKey);
    return isInterfaceTheme(stored) ? stored : 'technology';
  } catch {
    return 'technology';
  }
}

function isMotionPreference(value: unknown): value is InterfaceMotionPreference {
  return value === 'standard' || value === 'reduced' || value === 'off';
}

function initialMotionPreference(): InterfaceMotionPreference {
  try {
    const stored = window.localStorage.getItem(motionStorageKey);
    return isMotionPreference(stored) ? stored : 'standard';
  } catch {
    return 'standard';
  }
}

interface InterfaceSettingsState {
  theme: InterfaceTheme;
  motionPreference: InterfaceMotionPreference;
  setTheme: (theme: InterfaceTheme) => void;
  setMotionPreference: (preference: InterfaceMotionPreference) => void;
}

export const useInterfaceSettingsStore = create<InterfaceSettingsState>((set) => ({
  theme: initialTheme(),
  motionPreference: initialMotionPreference(),
  setTheme: (theme) => {
    try {
      window.localStorage.setItem(themeStorageKey, theme);
    } catch {
      // 本地存储不可用时仍允许当前会话切换主题。
    }
    set({ theme });
  },
  setMotionPreference: (motionPreference) => {
    try {
      window.localStorage.setItem(motionStorageKey, motionPreference);
    } catch {
      // 本地存储不可用时仍允许当前会话调整动效。
    }
    set({ motionPreference });
  },
}));
