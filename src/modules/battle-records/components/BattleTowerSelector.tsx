import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

interface TowerOption {
  id: string;
  name: string;
  internalId: string | null;
  type: string;
}

interface BattleTowerSelectorProps {
  categoryLabel: '成长塔' | '英雄塔';
  options: TowerOption[];
  selectedIds: string[];
  disabled?: boolean;
  onAdd(id: string): void;
}

export function BattleTowerSelector({
  categoryLabel,
  options,
  selectedIds,
  disabled = false,
  onAdd,
}: BattleTowerSelectorProps) {
  const [search, setSearch] = useState('');
  const [choice, setChoice] = useState('');
  const available = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('zh-CN');
    return options.filter((option) => {
      if (selectedIds.includes(option.id)) return false;
      if (!term) return true;
      return `${option.name} ${option.internalId ?? ''}`
        .toLocaleLowerCase('zh-CN')
        .includes(term);
    });
  }, [options, search, selectedIds]);
  const effectiveChoice = available.some((option) => option.id === choice)
    ? choice
    : available[0]?.id ?? '';

  return (
    <div className="battle-tower-selector">
      <label className="battle-search-field">
        <span>搜索{categoryLabel}</span>
        <span className="battle-search-input">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            disabled={disabled}
          />
        </span>
      </label>
      <label>
        <span>可选{categoryLabel}</span>
        <select
          aria-label={`可选${categoryLabel}`}
          value={effectiveChoice}
          onChange={(event) => setChoice(event.target.value)}
          disabled={disabled || available.length === 0}
        >
          {available.length === 0 && <option value="">没有可添加的{categoryLabel}</option>}
          {available.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name} / {option.internalId ?? '无内部 ID'} / {option.type}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="button button-secondary battle-add-tower"
        disabled={disabled || !effectiveChoice}
        onClick={() => onAdd(effectiveChoice)}
      >
        <Plus size={16} aria-hidden="true" />
        添加{categoryLabel}
      </button>
    </div>
  );
}
