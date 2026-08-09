import type { ReactNode } from 'react';
import { Activity, Clock3, Database, HardDrive, Maximize2, Minus, X } from 'lucide-react';

import { appRoutes, type RouteId } from '@/app/routes.js';
import { useMapsStore } from '@/modules/maps/store/maps-store.js';
import { formatMapModifiedAt } from '@/modules/maps/utils/map-display.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { TechnologyParticleField } from './TechnologyParticleField.js';

interface AppShellProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  children: ReactNode;
}

export function AppShell({ activeRoute, onNavigate, children }: AppShellProps) {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const summary = useMapsStore((state) => state.summary);
  const loading = useMapsStore((state) => state.loading);
  const latestMap = summary?.recentMaps[0];
  const activeLabel = appRoutes.find((route) => route.id === activeRoute)?.label ?? '数据仓库';
  const dataRoutes = appRoutes.slice(0, 7);
  const utilityRoutes = appRoutes.slice(7);

  const renderRoutes = (routes: typeof appRoutes, indexOffset = 0) =>
    routes.map((route, routeIndex) => {
      const Icon = route.icon;
      return (
        <button
          className={activeRoute === route.id ? 'nav-button is-active' : 'nav-button'}
          data-route={route.id}
          data-tech-index={String(indexOffset + routeIndex + 1).padStart(2, '0')}
          key={route.id}
          onClick={() => onNavigate(route.id)}
          type="button"
          aria-current={activeRoute === route.id ? 'page' : undefined}
        >
          <Icon size={18} aria-hidden="true" />
          <span>{route.label}</span>
          {activeRoute === route.id && <i aria-hidden="true" />}
        </button>
      );
    });

  return (
    <div className={`app-shell route-${activeRoute} theme-${theme}`} data-theme={theme}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Database size={21} strokeWidth={2} />
          </span>
          <span>
            <strong>绿色循环圈</strong>
            <small>无聊的小工具</small>
          </span>
        </div>

        <nav className="primary-nav" aria-label="主导航">
          <span className="nav-section-label">数据仓库</span>
          {renderRoutes(dataRoutes)}
          <span className="nav-section-label nav-section-secondary">系统工具</span>
          {renderRoutes(utilityRoutes, dataRoutes.length)}
        </nav>

        <div className="sidebar-status">
          <span className="status-dot" aria-hidden="true" />
          <span><strong>LOCAL</strong> 本地数据库</span>
        </div>
      </aside>

      <div className="workspace">
        <header className="system-bar">
          <div className="system-context">
            <Activity size={16} aria-hidden="true" />
            <span>数据控制台</span>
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
            <span className="system-online"><i aria-hidden="true" />数据就绪</span>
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
        <main className="main-content">
          {theme === 'technology' && (
            <>
              <TechnologyParticleField />
              <div className="technology-global-hud" aria-hidden="true">
                <span className="technology-hud-corner technology-hud-corner-top" />
                <span className="technology-hud-corner technology-hud-corner-bottom" />
                <span className="technology-hud-axis" />
                <span className="technology-hud-reticle"><i /></span>
                <div className="technology-hud-readout">
                  <small>ACTIVE SECTOR</small>
                  <strong>{activeRoute.replaceAll('-', ' / ').toUpperCase()}</strong>
                  <span>{String(summary?.mapCount ?? 0).padStart(2, '0')} ARCHIVE NODES</span>
                </div>
              </div>
            </>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
