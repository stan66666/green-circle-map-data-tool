import { InterfaceLayer } from './InterfaceLayer.js';
import { ThemeEmblem } from './ThemeEmblem.js';
import { ExperienceContext } from './ExperienceContext.js';
import { useEffect, useRef, type ReactNode } from 'react';
import { Activity, Clock3, HardDrive, Maximize2, Minus, X } from 'lucide-react';

import { appRoutes, type RouteId } from '@/app/routes.js';
import { useMapsStore } from '@/modules/maps/store/maps-store.js';
import { formatMapModifiedAt } from '@/modules/maps/utils/map-display.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

interface AppShellProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  children: ReactNode;
}

export function AppShell({ activeRoute, onNavigate, children }: AppShellProps) {
  const content = useRef<HTMLElement>(null);
  useEffect(() => { content.current?.scrollTo?.({ top: 0, behavior: 'instant' }); }, [activeRoute]);
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const motionPreference = useInterfaceSettingsStore((state) => state.motionPreference);
  const summary = useMapsStore((state) => state.summary);
  const loading = useMapsStore((state) => state.loading);
  const error = useMapsStore((state) => state.error);
  const latestMap = summary?.recentMaps[0];
  const activeLabel = appRoutes.find((route) => route.id === activeRoute)?.label ?? '数据仓库';
  const dataRoutes = appRoutes.slice(0, 8);
  const utilityRoutes = appRoutes.slice(8);

  const renderRoutes = (routes: typeof appRoutes) =>
    routes.map((route) => {
      const Icon = route.icon;
      return (
        <button
          className={activeRoute === route.id ? 'nav-button is-active' : 'nav-button'}
          data-route={route.id}
          data-nav-state={activeRoute === route.id ? 'active' : 'idle'}
          key={route.id}
          onClick={() => onNavigate(route.id)}
          type="button"
          aria-current={activeRoute === route.id ? 'page' : undefined}
          aria-label={route.label}
          title={route.label}
        >
          <span className="theme-nav-effect" aria-hidden="true" />
          <Icon size={18} aria-hidden="true" />
          <span>{route.label}</span>
          {theme === 'technology' && <span className="terminal-nav-lock" aria-hidden="true"><b /><b /><b /></span>}
          {activeRoute === route.id && <i aria-hidden="true" />}
        </button>
      );
    });

  return (
    <div
      className={`app-shell route-${activeRoute} theme-${theme}`}
      data-motion={motionPreference}
      data-theme={theme}
    >
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <ThemeEmblem theme={theme} />
          </span>
          <span>
            <strong>绿色循环圈</strong>
            <small>{theme === 'anime' ? '冒险档案馆 · 藏书与图鉴' : theme === 'technology' ? '本地地图数据终端' : '地图与资料工作区'}</small>
          </span>
        </div>

        <nav id="app-primary-nav" className="primary-nav" aria-label="主导航">
          {theme === 'minimal' ? <>
          <span className="nav-section-label">数据资料</span>{renderRoutes(dataRoutes)}
          <span className="nav-section-label nav-section-secondary">系统工具</span>
          {renderRoutes(utilityRoutes)}
          </> : theme === 'technology' ? <><section className="tech-nav-module"><header><Activity size={13} />数据系统<span className="terminal-section-circuit" aria-hidden="true"><i /><i /><i /></span></header>{renderRoutes(dataRoutes)}</section><section className="tech-nav-module tech-nav-utilities"><header><HardDrive size={13} />系统工具<span className="terminal-section-circuit" aria-hidden="true"><i /><i /><i /></span></header>{renderRoutes(utilityRoutes)}</section></> : <><section className="fantasy-nav-volume"><header>馆藏卷册</header><div className="fantasy-chapter-tabs">{renderRoutes(dataRoutes)}</div></section><section className="fantasy-nav-volume"><header>附录与管理</header><div className="fantasy-chapter-tabs">{renderRoutes(utilityRoutes)}</div></section></>}

        </nav>

        <div className="sidebar-status">
          <span className="status-dot" aria-hidden="true" />
          <span><strong>{theme === 'anime' ? '馆藏' : 'LOCAL'}</strong> 本地数据库</span>
        </div>
      </aside>

      <div className="workspace">
        <header className="system-bar">
          <div className="system-context">
            <Activity size={16} aria-hidden="true" />
            <span>{theme === 'anime' ? '冒险档案馆' : theme === 'technology' ? '系统工作台' : '数据控制台'}</span>
            <i aria-hidden="true" />
            <strong>{activeLabel}</strong>
          </div>
          <div className="system-statuses">
            <span className="system-status">
              <HardDrive size={14} aria-hidden="true" />
              <small>版本仓库</small>
              <strong>{loading ? '同步中' : `${summary?.mapCount ?? 0} 个版本`}</strong>
            </span>
            <span className="system-status latest-map-status">
              <Clock3 size={14} aria-hidden="true" />
              <small>当前最新</small>
              <strong>{latestMap?.version || '暂无地图'}</strong>
              <em>{latestMap ? formatMapModifiedAt(latestMap.fileModifiedAt) : '未登记'}</em>
            </span>
            <span className="system-online" data-status={error ? 'error' : loading ? 'loading' : 'ready'}><i aria-hidden="true" />{loading ? '读取中' : error ? '需检查' : summary ? '数据就绪' : '待载入'}</span>
            <span className="window-controls" aria-label="窗口控制">
              <button
                aria-label="最小化窗口"
                onClick={() => void window.desktopApi.windowControls.minimize()}
                title="最小化"
                type="button"
              >
                <Minus size={15} aria-hidden="true" />
              </button>
              <button
                aria-label="最大化或还原窗口"
                onClick={() => void window.desktopApi.windowControls.toggleMaximize()}
                title="最大化或还原"
                type="button"
              >
                <Maximize2 size={13} aria-hidden="true" />
              </button>
              <button
                className="window-close-button"
                aria-label="关闭窗口"
                onClick={() => void window.desktopApi.windowControls.close()}
                title="关闭"
                type="button"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </span>
          </div>
        </header>
        <main className="main-content" ref={content}>
          {activeRoute !== 'home' && <ExperienceContext route={activeRoute} label={activeLabel} number={String(appRoutes.findIndex((route) => route.id === activeRoute) + 1).padStart(2, '0')} theme={theme} onHome={() => onNavigate('home')} />}
          {children}
        </main>
      </div>
      <InterfaceLayer />
    </div>
  );
}
