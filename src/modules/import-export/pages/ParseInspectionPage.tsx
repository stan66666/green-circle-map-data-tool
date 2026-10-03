import { useEffect, useMemo, useState } from 'react';
import { ReadingStatus } from '@/shared/components/ReadingStatus.js';
import {
  AlertTriangle,
  CheckCircle2,
  FileQuestion,
  RefreshCw,
  ScanSearch,
  XCircle,
} from 'lucide-react';

import type { MapParseCounts, MapParseSummary } from '@/modules/maps/types/map-artifact.js';
import {
  parseInspectionClient,
  type ParseInventory,
  type ParseInventoryItem,
} from '../services/parse-inspection-client.js';

const statusText = {
  not_parsed: '尚未解析',
  parsing: '正在解析',
  ready: '解析完整',
  needs_review: '需要确认',
  failed: '解析失败',
} as const;

function CountDelta({ current, previous }: { current?: number; previous?: number }) {
  if (current === undefined || previous === undefined) return <span>无法比较</span>;
  const delta = current - previous;
  if (delta === 0) return <span>无数量变化</span>;
  return <strong className={delta > 0 ? 'inspection-delta-up' : 'inspection-delta-down'}>{delta > 0 ? `新增 ${delta}` : `减少 ${Math.abs(delta)}`}</strong>;
}

function countsValue(counts: MapParseCounts | null, field: keyof MapParseCounts): number | undefined {
  const value = counts?.[field];
  return typeof value === 'number' ? value : undefined;
}

function additions(current: ParseInventoryItem[], previous: ParseInventoryItem[]): ParseInventoryItem[] {
  const previousKeys = new Set(previous.map((item) => item.key));
  return current.filter((item) => !previousKeys.has(item.key));
}

function removals(current: ParseInventoryItem[], previous: ParseInventoryItem[]): ParseInventoryItem[] {
  const currentKeys = new Set(current.map((item) => item.key));
  return previous.filter((item) => !currentKeys.has(item.key));
}

function InventoryChanges({ current, previous }: { current?: ParseInventory; previous?: ParseInventory }) {
  if (!current || !previous) return null;
  const changes = [
    { label: '新增英雄', items: additions(current.heroes, previous.heroes), className: 'is-added' },
    { label: '新增成长塔', items: additions(current.growth, previous.growth), className: 'is-added' },
    { label: '新增怪物', items: additions(current.monsters, previous.monsters), className: 'is-added' },
    { label: '移除英雄', items: removals(current.heroes, previous.heroes), className: 'is-removed' },
    { label: '移除成长塔', items: removals(current.growth, previous.growth), className: 'is-removed' },
    { label: '移除怪物', items: removals(current.monsters, previous.monsters), className: 'is-removed' },
  ].filter((entry) => entry.items.length > 0);
  if (!changes.length) return <small className="inspection-identity-stable">身份清单无变化</small>;
  return <div className="inspection-identity-changes">{changes.map((entry) => <span className={entry.className} key={entry.label}><strong>{entry.label}</strong>{entry.items.map((item) => item.name).join('、')}</span>)}</div>;
}

export function ParseInspectionPage() {
  const [items, setItems] = useState<MapParseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [parsingMapId, setParsingMapId] = useState<string | null>(null);
  const [inventories, setInventories] = useState<Record<string, ParseInventory>>({});

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const statuses = await parseInspectionClient.list();
      setItems(statuses);
      const inventoryEntries = await Promise.all(statuses.map(async (status) => [status.mapId, await parseInspectionClient.inventory(status.mapId)] as const));
      setInventories(Object.fromEntries(inventoryEntries));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : '读取解析状态失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const summary = useMemo(() => ({
    ready: items.filter((item) => item.status === 'ready').length,
    review: items.filter((item) => item.status === 'needs_review').length,
    failed: items.filter((item) => item.status === 'failed' || item.status === 'not_parsed').length,
  }), [items]);

  async function reparse(mapId: string) {
    setParsingMapId(mapId);
    setError(null);
    try {
      const next = await parseInspectionClient.reparse(mapId);
      setItems((current) => current.map((item) => item.mapId === mapId ? next : item));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : '重新解析失败');
    } finally {
      setParsingMapId(null);
    }
  }

  return (
    <section className="page parse-inspection-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">新增内容守门</p>
          <h1>解析检查</h1>
        </div>
        <button className="button button-secondary" type="button" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={16} className={loading ? 'spin' : undefined} />刷新检查
        </button>
      </header>

      <section className="inspection-summary" aria-label="解析检查汇总">
        <article><CheckCircle2 /><span><strong>{summary.ready}</strong>解析完整</span></article>
        <article><AlertTriangle /><span><strong>{summary.review}</strong>需要确认</span></article>
        <article><FileQuestion /><span><strong>{summary.failed}</strong>未就绪</span></article>
      </section>

      <div className="inspection-explanation">
        <ScanSearch size={18} />
        <div><strong>每次添加地图都会重新发现塔和怪物</strong><span>数量变化会直接标出；出现“需要确认”或“解析失败”时，说明新内容可能采用了地图尚未识别的写法。</span></div>
      </div>

      {error && <div className="page-error" role="alert">{error}</div>}
      {loading && <ReadingStatus />}
      <section className="table-section inspection-table-section" aria-busy={loading}>
        {items.length ? (
          <div className="table-scroll">
            <table className="inspection-table">
              <thead><tr><th>地图版本</th><th>状态</th><th>英雄塔</th><th>成长塔</th><th>怪物</th><th>波次</th><th>与上一版本比较</th><th>操作</th></tr></thead>
              <tbody>
                {items.map((item, index) => {
                  const previous = items[index + 1];
                  return (
                    <tr key={item.mapId}>
                      <td className="primary-cell"><strong>{item.mapVersion || '版本未识别'}</strong><small>{item.mapName}</small></td>
                      <td>
                        <span className={`inspection-status inspection-status-${item.status}`}>{item.status === 'failed' ? <XCircle size={14} /> : item.status === 'ready' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}{statusText[item.status]}</span>
                        {item.review && (item.review.potentialTowerCount > 0 || item.review.unresolvedMonsterCount > 0 || item.review.unresolvedAbilityCount > 0 || (item.review.structuralAnomalyCount ?? 0) > 0) && (
                          <small className="inspection-review-summary">
                            {item.review.potentialTowerCount > 0 && `疑似新塔 ${item.review.potentialTowerCount}`}
                            {item.review.unresolvedMonsterCount > 0 && ` 未识别怪物 ${item.review.unresolvedMonsterCount}`}
                            {item.review.unresolvedAbilityCount > 0 && ` 未识别技能 ${item.review.unresolvedAbilityCount}`}
                            {(item.review.structuralAnomalyCount ?? 0) > 0 && ` 结构突变 ${item.review.structuralAnomalyCount}`}
                          </small>
                        )}
                      </td>
                      <td>{item.counts?.heroTowers ?? '未知'}</td>
                      <td>{item.counts?.growthTowers ?? '未知'}</td>
                      <td>{item.counts?.monsters ?? '未知'}</td>
                      <td>{item.counts?.waves ?? '未知'}</td>
                      <td className="inspection-deltas">
                        {!previous ? <span>最早版本</span> : <>
                          <span>英雄 <CountDelta current={countsValue(item.counts, 'heroTowers')} previous={countsValue(previous.counts, 'heroTowers')} /></span>
                          <span>成长 <CountDelta current={countsValue(item.counts, 'growthTowers')} previous={countsValue(previous.counts, 'growthTowers')} /></span>
                          <span>怪物 <CountDelta current={countsValue(item.counts, 'monsters')} previous={countsValue(previous.counts, 'monsters')} /></span>
                          <InventoryChanges current={inventories[item.mapId]} previous={inventories[previous.mapId]} />
                        </>}
                      </td>
                      <td><button className="icon-button inspection-reparse" type="button" title="重新解析" aria-label={`重新解析 ${item.mapVersion}`} disabled={parsingMapId !== null} onClick={() => void reparse(item.mapId)}><RefreshCw size={16} className={parsingMapId === item.mapId ? 'spin' : undefined} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : !loading && <div className="empty-state"><strong>暂无地图</strong><span>添加地图后会在这里检查解析结果。</span></div>}
      </section>
    </section>
  );
}
