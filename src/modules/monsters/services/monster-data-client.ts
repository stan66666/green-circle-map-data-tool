import type { SafeIpcResult } from '@/modules/battle-records/types/battle-record-client.js';
import type { MonsterDataView, MonsterMapOption } from '../types/monster-data.js';

export interface MonsterDataClient {
  listMaps(): Promise<MonsterMapOption[]>;
  getMapData(mapId: string): Promise<MonsterDataView>;
}

function unwrap<T>(result: SafeIpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

export const monsterDataClient: MonsterDataClient = {
  listMaps: async () => unwrap(await window.desktopApi.monsters.listMaps()),
  getMapData: async (mapId) => unwrap(await window.desktopApi.monsters.getMapData(mapId)),
};
