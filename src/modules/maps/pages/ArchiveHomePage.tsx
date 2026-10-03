import { ArchiveStage } from '@/shared/components/ArchiveStage.js';
import { CommandMenu } from '@/shared/components/CommandMenu.js';
import { useState } from 'react';
import {
  ArrowRight, ArrowUpRight, ArrowLeftRight, BookOpen, Boxes, Bug, Clock3,
  Database, Feather, Gamepad2, Map, PawPrint, Shield, Swords,
} from 'lucide-react';
import type { RouteId } from '@/app/routes.js';
import { useAppStore } from '@/app/store/app-store.js';
import { HomeGameDialog } from '../components/HomeGameDialog.js';
import { useMapsStore } from '../store/maps-store.js';
import { formatMapModifiedAt } from '../utils/map-display.js';

const library = [
  { route: 'growth-towers', name: '成长塔', detail: '成长与技能', icon: Shield },
  { route: 'hero-towers', name: '英雄塔', detail: '英雄与天赋', icon: Swords },
  { route: 'classified-towers', name: '分类塔', detail: '分类与等级', icon: Boxes },
  { route: 'monsters', name: '怪物', detail: '波次与能力', icon: Bug },
  { route: 'pets', name: '宠物', detail: '天赋与联动', icon: PawPrint },
  { route: 'comparison', name: '版本对比', detail: '改动与证据', icon: ArrowLeftRight },
] satisfies { route: RouteId; name: string; detail: string; icon: typeof Shield }[];

export function ArchiveHomePage({ theme }: { theme: 'minimal' | 'anime' | 'technology' }) {
  const summary = useMapsStore((state) => state.summary);
  const loading = useMapsStore((state) => state.loading);
  const error = useMapsStore((state) => state.error);
  const refresh = useMapsStore((state) => state.refresh);
  const navigate = useAppStore((state) => state.setActiveRoute);
  const [gameOpen, setGameOpen] = useState(false);
  const latestMap = summary?.recentMaps[0];
  const anime = theme === 'anime';
  const technology = theme === 'technology';
  const orderedLibrary = theme === 'minimal'
    ? [library[5], ...library.slice(0, 5)]
    : library;
  const value = (count: number | undefined) => loading || !summary ? '--' : count ?? 0;

  return (
    <section className={`page archive-home archive-home-${theme}`} aria-busy={loading}>
      <ArchiveStage theme={theme} identity={
<div className="archive-cover-copy">
          <p className="archive-eyebrow"><BookOpen size={15} aria-hidden="true" />{anime ? '冒险资料簿' : technology ? '地图数据档案库' : '本地版本工作区'}</p>
          <h1><span>绿色循环圈</span><span className="archive-cover-subtitle">{anime ? '从地图出发，探索每一份档案' : technology ? '地图、对象与版本证据' : '整理地图，读懂版本变化'}</span></h1>
          <span className="archive-cover-edition">{latestMap?.version || (loading ? '正在读取地图库' : '本地地图库')}</span>
        </div>
      } actions={
<div className="cover-actions"><button type="button" className="button button-primary" onClick={() => navigate('maps')}><Map size={16} />{anime ? '打开地图卷宗' : '管理地图库'}<ArrowRight size={15} /></button><button type="button" className="button button-secondary" onClick={() => navigate('growth-towers')}>浏览成长塔</button></div>
      } status={
<div className="archive-cover-meta" aria-label="当前档案状态">
          <span>版本<strong>{latestMap?.version || '--'}</strong></span>
          <span>地图<strong>{value(summary?.mapCount)}</strong></span>
          <span>状态<strong>{loading ? '读取中' : error ? '需检查' : '已就绪'}</strong></span>
        </div>
      } />

      {error && <div className="page-error archive-error" role="alert"><span>{error}</span><button className="button" type="button" onClick={() => void refresh()}>重试</button></div>}

      <div className="archive-workspace">
        <section className="archive-library" aria-labelledby="archive-library-title">
          <header className="archive-section-heading"><h2 id="archive-library-title">{anime ? '探索图鉴' : technology ? '对象模块' : '资料索引'}</h2><span>{anime ? '塔 / 怪物 / 宠物' : '6 个模块'}</span></header>
          <div className="archive-module-grid">
            {orderedLibrary.map(({ route, name, detail, icon: Icon }, index) => (
              <button
                type="button"
                className="archive-module"
                data-module={route}
                data-hierarchy={theme === 'minimal' ? index === 0 ? 'primary' : index <= 2 ? 'secondary' : 'supporting' : undefined}
                key={route}
                onClick={() => navigate(route)}
                aria-label={`查看${name}`}
              >
                {anime && <span className="theme-effect theme-effect-paper" aria-hidden="true" />}
                <span className="theme-effect theme-effect-module" aria-hidden="true" />
                <span className="archive-module-icon"><Icon size={25} strokeWidth={1.6} aria-hidden="true" /></span>
                <span className="archive-module-copy"><strong>{name}</strong><small>{detail}</small></span><span className="archive-module-caption">{anime ? '图鉴条目' : technology ? '对象资料 / 打开模块' : '浏览资料'}</span>
                <ArrowUpRight className="archive-module-arrow" size={17} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        <section className="archive-latest" aria-labelledby="archive-latest-title">
          {anime && <span className="theme-effect theme-effect-paper" aria-hidden="true" />}
          <span className="theme-effect theme-effect-library" aria-hidden="true" />
          <header className="archive-section-heading"><h2 id="archive-latest-title"><Database size={16} aria-hidden="true" />{anime ? '当前卷宗' : '当前地图库'}</h2><span>本地资料</span></header>
          <div className="archive-current-version">
            <small>最新地图</small>
            <strong>{latestMap?.version || (loading ? '--' : '暂无地图')}</strong>
            <span title={latestMap?.name}>{latestMap?.name || '尚未添加地图'}</span>
          </div>
          <dl className="archive-counts">
            <div><dt>地图总数</dt><dd>{value(summary?.mapCount)}</dd></div>
            <div><dt>成长塔</dt><dd>{value(summary?.growthTowerCount)}</dd></div>
            <div><dt>英雄塔</dt><dd>{value(summary?.heroTowerCount)}</dd></div>
          </dl>
          <div className="archive-primary-command"><button className="button button-primary archive-primary-action" type="button" onClick={() => navigate(latestMap ? 'comparison' : 'maps')}>
            {latestMap ? <ArrowLeftRight size={17} aria-hidden="true" /> : <Map size={17} aria-hidden="true" />}
            {latestMap ? '进入数据对比' : '添加地图'}<ArrowRight size={17} aria-hidden="true" />
          </button><CommandMenu label="更多地图操作" items={[{ label: '地图管理', action: () => navigate('maps') }, { label: '解析检查', action: () => navigate('import-export') }, { label: '备份恢复', action: () => navigate('backup') }]} /></div>
        </section>
      </div>

      <section className="archive-versions" aria-labelledby="archive-versions-title">
        <header className="archive-section-heading">
          <h2 id="archive-versions-title"><Clock3 size={16} aria-hidden="true" />{anime ? '最近修订' : '最近版本'}</h2>
          <button className="button button-ghost archive-text-action" type="button" onClick={() => navigate('maps')}>管理地图库<ArrowRight size={15} aria-hidden="true" /></button>
        </header>
        {summary?.recentMaps.length ? (
          <div className="archive-version-table" role="table" aria-label="最近地图版本">
            <div className="archive-version-row archive-version-head" role="row"><span role="columnheader">版本</span><span role="columnheader">地图文件</span><span role="columnheader">地图修改时间</span></div>
            {summary.recentMaps.slice(0, 3).map((map, index) => (
              <div className="archive-version-row" role="row" key={map.id}>
                <span role="cell" className="archive-version-number"><span className="archive-version-node" aria-hidden="true" /><strong>{map.version || '未填写版本'}</strong>{index === 0 && <small>最新</small>}</span>
                <span role="cell" className="archive-version-name" title={map.name}>{map.name}</span>
                <span role="cell" className="archive-version-date">{formatMapModifiedAt(map.fileModifiedAt)}</span>
              </div>
            ))}
          </div>
        ) : <div className="archive-empty">{loading ? '正在读取地图版本…' : '还没有地图，添加后会在这里显示。'}</div>}
      </section>

      <section className="archive-about" aria-label="软件简介">
        <div className="archive-about-copy">
          <strong>闲着无聊做来玩的地图数据小工具</strong>
          <p className="project-intro-highlight-text">用来整理绿色循环圈不同版本里的塔、技能和怪物变化，方便自己研究，也方便和朋友聊聊。希望它一直留在玩家的小圈子里，简单、好用就够了。</p>
          <span className="archive-signature"><Feather size={13} aria-hidden="true" />孤独的菜鸟</span>
        </div>
        <button className="archive-game-entry" type="button" onClick={() => setGameOpen(true)} aria-label="打开贪吃蛇小游戏"><Gamepad2 size={23} aria-hidden="true" /><span><strong>贪吃蛇</strong><small>{anime ? '冒险间隙' : '休息片刻'}</small></span><ArrowUpRight size={16} aria-hidden="true" /></button>
      </section>
      {gameOpen && <HomeGameDialog onClose={() => setGameOpen(false)} />}
    </section>
  );
}
