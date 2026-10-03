import { Children, cloneElement, isValidElement, type HTMLAttributes, type ReactElement, type ReactNode } from 'react';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

type Slot = ReactElement<{ children?: ReactNode; className?: string; 'data-change-tone'?: string }>;
const elements = (children: ReactNode) => Children.toArray(children).filter(isValidElement) as Slot[];

export function ModuleHeader({ children, chapter, ...props }: HTMLAttributes<HTMLElement> & { chapter: string }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const [identity, ...commands] = Children.toArray(children);
  if (theme === 'minimal') return <header {...props}>{children}</header>;
  return theme === 'technology'
    ? <header {...props} data-header-presentation="terminal"><div className="terminal-module-title"><span className="terminal-module-label">{chapter}</span>{identity}</div><div className="terminal-module-commands">{commands}</div></header>
    : <header {...props} data-header-presentation="chapter"><div className="chapter-title-leaf"><span className="chapter-title-tab">{chapter}</span>{identity}</div><div className="chapter-reading-context">{commands}</div></header>;
}

export function ClassificationCard({ children }: { children: ReactNode }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const [heading, body, skills] = Children.toArray(children);
  if (theme === 'minimal') return <article className="classified-tower-card">{children}</article>;
  return theme === 'technology'
    ? <article className="classified-tower-card tech-classification-module"><div className="classification-context">{heading}{body}</div><div className="classification-workspace">{skills}</div></article>
    : <article className="classified-tower-card fantasy-classification-scroll"><div className="classification-scroll-heading">{heading}</div><div className="classification-scroll-leaves"><aside>{body}</aside><div>{skills}</div></div></article>;
}

/** Presentation slots only: the caller retains filtering, values and handlers. */
export function CatalogSurface({ children, entries, category }: { children: ReactNode; entries: { id: string; name: string }[]; category: string }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  if (theme === 'minimal') return <>{children}</>;
  if (theme === 'technology') return <div className="tech-catalog-console">
    <aside className="tech-object-index"><header>对象索引 <b>{entries.length}</b></header><nav aria-label={`${category}对象索引`}>{entries.map((entry, i) => <button type="button" key={entry.id} onClick={() => document.querySelectorAll<HTMLElement>('.tower-model-item')[i]?.querySelector('button')?.focus()}>{entry.name}</button>)}</nav></aside>
    <div className="tech-object-array"><header><strong>{category === '英雄塔' ? '角色实体阵列' : '成长对象阵列'}</strong><span>选择对象以读取属性与技能</span></header>{children}</div>
  </div>;
  return <div className={`fantasy-catalog-book fantasy-catalog-${category === '英雄塔' ? 'hero' : 'growth'}`}>
    <aside className="fantasy-volume-cover"><span>绿色循环圈 · 图鉴馆</span><h2>{category === '英雄塔' ? '角色档案卷' : '实体图鉴册'}</h2><p>按形象寻访，打开条目阅读技能与来源。</p><strong>{entries.length} 座收录</strong></aside>
    <div className="fantasy-volume-pages">{children}</div>
  </div>;
}

/** Table cells remain owned by shared comparison logic. Different reading surfaces
 * consume those slots without recalculating values, status or semantics. */
export function ReviewTable({ children, className }: { children: ReactNode; className?: string }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  if (theme === 'minimal') return <table className={className}>{children}</table>;
  const sections = elements(children);
  const headings = elements(elements(sections.find(s => s.type === 'thead')?.props.children)[0]?.props.children);
  const rows = elements(sections.find(s => s.type === 'tbody')?.props.children);
  return <div className={theme === 'technology' ? 'tech-review-stream' : 'fantasy-revision-leaves'}>
    {rows.map((row, index) => <article key={row.key ?? index} className={row.props.className} data-change-tone={row.props['data-change-tone']}>
      {theme === 'technology' ? <><header className="review-record-caption">变化记录 <span>字段 / 证据 / 结果</span></header><dl>{elements(row.props.children).map((cell, i) => {
        const label = headings[i]?.props.children;
        const role = typeof label === 'string' ? label.startsWith('旧值') ? 'old' : label.startsWith('新值') ? 'new' : label === '变化幅度' ? 'result' : 'context' : 'context';
        return <div className={`review-field review-field-${i}`} data-review-role={role} key={i}><dt>{label}</dt><dd>{cell.props.children}</dd></div>;
      })}</dl></>
        : <><header className="revision-leaf-caption">修订记录</header><div className="revision-leaf-body">{elements(row.props.children).map((cell, i) => <section className={`revision-field revision-field-${i}`} key={i}><small>{headings[i]?.props.children}</small><div>{cell.props.children}</div></section>)}</div></>}
    </article>)}
  </div>;
}

export function SupplementReview({ children, ...props }: HTMLAttributes<HTMLDivElement> & { 'data-change-tone'?: string }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  if (theme === 'minimal') return <div {...props}>{children}</div>;
  const [subject, field, values] = elements(children);
  const [oldValue, , newValue] = elements(values?.props.children);
  return <div {...props} data-supplement-presentation={theme}>
    <header className="supplement-record-context">{subject}{field}</header>
    {theme === 'technology' ? <section className="supplement-evidence-track"><div><small>旧值</small>{oldValue}</div><div><small>新值</small>{newValue}</div></section>
      : <section className="supplement-revision-spread"><div><small>旧档</small>{oldValue}</div><div><small>新档</small>{newValue}</div></section>}
  </div>;
}

export function DossierLayout({ children }: { children: ReactNode }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const [overview, skills] = elements(children);
  if (theme === 'minimal') return <div className="profile-command-layout">{children}</div>;
  if (theme === 'technology') {
    const overviewSlots = elements(overview?.props.children);
    const outline = overviewSlots.find(s => s.props.className === 'profile-skill-outline');
    const identity = overview && cloneElement(overview, {}, overviewSlots.filter(s => s !== outline));
    return <div className="tech-dossier-workspace"><aside className="tech-identity-station"><div className="dossier-slot-label">对象上下文 / 基础参数</div>{identity}</aside><main className="tech-skill-station"><div className="dossier-slot-label">技能工作区 / 等级参数</div>{skills}</main><aside className="tech-skill-navigation"><div className="dossier-slot-label">技能定位</div>{outline}</aside></div>;
  }
  return <div className="fantasy-dossier-spread"><aside className="fantasy-identity-leaf"><div className="dossier-slot-label">身份页 · 基础档案</div>{overview}</aside><main className="fantasy-skill-leaf"><div className="dossier-slot-label">技能卷 · 机制与来源</div>{skills}</main></div>;
}

export function CreatureCard({ children, className }: { children: ReactNode; className: string }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const [heading, ...body] = Children.toArray(children);
  if (theme === 'minimal') return <article className={className}>{children}</article>;
  return theme === 'technology'
    ? <article className={`${className} tech-creature-node`}><div className="creature-node-identity">{heading}</div><div className="creature-node-data">{body}</div></article>
    : <article className={`${className} fantasy-bestiary-leaf`}><div className="bestiary-leaf-tab">怪物图鉴</div>{heading}<div className="bestiary-leaf-notes">{body}</div></article>;
}

export function CompanionLayout({ children }: { children: ReactNode }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const slots = Children.toArray(children);
  if (theme === 'minimal') return <article className="pet-profile">{children}</article>;
  if (theme === 'technology') return <article className="pet-profile tech-companion-network"><div className="companion-identity-node">{slots[0]}{slots[1]}</div><div className="companion-ability-node">{slots[2]}{slots[4]}</div><div className="companion-relation-node">{slots[3]}</div></article>;
  return <article className="pet-profile fantasy-companion-dossier"><div className="companion-identity-leaf">{slots[0]}{slots[1]}</div><div className="companion-story-leaf">{slots.slice(2)}</div></article>;
}
