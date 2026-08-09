import type { SafeIpcResult } from '../../modules/battle-records/types/battle-record-client.js';
import { MonsterDataServiceError } from '../../modules/monsters/services/monster-data-service.js';
import type { MonsterDataView, MonsterMapOption } from '../../modules/monsters/types/monster-data.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface MonsterDataServiceAdapter {
  listMaps(): Promise<MonsterMapOption[]>;
  getMapData(mapId: string): Promise<MonsterDataView>;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: MonsterDataServiceAdapter;
  log: (entry: Readonly<Record<string, unknown>>) => void;
}

class InputError extends Error {}

function mapId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{3,80}$/.test(value)) {
    throw new InputError('地图编号无效');
  }
  return value;
}

async function safely<T>(
  operation: string,
  run: () => Promise<T>,
  log: Dependencies['log'],
): Promise<SafeIpcResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    const inputError = error instanceof InputError;
    const serviceError = error instanceof MonsterDataServiceError;
    const code = inputError ? 'VALIDATION_FAILED' : serviceError ? error.code : 'MONSTER_DATA_FAILED';
    log({
      operation,
      code,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
    });
    const message = inputError
      ? '地图选择无效'
      : serviceError
        ? error.message
        : '怪物数据读取失败，请重试';
    return {
      ok: false,
      error: { code, message, retryable: !inputError, safeContext: {} },
    };
  }
}

export function registerMonsterIpc({ ipc, service, log }: Dependencies): void {
  const register = (
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };
  register(ipcChannels.monstersListMaps, () =>
    safely('monsters.listMaps', () => service.listMaps(), log),
  );
  register(ipcChannels.monstersGetMapData, (_event, value) =>
    safely('monsters.getMapData', () => service.getMapData(mapId(value)), log),
  );
}
