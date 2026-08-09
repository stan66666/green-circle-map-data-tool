import { Trash2 } from 'lucide-react';

import type { TowerDetailText } from '../store/battle-record-editor-store.js';

interface SelectedTower extends TowerDetailText {
  option: {
    id: string;
    name: string;
    internalId: string | null;
    type: string;
  };
}

interface BattleTowerUsageTableProps {
  categoryLabel: '成长塔' | '英雄塔';
  towers: SelectedTower[];
  errors: Partial<Record<string, string>>;
  onUpdate(id: string, detail: Partial<TowerDetailText>): void;
  onRemove(id: string): void;
}

const fields: Array<{
  key: keyof TowerDetailText;
  label: string;
  placeholder: string;
}> = [
  { key: 'finalLevel', label: '最终等级', placeholder: '未知' },
  { key: 'totalDamage', label: '总伤害', placeholder: '未知' },
  { key: 'kills', label: '击杀数', placeholder: '未知' },
  { key: 'investment', label: '投入金额', placeholder: '未知' },
];

export function BattleTowerUsageTable({
  categoryLabel,
  towers,
  errors,
  onUpdate,
  onRemove,
}: BattleTowerUsageTableProps) {
  if (towers.length === 0) {
    return <p className="battle-zero-category">尚未选择{categoryLabel}</p>;
  }

  return (
    <div className="table-scroll">
      <table className="battle-usage-table">
        <thead>
          <tr>
            <th>塔</th>
            {fields.map((field) => <th key={field.key}>{field.label}</th>)}
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {towers.map((tower) => (
            <tr key={tower.option.id}>
              <td>
                <strong>{tower.option.name}</strong>
                <small>{tower.option.internalId ?? '无内部 ID'} · {tower.option.type}</small>
                {errors[tower.option.id] && (
                  <span className="field-error" role="alert">{errors[tower.option.id]}</span>
                )}
              </td>
              {fields.map((field) => (
                <td key={field.key}>
                  <label className="sr-only" htmlFor={`${categoryLabel}-${tower.option.id}-${field.key}`}>
                    {tower.option.name} {field.label}
                  </label>
                  <input
                    id={`${categoryLabel}-${tower.option.id}-${field.key}`}
                    inputMode="decimal"
                    value={tower[field.key]}
                    placeholder={field.placeholder}
                    onChange={(event) => onUpdate(tower.option.id, {
                      [field.key]: event.target.value,
                    })}
                  />
                </td>
              ))}
              <td>
                <button
                  type="button"
                  className="icon-button danger"
                  title={`移除 ${tower.option.name}`}
                  aria-label={`移除 ${tower.option.name}`}
                  onClick={() => onRemove(tower.option.id)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
