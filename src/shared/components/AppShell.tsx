import {useEffect,useRef,type ReactNode} from 'react';
import {Activity,Database,Maximize2,Minus,X} from 'lucide-react';
import {appRoutes,type RouteId} from '@/app/routes.js';
import {useMapsStore} from '@/modules/maps/store/maps-store.js';
import {useInterfaceSettingsStore} from '@/modules/settings/store/interface-settings-store.js';
import {InterfaceLayer} from './InterfaceLayer.js';
import {ThemeEmblem} from './ThemeEmblem.js';
import {useWorkbenchTasks,WorkbenchTaskTray} from './WorkbenchTasks.js';

const groups:{label:string;routes:RouteId[]}[]=[
 {label:'工作区',routes:['home','maps','comparison']},
 {label:'资料库',routes:['growth-towers','hero-towers','classified-towers','monsters','pets']},
 {label:'工具',routes:['import-export','backup','settings']},
];
interface AppShellProps{activeRoute:RouteId;onNavigate:(route:RouteId)=>void;children:ReactNode}
export function AppShell({activeRoute,onNavigate,children}:AppShellProps){
 const content=useRef<HTMLElement>(null);
 const theme=useInterfaceSettingsStore(state=>state.theme),motion=useInterfaceSettingsStore(state=>state.motionPreference);
 const loading=useMapsStore(state=>state.loading),error=useMapsStore(state=>state.error);
 const tasks=useWorkbenchTasks();
 const label=appRoutes.find(route=>route.id===activeRoute)?.label??'地图工作台';
 useEffect(()=>{content.current?.scrollTo?.({top:0,behavior:'instant'});},[activeRoute]);
 return <div className={`app-shell workbench route-${activeRoute} theme-${theme}`} data-theme={theme} data-motion={motion}>
  <header className="workbench-topbar">
   <div className="workbench-brand" data-window-drag-region>
    <span className="workbench-emblem" aria-hidden="true">{theme==='technology'?<svg viewBox="0 0 40 40" fill="none"><circle cx="20" cy="20" r="15"/><circle cx="20" cy="20" r="9"/><path d="M20 2v9M20 29v9M2 20h9M29 20h9"/><circle cx="20" cy="20" r="2" fill="currentColor"/></svg>:<ThemeEmblem theme={theme}/>}</span>
    <strong>绿色循环圈</strong>
   </div>
   <div className="workbench-location" data-window-drag-region><span>{theme==='anime'?'冒险档案馆':theme==='technology'?'地图工作台':'本地工作区'}</span><i aria-hidden="true"/><strong>{label}</strong></div>
   <button type="button" className="workbench-task-entry" onClick={()=>onNavigate(tasks.tasks.find(task=>['running','queued'].includes(task.status.state))?.route??'import-export')}><Activity size={15}/>{tasks.activeCount?`${tasks.activeCount} 项后台任务`:loading?'读取地图库':error?'资料需检查':'任务中心'}</button>
   <div className="workbench-window-controls" aria-label="窗口控制">
    <button type="button" aria-label="最小化窗口" title="最小化" onClick={()=>void window.desktopApi.windowControls.minimize()}><Minus size={16}/></button>
    <button type="button" aria-label="最大化或还原窗口" title="最大化或还原" onClick={()=>void window.desktopApi.windowControls.toggleMaximize()}><Maximize2 size={14}/></button>
    <button type="button" className="workbench-window-close" aria-label="关闭窗口" title="关闭" onClick={()=>void window.desktopApi.windowControls.close()}><X size={17}/></button>
   </div>
  </header>
  <aside className="workbench-sidebar">
   <nav id="app-primary-nav" className="workbench-nav" aria-label="主导航">{groups.map(group=><section className="workbench-nav-group" key={group.label}><h2>{group.label}</h2>{group.routes.map(id=>{const route=appRoutes.find(route=>route.id===id)!;const Icon=route.icon;return <button type="button" className="workbench-nav-link" key={id} data-route={id} aria-label={route.label} aria-current={activeRoute===id?'page':undefined} title={route.label} onClick={()=>onNavigate(id)}><Icon size={18}/><span>{route.label}</span>{activeRoute===id&&<i aria-hidden="true"/>}</button>;})}</section>)}</nav>
   <div className="workbench-local"><Database size={14}/><span>本地地图资料</span><i aria-hidden="true"/></div>
  </aside>
  <div className="workbench-workspace">
   {theme==='technology'&&<div className="workbench-decoration" aria-hidden="true"><svg className="workbench-orbits" viewBox="0 0 600 600" fill="none" aria-hidden="true"><g className="workbench-orbit-lines"><circle cx="300" cy="300" r="220"/><circle cx="300" cy="300" r="192" strokeDasharray="2 18"/><path d="M80 300h85M435 300h85M300 80v85M300 435v85"/><ellipse cx="300" cy="300" rx="270" ry="104" transform="rotate(-32 300 300)"/></g></svg></div>}
   <main className="workbench-content" ref={content}>{children}</main>
   <WorkbenchTaskTray tasks={tasks.tasks} error={tasks.error} onNavigate={onNavigate} onCancel={task=>void tasks.cancel(task)} onDismiss={tasks.dismiss}/>
  </div>
  <InterfaceLayer/>
 </div>;
}
