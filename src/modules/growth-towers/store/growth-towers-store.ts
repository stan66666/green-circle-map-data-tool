import { create } from 'zustand';
import { growthTowersClient } from '../services/growth-towers-client.js';
import type { GrowthTower, GrowthTowerQuery } from '../types/growth-tower.js';

interface State { towers: GrowthTower[]; loading: boolean; error: string | null; query: GrowthTowerQuery; load: (query?: GrowthTowerQuery) => Promise<void>; reset: () => void; }
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const useGrowthTowersStore = create<State>((set, get) => ({
  towers: [], loading: false, error: null, query: {},
  load: async (query = get().query) => { set({ loading: true, error: null, query }); try { set({ towers: await growthTowersClient.list(query), loading: false }); } catch (error) { set({ error: message(error), loading: false }); } },
  reset: () => set({ towers: [], loading: false, error: null, query: {} }),
}));
