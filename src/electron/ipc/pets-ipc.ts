import type { SafeIpcResult } from '../../shared/types/safe-ipc.js';
import { PetDataServiceError } from '../../modules/pets/services/pet-data-service.js';
import type { PetDataView, PetMapOption } from '../../modules/pets/types/pet-data.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface PetDataServiceAdapter {
  listMaps(): Promise<PetMapOption[]>;
  getMapData(mapId: string): Promise<PetDataView>;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: PetDataServiceAdapter;
  log: (entry: Readonly<Record<string, unknown>>) => void;
}

class InputError extends Error {}

function mapId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{3,80}$/.test(value)) {
    throw new InputError('地图编号无效');
  }
  return value;
}

async function safely<T>(operation: string, run: () => Promise<T>, log: Dependencies['log']): Promise<SafeIpcResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    const inputError = error instanceof InputError;
    const serviceError = error instanceof PetDataServiceError;
    const code = inputError ? 'VALIDATION_FAILED' : serviceError ? error.code : 'PET_DATA_FAILED';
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
        message: inputError ? '地图选择无效' : serviceError ? error.message : '宠物数据读取失败，请重试',
        retryable: !inputError,
        safeContext: {},
      },
    };
  }
}

export function registerPetsIpc({ ipc, service, log }: Dependencies): void {
  const register = (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };
  register(ipcChannels.petsListMaps, () => safely('pets.listMaps', () => service.listMaps(), log));
  register(ipcChannels.petsGetMapData, (_event, value) =>
    safely('pets.getMapData', () => service.getMapData(mapId(value)), log));
}
