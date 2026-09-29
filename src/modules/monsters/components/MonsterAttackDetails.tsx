import type { MonsterAttackForm } from '../types/monster-data.js';

function value(value: string): string {
  return value || '未找到';
}

export function MonsterAttackDetails({
  forms,
  showExtendedDetails = true,
  showCollapsedDetails = false,
}: {
  forms: MonsterAttackForm[];
  showExtendedDetails?: boolean;
  showCollapsedDetails?: boolean;
}) {
  if (forms.length === 0) return <span className="monster-unknown">无普通攻击数据</span>;
  return (
    <div className="monster-attack-list">
      {forms.map((form) => (
        <div className={form.operationalStatus === 'invalid' ? 'is-invalid' : form.needsManualReview ? 'needs-review' : undefined} key={form.key}>
          <strong>{form.label}{form.isDisplayed ? '' : '（备用配置）'}</strong>
          <span>{`攻击力 ${value(form.damage)} · ${value(form.attackType)}`}</span>
          <small>{`间隔 ${value(form.interval)}秒 · 范围 ${value(form.range)}`}</small>
          {showExtendedDetails && (
            <small>{`攻击目标 ${value(form.targetText)}${form.weaponType ? ` · ${form.weaponType}` : ''}`}</small>
          )}
          {showExtendedDetails && form.enabledState && form.enabledState !== '地图未直接标明' && <small>{form.enabledState}</small>}
          {form.operationalStatus === 'invalid' && form.operationalStatusText && <small className="monster-attack-invalid">{form.operationalStatusText}</small>}
          {showExtendedDetails && form.notes && <small>{form.notes}</small>}
          {!showExtendedDetails && showCollapsedDetails && (
            <details className="monster-attack-more">
              <summary>更多规则</summary>
              <small>{`攻击目标 ${value(form.targetText)}${form.weaponType ? ` · ${form.weaponType}` : ''}`}</small>
              {form.enabledState && form.enabledState !== '地图未直接标明' && <small>{form.enabledState}</small>}
              {form.notes && <small>{form.notes}</small>}
            </details>
          )}
        </div>
      ))}
    </div>
  );
}
