import profile from '../../../../../config/beastmaster-skill-lock.json' with { type: 'json' };
import { assertConfigurationEditable, beastmasterConfigurationHash, validateBeastmasterConfiguration } from '../beastmaster-lock-service.js';
import { registerBeastmasterSkillLockIpc } from '../../../../electron/ipc/beastmaster-skill-lock-ipc.js';
import { ipcChannels } from '../../../../electron/ipc/channels.js';
import { createDesktopApi } from '../../../../electron/preload-api.js';

const original = { enabled: false, selectedSkillId: 'A0SO' };
describe('兽王配置与 IPC 约束', () => {
  it('使用真实 ID，拒绝中文技能、其它塔 ID、任意地址和额外配置', () => {
    expect(validateBeastmasterConfiguration(original)).toEqual(original);
    for (const value of [null, [], {}, { ...original, enabled: 'true' }, { ...original, selectedSkillId: '点金术' },
      { ...original, selectedSkillId: 'ANtm' }, { ...original, address: 1234 }, { ...original, otherTower: true }]) {
      expect(() => validateBeastmasterConfiguration(value)).toThrow();
    }
  });
  it('配置哈希稳定，开关、技能、程序、地图和游戏任一变化均改变哈希', () => {
    const hash = () => beastmasterConfigurationHash('1.0.25', original, profile.mapSha256, profile.gameDllSha256);
    expect(hash()).toMatch(/^[0-9a-f]{64}$/); expect(hash()).toBe(hash());
    for (const next of [beastmasterConfigurationHash('1.0.26', original, profile.mapSha256, profile.gameDllSha256),
      beastmasterConfigurationHash('1.0.25', { ...original, enabled: true }, profile.mapSha256, profile.gameDllSha256),
      beastmasterConfigurationHash('1.0.25', { ...original, selectedSkillId: 'OTHER' }, profile.mapSha256, profile.gameDllSha256),
      beastmasterConfigurationHash('1.0.25', original, 'different-map', profile.gameDllSha256),
      beastmasterConfigurationHash('1.0.25', original, profile.mapSha256, 'different-game')]) expect(next).not.toBe(hash());
    expect(beastmasterConfigurationHash('1.0.25', original, profile.mapSha256, profile.gameDllSha256, 'different-runtime')).not.toBe(hash());
  });
  it('只要前端已锁或实时发现游戏，就拒绝修改', () => {
    expect(() => assertConfigurationEditable(false, 0)).not.toThrow();
    expect(() => assertConfigurationEditable(true, 0)).toThrow('配置已锁定');
    expect(() => assertConfigurationEditable(false, 42)).toThrow('配置已锁定');
  });
  it('预加载只暴露固定两项方法；IPC 错误安全返回', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    registerBeastmasterSkillLockIpc({ removeHandler: (key) => { handlers.delete(key); }, handle: (key, listener) => { handlers.set(key, listener); } },
      { getState: vi.fn(), updateConfiguration: vi.fn(async (value) => { validateBeastmasterConfiguration(value); throw new Error('private detail'); }) });
    const invoke = vi.fn(async (channel, ...args) => handlers.get(channel)?.({}, ...args));
    const api = createDesktopApi(invoke);
    expect(Object.keys(api.beastmasterSkillLock)).toEqual(['getState', 'configure']);
    const invalid = await api.beastmasterSkillLock.configure({ enabled: true, selectedSkillId: '点金术' });
    expect(invalid.ok).toBe(false); if (!invalid.ok) expect(invalid.error.code).toBe('VALIDATION_FAILED');
    const failed = await api.beastmasterSkillLock.configure(original);
    expect(failed.ok).toBe(false); if (!failed.ok) expect(failed.error.message).not.toContain('private detail');
    expect(invoke.mock.calls[0][0]).toBe(ipcChannels.beastmasterLockConfigure);
  });
});
