import type { GrowthTowerInput, GrowthTowerQuery } from '../types/growth-tower.js';

export const growthTowersClient = {
  list: (query?: GrowthTowerQuery) => window.desktopApi.growthTowers.list(query),
  get: (id: string) => window.desktopApi.growthTowers.get(id),
  create: (input: GrowthTowerInput) => window.desktopApi.growthTowers.create(input),
  update: (id: string, input: GrowthTowerInput) => window.desktopApi.growthTowers.update(id, input),
  delete: (id: string, confirmed: boolean) => window.desktopApi.growthTowers.delete(id, confirmed),
};
