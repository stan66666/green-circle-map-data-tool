import { Activity, Check, Cpu, Feather, Pause, Sparkles } from 'lucide-react';

import { useInterfaceSettingsStore } from '../store/interface-settings-store.js';
import {
  interfaceMotionOptions,
  interfaceThemeOptions,
  type InterfaceMotionPreference,
  type InterfaceTheme,
} from '../types/interface-settings.js';

const themeIcons = {
  minimal: Feather,
  anime: Sparkles,
  technology: Cpu,
} satisfies Record<InterfaceTheme, typeof Feather>;

const motionIcons = {
  standard: Activity,
  reduced: Pause,
} satisfies Record<InterfaceMotionPreference, typeof Activity>;

export function InterfaceSettingsPage() {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const motionPreference = useInterfaceSettingsStore((state) => state.motionPreference);
  const setTheme = useInterfaceSettingsStore((state) => state.setTheme);
  const setMotionPreference = useInterfaceSettingsStore((state) => state.setMotionPreference);

  return (
    <section className="page settings-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">整套界面风格</p>
          <h1>界面设置</h1>
        </div>
      </header>

      <section className="theme-picker" aria-label="选择界面风格">
        {interfaceThemeOptions.map((option) => {
          const Icon = themeIcons[option.id];
          const selected = option.id === theme;
          return (
            <button
              className={selected ? `theme-option theme-option-${option.id} is-selected` : `theme-option theme-option-${option.id}`}
              type="button"
              key={option.id}
              aria-pressed={selected}
              onClick={() => setTheme(option.id)}
            >
              <span className="theme-preview" aria-hidden="true">
                <i className="theme-preview-sidebar" />
                <i className="theme-preview-header" />
                <i className="theme-preview-panel theme-preview-panel-a" />
                <i className="theme-preview-panel theme-preview-panel-b" />
                <i className="theme-preview-emblem" />
                <i className="theme-preview-detail" />
              </span>
              <span className="theme-option-copy">
                <span className="theme-option-title"><Icon size={19} /><strong>{option.name}</strong></span>
                <span>{option.description}</span>
              </span>
              <span className="theme-selected-state">
                {selected ? <><Check size={15} />当前使用</> : '切换风格'}
              </span>
            </button>
          );
        })}
      </section>

      <section className="motion-settings-panel" aria-labelledby="motion-settings-title">
        <div className="motion-settings-heading">
          <span className="motion-settings-icon" aria-hidden="true"><Activity size={18} /></span>
          <span>
            <small>交互反馈</small>
            <strong id="motion-settings-title">动效强度</strong>
          </span>
        </div>
        <div className="motion-preference-control" role="group" aria-label="选择动效强度">
          {interfaceMotionOptions.map((option) => {
            const Icon = motionIcons[option.id];
            const selected = option.id === motionPreference;
            return (
              <button
                className={selected ? 'motion-preference-option is-selected' : 'motion-preference-option'}
                key={option.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setMotionPreference(option.id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span><strong>{option.name}</strong><small>{option.description}</small></span>
                {selected && <Check size={16} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </section>
      <p className="settings-note">界面风格和动效强度会立即应用到所有页面，并在下次启动时保留。</p>
    </section>
  );
}
