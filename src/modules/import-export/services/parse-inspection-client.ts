import type { MapParseSummary } from '@/modules/maps/types/map-artifact.js';

export interface ParseInventoryItem {
  key: string;
  name: string;
}

export interface ParseInventory {
  heroes: ParseInventoryItem[];
  growth: ParseInventoryItem[];
  monsters: ParseInventoryItem[];
}

function unwrap<T>(result: Awaited<ReturnType<typeof window.desktopApi.mapArtifacts.listStatuses>>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.data as T;
}

export const parseInspectionClient = {
  async list(): Promise<MapParseSummary[]> {
    return unwrap<MapParseSummary[]>(await window.desktopApi.mapArtifacts.listStatuses());
  },
  async reparse(mapId: string): Promise<MapParseSummary> {
    const result = await window.desktopApi.mapArtifacts.parse(mapId);
    if (!result.ok) throw new Error(result.error.message);
    return result.data;
  },
  async inventory(mapId: string): Promise<ParseInventory> {
    const [heroes, growth, monsterResult] = await Promise.all([
      window.desktopApi.heroTowers.list({ mapId, sortBy: 'name', sortDirection: 'asc' }),
      window.desktopApi.growthTowers.list({ mapId, sortBy: 'name', sortDirection: 'asc' }),
      window.desktopApi.monsters.getMapData(mapId),
    ]);
    const monsters = new Map<string, ParseInventoryItem>();
    if (monsterResult.ok) {
      for (const wave of monsterResult.data.waves) {
        for (const monster of wave.monsters) monsters.set(monster.key, { key: monster.key, name: monster.name });
      }
    }
    return {
      heroes: heroes.map((tower) => ({ key: tower.internalId ?? tower.identityKey, name: tower.heroName })),
      growth: growth.map((tower) => ({ key: tower.internalId ?? tower.identityKey, name: tower.towerName.replace(/\s*(?:1\s*级|一级)$/u, '').trim() })),
      monsters: [...monsters.values()].sort((left, right) => left.name.localeCompare(right.name, 'zh-CN')),
    };
  },
};
