import type { GrowthTowerQuery } from '../../modules/growth-towers/types/growth-tower.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

interface GrowthTowerServiceAdapter {
  list(query?: GrowthTowerQuery): unknown;
}

export function registerGrowthTowerIpc({
  ipc,
  service,
}: {
  ipc: IpcRegistrar;
  service: GrowthTowerServiceAdapter;
}): void {
  ipc.handle(ipcChannels.growthTowersList, (_event, query) =>
    service.list((query ?? {}) as GrowthTowerQuery),
  );
}
