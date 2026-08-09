export function formatBattleDuration(durationSeconds: number | null): string {
  if (durationSeconds === null) {
    return '未知';
  }
  const hours = Math.floor(durationSeconds / 3600);
  const minutes = Math.floor((durationSeconds % 3600) / 60);
  const seconds = durationSeconds % 60;
  const parts: string[] = [];

  if (hours > 0) parts.push(`${hours}小时`);
  if (minutes > 0) parts.push(`${minutes}分钟`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds}秒`);
  return parts.join('');
}

export interface BattleDurationParts {
  hours: string;
  minutes: string;
  seconds: string;
}

export class BattleDurationInputError extends Error {
  constructor(readonly field: keyof BattleDurationParts) {
    super('时长必须使用非负整数，分钟和秒必须在 0 到 59 之间。');
    this.name = 'BattleDurationInputError';
  }
}

function parsePart(
  value: string,
  field: keyof BattleDurationParts,
  maximum?: number,
): number | null {
  const normalized = value.trim();
  if (normalized === '') return null;
  const parsed = Number(normalized);
  if (
    !Number.isFinite(parsed) ||
    !Number.isInteger(parsed) ||
    parsed < 0 ||
    (maximum !== undefined && parsed > maximum)
  ) {
    throw new BattleDurationInputError(field);
  }
  return parsed;
}

export function parseBattleDurationParts(parts: BattleDurationParts): number | null {
  const hours = parsePart(parts.hours, 'hours');
  const minutes = parsePart(parts.minutes, 'minutes', 59);
  const seconds = parsePart(parts.seconds, 'seconds', 59);
  if (hours === null && minutes === null && seconds === null) return null;
  return (hours ?? 0) * 3600 + (minutes ?? 0) * 60 + (seconds ?? 0);
}
