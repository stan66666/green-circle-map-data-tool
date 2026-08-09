import { Check, Cpu, Feather, Sparkles } from 'lucide-react';

import { useInterfaceSettingsStore } from '../store/interface-settings-store.js';
import {
  interfaceThemeOptions,
  type InterfaceTheme,
} from '../types/interface-settings.js';

const themeIcons = {
  minimal: Feather,
  anime: Sparkles,
  technology: Cpu,
} satisfies Record<InterfaceTheme, typeof Feather>;

export function InterfaceSettingsPage() {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const setTheme = useInterfaceSettingsStore((state) => state.setTheme);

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
      <p className="settings-note">选择后立即应用到首页、地图、塔、怪物、对比和系统工具页面，并会在下次启动时保留。</p>
    </section>
  );
}
