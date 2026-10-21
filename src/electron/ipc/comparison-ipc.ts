import type { SafeIpcResult } from '../../shared/types/safe-ipc.js';
import type {
  ComparableMapOption,
  ComparisonRequest,
  MapComparisonReport,
} from '../../modules/comparison/types/comparison.js';
import { ComparisonDataError } from '../../modules/comparison/services/comparison-service.js';
import { ComparisonTaskError } from '../../modules/comparison/services/background-comparison-service.js';
import { ipcChannels } from './channels.js';
import {performanceSpan} from '../../modules/maps/services/performance-trace.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface ComparisonServiceAdapter {
  getCached?(input:ComparisonRequest):Promise<MapComparisonReport|null>;
  getTaskStatus?():import('../../shared/types/task-status.js').ComparisonTaskStatus;
  cancel?():boolean;
  listComparableMaps(): Promise<ComparableMapOption[]>;
  compare(input: ComparisonRequest): Promise<MapComparisonReport>;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: ComparisonServiceAdapter;
  log: (entry: Readonly<Record<string, unknown>>) => void;
}

class InputError extends Error {}

function requiredMapId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{3,80}$/.test(value)) {
    throw new InputError('地图编号无效');
  }
  return value;
}

function comparisonInput(value: unknown): ComparisonRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InputError('对比参数无效');
  }
  const input = value as Record<string, unknown>;
  if (
    Object.keys(input).some(
      (key) => key !== 'baselineMapId' && key !== 'currentMapId',
    )
  ) {
    throw new InputError('对比参数包含不允许的字段');
  }
  return {
    baselineMapId: requiredMapId(input.baselineMapId),
    currentMapId: requiredMapId(input.currentMapId),
  };
}

async function safely<T>(
  operation: string,
  run: () => Promise<T>,
  log: Dependencies['log'],
): Promise<SafeIpcResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof ComparisonTaskError) {
      log({ operation, code: error.code, errorMessage: error.message });
      return {
        ok: false,
        error: { code: error.code, message: error.safeMessage, retryable: true, safeContext: {} },
      };
    }
    if (error instanceof ComparisonDataError) {
      log({
        operation,
        code: error.code,
        errorMessage: error.message,
        mapId: error.mapId,
        mapVersion: error.mapVersion,
      });
      return {
        ok: false,
        error: {
          code: error.code,
          message: error.safeMessage,
          retryable: true,
          safeContext: { mapId: error.mapId, mapVersion: error.mapVersion },
        },
      };
    }
    const invalid = error instanceof InputError;
    log({
      operation,
      code: invalid ? 'VALIDATION_FAILED' : 'COMPARISON_FAILED',
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return {
      ok: false,
      error: {
        code: invalid ? 'VALIDATION_FAILED' : 'COMPARISON_FAILED',
        message: invalid ? '地图对比参数无效' : '地图数据对比失败，请重试',
        retryable: !invalid,
        safeContext: {},
      },
    };
  }
}

export function registerComparisonIpc({ ipc, service, log }: Dependencies): void {
  const register = (
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };

  register(ipcChannels.comparisonStatus,()=>safely('comparison.status',async()=>{if(!service.getTaskStatus)throw new Error('Task status unavailable');return service.getTaskStatus();},log));
  register(ipcChannels.comparisonCancel,()=>safely('comparison.cancel',async()=>service.cancel?.()??false,log));
  register(ipcChannels.comparisonListMaps, () =>
    safely('comparison.listMaps', () => service.listComparableMaps(), log),
  );
  register(ipcChannels.comparisonCached,(_event,value)=>safely('comparison.cached',()=>{const input=comparisonInput(value);return service.getCached?.(input)??Promise.resolve(null);},log));
  register(ipcChannels.comparisonCompare, (_event, value) =>
    safely(
      'comparison.compare',
      async () => {
        const end=performanceSpan('ipc.compare');
        try {return await service.compare(comparisonInput(value));} finally {end();}
      },
      log,
    ),
  );
}
