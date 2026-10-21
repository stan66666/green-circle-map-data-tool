import type { SafeIpcResult } from '../../shared/types/safe-ipc.js';
import type { MapParseSummary } from '../../modules/maps/types/map-artifact.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

interface MapArtifactServiceAdapter {
  listTasks?():import('../../shared/workbench-api.js').MapTaskStatus[];
  cancel?(mapId:string):boolean;
  getTaskStatus?(mapId:string):import('../../shared/types/task-status.js').ComparisonTaskStatus;
  listStatuses(): Promise<MapParseSummary[]>;
  startParsing(mapId: string, force?: boolean): Promise<MapParseSummary>;
}

interface Dependencies {
  ipc: IpcRegistrar;
  service: MapArtifactServiceAdapter;
  log: (entry: Readonly<Record<string, unknown>>) => void;
}

class InputError extends Error {}

function mapId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[A-Za-z0-9-]{3,80}$/.test(value)
  ) {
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
    const invalid = error instanceof InputError;
    log({
      operation,
      code: invalid ? 'VALIDATION_FAILED' : 'MAP_PARSE_FAILED',
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return {
      ok: false,
      error: {
        code: invalid ? 'VALIDATION_FAILED' : 'MAP_PARSE_FAILED',
        message: invalid ? '地图参数无效' : '地图解析失败，请重试',
        retryable: !invalid,
        safeContext: {},
      },
    };
  }
}

export function registerMapArtifactsIpc({ ipc, service, log }: Dependencies): void {
  const register = (
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ) => {
    ipc.removeHandler(channel);
    ipc.handle(channel, listener);
  };

  register(ipcChannels.mapArtifactsCancel,(_event,value)=>safely('mapArtifacts.cancel',async()=>service.cancel?.(mapId(value))??false,log));
  register(ipcChannels.mapArtifactsListTasks,()=>safely('mapArtifacts.listTasks',async()=>service.listTasks?.()??[],log));
  register(ipcChannels.mapArtifactsTaskStatus,(_event,value)=>safely('mapArtifacts.taskStatus',async()=>{const status=service.getTaskStatus?.(mapId(value));if(!status)throw new Error('task_status_unavailable');return status;},log));
  register(ipcChannels.mapArtifactsListStatuses, () =>
    safely('mapArtifacts.listStatuses', () => service.listStatuses(), log),
  );
  register(ipcChannels.mapArtifactsParse, (_event, value) =>
    safely(
      'mapArtifacts.parse',
      () => service.startParsing(mapId(value), true),
      log,
    ),
  );
}
