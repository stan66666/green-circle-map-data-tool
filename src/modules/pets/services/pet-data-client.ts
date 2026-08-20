import type { SafeIpcResult } from '@/shared/types/safe-ipc.js';
import type { PetDataView, PetMapOption } from '../types/pet-data.js';

export interface PetDataClient {
  listMaps(): Promise<PetMapOption[]>;
  getMapData(mapId: string): Promise<PetDataView>;
}

function unwrap<T>(result: SafeIpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

export const petDataClient: PetDataClient = {
  listMaps: async () => unwrap(await window.desktopApi.pets.listMaps()),
  getMapData: async (mapId) => unwrap(await window.desktopApi.pets.getMapData(mapId)),
};
