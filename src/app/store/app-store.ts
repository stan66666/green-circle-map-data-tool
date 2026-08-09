import { create } from 'zustand';

import type { RouteId } from '../routes.js';

interface AppState {
  activeRoute: RouteId;
  setActiveRoute: (route: RouteId) => void;
  reset: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeRoute: 'home',
  setActiveRoute: (activeRoute) => set({ activeRoute }),
  reset: () => set({ activeRoute: 'home' }),
}));
