import type { BeastmasterLockService } from '../../modules/beastmaster-skill-lock/services/beastmaster-lock-service.js';
import { BeastmasterLockError } from '../../modules/beastmaster-skill-lock/services/beastmaster-lock-service.js';
import type { SafeIpcResult } from '../../shared/types/safe-ipc.js';
import { ipcChannels } from './channels.js';

interface Registrar { removeHandler(channel: string): void; handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void }
export function registerBeastmasterSkillLockIpc(ipc: Registrar, service: Pick<BeastmasterLockService, 'getState' | 'updateConfiguration'>): void {
  async function safe<T>(run: () => T | Promise<T>): Promise<SafeIpcResult<T>> {
    try { return { ok: true, data: await run() }; }
    catch (error) {
      return { ok: false, error: { code: error instanceof BeastmasterLockError ? error.code : 'BEASTMASTER_RUNTIME_FAILED',
        message: error instanceof BeastmasterLockError ? error.message : '兽王运行时配置失败，请查看日志', retryable: false, safeContext: {} } };
    }
  }
  ipc.removeHandler(ipcChannels.beastmasterLockGetState);
  ipc.handle(ipcChannels.beastmasterLockGetState, () => safe(() => service.getState()));
  ipc.removeHandler(ipcChannels.beastmasterLockConfigure);
  ipc.handle(ipcChannels.beastmasterLockConfigure, (_event, value) => safe(() => service.updateConfiguration(value)));
}
