import type { HeroTowerQuery } from '../types/hero-tower.js';

export const heroTowersClient = {
  list: (query?: HeroTowerQuery) => window.desktopApi.heroTowers.list(query),
};
