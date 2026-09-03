import type { GrowthTowerQuery } from '../types/growth-tower.js';

export const growthTowersClient = {
  list: (query?: GrowthTowerQuery) => window.desktopApi.growthTowers.list(query),
};
