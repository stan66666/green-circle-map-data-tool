import { create } from 'zustand';
import { heroTowersClient } from '../services/hero-towers-client.js';
import type { HeroTower, HeroTowerQuery } from '../types/hero-tower.js';
interface State { towers: HeroTower[]; loading: boolean; error: string | null; query: HeroTowerQuery; load: (query?: HeroTowerQuery) => Promise<void>; reset: () => void; }
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const useHeroTowersStore = create<State>((set, get) => ({ towers: [], loading: false, error: null, query: {}, load: async (query = get().query) => { set({ loading: true, error: null, query }); try { set({ towers: await heroTowersClient.list(query), loading: false }); } catch (error) { set({ error: message(error), loading: false }); } }, reset: () => set({ towers: [], loading: false, error: null, query: {} }) }));
