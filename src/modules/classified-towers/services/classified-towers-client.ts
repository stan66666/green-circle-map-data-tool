import type { SafeIpcResult } from '@/modules/battle-records/types/battle-record-client.js';
import type {
  ClassifiedTowerDataView,
  ClassifiedTowerMapOption,
} from '../types/classified-tower.js';

export interface ClassifiedTowersClient {
  listMaps(): Promise<ClassifiedTowerMapOption[]>;
  getMapData(mapId: string): Promise<ClassifiedTowerDataView>;
}

function unwrap<T>(result: SafeIpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

export const classifiedTowersClient: ClassifiedTowersClient = {
  listMaps: async () => unwrap(await window.desktopApi.classifiedTowers.listMaps()),
  getMapData: async (mapId) =>
    unwrap(await window.desktopApi.classifiedTowers.getMapData(mapId)),
};

