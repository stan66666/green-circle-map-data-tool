import { useState } from 'react';
import { ArrowRight, ArrowLeftRight, Boxes, Bug, Clock3, Database, Gamepad2, Map, PawPrint, Shield, Swords } from 'lucide-react';
import type { RouteId } from '@/app/routes.js';
import { useAppStore } from '@/app/store/app-store.js';
import { NeuralOrb } from '@/shared/components/NeuralOrb.js';
import { HomeGameDialog } from '../components/HomeGameDialog.js';
import { useMapsStore } from '../store/maps-store.js';
import { formatMapModifiedAt } from '../utils/map-display.js';

const modules = [
  { route: 'growth-towers', name: '成长塔', detail: '成长等级与中文技能档案', icon: Shield },
  { route: 'hero-towers', name: '英雄塔', detail: '英雄属性、技能与原始资料', icon: Swords },
  { route: 'classified-towers', name: '分类塔', detail: '分类条目、等级参数与关联机制', icon: Boxes },
  { route: 'monsters', name: '怪物', detail: '波次、属性与能力记录', icon: Bug },
  { route: 'pets', name: '宠物', detail: '伙伴天赋、成长与联动档案', icon: PawPrint },
  { route: 'comparison', name: '版本对比', detail: '版本变化、来源与待确认记录', icon: ArrowLeftRight },
] satisfies { route: RouteId; name: string; detail: string; icon: typeof Shield }[];

export function NeuralHomePage() {
  const summary = useMapsStore(s => s.summary);
  const loading = useMapsStore(s => s.loading);
  const error = useMapsStore(s => s.error);
  const refresh = useMapsStore(s => s.refresh);
  const navigate = useAppStore(s => s.setActiveRoute);
  const [selected, setSelected] = useState(0);
  const [gameOpen, setGameOpen] = useState(false);
  const module = modules[selected];
  const Icon = module.icon;
  const latest = summary?.recentMaps[0];
  const count = (value: number | undefined) => loading || !summary ? '--' : value ?? 0;
  return <section className="page neural-home" aria-busy={loading}>
    <header className="neural-page-intro"><div><p>绿色循环圈 / 本地档案</p><h1>从地图，连接每一份档案。</h1></div><button className="button button-secondary" type="button" onClick={() => navigate('maps')}><Map size={15} />管理地图库<ArrowRight size={14} /></button></header>
    {error && <div className="page-error" role="alert"><span>{error}</span><button type="button" className="button" onClick={() => void refresh()}>重试</button></div>}
    <div className="neural-home-workspace">
      <div className="neural-home-canvas" aria-label="资料模块导航">
        <svg className="neural-home-links" viewBox="0 0 760 600" preserveAspectRatio="none" aria-hidden="true">
          {modules.map((m,i) => <path key={m.route} className={selected===i?'is-selected':''} d={`M182 275 C340 275, 330 ${100+i*80}, 480 ${100+i*80}`} />)}
          <path className="neural-signal-flow" pathLength={1000} d={`M182 275 C340 275, 330 ${100+selected*80}, 480 ${100+selected*80}`} />
          <path className="neural-root-link" d="M40 275 L175 275" />
        </svg>
        <div className="neural-home-origin"><NeuralOrb /><span>绿色循环圈</span><small>地图 · 对象 · 版本</small><div className="neural-origin-count"><b>{count(summary?.mapCount)}</b><span>地图版本</span></div></div>
        <nav className="neural-home-nodes" aria-label="对象模块">
          {modules.map((m,i) => {const NodeIcon=m.icon;return <button className="neural-module-node" type="button" aria-label={`查看${m.name}`} data-module={m.route} key={m.route} aria-pressed={selected===i} onClick={() => setSelected(i)} onDoubleClick={() => navigate(m.route)}><i className="neural-node-light" aria-hidden="true" /><NodeIcon size={17} aria-hidden="true" /><span><strong>{m.name}</strong><small>{m.detail}</small></span></button>;})}
        </nav>
        <div className="neural-canvas-signature"><span>GREEN CIRCLE</span><small>LOCAL ARCHIVE</small></div>
        <span className="neural-canvas-hint">选择节点以浏览资料</span>
      </div>
      <aside className="neural-home-inspector">
        <header><span>当前档案</span><span className="neural-local-label"><i />本地资料</span></header>
        <section className="neural-selected-module"><span className="neural-panel-icon"><Icon size={20} /></span><p>对象模块</p><h2>{module.name}</h2><p>{module.detail}</p><button className="button button-primary" type="button" onClick={() => navigate(module.route)}>打开{module.name}<ArrowRight size={15} /></button></section>
        <section className="archive-current-version neural-map-context"><small><Database size={13} />最新地图</small><strong>{latest?.version || (loading ? '--' : '暂无地图')}</strong><span title={latest?.name}>{latest?.name || '添加地图后开始浏览档案'}</span><span className="neural-readiness" data-status={error?'error':loading?'loading':summary?'ready':'empty'}>{error?'需检查':loading?'读取中':summary?'数据就绪':'待载入'}</span></section>
        <dl className="neural-summary"><div><dt>地图总数</dt><dd>{count(summary?.mapCount)}</dd></div><div><dt>成长塔</dt><dd>{count(summary?.growthTowerCount)}</dd></div><div><dt>英雄塔</dt><dd>{count(summary?.heroTowerCount)}</dd></div></dl>
        <section className="neural-recent" aria-label="最近地图版本"><h3><Clock3 size={13} />最近版本</h3>{summary?.recentMaps.slice(0,3).map(map=><button type="button" key={map.id} onClick={()=>navigate('maps')}><i aria-hidden="true" /><span><strong>{map.version || '未填写版本'}</strong><small>{formatMapModifiedAt(map.fileModifiedAt)}</small></span><ArrowRight size={12} /></button>)}{!summary?.recentMaps.length && <p>{loading?'正在读取版本…':'暂无地图版本'}</p>}</section>
        <footer><button className="button button-secondary" type="button" onClick={()=>navigate(latest?'comparison':'maps')}>{latest?'进入数据对比':'添加地图'}<ArrowRight size={14} /></button></footer>
      </aside>
    </div>
    <footer className="neural-home-footer"><span>地图数据小工具 <small>孤独的菜鸟</small></span><button type="button" onClick={()=>setGameOpen(true)} aria-label="打开贪吃蛇小游戏"><Gamepad2 size={15} />休息片刻 · 贪吃蛇</button></footer>
    {gameOpen && <HomeGameDialog onClose={()=>setGameOpen(false)} />}
  </section>;
}
