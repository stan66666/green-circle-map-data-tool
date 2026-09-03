import type { HeroTowerQuery } from '../../modules/hero-towers/types/hero-tower.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

interface HeroTowerServiceAdapter {
  list(query?: HeroTowerQuery): unknown;
}

export function registerHeroTowerIpc({
  ipc,
  service,
}: {
  ipc: IpcRegistrar;
  service: HeroTowerServiceAdapter;
}): void {
  ipc.handle(ipcChannels.heroTowersList, (_event, query) =>
    service.list((query ?? {}) as HeroTowerQuery),
  );
}
