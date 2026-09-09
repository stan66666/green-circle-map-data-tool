import { useState, type ReactNode } from 'react';
import { Activity, BookOpen, Clock3, Cpu, Database, HardDrive, Maximize2, Minus, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';

import { appRoutes, type RouteId } from '@/app/routes.js';
import { useMapsStore } from '@/modules/maps/store/maps-store.js';
import { formatMapModifiedAt } from '@/modules/maps/utils/map-display.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { ThemeMotionLayer } from './ThemeMotionLayer.js';

interface AppShellProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  children: ReactNode;
}

export function AppShell({ activeRoute, onNavigate, children }: AppShellProps) {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const motionPreference = useInterfaceSettingsStore((state) => state.motionPreference);
  const summary = useMapsStore((state) => state.summary);
  const loading = useMapsStore((state) => state.loading);
  const [navigationExpanded, setNavigationExpanded] = useState(false);
  const [animeNavigationExpanded, setAnimeNavigationExpanded] = useState(true);
  const isNavigationExpanded = theme === 'anime' ? animeNavigationExpanded : navigationExpanded;
  const latestMap = summary?.recentMaps[0];
  const activeLabel = appRoutes.find((route) => route.id === activeRoute)?.label ?? '数据仓库';
  const dataRoutes = theme === 'anime'
    ? appRoutes.filter((route) => route.id === 'home' || route.id === 'maps')
    : appRoutes.slice(0, 8);
  const utilityRoutes = appRoutes.slice(8);
  const visibleRoutes = [...dataRoutes, ...utilityRoutes];

  const renderRoutes = (routes: typeof appRoutes) =>
    routes.map((route) => {
      const Icon = route.icon;
      return (
        <button
          className={activeRoute === route.id ? 'nav-button is-active' : 'nav-button'}
          data-route={route.id}
          key={route.id}
          onClick={() => onNavigate(route.id)}
          type="button"
          aria-current={activeRoute === route.id ? 'page' : undefined}
          aria-label={route.label}
          title={route.label}
        >
          <Icon size={18} aria-hidden="true" />
          <span>{route.label}</span>
          {theme === 'anime' && <small className="nav-chapter" aria-hidden="true">{String(visibleRoutes.indexOf(route) + 1).padStart(2, '0')}</small>}
          {activeRoute === route.id && <i aria-hidden="true" />}
        </button>
      );
    });

  return (
    <div
      className={`app-shell route-${activeRoute} theme-${theme}`}
      data-motion={motionPreference}
      data-theme={theme}
      data-nav-expanded={isNavigationExpanded}
    >
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            {theme === 'anime' ? <BookOpen size={21} /> : theme === 'technology' ? <Cpu size={21} /> : <Database size={21} strokeWidth={2} />}
          </span>
          <span>
            <strong>绿色循环圈</strong>
            <small>{theme === 'anime' ? '冒险资料簿' : '无聊的小工具'}</small>
          </span>
        </div>

        {theme !== 'minimal' && <button className="navigation-toggle" type="button" onClick={() => {
          if (theme === 'anime') setAnimeNavigationExpanded((value) => !value);
          else setNavigationExpanded((value) => !value);
        }} aria-label={isNavigationExpanded ? '收起导航' : '展开导航'} aria-expanded={isNavigationExpanded} aria-controls="app-primary-nav" title={isNavigationExpanded ? '收起导航' : '展开导航'}>
          {isNavigationExpanded ? <PanelLeftClose size={18} aria-hidden="true" /> : <PanelLeftOpen size={18} aria-hidden="true" />}
          <span>{theme === 'anime' && !isNavigationExpanded ? '展开导航' : '收起导航'}</span>
        </button>}

        <nav id="app-primary-nav" className="primary-nav" aria-label="主导航">
          <span className="nav-section-label">{theme === 'anime' ? '快捷导航' : '数据仓库'}</span>
          {renderRoutes(dataRoutes)}
          <span className="nav-section-label nav-section-secondary">系统工具</span>
          {renderRoutes(utilityRoutes)}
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
          <ThemeMotionLayer
            activeRoute={activeRoute}
            motionPreference={motionPreference}
            theme={theme}
          />
          {children}
        </main>
      </div>
    </div>
  );
}
