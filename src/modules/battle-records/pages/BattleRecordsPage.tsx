import { CheckCircle2 } from 'lucide-react';
import { useEffect } from 'react';
import { useStore } from 'zustand';

import { BattleRecordCreateForm } from '../components/BattleRecordCreateForm.js';
import { battleRecordEditorStore } from '../store/battle-record-editor-store.js';

export function BattleRecordsPage() {
  const state = useStore(battleRecordEditorStore);

  useEffect(() => {
    void battleRecordEditorStore.getState().initialize();
    return () => battleRecordEditorStore.getState().reset();
  }, []);

  const resetAndReload = () => {
    state.reset();
    void battleRecordEditorStore.getState().initialize();
  };

  return (
    <section className="page battle-records-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">对局记录</p>
          <h1>新增对局</h1>
        </div>
      </header>

      {state.mapsLoading && <p className="battle-loading">正在加载活动地图...</p>}
      {state.mapsError && (
        <div className="page-error" role="alert">
          <span>{state.mapsError}</span>
          <button type="button" className="button button-secondary" onClick={() => void state.initialize()}>
            重试加载地图
          </button>
        </div>
      )}
      {!state.mapsLoading && !state.mapsError && state.maps.length === 0 && (
        <div className="empty-state compact">
          <strong>当前没有可用于新增对局的活动地图。</strong>
          <span>请先在地图管理中添加或恢复可用地图。</span>
        </div>
      )}
      {state.serviceError && <div className="page-error" role="alert">{state.serviceError}</div>}
      {state.createdRecordId && (
        <div className="battle-success" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <span>对局已创建，编号：{state.createdRecordId}</span>
          <button type="button" className="button button-secondary" onClick={resetAndReload}>
            继续新增
          </button>
        </div>
      )}

      <BattleRecordCreateForm state={state} onReset={resetAndReload} />

      {state.pendingMapId && (
        <div className="dialog-backdrop">
          <section className="dialog-panel confirm-dialog" role="dialog" aria-modal="true" aria-label="确认切换地图版本">
            <header className="dialog-header"><h2>确认切换地图版本</h2></header>
            <p>切换后将清空当前已选的成长塔和英雄塔明细。</p>
            <div className="dialog-actions">
              <button type="button" className="button button-secondary" onClick={state.cancelMapChange}>取消</button>
              <button type="button" className="button button-primary" onClick={() => void state.confirmMapChange()}>确认切换</button>
            </div>
          </section>
        </div>
      )}
      {state.pendingTowerClear && (
        <div className="dialog-backdrop">
          <section className="dialog-panel confirm-dialog" role="dialog" aria-modal="true" aria-label="确认清空塔明细">
            <header className="dialog-header"><h2>确认清空塔明细</h2></header>
            <p>切换为未记录塔信息会清空当前两类塔明细。</p>
            <div className="dialog-actions">
              <button type="button" className="button button-secondary" onClick={state.cancelTowerDataClear}>取消</button>
              <button type="button" className="button button-primary" onClick={state.confirmTowerDataClear}>确认清空</button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
