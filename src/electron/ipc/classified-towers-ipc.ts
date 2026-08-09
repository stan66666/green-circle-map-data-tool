import type { SafeIpcResult } from '../../modules/battle-records/types/battle-record-client.js';
import {
  ClassifiedTowerServiceError,
} from '../../modules/classified-towers/services/classified-tower-service.js';
import type {
  ClassifiedTowerDataView,
  ClassifiedTowerMapOption,
} from '../../modules/classified-towers/types/classified-tower.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface ClassifiedTowerServiceAdapter {
  listMaps(): Promise<ClassifiedTowerMapOption[]>;
  getMapData(mapId: string): Promise<ClassifiedTowerDataView>;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: ClassifiedTowerServiceAdapter;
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
    const serviceError = error instanceof ClassifiedTowerServiceError;
    const code = inputError
      ? 'VALIDATION_FAILED'
      : serviceError
        ? error.code
        : 'CLASSIFIED_TOWER_DATA_FAILED';
    log({
      operation,
      code,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
    });
    return {
      ok: false,
      error: {
        code,
        message: inputError
          ? '地图选择无效'
          : serviceError
            ? error.message
            : '分类塔数据读取失败，请重试',
        retryable: !inputError,
        safeContext: {},
      },
    };
  }
}

export function registerClassifiedTowersIpc({ ipc, service, log }: Dependencies): void {
  const register = (
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };
  register(ipcChannels.classifiedTowersListMaps, () =>
    safely('classifiedTowers.listMaps', () => service.listMaps(), log),
  );
  register(ipcChannels.classifiedTowersGetMapData, (_event, value) =>
    safely('classifiedTowers.getMapData', () => service.getMapData(mapId(value)), log),
  );
}

