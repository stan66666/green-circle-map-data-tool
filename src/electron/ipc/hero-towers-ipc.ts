import type { HeroTowerInput, HeroTowerQuery } from '../../modules/hero-towers/types/hero-tower.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

interface HeroTowerServiceAdapter {
  list(query?: HeroTowerQuery): unknown;
  get(id: string): unknown;
  create(input: HeroTowerInput): unknown;
  update(id: string, input: HeroTowerInput): unknown;
  delete(id: string, confirmed: boolean): unknown;
}

function objectValue(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(message);
  return value as Record<string, unknown>;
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
  ipc.handle(ipcChannels.heroTowersGet, (_event, id) => service.get(String(id)));
  ipc.handle(ipcChannels.heroTowersCreate, (_event, input) =>
    service.create(objectValue(input, '英雄塔新增参数无效') as unknown as HeroTowerInput),
  );
  ipc.handle(ipcChannels.heroTowersUpdate, (_event, payload) => {
    const value = objectValue(payload, '英雄塔更新参数无效');
    return service.update(
      String(value.id),
      objectValue(value.input, '英雄塔更新内容无效') as unknown as HeroTowerInput,
    );
  });
  ipc.handle(ipcChannels.heroTowersDelete, (_event, payload) => {
    const value = objectValue(payload, '英雄塔删除参数无效');
    return service.delete(String(value.id), value.confirmed === true);
  });
}
