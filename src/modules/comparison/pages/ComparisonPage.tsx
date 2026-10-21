import {SourceChangeResults,SourceChangePending} from './SourceChangeResults';
import type {ComparisonTaskStatus} from '../../../shared/types/task-status.js';
import { ModuleHeader } from '@/shared/components/ThemePresentation.js';
import { ReviewTable, SupplementReview } from '@/shared/components/ThemePresentation.js';
import { PolishSelect } from '@/shared/components/PolishSelect.js';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatGameDataText } from '../../../shared/utils/game-data-text.js';
import {
  ArrowDown,
  ArrowRight,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  ClipboardCheck,
  Database,
  Play,
  Minus,
  Plus,
  RefreshCw,
  SearchCheck,
  Shield,
  Swords,
  TriangleAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useStore } from 'zustand';

import { comparisonStore } from '../store/comparison-store.js';
import type {
  ClassifiedTowerComparisonCategoryId,
  ClassifiedTowerFieldChange,
  ComparableMapOption,
  MonsterFieldChange,
  PlayerFieldChange,
  PlayerChangeDirection,
  TowerComparisonStatus,
  AnnouncementAudit,
  AnnouncementCheckStatus,
  CommonFactDomainCoverageReport,
  MapComparisonReport,
  AnnouncementActualChange,
} from '../types/comparison.js';
import { matchesChange, filterChanges, filterSupplementalGroups, supplementalDisplayChange, type ChangeFilter } from '../utils/comparison-filters.js';
import { buildNewValueSegments } from '../utils/text-diff.js';
import { assessDataChange, assessmentNotes, type ChangeAssessment } from '../utils/change-assessment.js';
import {
  buildChangeMagnitude,
  classifyChangeDirection,
} from '../utils/change-magnitude.js';
import { buildMapDisplayLabel, formatMapModifiedAt } from '@/modules/maps/utils/map-display.js';
import { getTowerPortraitUrlByName } from '@/shared/components/towers/tower-portraits.js';

function TowerComparisonIdentity({
  towerName,
  category,
}: {
  towerName: string;
  category: '英雄塔' | '成长塔';
}) {
  const portraitUrl = getTowerPortraitUrlByName(towerName, category);
  const FallbackIcon = category === '英雄塔' ? Swords : Shield;
  return (
    <div className="tower-comparison-identity">
      <span className={`tower-comparison-avatar tower-comparison-avatar-${category === '英雄塔' ? 'hero' : 'growth'}`}>
        {portraitUrl ? (
          <img src={portraitUrl} alt={`${towerName}头像`} draggable="false" loading="lazy" />
        ) : (
          <FallbackIcon size={23} aria-label={`${towerName}头像未找到`} />
        )}
      </span>
      <div>
        <span>{category}</span>
        <h2>{towerName}</h2>
      </div>
    </div>
  );
}

function statusText(map: ComparableMapOption | undefined): string {
  if (!map) return '未选择';
  if (map.status === 'ready') return '解析完成';
  if (map.status === 'needs_review') return '数据需要确认';
  if (map.status === 'parsing') return '后台解析中';
  if (map.status === 'failed') return '解析失败';
  return '尚未解析';
}

function isComparableStatus(status: ComparableMapOption['status'] | undefined): boolean {
  return status === 'ready' || status === 'needs_review';
}

function changeStatusText(
  status: TowerComparisonStatus,
  changes: Array<{ direction: PlayerChangeDirection; assessment?: ChangeAssessment }> = [],
): string {
  const labels: Record<TowerComparisonStatus, string> = {
    added: '新增',
    removed: '删除',
    modified: '修改',
    uncertain: '待核对',
    unchanged: '无变化',
  };
  if (status === 'uncertain' && changes.length && changes.every(change => change.assessment === 'data_supplement')) return '资料补充';
  if (status === 'modified') {
    return directionText(summaryDirection(changes)) ?? '内容有变化';
  }
  return labels[status];
}

function summaryDirection(changes: Array<{ direction: PlayerChangeDirection }>): PlayerChangeDirection {
  const directions = new Set(changes.map((change) => change.direction));
  if (directions.has('mixed') || (directions.has('buff') && directions.has('nerf'))) return 'mixed';
  if (directions.has('buff')) return 'buff';
  if (directions.has('nerf')) return 'nerf';
  return 'neutral';
}

function monsterStatusText(status: 'added' | 'removed' | 'modified' | 'unchanged', changes: MonsterFieldChange[] = []): string {
  if (changes.length && changes.every(change => changeAssessment(change) === 'data_supplement')) return '资料补充';
  if (changes.length && changes.every(change => !isConfirmedChange(change))) return '待核对';
  return {
    added: '新增',
    removed: '删除',
    modified: '修改',
    unchanged: '无变化',
  }[status];
}

type DisplayChange =
  | PlayerFieldChange
  | MonsterFieldChange
  | ClassifiedTowerFieldChange;

function changeKind(change: DisplayChange): PlayerFieldChange['kind'] {
  return 'kind' in change && change.kind ? change.kind : 'modified';
}

function isConfirmedChange(change: DisplayChange): boolean {
  return changeAssessment(change) === 'confirmed_change';
}

function changeAssessment(change: DisplayChange): ChangeAssessment {
  return change.assessment ?? assessDataChange(change.oldValue, change.newValue, changeKind(change) === 'uncertain');
}

function changeDirection(change: DisplayChange): PlayerChangeDirection {
  if (!isConfirmedChange(change)) return 'neutral';
  if ('direction' in change) return change.direction;
  return classifyChangeDirection(change.oldValue, change.newValue, change.field);
}

function directionText(direction: PlayerChangeDirection): string | null {
  if (direction === 'buff') return '加强';
  if (direction === 'nerf') return '削弱';
  if (direction === 'mixed') return '有加强也有削弱';
  return null;
}

type ChangeTone = PlayerChangeDirection | 'added' | 'removed' | 'uncertain' | 'supplement';

function changeTone(change: DisplayChange): ChangeTone {
  if (changeAssessment(change) === 'data_supplement') return 'supplement';
  if (!isConfirmedChange(change)) return 'uncertain';
  const kind = changeKind(change);
  return kind === 'modified' ? changeDirection(change) : kind;
}

function ChangeBadge({ tone }: { tone: ChangeTone }) {
  const labels = {
    buff: '加强', nerf: '削弱', mixed: '有加强也有削弱', neutral: '内容有变化', unknown: '方向未确认',
    added: '新增', removed: '删除', uncertain: '待核对', supplement: '资料补充',
  };
  const Icon = {
    buff: TrendingUp, nerf: TrendingDown, mixed: ArrowLeftRight, neutral: ArrowRight, unknown: CircleHelp,
    added: Plus, removed: Minus, uncertain: CircleHelp, supplement: Database,
  }[tone];
  return (
    <strong className={`comparison-change-badge comparison-direction-${tone}`} data-change-tone={tone}>
      <Icon size={13} aria-hidden="true" />{labels[tone]}
    </strong>
  );
}

function compactMapLabel(map: ComparableMapOption): string {
  if (map.isInternalBaseline) return `内置数据基座 · ${map.version}`;
  return `${map.version || '版本待识别'}${map.isLatest ? '（最新地图）' : ''} · ${map.mapName}${map.isArchived ? ' · 历史保留' : ''}`;
}

function ReadableComparisonValue({ value: sourceValue, children }: { value: unknown; children?: ReactNode }) {
  const value = formatGameDataText(sourceValue == null ? '未记录（该侧无说明数据）' : typeof sourceValue === 'string' ? sourceValue : JSON.stringify(sourceValue) ?? '未记录（该侧无说明数据）');
  if (value.length <= 100) return <>{children ?? value}</>;
  return <div className="comparison-readable-value">
    <p>{value.slice(0, 100)}…</p>
    <details><summary>展开完整说明</summary><div className="comparison-complete-value">{children ?? value}</div></details>
  </div>;
}

// A label collision is not evidence that two independently sourced objects are duplicates.
function hasDistinctSourceObjects(change: DisplayChange, changes: DisplayChange[]): boolean {
  const objects = (item: DisplayChange) => item.sourceProof?.baseline.map(w => w.objectId).sort().join('|');
  const own = objects(change);
  return Boolean(own && changes.some(other => other !== change && other.field === change.field
    && ('skillName' in other ? other.skillName : null) === ('skillName' in change ? change.skillName : null)
    && objects(other) && objects(other) !== own));
}

function NewComparisonValue({ change }: { change: DisplayChange }) {
  if (!isConfirmedChange(change)) {
    return <div className="comparison-uncertain-value" data-change-tone="uncertain"><ReadableComparisonValue value={change.newValue} /></div>;
  }

  return (
    <ReadableComparisonValue value={change.newValue}><span className="comparison-new-value" data-change-tone={changeTone(change)}>
      {buildNewValueSegments(formatGameDataText(change.oldValue), formatGameDataText(change.newValue)).map((segment, index) => (
        <span
          className={segment.changed ? 'comparison-new-fragment' : undefined}
          key={`${segment.changed ? 'changed' : 'same'}:${index}`}
        >
          {segment.text}
        </span>
      ))}
    </span></ReadableComparisonValue>
  );
}

function ChangeMagnitude({ change }: { change: DisplayChange }) {
  if ('sourceProof' in change && change.sourceProof?.scope==='mechanic_formula') return <span>计算式变化已确认；最终伤害受结算条件影响</span>;
  if ('sourceProof' in change && change.sourceProof?.scope==='map_text') return <span>说明文本变化；游戏效果未确认</span>;
  const assessment = changeAssessment(change);
  if (assessment !== 'confirmed_change') return <div className="comparison-magnitude-list">
    <ChangeBadge tone={assessment === 'data_supplement' ? 'supplement' : 'uncertain'} />
    <span>{assessmentNotes[assessment]}</span>
  </div>;
  const kind = changeKind(change);
  if (kind !== 'modified') return <ChangeBadge tone={kind} />;
  const magnitudes = buildChangeMagnitude(
    change.oldValue,
    change.newValue,
    change.field,
  );
  const direction = changeDirection(change);
  const label = directionText(direction);
  if (magnitudes.length === 0 && !label) {
    return <ChangeBadge tone="neutral" />;
  }
  return (
    <div className="comparison-magnitude-list" data-change-tone={direction}>
      <ChangeBadge tone={direction} />
      {magnitudes.map((magnitude) => <span key={magnitude}>{magnitude}</span>)}
    </div>
  );
}

function announcementStatusText(status: AnnouncementCheckStatus): string {
  if (status === 'matched') return '公告提及，且找到实际改动';
  if (status === 'partially_matched') return '公告部分对应，仍有提及对象需要核对';
  if (status === 'carried_over') return '旧版已经写过，属于沿用公告';
  if (status === 'mentioned_no_change') {
    return '已提及对象；对应字段变化仍未获证实';
  }
  return '暂未关联到具体塔或怪物';
}

type AnnouncementTargetKind = 'tower' | 'monster';

type ComparisonTargetKind = AnnouncementTargetKind | 'classified' | 'supplement';
type ChangeNavigationScope = ChangeFilter;

interface ChangeNavigationTarget {
  key: string;
  kind: ComparisonTargetKind;
  name: string;
  domain?: string;
  ownerId?: string;
  scopes: ChangeNavigationScope[];
}

function towerTargetKey(category: string, name: string): string {
  return `tower:${category}:${name}`;
}

function classifiedTargetKey(categoryId: string, subgroup: string, name: string): string {
  return `classified:${categoryId}:${subgroup}:${name}`;
}

function monsterTargetKey(key: string): string {
  return `monster:${key}`;
}

function changeScopes(
  status: TowerComparisonStatus,
  changes: Array<{ direction?: PlayerChangeDirection; kind?: string; assessment?: ChangeAssessment; evidenceKind?: PlayerFieldChange['evidenceKind'] }>,
): ChangeNavigationScope[] {
  const scopes = new Set<ChangeNavigationScope>();
  for (const scope of ['all', 'buff', 'nerf', 'structural', 'content', 'review', 'supplement'] as const) {
    if (changes.some(change => matchesChange({ field: '', ...change }, scope))) scopes.add(scope);
  }
  if (status === 'added' || status === 'removed') { scopes.add('structural'); scopes.add('all'); }
  if (status === 'uncertain' && changes.length === 0) scopes.add('review');

  return [...scopes];
}

interface AnnouncementAuditPanelProps {
  audit: AnnouncementAudit;
  onNavigateToChange(kind: AnnouncementTargetKind, name: string): void;
}

interface AnnouncementLinkedTarget {
  key: string;
  kind: AnnouncementTargetKind;
  entityType: AnnouncementActualChange['entityType'];
  name: string;
  changeCount: number;
}

function linkedAnnouncementTargets(changes: AnnouncementActualChange[]): AnnouncementLinkedTarget[] {
  const targets = new Map<string, AnnouncementLinkedTarget>();
  for (const change of changes) {
    const kind: AnnouncementTargetKind = change.entityType === '怪物' ? 'monster' : 'tower';
    const key = `${change.entityType}:${change.entityName}`;
    const existing = targets.get(key);
    if (existing) {
      existing.changeCount += 1;
    } else {
      targets.set(key, {
        key,
        kind,
        entityType: change.entityType,
        name: change.entityName,
        changeCount: 1,
      });
    }
  }
  return [...targets.values()];
}

function AnnouncementAuditPanel({ audit, onNavigateToChange }: AnnouncementAuditPanelProps) {
  const hasUnannouncedChanges =
    audit.unannouncedTowerNames.length > 0 ||
    audit.unannouncedMonsterNames.length > 0;
  const hasMatchedActualChanges = audit.checks.some(
    (check) => check.actualChanges.length > 0,
  );

  return (
    <section className="announcement-audit" aria-label="公告核对结果">
      <header className="announcement-audit-header">
        <div>
          <ClipboardCheck size={20} aria-hidden="true" />
          <h2>公告核对</h2>
        </div>
        <p>公告提供查找线索；变化仍以地图对象与来源核对为准。</p>
      </header>

      {!audit.isLikelyAdjacentVersion && (
        <p className="announcement-adjacent-warning">
          <TriangleAlert size={16} aria-hidden="true" />
          当前不是相邻版本，公告内容可能无法完全对应这次跨度。
        </p>
      )}

      {!audit.noticeFound ? (
        <p className="announcement-empty">这张新地图没有找到正式更新公告。</p>
      ) : audit.checks.length === 0 ? (
        <p className="announcement-empty">找到了更新公告，但没有可逐条核对的编号内容。</p>
      ) : (
        <ol className="announcement-check-list">
          {audit.checks.map((check) => (
            <li className={`announcement-check announcement-check-${check.status}`} key={`${check.index}:${check.text}`}>
              <div className="announcement-check-main">
                <span className="announcement-check-index">{check.index}</span>
                <div>
                  <strong>{check.text}</strong>
                  <span className="announcement-check-status">
                    {check.status === 'matched' ? (
                      <CircleCheck size={15} aria-hidden="true" />
                    ) : (
                      <CircleHelp size={15} aria-hidden="true" />
                    )}
                    {announcementStatusText(check.status)}
                  </span>
                </div>
              </div>
              {check.actualChanges.length > 0 && (
                <div className="announcement-linked-results">
                  <div className="announcement-linked-summary">
                    <SearchCheck size={15} aria-hidden="true" />
                    <span>已关联 <strong>{check.actualChanges.length}</strong> 项实际变化</span>
                    <small>详细数值统一在下方展示</small>
                  </div>
                  <div className="announcement-linked-targets">
                    {linkedAnnouncementTargets(check.actualChanges).map((target) => (
                      <button
                        type="button"
                        key={target.key}
                        aria-label={`定位到${target.name}的${target.changeCount}项实际变化`}
                        title={`定位到${target.name}的实际变化`}
                        onClick={() => onNavigateToChange(target.kind, target.name)}
                      >
                        <span>{target.name}</span>
                        <small>{`${target.entityType} · ${target.changeCount}项`}</small>
                        <ArrowDown size={13} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      <div className={`unannounced-changes${hasUnannouncedChanges ? ' has-changes' : ''}`}>
        <h3>公告未提及的实际改动</h3>
        {hasUnannouncedChanges ? (
          <div>
            {audit.unannouncedTowerNames.map((name) => (
              <button
                type="button"
                key={`tower:${name}`}
                aria-label={`查看${name}的具体改动`}
                title={`查看${name}的具体改动`}
                onClick={() => onNavigateToChange('tower', name)}
              >
                {name}
                <ArrowDown size={13} aria-hidden="true" />
              </button>
            ))}
            {audit.unannouncedMonsterNames.map((name) => (
              <button
                type="button"
                key={`monster:${name}`}
                aria-label={`查看${name}的具体改动`}
                title={`查看${name}的具体改动`}
                onClick={() => onNavigateToChange('monster', name)}
              >
                {name}
                <ArrowDown size={13} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : hasMatchedActualChanges ? (
          <p>本次确认的实际改动均已在公告中提及。</p>
        ) : (
          <p>本次没有确认到实际改动。</p>
        )}
      </div>
    </section>
  );
}

const COMMON_FACT_DOMAIN_LABELS = {
  hero_tower: '英雄塔',
  growth_tower: '成长塔',
  classified_tower: '分类塔',
  monster: '怪物',
  pet: '宠物',
  unassigned: '待归属',
} as const;

const CommonFactCoveragePanel = memo(function CommonFactCoveragePanel({
  report, scope, query, targetKey, registerTarget,
}: {
  report: CommonFactDomainCoverageReport;
  scope: ChangeFilter;
  query: string;
  targetKey: string | null;
  registerTarget(key: string, element: HTMLElement | null): void;
}) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [report]);
  useEffect(() => {
    if (targetKey?.startsWith('supplement:') || query.trim() || scope === 'pets' || scope === 'review') setExpanded(true);
  }, [targetKey, query, scope]);
  useEffect(() => {
    if (!expanded || !targetKey?.startsWith('supplement:')) return;
    const element = document.getElementById(targetKey);
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element?.focus({ preventScroll: true });
  }, [expanded, targetKey, scope, query]);
  const groups = filterSupplementalGroups(report.groups, scope, query).filter(group=>group.domain!=='unassigned'&&!group.ownerId.startsWith('repository:')).map(group=>({...group,changes:group.changes.filter(change=>change.sourceValidation?.classification!=='parser_correction')})).filter(group=>group.changes.length>0);
  if (report.availability !== 'complete') {
    return (
      <section className="common-fact-coverage common-fact-coverage-legacy" aria-label="全量补漏核对">
        <Database size={19} aria-hidden="true" />
        <div>
          <strong>全量补漏核对</strong>
          <span>
            {report.availability === 'partial'
              ? '只有一个版本具备公共事实层，本次继续使用原有对比结果。'
              : '历史版本尚未接入公共事实层，本次继续使用原有对比结果。'}
          </span>
        </div>
      </section>
    );
  }

  const visibleChanges=groups.flatMap(group=>group.changes);
  return (
    <section
      className={`common-fact-coverage${report.coverageComplete ? ' is-complete' : ' has-issues'}`}
      aria-label="全量补漏核对"
    >
      <header className="common-fact-coverage-header">
        <div>
          <Database size={19} aria-hidden="true" />
          <div>
            <h2>其他对象的变化与待核实</h2>
            <p>
              同一对象的字段变化与待核实候选分别列出；来源记录不计为作者更新。
            </p>
          </div>
        </div>
        <strong>{report.coverageComplete ? '检测差异已分类' : '需要核对'}</strong>
      </header>

      {expanded && <div className="common-fact-coverage-summary">
        <span>已确认字段 <strong>{visibleChanges.filter(change=>change.assessment==='confirmed_change'||(!change.assessment&&change.certainty==='confirmed')).length}</strong></span>
        <span>需要核对 <strong>{visibleChanges.filter(change=>change.assessment!=='confirmed_change'&&(!!change.assessment||change.certainty==='uncertain')).length}</strong></span>
      </div>}

      {visibleChanges.length === 0 ? (
        <p className="common-fact-coverage-empty">当前筛选下没有其他对象字段可展示；未闭合的来源差异仍不能据此排除。</p>
      ) : (
        <details
          className="common-fact-supplement"
          open={expanded}
          onToggle={(event) => setExpanded(event.currentTarget.open)}
        >
          <summary>{`查看当前筛选的其它数据（${groups.reduce((sum, group) => sum + group.changes.length, 0)} 项）`}</summary>
          {expanded && <div className="common-fact-supplement-groups">
            {groups.length === 0 && <p>当前筛选下没有补充变化</p>}
            {groups.map((group) => (
              <article key={`${group.domain}:${group.ownerId}`} id={`supplement:${group.domain}:${group.ownerId}`} tabIndex={-1}
                ref={element => registerTarget(`supplement:${group.domain}:${group.ownerId}`, element)}>
                <header>
                  <span>{COMMON_FACT_DOMAIN_LABELS[group.domain]}</span>
                  <h3>{group.ownerName}</h3>
                  <strong>{`${group.changes.length} 项`}</strong>
                </header>
                <div>
                  {group.changes.map((change) => (
                    <SupplementReview className="common-fact-supplement-row" data-change-tone={change.assessment === 'data_supplement' ? 'supplement' : change.assessment === 'needs_review' || change.certainty === 'uncertain' ? 'uncertain' : change.kind === 'modified' ? 'neutral' : change.kind} key={change.id}>
                      <span>{change.subjectName}</span>
                      <strong>
                        {change.field}
                        {(change.assessment === 'data_supplement'||change.assessment === 'needs_review' || change.certainty === 'uncertain') && <em>待核对</em>}
                      </strong>
                      <div className="common-fact-values">
                        <div className="comparison-old-value"><ReadableComparisonValue value={change.oldValue} /></div>
                        <ArrowLeftRight size={14} aria-hidden="true" />
                        <NewComparisonValue change={{
                          ...change,
                          kind: change.certainty === 'uncertain' ? 'uncertain' : change.kind,
                          direction: 'neutral',
                        }} />
                      </div></SupplementReview>
                  ))}
                </div>
              </article>
            ))}
          </div>}
        </details>
      )}

      {report.issues.length > 0 && (
        <p className="common-fact-coverage-issues">{report.issues.join('；')}</p>
      )}
    </section>
  );
});

export function ComparisonPage() {
  const state = useStore(comparisonStore);
  const [taskStatus,setTaskStatus]=useState<ComparisonTaskStatus|null>(null);
  const [parseTaskStatus,setParseTaskStatus]=useState<ComparisonTaskStatus|null>(null);
  const runningParseMap=state.maps.find(m=>m.status==='parsing')?.mapId;
  useEffect(()=>{if(!runningParseMap){setParseTaskStatus(null);return;}let disposed=false;const poll=async()=>{try{const r=await window.desktopApi?.mapArtifacts.getTaskStatus?.(runningParseMap);if(!disposed&&r?.ok)setParseTaskStatus(r.data);}catch{}};void poll();const timer=window.setInterval(()=>void poll(),1000);return()=>{disposed=true;window.clearInterval(timer);};},[runningParseMap]);
  useEffect(()=>{
    if(!state.comparing){setTaskStatus(null);return;}
    let disposed=false;
    const poll=async()=>{try{const result=await window.desktopApi?.comparison.getTaskStatus?.();if(!disposed&&result?.ok)setTaskStatus(result.data);}catch{/* The task result remains authoritative. */}};
    void poll();const timer=window.setInterval(()=>void poll(),1000);
    return ()=>{disposed=true;window.clearInterval(timer);};
  },[state.comparing]);
  const [highlightedTargetKey, setHighlightedTargetKey] = useState<string | null>(null);
  const [selectedTargetKey, setSelectedTargetKey] = useState<string | null>(null);
  const [reviewExpanded,setReviewExpanded]=useState(false);
  const [navigationScope, setNavigationScope] = useState<ChangeNavigationScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const comparisonTargetRefs = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    setNavigationScope('all');
    setReviewExpanded(false);
    setSearchQuery('');
    setSelectedTargetKey(null);
    setHighlightedTargetKey(null);
  }, [state.report]);

  useEffect(() => {
    void comparisonStore.getState().initialize();
    const refreshTimer = window.setInterval(() => {
      const current = comparisonStore.getState();
      if (current.maps.some((map) => map.status === 'parsing')) {
        void current.refreshStatuses();
      }
    }, 1500);
    return () => {
      window.clearInterval(refreshTimer);
    };
  }, []);

  const navigationTargets = useMemo<ChangeNavigationTarget[]>(() => {
    if (!state.report) return [];

    const towerTargets = state.report.towers
      .filter((tower) => tower.status !== 'unchanged')
      .map((tower) => ({
        key: towerTargetKey(tower.category, tower.towerName),
        kind: 'tower' as const,
        name: tower.towerName,
        domain: tower.category === '英雄塔' ? 'hero_tower' : 'growth_tower',
        scopes: changeScopes(tower.status, tower.changes),
      }));
    const classifiedTargets = state.report.classifiedTowers
      .filter((tower) => tower.status !== 'unchanged')
      .map((tower) => ({
        key: classifiedTargetKey(tower.categoryId, tower.subgroup, tower.towerName),
        kind: 'classified' as const,
        name: tower.towerName,
        domain: 'classified_tower',
        scopes: changeScopes(tower.status, tower.changes),
      }));
    const monsterTargets = state.report.monsters
      .filter((monster) => monster.status !== 'unchanged')
      .map((monster) => ({
        key: monsterTargetKey(monster.key),
        kind: 'monster' as const,
        name: monster.monsterName,
        domain: 'monster',
        scopes: [...changeScopes(monster.status, monster.changes.map(change => ({ ...change, direction: changeDirection(change) }))), 'monsters'] as ChangeNavigationScope[],
      }));

    const primary: ChangeNavigationTarget[] = [...towerTargets, ...classifiedTargets, ...monsterTargets];
    const supplements: ChangeNavigationTarget[] = (state.report.commonFactDomainCoverage?.groups ?? []).map(group => ({
      key: `supplement:${group.domain}:${group.ownerId}`, kind: 'supplement', name: group.ownerName, domain: group.domain, ownerId: group.ownerId,
      scopes: [...changeScopes('modified', group.changes.map(supplementalDisplayChange)),
        ...(group.domain === 'pet' ? ['pets' as const] : group.domain === 'monster' ? ['monsters' as const] : [])],
    }));
    return [...primary, ...supplements];
  }, [state.report]);

  const scopedNavigationTargets = useMemo(
    () => {
      const supplementalKeys = new Set(filterSupplementalGroups(state.report?.commonFactDomainCoverage?.groups ?? [], navigationScope, searchQuery)
        .map(group => `supplement:${group.domain}:${group.ownerId}`));
      return navigationTargets.filter((target) => {
      if (!target.scopes.includes(navigationScope)) return false;
      const report = state.report;
      if (!report) return false;
      if (target.kind === 'supplement') return supplementalKeys.has(target.key);
      const entry = target.kind === 'tower' ? report.towers.find(t => towerTargetKey(t.category, t.towerName) === target.key)
        : target.kind === 'classified' ? report.classifiedTowers.find(t => classifiedTargetKey(t.categoryId, t.subgroup, t.towerName) === target.key)
        : report.monsters.find(t => monsterTargetKey(t.key) === target.key);
      return !!entry && (filterChanges<DisplayChange>(target.name, entry.changes.map(change => ({ ...change, direction: changeDirection(change) })), navigationScope, searchQuery).length > 0 ||
        (entry.changes.length === 0 && target.name.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()) &&
         (navigationScope === 'all' || navigationScope === 'structural' || navigationScope === 'monsters')));
      });
    },
    [navigationScope, navigationTargets, searchQuery, state.report],
  );

  useEffect(() => {
    if (!highlightedTargetKey) return;
    const target = comparisonTargetRefs.current.get(highlightedTargetKey);
    if (!target) return;

    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.focus({ preventScroll: true });
    const timer = window.setTimeout(() => setHighlightedTargetKey(null), 2_200);
    return () => window.clearTimeout(timer);
  }, [
    highlightedTargetKey,
    state.viewMode,
    state.categoryFilter,
    state.classifiedCategoryFilter,
  ]);

  function navigateToTarget(target: ChangeNavigationTarget) {
    if (target.kind === 'tower') {
      state.setCategoryFilter('全部');
      state.setViewMode('towers');
    } else if (target.kind === 'classified') {
      state.setClassifiedCategoryFilter('全部');
      state.setViewMode('classified');
    } else if (target.kind === 'monster') {
      state.setViewMode('monsters');
    }
    setSelectedTargetKey(target.key);
    setHighlightedTargetKey(target.key);
  }

  function navigateToAnnouncementChange(kind: AnnouncementTargetKind, name: string) {
    const target = navigationTargets.find(
      (candidate) => candidate.kind === kind && candidate.name === name,
    );
    if (target) { setReviewExpanded(target.scopes.includes('review')&&!target.scopes.includes('all')); setNavigationScope(target.scopes.includes('all') ? 'all' : target.scopes.includes('review') ? 'review' : 'supplement'); setSearchQuery(''); navigateToTarget(target); }
  }

  const registerComparisonTarget = useCallback((key: string, element: HTMLElement | null) => {
    if (element) comparisonTargetRefs.current.set(key, element);
    else comparisonTargetRefs.current.delete(key);
  }, []);

  function selectNavigationScope(scope: ChangeNavigationScope) {
    setNavigationScope(scope);
    setReviewExpanded(scope==='review');
    setSearchQuery('');
    const firstTarget = navigationTargets.find((target) => target.scopes.includes(scope));
    if (firstTarget) navigateToTarget(firstTarget);
  }

  function navigateByOffset(offset: -1 | 1) {
    if (scopedNavigationTargets.length === 0) return;
    const currentIndex = scopedNavigationTargets.findIndex(
      (target) => target.key === selectedTargetKey,
    );
    const fallbackIndex = offset === 1 ? -1 : 0;
    const nextIndex =
      (Math.max(currentIndex, fallbackIndex) + offset + scopedNavigationTargets.length) %
      scopedNavigationTargets.length;
    navigateToTarget(scopedNavigationTargets[nextIndex]);
  }

  const baseline = state.maps.find((map) => map.mapId === state.baselineMapId);
  const current = state.maps.find((map) => map.mapId === state.currentMapId);
  const baselineOptions = state.maps.filter((map) => map.mapId !== state.currentMapId);
  const currentOptions = state.maps.filter((map) => !map.isInternalBaseline);
  const canCompare =
    baseline !== undefined &&
    current !== undefined &&
    isComparableStatus(baseline.status) &&
    isComparableStatus(current.status) &&
    baseline.mapId !== current.mapId &&
    !state.comparing;
  function filteredEntries<T extends { changes: DisplayChange[]; status: string }>(entries: T[], name: (entry: T) => string): T[] {
    return entries.map(entry => ({ ...entry, changes: filterChanges(name(entry), entry.changes.filter(isConfirmedChange).map(change => ({ ...change, direction: changeDirection(change) })), navigationScope, searchQuery) }))
      .filter((entry, index) => entry.changes.length > 0 || (entries[index].changes.length === 0 &&
        name(entry).toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()) &&
        (navigationScope === 'all' || navigationScope === 'monsters' ||
          (navigationScope === 'structural' && ['added', 'removed'].includes(entry.status)))));
  }
  const towers = navigationScope === 'pets' || navigationScope === 'monsters' ? [] : filteredEntries(state.visibleTowers(), t => t.towerName);
  const monsters = navigationScope === 'pets' ? [] : filteredEntries(state.visibleMonsters(), t => t.monsterName);
  const classifiedTowers = navigationScope === 'pets' || navigationScope === 'monsters' ? [] : filteredEntries(state.visibleClassifiedTowers(), t => t.towerName);
  const confirmedTowerCount = state.report?.towers.filter((tower) =>
    tower.changes.some(change => isConfirmedChange(change)),
  ).length ?? 0;
  const confirmedChangeCount = state.report?.towers.reduce(
    (total, tower) =>
      total + tower.changes.filter(change => isConfirmedChange(change)).length,
    0,
  ) ?? 0;
  const reviewTowerCount = state.report?.towers.filter((tower) =>
    tower.changes.some((change) => changeAssessment(change) === 'needs_review'),
  ).length ?? 0;
  const supplementedTowerCount = state.report?.towers.filter((tower) =>
    tower.changes.some((change) => changeAssessment(change) === 'data_supplement'),
  ).length ?? 0;
  const monsterChangeCount = state.report?.monsters.reduce(
    (total, monster) => total + monster.changes.filter(change=>!state.report?.sourceValidation||isConfirmedChange(change)).length,
    0,
  ) ?? 0;
  const classifiedTowerChangeCount = state.report?.classifiedTowers.reduce(
    (total, tower) => total + tower.changes.filter(change=>!state.report?.sourceValidation||isConfirmedChange(change)).length,
    0,
  ) ?? 0;
  const towerChangeCount = state.report?.towers.reduce(
    (total, tower) => total + tower.changes.filter(change=>!state.report?.sourceValidation||isConfirmedChange(change)).length,
    0,
  ) ?? 0;
  const changedTowerCount = state.report?.towers.filter(
    (tower) => state.report?.sourceValidation?tower.changes.some(isConfirmedChange):tower.status !== 'unchanged',
  ).length ?? 0;
  const changedClassifiedTowerCount = state.report?.classifiedTowers.filter(
    (tower) => state.report?.sourceValidation?tower.changes.some(isConfirmedChange):tower.status !== 'unchanged',
  ).length ?? 0;
  const changedMonsterCount = state.report?.monsters.filter(
    (monster) => state.report?.sourceValidation?monster.changes.some(isConfirmedChange):monster.status !== 'unchanged',
  ).length ?? 0;
  const confirmedMonsterSummary=state.report?.sourceValidation?{
    added:state.report.monsters.filter(m=>m.status==='added'&&m.changes.some(isConfirmedChange)).length,
    removed:state.report.monsters.filter(m=>m.status==='removed'&&m.changes.some(isConfirmedChange)).length,
    modified:state.report.monsters.filter(m=>m.status==='modified'&&!m.key.startsWith('monster-rule-')&&m.changes.some(isConfirmedChange)).length,
    ruleModified:state.report.monsters.filter(m=>m.key.startsWith('monster-rule-')&&m.changes.some(isConfirmedChange)).length,
  }:state.report?.monsterSummary;
  const supplementalCount = state.report?.commonFactDomainCoverage?.groups.reduce((sum, group) => sum + group.changes.length, 0) ?? 0;
  const totalChangeCount = towerChangeCount + classifiedTowerChangeCount + monsterChangeCount + (state.report?.sourceValidation?0:supplementalCount);
  // Primary reports have no raw IDs for towers. Only merge a supplemental owner when its domain/name maps unambiguously.
  const primaryTargets = navigationTargets.filter(t => t.kind !== 'supplement'&&(!state.report?.sourceValidation||t.scopes.includes('all')));
  const supplementalTargets = state.report?.sourceValidation?[]:navigationTargets.filter(t => t.kind === 'supplement');
  const totalObjectCount = primaryTargets.length + supplementalTargets.filter(target => {
    const matches = primaryTargets.filter(p => p.domain === target.domain && p.name === target.name &&
      (target.domain !== 'monster' || p.key === `monster:${target.ownerId?.replace(/^unit:/, '')}`));
    const peers = supplementalTargets.filter(p => p.domain === target.domain && p.name === target.name);
    return matches.length !== 1 || peers.length !== 1;
  }).length;
  const changedModuleCount = [
    changedTowerCount,
    changedClassifiedTowerCount,
    changedMonsterCount,
  ].filter((count) => count > 0).length;
  const oldValueHeading = `旧值 · ${baseline?.version || '旧版本'}`;
  const newValueHeading = `新值 · ${current?.version || '新版本'}`;

  return (
    <section className="page comparison-page" data-result-identity={state.report?.resultIdentity}>
      <ModuleHeader chapter="变化审阅 / 修订卷宗" className="page-header">
        <div>
          <p className="page-kicker">地图版本变化</p>
          <h1>地图数据对比</h1>
        </div>
      </ModuleHeader>

      {state.checkingSavedResult&&<p className="state-message" role="status">{state.report?'上次结果 · 正在核对资料是否仍适用':'正在读取已有对比结果'}</p>}

      {state.error && (
        <div className="page-error" role="alert">
          {state.error}
          {state.maps.length === 0 && (
            <button
              className="button button-secondary"
              type="button"
              disabled={state.loading}
              onClick={() => void state.initialize()}
            >
              <RefreshCw size={16} aria-hidden="true" />
              重新加载地图
            </button>
          )}
        </div>
      )}

      {state.loading && <p role="status">正在加载地图列表</p>}
      {!state.loading && !state.error && state.maps.length === 0 && (
        <p role="status">暂无可对比的地图</p>
      )}

      <section className="comparison-controls" aria-busy={state.loading}>
        <div className="comparison-map-field">
          <label htmlFor="baseline-map">旧地图</label>
          <PolishSelect
            id="baseline-map"
            title={baseline ? buildMapDisplayLabel(baseline) : undefined}
            aria-describedby={baseline ? 'baseline-map-meta' : undefined}
            disabled={state.comparing || (state.loading && state.maps.length === 0)}
            value={state.baselineMapId}
            onChange={(event) => state.selectBaseline(event.target.value)}
          >
            <option value="">{state.loading && state.maps.length === 0 ? '正在加载地图' : '请选择旧地图'}</option>
            {baselineOptions.map((map) => (
              <option key={map.mapId} value={map.mapId}>
                {compactMapLabel(map)}
              </option>
            ))}
          </PolishSelect>
          <span className={`parse-status parse-status-${baseline?.status ?? 'empty'}`}>
            {statusText(baseline)}{baseline?.isArchived ? ' · 历史保留' : ''}
          </span>
          {baseline && <small className="comparison-map-meta" id="baseline-map-meta">{formatMapModifiedAt(baseline.fileModifiedAt)}</small>}
          {baseline && baseline.status !== 'parsing' && !isComparableStatus(baseline.status) && (
            <button
              className="button button-secondary"
              type="button"
              disabled={state.parsingMapId !== null}
              onClick={() => void state.parseMap(baseline.mapId)}
            >
              <RefreshCw size={16} className={state.parsingMapId === baseline.mapId ? 'spin' : ''} />
              解析旧地图
            </button>
          )}
        </div>

        <button type="button" className="icon-button comparison-swap" aria-label="交换旧地图与新地图" title="交换对比方向" disabled={state.comparing || !state.baselineMapId || !state.currentMapId} onClick={()=>state.swapMaps()}><ArrowLeftRight className="comparison-map-arrow" size={18}/></button>

        <div className="comparison-map-field">
          <label htmlFor="current-map">新地图</label>
          <PolishSelect
            id="current-map"
            title={current ? buildMapDisplayLabel(current) : undefined}
            aria-describedby={current ? 'current-map-meta' : undefined}
            disabled={state.comparing || (state.loading && state.maps.length === 0)}
            value={state.currentMapId}
            onChange={(event) => state.selectCurrent(event.target.value)}
          >
            <option value="">{state.loading && state.maps.length === 0 ? '正在加载地图' : '请选择新地图'}</option>
            {currentOptions.map((map) => (
              <option key={map.mapId} value={map.mapId}>
                {compactMapLabel(map)}
              </option>
            ))}
          </PolishSelect>
          <span className={`parse-status parse-status-${current?.status ?? 'empty'}`}>
            {statusText(current)}{current?.isArchived ? ' · 历史保留' : ''}
          </span>
          {current && <small className="comparison-map-meta" id="current-map-meta">{formatMapModifiedAt(current.fileModifiedAt)}</small>}
          {current && current.status !== 'parsing' && !isComparableStatus(current.status) && (
            <button
              className="button button-secondary"
              type="button"
              disabled={state.parsingMapId !== null}
              onClick={() => void state.parseMap(current.mapId)}
            >
              <RefreshCw size={16} className={state.parsingMapId === current.mapId ? 'spin' : ''} />
              解析新地图
            </button>
          )}
        </div>

        <button
          className="button button-primary comparison-run"
          type="button"
          disabled={!canCompare}
          onClick={() => void state.compare()}
        >
          <Play size={16} />
          {state.comparing ? '正在对比' : '开始对比'}
        </button>
      </section>

      {runningParseMap && <section className="comparison-map-meta" aria-live="polite">
        <span>{parseTaskStatus?.phase??'后台解析正在运行'} · 已耗时 {Math.floor((parseTaskStatus?.elapsedMs??0)/1000)} 秒</span>
        <button className="button button-secondary" type="button" disabled={parseTaskStatus?.phase==='安全提交解析结果'} onClick={()=>void window.desktopApi?.mapArtifacts.cancel?.(runningParseMap)}>取消解析</button>
      </section>}
      {state.comparing && <section className="comparison-map-meta" aria-live="polite">
        <span>{taskStatus?.phase??'后台对比正在运行'} · 已耗时 {Math.floor((taskStatus?.elapsedMs??0)/1000)} 秒</span>
        <button className="button button-secondary" type="button" onClick={()=>void window.desktopApi?.comparison.cancel?.()}>取消对比</button>
        <p>完整解析与对比可能需要数分钟。耗时取决于地图规模与电脑配置，请保持软件运行。</p>
      </section>}
      {state.report && (
        <>
          <section className="actual-comparison-title">
            <SearchCheck size={20} aria-hidden="true" />
            <div>
              <h2>版本变化与来源</h2>
              <p>按地图对象整理旧→新变化；来源或判定不足的内容保留为需复核。</p>
            </div>
          </section>
          <p className="comparison-version-pair" aria-label="当前对比版本">
            {`${state.report.baselineLabel} → ${state.report.currentLabel}`}
          </p>
          <section className="comparison-total-overview" aria-label="总对比结果">
            <header>
              <div className="comparison-total-title">
                <SearchCheck size={19} aria-hidden="true" />
                <div>
                  <span>{state.report.sourceValidation ? '主模块已确认变化' : '对比条目总览（含待核对与补充）'}</span>
                  <h2>{`${totalObjectCount} 个对象，${totalChangeCount} 项字段差异`}</h2>
                </div>
              </div>
              <strong>{changedModuleCount === 0 ? '主模块暂无已确认变化' : `${changedModuleCount} / 3 个模块发现变化`}</strong>
              <span>{`另列 ${supplementalCount} 项补充字段记录，确认程度与来源见下方`}</span>
              {(reviewTowerCount>0||state.report.hasUnresolvedMechanicDifferences||!!state.report.sourceReconciliation?.summary.unresolvedMembers)&&<span className="comparison-source-warning">仍有未闭合的来源或候选，不能据此排除其他变化。</span>}
            </header>
          </section>
          <section className="comparison-module-navigation" aria-label="对比模块分支">
            <header>
              <div>
                <strong>模块分支</strong>
                <span>分类塔、塔数据、怪物数据</span>
              </div>
              <small>{`当前：${state.viewMode === 'classified' ? '分类塔' : state.viewMode === 'towers' ? '塔数据' : '怪物数据'}`}</small>
            </header>
            <nav className="comparison-view-tabs comparison-module-tabs" aria-label="对比数据类型">
              <button
                type="button"
                className={state.viewMode === 'classified' ? 'is-active' : ''}
                aria-label="分类塔"
                aria-pressed={state.viewMode === 'classified'}
                onClick={() => state.setViewMode('classified')}
              >
                <span>分类塔</span>
                <small>{`${changedClassifiedTowerCount} 座变化 · ${classifiedTowerChangeCount} 项`}</small>
              </button>
              <button
                type="button"
                className={state.viewMode === 'towers' ? 'is-active' : ''}
                aria-label="塔数据"
                aria-pressed={state.viewMode === 'towers'}
                onClick={() => state.setViewMode('towers')}
              >
                <span>塔数据</span>
                <small>{`${changedTowerCount} 座变化 · ${towerChangeCount} 项`}</small>
              </button>
              <button
                type="button"
                className={state.viewMode === 'monsters' ? 'is-active' : ''}
                aria-label="怪物数据"
                aria-pressed={state.viewMode === 'monsters'}
                onClick={() => state.setViewMode('monsters')}
              >
                <span>怪物数据</span>
                <small>{`${changedMonsterCount} 种变化 · ${monsterChangeCount} 项`}</small>
              </button>
            </nav>
          </section>
          <section className="comparison-change-navigator" aria-label="变化快速导航">
            <header className="comparison-change-navigator-heading">
              <strong>全局变化索引</strong>
              <span>索引按对象计数，一个对象可有多项字段或候选；待核对与资料补充另列，不同入口可重叠。怪物/宠物入口按对象类型查看。</span>
            </header>
            <div className="comparison-change-scope-list">
              {([
                ['all', '已确认变化', '查看已确认变化'],
                ['buff', '加强', '只看加强'],
                ['nerf', '削弱', '只看削弱'],
                ['structural', '新增/删除', '只看新增或删除'],
                ['content', '内容变化', '只看内容变化'],
                ['monsters', '怪物对象', '查看怪物对象'],
                ['pets', '宠物对象', '查看宠物对象'],
                ['review', '待核对', '只看待核对'],
                ['supplement', '资料补充', '只看资料补充'],
              ] as const).map(([scope, label, accessibleLabel]) => {
                const count = navigationTargets.filter((target) =>
                  target.scopes.includes(scope),
                ).length;
                return (
                  <button
                    type="button"
                    key={scope}
                    className={navigationScope === scope ? 'is-active' : ''}
                    data-filter-tone={scope}
                    aria-pressed={navigationScope === scope}
                    aria-label={`${accessibleLabel}，共${count}个对象`}
                    disabled={count === 0 && scope !== 'all'}
                    onClick={() => selectNavigationScope(scope)}
                  >
                    <span>{label}{' '}</span>
                    <strong>{count}</strong>
                  </button>
                );
              })}
            </div>
            <label className="comparison-search">搜索名称或技能
              <input type="search" aria-label="搜索名称或技能" placeholder="输入塔、宠物、怪物或技能名称" value={searchQuery}
                onChange={event => { setSearchQuery(event.target.value); setSelectedTargetKey(null); setHighlightedTargetKey(null); }} />
            </label>
            <div className="comparison-change-stepper">
              <span>
                {scopedNavigationTargets.length === 0
                  ? navigationScope === 'all' ? '当前筛选下暂无已确认变化；待核对与资料补充请从对应入口查看。' : navigationScope === 'review' ? '当前筛选下没有待核对对象' : navigationScope === 'supplement' ? '当前筛选下没有资料补充对象' : navigationScope === 'monsters' || navigationScope === 'pets' ? '当前筛选下没有匹配的对象' : '当前筛选下暂无此类已确认变化'
                  : selectedTargetKey && scopedNavigationTargets.some(
                    (target) => target.key === selectedTargetKey,
                  )
                    ? `${scopedNavigationTargets.findIndex(
                      (target) => target.key === selectedTargetKey,
                    ) + 1} / ${scopedNavigationTargets.length} · ${
                      scopedNavigationTargets.find(
                        (target) => target.key === selectedTargetKey,
                      )?.name ?? ''
                    }`
                    : `共 ${scopedNavigationTargets.length} 个匹配对象`}
              </span>
              <button
                type="button"
                aria-label="上一个匹配对象"
                title="上一个匹配对象"
                disabled={scopedNavigationTargets.length === 0}
                onClick={() => navigateByOffset(-1)}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="下一个匹配对象"
                title="下一个匹配对象"
                disabled={scopedNavigationTargets.length === 0}
                onClick={() => navigateByOffset(1)}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
          </section>
          <AnnouncementAuditPanel
            audit={state.report.announcementAudit}
            onNavigateToChange={navigateToAnnouncementChange}
          />
          {state.report.sourceReconciliation&&<p aria-label="完整对比结果">补充配置与说明变化见下表；尚未解释的原图差异保留为待核实。</p>}
          {state.report.sourceReconciliation&&<SourceChangeResults report={state.report.sourceReconciliation}/>}
          {state.report.commonFactDomainCoverage && (
            <CommonFactCoveragePanel report={state.report.commonFactDomainCoverage} scope={navigationScope} query={searchQuery} targetKey={highlightedTargetKey} registerTarget={registerComparisonTarget} />
          )}
          {!!state.report.commonFactComparison?.descriptionChanges?.length && (
            <details className="comparison-known-coverage">
              <summary>查看游戏内说明文字的变化（与实际效果分开记录）</summary>
              {state.report.commonFactComparison.descriptionChanges.map(change => (
                <article key={change.factId}>
                  <strong>{change.subjectName}</strong>
                  <div className="comparison-old-value"><ReadableComparisonValue value={change.oldValue} /></div>
                  <div><ReadableComparisonValue value={change.newValue} /></div>
                </article>
              ))}
            </details>
          )}
          <details aria-label="待核实" className="comparison-pending-results" open={reviewExpanded} onToggle={event=>setReviewExpanded(event.currentTarget.open)}>
            <summary>待核实（来源缺口 {state.report.sourceReconciliation?.summary.unresolvedMembers??0} 项；机制候选 {(state.viewMode === 'classified' ? state.visibleClassifiedTowers() : state.visibleTowers()).reduce((count,tower)=>count+tower.changes.filter(change=>changeAssessment(change)==='needs_review').length,0)} 条）</summary>
            {reviewExpanded && <>
              {state.report.sourceReconciliation&&<SourceChangePending report={state.report.sourceReconciliation}/>}
              {state.report.monsters.filter(monster=>monster.changes.some(change=>changeAssessment(change)==='needs_review')).map(monster=><article key={monster.key}><h3>{monster.monsterName}</h3>{monster.changes.filter(change=>changeAssessment(change)==='needs_review').map((change,i)=><div key={i}><strong>{change.field}</strong><p>{change.note??'缺少两侧同一怪物对象字段的独立原图证据。'}</p><details><summary>查看候选值</summary><p>{change.oldValue} → {change.newValue}</p></details></div>)}</article>)}
              <p>下列是证据尚未闭合的候选，不计为已确认地图变化。</p>
              {(state.viewMode === 'classified' ? state.visibleClassifiedTowers() : state.visibleTowers()).map(tower=>{
                const changes=filterChanges(tower.towerName,tower.changes.filter(change=>changeAssessment(change)==='needs_review'),'review',searchQuery);
                const key='category' in tower?towerTargetKey(tower.category,tower.towerName):classifiedTargetKey(tower.categoryId,tower.subgroup,tower.towerName);
                return changes.length>0&&<article key={key} className={highlightedTargetKey===key?'is-announcement-target':''} tabIndex={-1} ref={element=>registerComparisonTarget(key,element)}>
                  <h3>{tower.towerName}</h3>
                  {changes.map((change,index)=><div key={index}>
                    <strong>{'skillName' in change?change.skillName:change.subjectName} · {change.field}</strong>
                    <p>{change.note??'缺少两侧同一对象与字段的独立原图证据。'}</p>
                    <details><summary>查看候选值</summary><p>{change.oldValue} → {change.newValue}</p></details>
                  </div>)}
                </article>;
              })}
            </>}
          </details>
          {navigationScope==='supplement'&&<details open aria-label="解析知识补充"><summary>解析知识补充（不计为地图变化）</summary>
            {state.visibleTowers().map(tower=>tower.changes.filter(change=>changeAssessment(change)==='data_supplement').map((change,index)=><article key={`${tower.towerName}:${index}`}><h3>{tower.towerName}</h3><p>资料补充，不能认定地图作者修改了数值。</p><p>{change.oldValue} → {change.newValue}</p></article>))}
          </details>}
          {state.viewMode === 'towers' ? (
            <>
          <section className="comparison-overview" aria-label="本次对比结果">
            <p className="comparison-overview-main">
              {`本次对比确认 ${confirmedTowerCount} 座塔有变化，共 ${confirmedChangeCount} 项具体改动`}
            </p>
            {reviewTowerCount > 0 && (
              <p className="comparison-overview-review">
                {`另有 ${reviewTowerCount} 座塔需要确认`}
              </p>
            )}
            {supplementedTowerCount > 0 && <p className="comparison-overview-review">{`${supplementedTowerCount} 座塔有资料补充，不计为已确认改动`}</p>}
            {state.report.sourceValidation&&<p>其中 {state.report.towers.flatMap(t=>t.changes).filter(c=>c.sourceProof?.scope==='raw_attribute').length} 项原始属性变化、{state.report.towers.flatMap(t=>t.changes).filter(c=>c.sourceProof?.scope==='map_text').length} 项分级说明文本变化；文本不作为机制变化。</p>}
          </section>
          <section className="comparison-summary" aria-label="变化摘要">
            <span>塔总数 <strong>{state.report.summary.total}</strong></span>
            <span>新增 <strong>{state.report.summary.added}</strong></span>
            <span>删除 <strong>{state.report.summary.removed}</strong></span>
            <span>修改 <strong>{state.report.summary.modified}</strong></span>
            <span>待核对 <strong>{reviewTowerCount}</strong></span>
            <span>资料补充 <strong>{supplementedTowerCount}</strong></span>
            <span>无变化 <strong>{state.report.summary.unchanged}</strong></span>
          </section>

          <section className="comparison-filters" aria-label="对比筛选">
            {(['全部', '英雄塔', '成长塔'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                className={state.categoryFilter === filter ? 'is-active' : ''}
                aria-pressed={state.categoryFilter === filter}
                onClick={() => state.setCategoryFilter(filter)}
              >
                {filter}
              </button>
            ))}
            <label>
              <input
                type="checkbox"
                checked={state.changedOnly}
                onChange={(event) => state.setChangedOnly(event.target.checked)}
              />
              只看有变化
            </label>
          </section>

          {(state.report.hasUnresolvedMechanicDifferences||!!state.report.mechanicComparison?.events.length)&&<p className="comparison-coverage-note">部分脚本差异尚不能明确关联到具体玩法，未计为已确认的玩法更新。当前结果仍有覆盖边界，不能据此认定整张地图没有变化。</p>}

          <section className="tower-comparison-list" aria-label="逐塔变化">
            {towers.map((tower) => (
              <article
                className={`tower-comparison-module tower-status-${tower.status}${
                  tower.changes.some(isConfirmedChange) ? ' is-confirmed-change' : ''
                }${highlightedTargetKey === towerTargetKey(tower.category, tower.towerName)
                  ? ' is-announcement-target'
                  : ''}`}
                key={`${tower.category}:${tower.towerName}`}
                ref={(element) => registerComparisonTarget(
                  towerTargetKey(tower.category, tower.towerName),
                  element,
                )}
                tabIndex={-1}
              >
                <header>
                  <TowerComparisonIdentity
                    towerName={tower.towerName}
                    category={tower.category}
                  />
                  <div className="tower-change-status" data-change-tone={tower.status === 'modified' ? summaryDirection(tower.changes) : tower.status === 'unchanged' ? 'neutral' : tower.status}>
                    <strong>{changeStatusText(tower.status, tower.changes)}</strong>
                    {tower.changes.length > 0 && (
                      <span>{tower.changes.length} 项变化</span>
                    )}
                  </div>
                </header>
                {tower.changes.length === 0 ? (
                  <p className="tower-unchanged">本版本未发现变化</p>
                ) : (
                  <div className="comparison-table-wrap">
                    <ReviewTable className="comparison-table">
                      <thead>
                        <tr>
                          <th>技能</th>
                          <th>变化内容</th>
                          <th>{oldValueHeading}</th>
                          <th>{newValueHeading}</th>
                          <th>变化幅度</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tower.changes.map((change, index) => (
                          <tr
                            className={isConfirmedChange(change) ? 'confirmed-change-row' : 'uncertain-change-row'}
                            data-change-tone={changeTone(change)}
                            key={`${change.field}:${change.skillName ?? 'tower'}:${index}`}
                          >
                            <td>{change.skillName ?? '塔本体'}</td>
                            <td className={isConfirmedChange(change) ? 'comparison-change-field' : undefined}>
                              {change.field}
                              {hasDistinctSourceObjects(change, tower.changes) && <small className="comparison-source-distinction">不同来源配置对象 · 请展开来源区分</small>}
                              {change.sourceProof&&<details><summary>{change.sourceProof.scope==='raw_attribute'?'原始属性变化已确认':change.sourceProof.scope==='mechanic_formula'?'计算关系变化已确认':'说明文本变化已确认'} · 查看来源</summary>
                                <p>确认范围为原图字段；实际最终游戏效果未据此确认。</p>
                                {(['baseline','current'] as const).map(side=><div key={side}>{side==='baseline'?'旧版':'新版'}：{change.sourceProof?.[side].map((w,index)=><p key={index}>{w.member} · {w.objectId} · {w.field}{w.level?` · ${w.level}级`:''} · {w.byteOffset!==undefined?`偏移 ${w.byteOffset}`:`第${w.line}行`} · {w.value}<br/>地图 SHA-256：{w.mapSha256}<br/>成员 SHA-256：{w.memberSha256}{w.binding&&<><br/>绑定：{w.binding}；脚本行：{w.bindingLines?.join('、')}</>}</p>)}</div>)}
                              </details>}
                              {change.note && <small>{change.note}</small>}
                            </td>
                            <td>
                              {isConfirmedChange(change) ? (
                                <div className="comparison-old-value"><ReadableComparisonValue value={change.oldValue} /></div>
                              ) : (
                                <span className="comparison-uncertain-old-value">{change.oldValue}</span>
                              )}
                            </td>
                            <td><NewComparisonValue change={change} /></td>
                            <td><ChangeMagnitude change={change} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </ReviewTable>
                  </div>
                )}
              </article>
            ))}
            {towers.length === 0 && (
              <div className="empty-state compact">
                <strong>当前筛选下没有塔</strong>
              </div>
            )}
          </section>
            </>
          ) : state.viewMode === 'classified' ? (
            <>
              <section className="comparison-overview" aria-label="分类塔对比结果">
                <p className="comparison-overview-main">
                  {`本次对比确认 ${state.report.classifiedTowers.filter(tower => tower.changes.some(isConfirmedChange)).length} 座分类塔有变化，共 ${state.report.classifiedTowers.reduce((count, tower) => count + tower.changes.filter(isConfirmedChange).length, 0)} 项实际改动`}
                </p>
                <p className="comparison-overview-review">
                  本体按1级和满级分别比较，技能按实际字段逐项比较
                </p>
                {state.report.classifiedTowerSummary.coverageOnly > 0 && (
                  <p className="comparison-overview-review">
                    {`另有 ${state.report.classifiedTowerSummary.coverageOnly} 个项目只在一边的数据快照中出现，未计入地图更新`}
                  </p>
                )}
              </section>

              <section className="comparison-summary classified-comparison-summary" aria-label="分类塔变化摘要">
                <span>两版均有 <strong>{state.report.classifiedTowerSummary.total}</strong></span>
                <span>新增 <strong>{state.report.classifiedTowerSummary.added}</strong></span>
                <span>删除 <strong>{state.report.classifiedTowerSummary.removed}</strong></span>
                <span>实际修改 <strong>{state.report.classifiedTowerSummary.modified}</strong></span>
                <span>资料补充 <strong>{state.report.classifiedTowers.filter(tower => tower.changes.some(change => changeAssessment(change) === 'data_supplement')).length}</strong></span>
                <span>待核对 <strong>{state.report.classifiedTowers.filter(tower => tower.changes.some(change => changeAssessment(change) === 'needs_review')).length}</strong></span>
                <span>单边快照未计入 <strong>{state.report.classifiedTowerSummary.coverageOnly}</strong></span>
                <span>无变化 <strong>{state.report.classifiedTowerSummary.unchanged}</strong></span>
              </section>

              <section className="comparison-filters" aria-label="分类塔对比筛选">
                {([
                  ['全部', '全部'],
                  ['original', '原始塔'],
                  ['alternative', '另类塔'],
                  ['aura', '光环塔'],
                  ['divine', '神塔'],
                  ['support', '辅助塔'],
                  ['unclassified', '待归类'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={state.classifiedCategoryFilter === id ? 'is-active' : ''}
                    aria-pressed={state.classifiedCategoryFilter === id}
                    onClick={() =>
                      state.setClassifiedCategoryFilter(
                        id as '全部' | ClassifiedTowerComparisonCategoryId,
                      )
                    }
                  >
                    {label}
                  </button>
                ))}
                <label>
                  <input
                    type="checkbox"
                    checked={state.changedOnly}
                    onChange={(event) => state.setChangedOnly(event.target.checked)}
                  />
                  只看有变化
                </label>
              </section>

              <section className="tower-comparison-list classified-comparison-list" aria-label="逐个分类塔变化">
                {classifiedTowers.map((tower) => (
                  <article
                    className={`tower-comparison-module classified-comparison-module tower-status-${tower.status}${
                      tower.changes.some(isConfirmedChange) ? ' is-confirmed-change' : ''
                    }${highlightedTargetKey === classifiedTargetKey(
                      tower.categoryId,
                      tower.subgroup,
                      tower.towerName,
                    ) ? ' is-announcement-target' : ''}`}
                    key={`${tower.categoryId}:${tower.subgroup}:${tower.towerName}`}
                    ref={(element) => registerComparisonTarget(
                      classifiedTargetKey(tower.categoryId, tower.subgroup, tower.towerName),
                      element,
                    )}
                    tabIndex={-1}
                  >
                    <header>
                      <div>
                        <span>{`${tower.categoryLabel} · ${tower.subgroup}`}</span>
                        <h2>{tower.towerName}</h2>
                      </div>
                      <div className="tower-change-status" data-change-tone={tower.status === 'modified' ? summaryDirection(tower.changes) : tower.status === 'unchanged' ? 'neutral' : tower.status}>
                        <strong>{changeStatusText(tower.status, tower.changes)}</strong>
                        {tower.changes.length > 0 && <span>{tower.changes.length} 项变化</span>}
                      </div>
                    </header>
                    {tower.changes.length === 0 ? (
                      <p className="tower-unchanged">本版本未发现变化</p>
                    ) : (
                      <div className="comparison-table-wrap">
                        <ReviewTable className="comparison-table classified-comparison-table">
                          <thead>
                            <tr>
                              <th>项目</th>
                              <th>变化内容</th>
                              <th>{oldValueHeading}</th>
                              <th>{newValueHeading}</th>
                              <th>变化幅度</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tower.changes.map((change, index) => (
                              <tr className={isConfirmedChange(change) ? 'confirmed-change-row' : 'uncertain-change-row'} data-change-tone={changeTone(change)} key={`${change.subjectName}:${change.field}:${index}`}>
                                <td>{change.subjectName}</td>
                                <td className="comparison-change-field">{change.field}</td>
                                <td><div className="comparison-old-value"><ReadableComparisonValue value={change.oldValue} /></div></td>
                                <td><NewComparisonValue change={change} /></td>
                                <td><ChangeMagnitude change={change} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </ReviewTable>
                      </div>
                    )}
                  </article>
                ))}
                {classifiedTowers.length === 0 && (
                  <div className="empty-state compact">
                    <strong>当前分类没有实际变化</strong>
                  </div>
                )}
              </section>
            </>
          ) : (
            <>
              <section className="comparison-overview" aria-label="怪物对比结果">
                <p className="comparison-overview-main">
                  {`本次对比发现 ${(confirmedMonsterSummary?.added??0) + (confirmedMonsterSummary?.removed??0) + (confirmedMonsterSummary?.modified??0)} 种怪物有变化${confirmedMonsterSummary?.ruleModified ? `，另有 ${confirmedMonsterSummary.ruleModified} 个宝宝技能池变化` : ''}，共 ${monsterChangeCount} 项差异`}
                </p>
              </section>

              <section className="comparison-summary monster-comparison-summary" aria-label="怪物变化摘要">
                <span>旧版怪物 <strong>{state.report.monsterSummary.baselineTotal}</strong></span>
                <span>新版怪物 <strong>{state.report.monsterSummary.currentTotal}</strong></span>
                <span>共同怪物 <strong>{state.report.monsterSummary.comparable}</strong></span>
                <span>新增 <strong>{confirmedMonsterSummary?.added??0}</strong></span>
                <span>删除 <strong>{confirmedMonsterSummary?.removed??0}</strong></span>
                <span>确认修改 <strong>{state.report.monsters.filter(monster => monster.status === 'modified' && monster.changes.some(isConfirmedChange)).length}</strong></span>
                <span>资料补充 <strong>{state.report.monsters.filter(monster => monster.changes.some(change => changeAssessment(change) === 'data_supplement')).length}</strong></span>
                <span>待核对 <strong>{state.report.monsters.filter(monster => monster.changes.some(change => changeAssessment(change) === 'needs_review')).length}</strong></span>
                <span>无变化 <strong>{state.report.monsterSummary.unchanged}</strong></span>
              </section>

              <section className="comparison-filters" aria-label="怪物对比筛选">
                <span className="comparison-scope-note">显示新增、删除，以及生命、护甲和攻击力变化</span>
                <label>
                  <input
                    type="checkbox"
                    checked={state.changedOnly}
                    onChange={(event) => state.setChangedOnly(event.target.checked)}
                  />
                  只看有变化
                </label>
              </section>

              <section className="tower-comparison-list" aria-label="逐个怪物变化">
                {monsters.map((monster) => (
                  <article
                    className={`tower-comparison-module tower-status-${monster.status}${
                      monster.changes.some(isConfirmedChange) ? ' is-confirmed-change' : ''
                    }${highlightedTargetKey === monsterTargetKey(monster.key)
                      ? ' is-announcement-target'
                      : ''}`}
                    key={monster.key}
                    ref={(element) => registerComparisonTarget(monsterTargetKey(monster.key), element)}
                    tabIndex={-1}
                  >
                    <header>
                      <div>
                        <span>
                          {`${monster.dataScopes.join('、')} · ${monster.appearsInWaves.length > 0
                            ? monster.appearsInWaves.map((wave) => `第${wave}波`).join('、')
                            : '出现波次未找到'}`}
                        </span>
                        <h2>{monster.monsterName}</h2>
                      </div>
                      <div className="tower-change-status" data-change-tone={monster.status === 'added' || monster.status === 'removed' ? monster.status : 'neutral'}>
                        <strong>{monsterStatusText(monster.status, monster.changes)}</strong>
                        {monster.changes.length > 0 && (
                          <span>{monster.changes.length} 项变化</span>
                        )}
                      </div>
                    </header>
                    {monster.changes.length === 0 ? (
                      <p className="tower-unchanged">生命、护甲和攻击力均未发现变化</p>
                    ) : (
                      <div className="comparison-table-wrap">
                        <ReviewTable className="comparison-table monster-comparison-table">
                          <thead>
                            <tr>
                              <th>变化内容</th>
                              <th>{oldValueHeading}</th>
                              <th>{newValueHeading}</th>
                              <th>变化幅度</th>
                            </tr>
                          </thead>
                          <tbody>
                            {monster.changes.map((change, index) => (
                              <tr className={isConfirmedChange(change) ? 'confirmed-change-row' : 'uncertain-change-row'} data-change-tone={changeTone(change)} key={`${change.field}:${index}`}>
                                <td className="comparison-change-field">{change.field}</td>
                                <td><div className="comparison-old-value"><ReadableComparisonValue value={change.oldValue} /></div></td>
                                <td><NewComparisonValue change={change} /></td>
                                <td><ChangeMagnitude change={change} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </ReviewTable>
                      </div>
                    )}
                  </article>
                ))}
                {monsters.length === 0 && (
                  <div className="empty-state compact">
                    <strong>当前筛选下没有怪物变化</strong>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </section>
  );
}
