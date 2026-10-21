import type { ConfirmMapInput, DashboardSummary, MapPreparation, MapRecord } from '../../modules/maps/types/map.js';
import { ipcChannels } from './channels.js';
import { MapDeletionRecoveryError } from '../../modules/maps/services/map-deletion-service.js';

interface IpcRegistrar {
  handle(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ): void;
}

interface MapServiceAdapter {
  getDashboardSummary(): DashboardSummary | Promise<DashboardSummary>;
  listMaps(): MapRecord[] | Promise<MapRecord[]>;
  listDataMaps(): MapRecord[] | Promise<MapRecord[]>;
  listArchivedMaps(): MapRecord[] | Promise<MapRecord[]>;
  prepareMap(filePath: string): Promise<MapPreparation>;
  confirmMap(input: ConfirmMapInput): Promise<MapRecord>;
  archiveMap(mapId: string, confirmed: boolean): Promise<MapRecord>;
  restoreMap(mapId: string): Promise<MapRecord>;
}

interface MapDialogAdapter {
  chooseMapFile(): Promise<string | null>;
}

interface RegisterMapIpcDependencies {
  ipc: IpcRegistrar;
  mapService: MapServiceAdapter;
  dialog: MapDialogAdapter;
  mapArtifactService?: { startParsing(mapId: string): Promise<unknown> };
  log?: (entry: Readonly<Record<string, unknown>>) => void;
  deletion?: {
    ipc: IpcRegistrar;
    maintenance: Pick<import('../data-maintenance.js').DataMaintenance, 'acquire'>;
    service: Pick<import('../../modules/maps/services/map-deletion-service.js').MapDeletionService, 'deleteMap'>;
    cancelTarget: (mapId: string) => void;
    forgetMap?: (mapId: string) => void;
  };
}

function parseConfirmInput(value: unknown): ConfirmMapInput {
  if (!value || typeof value !== 'object') {
    throw new Error('添加地图参数无效');
  }

  const input = value as Partial<ConfirmMapInput>;
  if (
    typeof input.pendingId !== 'string' ||
    (input.mode !== 'new-map' && input.mode !== 'new-version') ||
    typeof input.version !== 'string'
  ) {
    throw new Error('添加地图参数不完整');
  }

  return {
    pendingId: input.pendingId,
    mode: input.mode,
    version: input.version,
    notes: typeof input.notes === 'string' ? input.notes : undefined,
  };
}

function parseMapId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{3,80}$/.test(value)) {
    throw new Error('地图编号无效');
  }
  return value;
}

function parseArchiveInput(value: unknown): { mapId: string; confirmed: true } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('移出地图参数无效');
  }
  const input = value as Record<string, unknown>;
  if (input.confirmed !== true) {
    throw new Error('从地图库移除地图需要确认');
  }
  return { mapId: parseMapId(input.mapId), confirmed: true };
}

export function registerMapIpc({
  ipc,
  mapService,
  dialog,
  mapArtifactService,
  log = () => undefined,
  deletion,
}: RegisterMapIpcDependencies): void {
  ipc.handle(ipcChannels.dashboardSummary, () => mapService.getDashboardSummary());
  ipc.handle(ipcChannels.mapsList, () => mapService.listMaps());
  ipc.handle(ipcChannels.mapsListData, () => mapService.listDataMaps());
  ipc.handle(ipcChannels.mapsListArchived, () => mapService.listArchivedMaps());
  ipc.handle(ipcChannels.mapsChooseAndPrepare, async () => {
    const filePath = await dialog.chooseMapFile();
    return filePath ? mapService.prepareMap(filePath) : null;
  });
  ipc.handle(ipcChannels.mapsConfirm, async (_event, input) => {
    const map = await mapService.confirmMap(parseConfirmInput(input));
    if (mapArtifactService) {
      void mapArtifactService.startParsing(map.id).catch((error: unknown) => {
        log({
          operation: 'maps.autoParse',
          mapId: map.id,
          errorMessage: error instanceof Error ? error.message : String(error),
        });
      });
    }
    return map;
  });
  ipc.handle(ipcChannels.mapsArchive, async (_event, value) => {
    const input = parseArchiveInput(value);
    return await mapService.archiveMap(input.mapId, input.confirmed);
  });
  ipc.handle(ipcChannels.mapsRestore, async (_event, value) =>
    await mapService.restoreMap(parseMapId(value)),
  );
  if (deletion) deletion.ipc.handle(ipcChannels.mapsDelete, async (_event, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('删除地图参数无效');
    const input = value as Record<string, unknown>, mapId = parseMapId(input.mapId);
    if (input.confirmed !== true) throw new Error('删除地图及其数据需要明确确认');
    // Register directly on the raw IPC, outside its own admitted-operation set.
    const lease = await deletion.maintenance.acquire(() => deletion.cancelTarget(mapId));
    let recoveryRequired = false;
    try {
      const result = await deletion.service.deleteMap(mapId, true);
      deletion.forgetMap?.(mapId);
      return result;
    } catch (error) {
      recoveryRequired = error instanceof MapDeletionRecoveryError;
      throw error;
    } finally { lease.release(recoveryRequired); }
  });
}
