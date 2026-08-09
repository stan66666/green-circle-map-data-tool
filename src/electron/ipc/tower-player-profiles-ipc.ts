import type {
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
} from '../../modules/tower-player-profiles/types/tower-player-profile.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

interface TowerPlayerProfileReaderAdapter {
  get(input: TowerPlayerProfileRequest): Promise<TowerPlayerProfile | null>;
}

function requestValue(value: unknown): TowerPlayerProfileRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('中文塔档案参数无效');
  }
  const data = value as Record<string, unknown>;
  if (typeof data.mapHash !== 'string' || !/^[a-fA-F0-9]{64}$/.test(data.mapHash)) {
    throw new Error('地图哈希无效');
  }
  if (data.category !== 'hero' && data.category !== 'growth') {
    throw new Error('塔分类无效');
  }
  if (typeof data.towerId !== 'string' || !data.towerId.trim() || data.towerId.length > 128) {
    throw new Error('塔身份无效');
  }
  return {
    mapHash: data.mapHash.toLowerCase(),
    category: data.category,
    towerId: data.towerId,
  };
}

export function registerTowerPlayerProfilesIpc({
  ipc,
  reader,
  log,
}: {
  ipc: IpcRegistrar;
  reader: TowerPlayerProfileReaderAdapter;
  log: (entry: { operation: string; error: unknown }) => void;
}): void {
  ipc.handle(ipcChannels.towerPlayerProfilesGet, async (_event, payload) => {
    const input = requestValue(payload);
    try {
      return await reader.get(input);
    } catch (error) {
      log({ operation: '读取中文塔档案', error });
      throw new Error('中文塔资料读取失败');
    }
  });
}

