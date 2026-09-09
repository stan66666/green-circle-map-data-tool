import { Feather, Map, NotebookText, Shield, Swords } from 'lucide-react';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

import { HomeThemePlayground } from '../components/HomeThemePlayground.js';
import { ArchiveHomePage } from './ArchiveHomePage.js';
import { useMapsStore } from '../store/maps-store.js';

export function HomePage() {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const summary = useMapsStore((state) => state.summary);
  const loading = useMapsStore((state) => state.loading);
  const error = useMapsStore((state) => state.error);

  const metrics = [
    { label: '地图总数', value: summary?.mapCount ?? 0, icon: Map, tone: 'green', code: 'MAP' },
    { label: '成长塔', value: summary?.growthTowerCount ?? 0, icon: Shield, tone: 'gold', code: 'GROWTH' },
    { label: '英雄塔', value: summary?.heroTowerCount ?? 0, icon: Swords, tone: 'red', code: 'HERO' },
  ];
  if (theme !== 'minimal') return <ArchiveHomePage theme={theme} />;

  return (
    <section className="page home-page">
      <header className="page-header home-header">
        <div>
          <p className="page-kicker">DATA WAREHOUSE / 本地数据仓库</p>
          <h1>绿色循环圈地图数据管理</h1>
          <p className="page-description">塔、技能与怪物版本数据已接入本地仓库</p>
        </div>
      </header>

      {error && <div className="page-error" role="alert">{error}</div>}

      <dl className="metric-grid" aria-busy={loading}>
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <div className="metric-card" key={metric.label}>
              <small className="metric-code">{metric.code}</small>
              <span className={`metric-icon metric-${metric.tone}`} aria-hidden="true">
                <Icon size={19} />
              </span>
              <span>
                <dt>{metric.label}</dt>
                <dd>{metric.value}</dd>
              </span>
            </div>
          );
        })}
      </dl>

      <HomeThemePlayground />

      <div className="home-ambient-outro" aria-hidden="true">
        <span className="home-ambient-plane" />
        <span className="home-ambient-trace home-ambient-trace-one" />
        <span className="home-ambient-trace home-ambient-trace-two" />
        <span className="home-ambient-node home-ambient-node-one" />
        <span className="home-ambient-node home-ambient-node-two" />
        <span className="home-ambient-node home-ambient-node-three" />
        <span className="home-ambient-mark" />
      </div>

      <section className="warehouse-status-band project-intro-band" aria-label="软件简介">
        <span className="warehouse-radar project-intro-icon" aria-hidden="true">
          <NotebookText size={21} />
        </span>
        <div className="project-intro-copy">
          <small>关于这个小工具</small>
          <strong>闲着无聊做来玩的地图数据小工具</strong>
          <span>
            <span className="project-intro-highlight-text">
              用来整理绿色循环圈不同版本里的塔、技能和怪物变化，方便自己研究，也方便和朋友聊聊。希望它一直留在玩家的小圈子里，简单、好用就够了。
            </span>
          </span>
        </div>
        <span className="warehouse-ready project-signature"><Feather size={15} />孤独的菜鸟</span>
      </section>
    </section>
  );
}
