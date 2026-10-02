import type { PlayerChangeDirection } from '../types/comparison.js';

const NUMBER_PATTERN = /(?<![\d.])[+\-−]?\d+(?:\.\d+)?(?:[%％])?/gu;

interface NumericToken {
  value: number;
  isPercent: boolean;
  index: number;
  length: number;
}

function numericTokens(value: string): NumericToken[] {
  return Array.from(value.matchAll(NUMBER_PATTERN), (match) => ({
    value: Number.parseFloat(match[0].replace('−', '-')),
    isPercent: /[%％]$/u.test(match[0]),
    index: match.index,
    length: match[0].length,
  })).filter((token) => Number.isFinite(token.value));
}

// Fractions in parentheses repeat the preceding percentage, not separate stats.
function comparisonText(value: string): string {
  return value.replace(/([%％])\s*[（(]\s*\d+\s*\/\s*\d+\s*[）)]/gu, '$1');
}

function magnitudeSubject(source: string, token: NumericToken): string {
  const before = source.slice(0, token.index);
  const after = source.slice(token.index + token.length);
  if (/每攻击\s*$/u.test(before) && /^次/u.test(after)) return '触发所需攻击次数';
  const label = before.match(/(攻击间隔|冷却|魔法消耗|持续时间|作用范围|攻击力|生命|护甲)\s*$/u)?.[1];
  if (label) return label;
  if (/^\s*(?:点)?伤害/u.test(after)) return '伤害';
  return '';
}

function numericSkeleton(value: string): string {
  return value.replace(NUMBER_PATTERN, '#').replace(/\s+/gu, ' ').trim();
}

function formatNumber(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(3).replace(/0+$/u, '').replace(/\.$/u, '');
}

function formatPercentage(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function direction(field: string, delta: number): string {
  if (field === '冷却' || field === '攻击间隔') {
    return delta > 0 ? '延长' : '缩短';
  }
  if (['实际伤害', '攻击', '生命', '护甲', '范围', '概率'].includes(field)) {
    return delta > 0 ? '提升' : '降低';
  }
  return delta > 0 ? '增加' : '减少';
}

type NumericPreference = 'higher' | 'lower';

// Phase 1 supports scalar/range stats only. Arithmetic, variables, thresholds
// and level lists need a proof of variable domains and binding before direction
// or a percentage may be asserted. A matching numeric skeleton is not proof.
export function requiresFormulaProof(value: string): boolean {
  const text = comparisonText(value);
  return /[*/×÷=<>＜＞≤≥^]|(?:函数|系数|取整|档位|否则|当.*时|乘|除以|不低于|不高于|低于|小于|大于|高于|超过|不足|达到|最多|至少|阈值)/u.test(text)
    || /[\p{L})）]\s*[+\-]\s*[\d\p{L}]/u.test(text)
    || /\d\s*\/\s*\d/u.test(text);
}

function fieldPreference(field: string): NumericPreference | null {
  if (/(?:攻击间隔|冷却|前摇|后摇|触发间隔|魔法消耗|费用)/u.test(field)) {
    return 'lower';
  }
  if (/(?:伤害|攻击|生命|护甲|范围|概率|几率|持续时间)/u.test(field)) {
    return 'higher';
  }
  return null;
}

function tokenPreference(
  source: string,
  token: NumericToken,
  field: string,
): NumericPreference | null {
  const explicit = fieldPreference(field);
  if (explicit) return explicit;

  const before = source.slice(Math.max(0, token.index - 14), token.index);
  const after = source.slice(token.index + token.length, token.index + token.length + 14);
  const context = `${before}#${after}`;
  if (
    /(?:每攻击|每隔|攻击间隔|冷却|前摇|后摇|触发间隔|魔法消耗|费用|消耗)\s*$/u.test(before) ||
    /^\s*(?:次|秒|分钟)\s*(?:触发|发动)/u.test(after)
  ) {
    return 'lower';
  }
  if (/(?:造成|增加|提升|恢复|获得)[^#]*#|#\s*(?:点|%|％)?\s*(?:伤害|攻击力|生命|护甲|范围|概率|几率|持续时间)/u.test(context)) {
    return 'higher';
  }
  return null;
}

export function classifyChangeDirection(
  oldValue: string,
  newValue: string,
  field: string,
): PlayerChangeDirection {
  oldValue = comparisonText(oldValue);
  newValue = comparisonText(newValue);
  if (requiresFormulaProof(oldValue) || requiresFormulaProof(newValue)) return 'unknown';
  const oldTokens = numericTokens(oldValue);
  const newTokens = numericTokens(newValue);
  if (
    oldTokens.length === 0 ||
    oldTokens.length !== newTokens.length ||
    numericSkeleton(oldValue) !== numericSkeleton(newValue)
  ) {
    return 'neutral';
  }

  const directions = new Set<'buff' | 'nerf'>();
  for (let index = 0; index < oldTokens.length; index += 1) {
    const oldToken = oldTokens[index];
    const newToken = newTokens[index];
    if (!oldToken || !newToken || oldToken.isPercent !== newToken.isPercent) {
      return 'neutral';
    }
    const delta = newToken.value - oldToken.value;
    if (delta === 0) continue;
    const oldPreference = tokenPreference(oldValue, oldToken, field);
    const newPreference = tokenPreference(newValue, newToken, field);
    if (!oldPreference || oldPreference !== newPreference) return 'neutral';
    const isBuff = oldPreference === 'higher' ? delta > 0 : delta < 0;
    directions.add(isBuff ? 'buff' : 'nerf');
  }
  if (directions.size === 2) return 'mixed';
  return directions.values().next().value ?? 'neutral';
}

export function buildChangeMagnitude(
  oldValue: string,
  newValue: string,
  field: string,
): string[] {
  oldValue = comparisonText(oldValue);
  newValue = comparisonText(newValue);
  if (requiresFormulaProof(oldValue) || requiresFormulaProof(newValue)) return [];
  const oldTokens = numericTokens(oldValue);
  const newTokens = numericTokens(newValue);
  if (
    oldTokens.length === 0 ||
    oldTokens.length !== newTokens.length ||
    numericSkeleton(oldValue) !== numericSkeleton(newValue)
  ) {
    return [];
  }

  const result: string[] = [];
  for (let index = 0; index < oldTokens.length; index += 1) {
    const oldToken = oldTokens[index];
    const newToken = newTokens[index];
    if (!oldToken || !newToken || oldToken.isPercent !== newToken.isPercent) continue;
    const delta = newToken.value - oldToken.value;
    if (delta === 0) continue;

    const isRange = /^\d+(?:\.\d+)?-\d+(?:\.\d+)?$/u.test(oldValue);
    const subject = oldTokens.length > 1
      ? (isRange ? (index === 0 ? '下限' : '上限') : magnitudeSubject(oldValue, oldToken))
      : '';
    if (oldTokens.length > 1 && !subject) return [];
    const changeWord = direction(subject || field, delta);
    const absoluteDelta = formatNumber(Math.abs(delta));
    const deltaText = oldToken.isPercent
      ? `${absoluteDelta} 个百分点`
      : absoluteDelta;
    const percentage = oldToken.value <= 0 || oldToken.isPercent
      ? ''
      : `（${formatPercentage(Math.abs(delta / oldToken.value) * 100)}%）`;
    const text = `${subject ? `${subject}：` : ''}${changeWord} ${deltaText}${percentage}`;
    if (!result.includes(text)) result.push(text);
  }
  return result;
}
