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
import { DataCoveragePanel } from '../components/DataCoveragePanel.js';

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

function ReadableComparisonValue({ value, children }: { value: string; children?: ReactNode }) {
  value = formatGameDataText(value);
  if (value.length <= 100) return <>{children ?? value}</>;
  const sentences = value.match(/[^。；\n]+[。；]?/gu) ?? [value];
  const first = sentences[0] || value;
  return <div className="comparison-readable-value">
    <p>{first.length > 100 ? `${first.slice(0, 100)}…` : first}</p>
    <details><summary>展开完整说明</summary><div>{sentences.map((sentence, index) => <p key={index}>{sentence}</p>)}</div></details>
  </div>;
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
    return '公告提及，但所选版本未发现对应实际改动';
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
        <p>公告只作查找线索，地图里的全部实际改动仍会继续对比。</p>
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
  const groups = filterSupplementalGroups(report.groups, scope, query);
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

  const { summary } = report;
  return (
    <section
      className={`common-fact-coverage${report.coverageComplete ? ' is-complete' : ' has-issues'}`}
      aria-label="全量补漏核对"
    >
      <header className="common-fact-coverage-header">
        <div>
          <Database size={19} aria-hidden="true" />
          <div>
            <h2>其它数据与核对依据</h2>
            <p>
              主对比展示具体数据差异。资料补充和未确认的来源记录可按筛选查看。
            </p>
          </div>
        </div>
        <strong>{report.coverageComplete ? '检测差异已分类' : '需要核对'}</strong>
      </header>

      {expanded && <div className="common-fact-coverage-summary">
        <span>已在主对比展示 <strong>{summary.alreadyDisplayed}</strong></span>
        <span>底层补充 <strong>{summary.supplemental}</strong></span>
        <span>资料补充 <strong>{report.groups.flatMap(group => group.changes).filter(change => change.assessment === 'data_supplement').length}</strong></span>
        <span>需要核对 <strong>{report.groups.flatMap(group => group.changes).filter(change => change.assessment === 'needs_review' || (!change.assessment && change.certainty === 'uncertain')).length}</strong></span>
        <span>待归属 <strong>{summary.unassigned}</strong></span>
      </div>}

      {summary.supplemental === 0 ? (
        <p className="common-fact-coverage-empty">所有业务变化都已被主对比覆盖，没有另外的补充项。</p>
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
                        {change.assessment === 'data_supplement' ? <em>资料补充</em> : (change.assessment === 'needs_review' || change.certainty === 'uncertain') && <em>待核对</em>}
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
  const [highlightedTargetKey, setHighlightedTargetKey] = useState<string | null>(null);
  const [selectedTargetKey, setSelectedTargetKey] = useState<string | null>(null);
  const [navigationScope, setNavigationScope] = useState<ChangeNavigationScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const comparisonTargetRefs = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    setNavigationScope('all');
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
    if (target) { setNavigationScope(target.scopes.includes('all') ? 'all' : target.scopes.includes('review') ? 'review' : 'supplement'); setSearchQuery(''); navigateToTarget(target); }
  }

  const registerComparisonTarget = useCallback((key: string, element: HTMLElement | null) => {
    if (element) comparisonTargetRefs.current.set(key, element);
    else comparisonTargetRefs.current.delete(key);
  }, []);

  function selectNavigationScope(scope: ChangeNavigationScope) {
    setNavigationScope(scope);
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
    return entries.map(entry => ({ ...entry, changes: filterChanges(name(entry), entry.changes.map(change => ({ ...change, direction: changeDirection(change) })), navigationScope, searchQuery) }))
      .filter((entry, index) => entry.changes.length > 0 || (entries[index].changes.length === 0 &&
        name(entry).toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()) &&
        (navigationScope === 'all' || navigationScope === 'monsters' ||
          (navigationScope === 'structural' && ['added', 'removed'].includes(entry.status)))));
  }
  const towers = navigationScope === 'pets' || navigationScope === 'monsters' ? [] : filteredEntries(state.visibleTowers(), t => t.towerName);
  const monsters = navigationScope === 'pets' ? [] : filteredEntries(state.visibleMonsters(), t => t.monsterName);
  const classifiedTowers = navigationScope === 'pets' || navigationScope === 'monsters' ? [] : filteredEntries(state.visibleClassifiedTowers(), t => t.towerName);
  const confirmedTowerCount = state.report?.towers.filter((tower) =>
    tower.changes.some(change => isConfirmedChange(change) && change.evidenceKind !== 'map_description'),
  ).length ?? 0;
  const confirmedChangeCount = state.report?.towers.reduce(
    (total, tower) =>
      total + tower.changes.filter(change => isConfirmedChange(change) && change.evidenceKind !== 'map_description').length,
    0,
  ) ?? 0;
  const reviewTowerCount = state.report?.towers.filter((tower) =>
    tower.changes.some((change) => changeAssessment(change) === 'needs_review'),
  ).length ?? 0;
  const supplementedTowerCount = state.report?.towers.filter((tower) =>
    tower.changes.some((change) => changeAssessment(change) === 'data_supplement'),
  ).length ?? 0;
  const monsterChangeCount = state.report?.monsters.reduce(
    (total, monster) => total + monster.changes.length,
    0,
  ) ?? 0;
  const classifiedTowerChangeCount = state.report?.classifiedTowers.reduce(
    (total, tower) => total + tower.changes.length,
    0,
  ) ?? 0;
  const towerChangeCount = state.report?.towers.reduce(
    (total, tower) => total + tower.changes.length,
    0,
  ) ?? 0;
  const changedTowerCount = state.report?.towers.filter(
    (tower) => tower.status !== 'unchanged',
  ).length ?? 0;
  const changedClassifiedTowerCount = state.report?.classifiedTowers.filter(
    (tower) => tower.status !== 'unchanged',
  ).length ?? 0;
  const changedMonsterCount = state.report?.monsters.filter(
    (monster) => monster.status !== 'unchanged',
  ).length ?? 0;
  const supplementalCount = state.report?.commonFactDomainCoverage?.groups.reduce((sum, group) => sum + group.changes.length, 0) ?? 0;
  const totalChangeCount = towerChangeCount + classifiedTowerChangeCount + monsterChangeCount + supplementalCount;
  // Primary reports have no raw IDs for towers. Only merge a supplemental owner when its domain/name maps unambiguously.
  const primaryTargets = navigationTargets.filter(t => t.kind !== 'supplement');
  const supplementalTargets = navigationTargets.filter(t => t.kind === 'supplement');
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
    <section className="page comparison-page">
      <ModuleHeader chapter="变化审阅 / 修订卷宗" className="page-header">
        <div>
          <p className="page-kicker">地图版本变化</p>
          <h1>地图数据对比</h1>
        </div>
      </ModuleHeader>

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
            disabled={state.loading && state.maps.length === 0}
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

        <ArrowRight className="comparison-map-arrow" aria-hidden="true" />

        <div className="comparison-map-field">
          <label htmlFor="current-map">新地图</label>
          <PolishSelect
            id="current-map"
            title={current ? buildMapDisplayLabel(current) : undefined}
            aria-describedby={current ? 'current-map-meta' : undefined}
            disabled={state.loading && state.maps.length === 0}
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

      {state.report && (
        <>
          <AnnouncementAuditPanel
            audit={state.report.announcementAudit}
            onNavigateToChange={navigateToAnnouncementChange}
          />
          <section className="actual-comparison-title">
            <SearchCheck size={20} aria-hidden="true" />
            <div>
              <h2>地图真实全量对比</h2>
              <p>以下结果直接来自两张地图的实际数据，不受更新公告限制。</p>
            </div>
          </section>
          <p className="comparison-version-pair" aria-label="当前对比版本">
            {`${state.report.baselineLabel} → ${state.report.currentLabel}`}
          </p>
          <section className="comparison-total-overview" aria-label="总对比结果">
            <header>
              <div>
                <SearchCheck size={19} aria-hidden="true" />
                <div>
                  <span>总对比结果</span>
                  <h2>{`${totalObjectCount} 个变化对象，${totalChangeCount} 项差异`}</h2>
                </div>
              </div>
              <strong>{changedModuleCount === 0 ? '三个主模块均无变化' : `${changedModuleCount} / 3 个模块发现变化`}</strong>
              <span>{`另含 ${supplementalCount} 项补充变化（包括宠物及待归属数据）`}</span>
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
              <span>确认变化才判断加强或削弱；资料补充不代表作者改动；待核对保留原始数据</span>
            </header>
            <div className="comparison-change-scope-list">
              {([
                ['all', '全部', '查看全部变化'],
                ['buff', '加强', '只看加强'],
                ['nerf', '削弱', '只看削弱'],
                ['structural', '新增/删除', '只看新增或删除'],
                ['content', '内容变化', '只看内容变化'],
                ['monsters', '怪物', '只看怪物变化'],
                ['pets', '宠物', '只看宠物变化'],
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
                    aria-label={`${accessibleLabel}，共${count}项`}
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
                  ? '当前类型没有变化'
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
                    : `共 ${scopedNavigationTargets.length} 处变化位置`}
              </span>
              <button
                type="button"
                aria-label="上一处变化"
                title="上一处变化"
                disabled={scopedNavigationTargets.length === 0}
                onClick={() => navigateByOffset(-1)}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="下一处变化"
                title="下一处变化"
                disabled={scopedNavigationTargets.length === 0}
                onClick={() => navigateByOffset(1)}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
          </section>
          {state.report.commonFactDomainCoverage && (
            <CommonFactCoveragePanel report={state.report.commonFactDomainCoverage} scope={navigationScope} query={searchQuery} targetKey={highlightedTargetKey} registerTarget={registerComparisonTarget} />
          )}
          {state.report.dataCoverageComparison && <DataCoveragePanel report={state.report.dataCoverageComparison} />}
          {state.report.commonFactComparison?.knownCoverage && (
            <details className="common-fact-coverage has-issues" aria-label="已知覆盖范围">
              <summary>查看数据核对范围与限制</summary>
              <h2>已知覆盖范围</h2>
              <p>当前核对已提取的塔、技能、怪物和宠物工件；尚不代表完整地图覆盖。</p>
              <p>已知事实 {state.report.commonFactComparison.knownCoverage.knownFacts}；待核实事实 {state.report.commonFactComparison.knownCoverage.uncertainFacts}；解释覆盖退化 {state.report.commonFactComparison.knownCoverage.coverageRegressions}。</p>
              <p>基线快照：{state.report.commonFactComparison.knownCoverage.baselineSnapshotIdentity === 'verified' ? '身份已核验' : '旧工件，完整身份未核验'}；当前快照：{state.report.commonFactComparison.knownCoverage.currentSnapshotIdentity === 'verified' ? '身份已核验' : '旧工件，完整身份未核验'}。</p>
              <p>未闭环范围：{state.report.commonFactComparison.knownCoverage.unknownRegions.join('；')}。</p>
            </details>
          )}
          {!!state.report.commonFactComparison?.descriptionChanges?.length && (
            <details className="comparison-known-coverage">
              <summary>查看游戏内说明文字的变化（与实际效果分开记录）</summary>
              {state.report.commonFactComparison.descriptionChanges.map(change => (
                <article key={change.factId}>
                  <strong>{change.subjectName}</strong>
                  <div className="comparison-old-value"><ReadableComparisonValue value={typeof change.oldValue === 'string' ? change.oldValue : JSON.stringify(change.oldValue)} /></div>
                  <div><ReadableComparisonValue value={typeof change.newValue === 'string' ? change.newValue : JSON.stringify(change.newValue)} /></div>
                </article>
              ))}
            </details>
          )}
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
                  {`本次对比发现 ${state.report.monsterSummary.added + state.report.monsterSummary.removed + state.report.monsterSummary.modified} 种怪物有变化${state.report.monsterSummary.ruleModified ? `，另有 ${state.report.monsterSummary.ruleModified} 个宝宝技能池变化` : ''}，共 ${monsterChangeCount} 项差异`}
                </p>
              </section>

              <section className="comparison-summary monster-comparison-summary" aria-label="怪物变化摘要">
                <span>旧版怪物 <strong>{state.report.monsterSummary.baselineTotal}</strong></span>
                <span>新版怪物 <strong>{state.report.monsterSummary.currentTotal}</strong></span>
                <span>共同怪物 <strong>{state.report.monsterSummary.comparable}</strong></span>
                <span>新增 <strong>{state.report.monsterSummary.added}</strong></span>
                <span>删除 <strong>{state.report.monsterSummary.removed}</strong></span>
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
