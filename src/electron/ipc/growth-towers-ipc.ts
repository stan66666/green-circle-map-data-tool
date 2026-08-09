import type { GrowthTowerInput, GrowthTowerQuery } from '../../modules/growth-towers/types/growth-tower.js';
import { ipcChannels } from './channels.js';

interface IpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

interface GrowthTowerServiceAdapter {
  list(query?: GrowthTowerQuery): unknown;
  get(id: string): unknown;
  create(input: GrowthTowerInput): unknown;
  update(id: string, input: GrowthTowerInput): unknown;
  delete(id: string, confirmed: boolean): unknown;
}

function objectValue(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(message);
  return value as Record<string, unknown>;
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
  ipc.handle(ipcChannels.growthTowersGet, (_event, id) => service.get(String(id)));
  ipc.handle(ipcChannels.growthTowersCreate, (_event, input) =>
    service.create(objectValue(input, '成长塔新增参数无效') as unknown as GrowthTowerInput),
  );
  ipc.handle(ipcChannels.growthTowersUpdate, (_event, payload) => {
    const value = objectValue(payload, '成长塔更新参数无效');
    return service.update(
      String(value.id),
      objectValue(value.input, '成长塔更新内容无效') as unknown as GrowthTowerInput,
    );
  });
  ipc.handle(ipcChannels.growthTowersDelete, (_event, payload) => {
    const value = objectValue(payload, '成长塔删除参数无效');
    return service.delete(String(value.id), value.confirmed === true);
  });
}
