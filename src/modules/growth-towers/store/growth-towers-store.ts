import { create } from 'zustand';
import { growthTowersClient } from '../services/growth-towers-client.js';
import type { GrowthTower, GrowthTowerInput, GrowthTowerQuery } from '../types/growth-tower.js';

interface State { towers: GrowthTower[]; loading: boolean; error: string | null; query: GrowthTowerQuery; load: (query?: GrowthTowerQuery) => Promise<void>; createTower: (input: GrowthTowerInput) => Promise<void>; updateTower: (id: string, input: GrowthTowerInput) => Promise<void>; deleteTower: (id: string) => Promise<void>; reset: () => void; }
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const useGrowthTowersStore = create<State>((set, get) => ({
  towers: [], loading: false, error: null, query: {},
  load: async (query = get().query) => { set({ loading: true, error: null, query }); try { set({ towers: await growthTowersClient.list(query), loading: false }); } catch (error) { set({ error: message(error), loading: false }); } },
  createTower: async (input) => { await growthTowersClient.create(input); await get().load(); },
  updateTower: async (id, input) => { await growthTowersClient.update(id, input); await get().load(); },
  deleteTower: async (id) => { await growthTowersClient.delete(id, true); await get().load(); },
  reset: () => set({ towers: [], loading: false, error: null, query: {} }),
}));
