import { useEffect, useRef, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { PolishSelect } from '../../../shared/components/PolishSelect.js';
import { beastmasterLockSkills, type BeastmasterLockState } from '../types/beastmaster-skill-lock.js';
import './beastmaster-skill-lock.css';

export function BeastmasterSkillLockPanel() {
  const [state, setState] = useState<BeastmasterLockState | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const revision = useRef(0);
  const mounted = useRef(false);
  const capabilityPassed = !state?.compatibility || ['runtime','map','loader','flow','patch'].every((key) =>
    state.compatibility?.[key as 'runtime' | 'map' | 'loader' | 'flow' | 'patch'] === 'PASS');
  useEffect(() => {
    mounted.current = true;
    let polling = false;
    const refresh = async () => {
      if (polling || busy.current) return;
      const api = window.desktopApi?.beastmasterSkillLock;
      if (!api) { setError('运行时接口不可用，请使用本程序的桌面版本。'); return; }
      polling = true; const requestRevision = revision.current;
      try {
        const result = await api.getState();
        if (mounted.current && requestRevision === revision.current) {
          if (result.ok) setState(result.data); else setError(result.error.message);
        }
      } catch { if (mounted.current) setError('读取运行时状态失败，请查看日志。'); }
      finally { polling = false; }
    };
    void refresh(); const timer = setInterval(() => void refresh(), 1000);
    return () => { mounted.current = false; clearInterval(timer); };
  }, []);
  const configure = async (enabled: boolean, selectedSkillId: string) => {
    if (busy.current || !state?.supported || !capabilityPassed || state.configurationLocked) return;
    busy.current = true; revision.current++; setSaving(true); setError('');
    try {
      const result = await window.desktopApi.beastmasterSkillLock.configure({ enabled, selectedSkillId });
      if (mounted.current) { if (result.ok) setState(result.data); else setError(result.error.message); }
    } catch { if (mounted.current) setError('保存配置失败，请查看日志。'); }
    finally { busy.current = false; if (mounted.current) setSaving(false); }
  };
  const disabled = saving || !state?.supported || !capabilityPassed || state.configurationLocked || state.runtimeState === 'CONTROLLER_STARTING';
  return <section className="motion-settings-panel beastmaster-lock-panel" aria-labelledby="beastmaster-lock-title">
    <div className="motion-settings-heading">
      <span className="motion-settings-icon" aria-hidden="true"><LockKeyhole size={18} /></span>
      <span><small>开局前配置 · 已验证环境自动匹配</small><strong id="beastmaster-lock-title">兽王锁定技能</strong></span>
    </div>
    <div className="beastmaster-lock-controls">
      <label className="beastmaster-lock-switch"><input type="checkbox" checked={state?.enabled ?? false} disabled={disabled}
        onChange={(event) => void configure(event.target.checked, state?.selectedSkillId ?? beastmasterLockSkills[0].id)} />启用兽王锁定技能</label>
      <label className="beastmaster-lock-skill"><span>技能</span><PolishSelect aria-label="兽王锁定技能选择" disabled={disabled}
        value={state?.selectedSkillId ?? beastmasterLockSkills[0].id}
        onChange={(event) => void configure(state?.enabled ?? false, event.target.value)}>
        {beastmasterLockSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
      </PolishSelect></label>
    </div>
    <p className="beastmaster-lock-status" role="status">{saving ? '正在保存配置…' : state?.runtimeMessage ?? '正在检查实际地图和游戏结构…'}</p>
    {error && <p role="alert" className="beastmaster-lock-error">{error}</p>}
  </section>;
}
