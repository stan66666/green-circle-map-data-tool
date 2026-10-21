import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DesktopApi } from '../../../../shared/types/desktop-api.js';
import type { BeastmasterLockState } from '../../types/beastmaster-skill-lock.js';
import { BeastmasterSkillLockPanel } from '../BeastmasterSkillLockPanel.js';
const base: BeastmasterLockState = {
  enabled: false, selectedSkillId: 'A0SO', programVersion: '1.0.25', mapVersion: 'V9.0.1', mapSha256: 'b'.repeat(64),
  warcraftVersion: '1.27.0.52240', gameDllSha256: 'c'.repeat(64), configHash: 'a'.repeat(64), supported: true,
  configurationLocked: false, runtimeState: 'WAITING_FOR_GAME', runtimeMessage: '请在启动魔兽前配置', liveVerification: 'READY_FOR_LIVE_TEST',
  metrics: { primaryHits: 0, secondaryHits: 0, applyChecks: 0, applyFailures: 0, lastOriginal: 0, lastFinal: 0, seventhPreserved: 0 },
};
function install(state = base) {
  const configure = vi.fn(async (input) => ({ ok: true as const, data: { ...state, ...input, configHash: 'd'.repeat(64) } }));
  window.desktopApi = { beastmasterSkillLock: { getState: vi.fn(async () => ({ ok: true as const, data: state })), configure } } as unknown as DesktopApi;
  return configure;
}
afterEach(() => { cleanup(); });
describe('兽王锁定界面', () => {
  it('隐藏验证信息并保留功能控件', async () => {
    install({ ...base, mapVersion:'V9.0.5',warcraftVersion:'1.24.4.6387',resolvedSkillIndex:16,profileName:'CURRENT_LOCAL_TEST',
      compatibility:{runtime:'PASS',map:'PASS',loader:'PASS',flow:'PASS',patch:'PASS',reasons:[]} });
    render(<BeastmasterSkillLockPanel />);
    await screen.findByText(base.runtimeMessage);
    expect(screen.queryByText(/WARCRAFT · 1.24.4.6387 · Runtime PASS/)).not.toBeInTheDocument();
    expect(screen.queryByText(/MAP · V9.0.5 · Beastmaster PASS/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Resolved ID A0SO · Index 16/)).not.toBeInTheDocument();
    expect(screen.queryByText(/JASS loader PASS · Beastmaster flow PASS · Patch generated PASS/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('启用兽王锁定技能')).toBeEnabled();
  });
  it('任一能力为 FAIL 时前端也拒绝启用', async () => {
    const configure=install({...base,compatibility:{runtime:'PASS',map:'PASS',loader:'FAIL',flow:'PASS',patch:'PASS',reasons:['JASS loader 缺失']}});
    render(<BeastmasterSkillLockPanel />);
    await screen.findByText(base.runtimeMessage);
    expect(screen.getByLabelText('启用兽王锁定技能')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('启用兽王锁定技能'));expect(configure).not.toHaveBeenCalled();
  });
  it('显示真实状态和完整哈希，提交 A0SO 而不是名称', async () => {
    const configure = install(); render(<BeastmasterSkillLockPanel />);
    const checkbox = screen.getByLabelText('启用兽王锁定技能');
    await waitFor(() => expect(checkbox).toBeEnabled());
    expect(screen.queryByLabelText('配置哈希')).not.toBeInTheDocument();
    expect(screen.getByLabelText('兽王锁定技能选择')).toHaveValue('A0SO');
    fireEvent.click(checkbox);
    await waitFor(() => expect(configure).toHaveBeenCalledWith({ enabled: true, selectedSkillId: 'A0SO' }));
    expect(checkbox).toBeChecked(); expect(screen.queryByLabelText('配置哈希')).not.toBeInTheDocument();
    expect(screen.queryByText(/READY_FOR_LIVE_TEST/)).not.toBeInTheDocument();
  });
  it.each([{ configurationLocked: true }, { supported: false }])('游戏已运行或版本不匹配时两项控件均禁用', async (changes) => {
    const configure = install({ ...base, ...changes }); render(<BeastmasterSkillLockPanel />);
    await screen.findByText(base.runtimeMessage);
    expect(screen.getByLabelText('启用兽王锁定技能')).toBeDisabled();
    expect(screen.getByLabelText('兽王锁定技能选择')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('启用兽王锁定技能')); expect(configure).not.toHaveBeenCalled();
  });
  it('后端拒绝时显示原因并保留原配置', async () => {
    const configure = install(); configure.mockImplementationOnce(async () => ({ ok: false, error: { code: 'GAME_CONFIGURATION_LOCKED', message: '魔兽正在运行，配置已锁定', retryable: false, safeContext: {} } }) as never);
    render(<BeastmasterSkillLockPanel />);
    await waitFor(() => expect(screen.getByLabelText('启用兽王锁定技能')).toBeEnabled());
    fireEvent.click(screen.getByLabelText('启用兽王锁定技能'));
    expect(await screen.findByRole('alert')).toHaveTextContent('配置已锁定');
    expect(screen.getByLabelText('启用兽王锁定技能')).not.toBeChecked();
    expect(screen.queryByLabelText('配置哈希')).not.toBeInTheDocument();
  });
});
