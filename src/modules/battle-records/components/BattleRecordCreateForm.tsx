import { RotateCcw, Save } from 'lucide-react';

import type { BattleRecordEditorState } from '../store/battle-record-editor-store.js';
import { BattleTowerSelector } from './BattleTowerSelector.js';
import { BattleTowerUsageTable } from './BattleTowerUsageTable.js';

interface BattleRecordCreateFormProps {
  state: BattleRecordEditorState;
  onReset(): void;
}

function FieldError({ message }: { message?: string }) {
  return message ? <span className="field-error" role="alert">{message}</span> : null;
}

export function BattleRecordCreateForm({ state, onReset }: BattleRecordCreateFormProps) {
  const growthErrors = Object.fromEntries(
    state.growthTowers.map((tower) => [
      tower.option.id,
      state.formErrors[`growth:${tower.option.id}`],
    ]),
  );
  const heroErrors = Object.fromEntries(
    state.heroTowers.map((tower) => [
      tower.option.id,
      state.formErrors[`hero:${tower.option.id}`],
    ]),
  );

  return (
    <form className="battle-create-form" onSubmit={(event) => {
      event.preventDefault();
      void state.submit();
    }}>
      <section className="battle-form-section" aria-labelledby="battle-basic-heading">
        <div className="section-heading">
          <div>
            <h2 id="battle-basic-heading">对局信息</h2>
            <p>只记录明确知道的数据，未知数值保持为空。</p>
          </div>
        </div>
        <div className="battle-basic-grid">
          <label>
            <span>地图版本</span>
            <select
              aria-label="地图版本"
              value={state.mapId}
              onChange={(event) => void state.selectMap(event.target.value)}
              disabled={state.mapsLoading}
            >
              <option value="">请选择地图版本</option>
              {state.maps.map((map) => (
                <option key={map.id} value={map.id}>{map.name} / {map.version || '未填写版本'}</option>
              ))}
            </select>
            <FieldError message={state.formErrors.mapId} />
          </label>
          <label>
            <span>对局日期和时间</span>
            <input
              type="datetime-local"
              value={state.playedAt}
              onChange={(event) => state.setPlayedAt(event.target.value)}
            />
            <FieldError message={state.formErrors.playedAt} />
          </label>
          <label>
            <span>难度</span>
            <span className="battle-inline-input">
              <input
                value={state.difficulty}
                onChange={(event) => state.setDifficulty(event.target.value)}
                placeholder="输入真实难度或选择未知"
              />
              <button type="button" className="button button-secondary" onClick={() => state.setDifficulty('unknown')}>
                设为未知难度
              </button>
            </span>
            <FieldError message={state.formErrors.difficulty} />
          </label>
          <fieldset className="battle-segment-field">
            <legend>对局结果</legend>
            <div className="segmented-control">
              {[
                ['success', '成功'],
                ['failure', '失败'],
                ['unfinished', '未完成'],
              ].map(([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="battle-result"
                    checked={state.result === value}
                    onChange={() => state.setResult(value as 'success' | 'failure' | 'unfinished')}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <FieldError message={state.formErrors.result} />
          </fieldset>
          <label>
            <span>玩家人数</span>
            <input
              inputMode="numeric"
              value={state.playerCount}
              onChange={(event) => state.setPlayerCount(event.target.value)}
              placeholder="未知"
            />
            <FieldError message={state.formErrors.playerCount} />
          </label>
          <fieldset className="battle-duration-field">
            <legend>时长</legend>
            <div>
              {(['hours', 'minutes', 'seconds'] as const).map((field) => (
                <label key={field}>
                  <span>时长{field === 'hours' ? '小时' : field === 'minutes' ? '分钟' : '秒'}</span>
                  <input
                    inputMode="numeric"
                    value={state.duration[field]}
                    placeholder="空"
                    onChange={(event) => state.setDuration({
                      ...state.duration,
                      [field]: event.target.value,
                    })}
                  />
                </label>
              ))}
            </div>
            <FieldError message={state.formErrors.duration} />
          </fieldset>
          <label className="battle-notes-field">
            <span>备注</span>
            <textarea value={state.notes} onChange={(event) => state.setNotes(event.target.value)} />
          </label>
        </div>
      </section>

      <section className="battle-form-section" aria-labelledby="battle-tower-status-heading">
        <div className="section-heading">
          <div>
            <h2 id="battle-tower-status-heading">塔信息录入状态</h2>
            <p>状态由你明确选择，不根据塔数量自动推断。</p>
          </div>
        </div>
        <fieldset className="battle-status-control">
          <legend className="sr-only">塔信息录入状态</legend>
          <div className="segmented-control">
            <label>
              <input
                type="radio"
                name="tower-data-status"
                checked={state.towerDataStatus === 'not_recorded'}
                onChange={() => state.setTowerDataStatus('not_recorded')}
              />
              <span>未记录塔信息</span>
            </label>
            <label>
              <input
                type="radio"
                name="tower-data-status"
                checked={state.towerDataStatus === 'recorded'}
                onChange={() => state.setTowerDataStatus('recorded')}
              />
              <span>已记录塔信息</span>
            </label>
          </div>
        </fieldset>
        <FieldError message={state.formErrors.towers} />
        {state.towerDataStatus === 'not_recorded' ? (
          <p className="battle-status-message">本局塔信息尚未录入</p>
        ) : (
          <div className="battle-tower-editor" aria-busy={state.towerOptionsLoading}>
            {state.growthTowers.length === 0 && state.heroTowers.length === 0 && (
              <p className="battle-status-message">已记录，塔明细为零</p>
            )}
            {state.towerOptionsError && <p className="page-error" role="alert">{state.towerOptionsError}</p>}
            <section className="battle-tower-category" aria-labelledby="growth-tower-heading">
              <h3 id="growth-tower-heading">成长塔</h3>
              <BattleTowerSelector
                categoryLabel="成长塔"
                options={state.growthOptions}
                selectedIds={state.growthTowers.map((tower) => tower.option.id)}
                disabled={!state.mapId || state.towerOptionsLoading}
                onAdd={state.addGrowthTower}
              />
              <BattleTowerUsageTable
                categoryLabel="成长塔"
                towers={state.growthTowers}
                errors={growthErrors}
                onUpdate={state.updateGrowthTowerDetail}
                onRemove={state.removeGrowthTower}
              />
            </section>
            <section className="battle-tower-category" aria-labelledby="hero-tower-heading">
              <h3 id="hero-tower-heading">英雄塔</h3>
              <BattleTowerSelector
                categoryLabel="英雄塔"
                options={state.heroOptions}
                selectedIds={state.heroTowers.map((tower) => tower.option.id)}
                disabled={!state.mapId || state.towerOptionsLoading}
                onAdd={state.addHeroTower}
              />
              <BattleTowerUsageTable
                categoryLabel="英雄塔"
                towers={state.heroTowers}
                errors={heroErrors}
                onUpdate={state.updateHeroTowerDetail}
                onRemove={state.removeHeroTower}
              />
            </section>
          </div>
        )}
      </section>

      <div className="battle-form-actions">
        <button type="button" className="button button-secondary" onClick={onReset}>
          <RotateCcw size={16} aria-hidden="true" />重置
        </button>
        <button type="submit" className="button button-primary" disabled={state.submitting}>
          <Save size={16} aria-hidden="true" />
          {state.submitting ? '正在保存' : '保存对局'}
        </button>
      </div>
    </form>
  );
}
