import type {
  BattleRecordCreateInput,
  BattleRecordCreateResult,
  BattleRecordGrowthTowerOption,
  BattleRecordHeroTowerOption,
  BattleRecordMapOption,
} from '../types/battle-record.js';
import {
  BattleRecordClientError,
  type SafeIpcResult,
} from '../types/battle-record-client.js';

function unwrap<T>(result: SafeIpcResult<T>): T {
  if (!result.ok) {
    throw new BattleRecordClientError(result.error);
  }
  return result.data;
}

export interface BattleRecordsClient {
  create(input: BattleRecordCreateInput): Promise<BattleRecordCreateResult>;
  listActiveMaps(): Promise<BattleRecordMapOption[]>;
  listGrowthTowersByMap(
    mapId: string,
  ): Promise<BattleRecordGrowthTowerOption[]>;
  listHeroTowersByMap(mapId: string): Promise<BattleRecordHeroTowerOption[]>;
}

export const battleRecordsClient: BattleRecordsClient = {
  create: async (input) => unwrap(await window.desktopApi.battleRecords.create(input)),
  listActiveMaps: async () =>
    unwrap(await window.desktopApi.battleRecords.listActiveMaps()),
  listGrowthTowersByMap: async (mapId) =>
    unwrap(
      await window.desktopApi.battleRecords.listGrowthTowersByMap(mapId),
    ),
  listHeroTowersByMap: async (mapId) =>
    unwrap(await window.desktopApi.battleRecords.listHeroTowersByMap(mapId)),
};
