interface ComparisonTextChange {
  field: string;
  oldValue: string;
  newValue: string;
  kind?: string;
}

function fieldFamily(field: string): string {
  if (field === '实际效果' || field === '游戏内中文说明') return '技能说明与效果';
  return field;
}

function fieldPriority(field: string): number {
  if (field === '实际效果') return 2;
  if (field === '游戏内中文说明') return 1;
  return 0;
}

/**
 * Remove only exact duplicate business rows. In particular, do not split a
 * value into clauses or remove clauses that appear to be shared: every source
 * value stays intact so reversing a comparison can swap the same two values.
 * The two explicitly aliased skill-description labels are collapsed only
 * when their complete old and new values are byte-for-byte equal.
 */
export function deduplicateComparisonChanges<T extends ComparisonTextChange>(
  changes: T[],
  identity: (change: T) => string,
): T[] {
  const result: T[] = [];
  const exactIndexes = new Map<string, number>();

  for (const change of changes) {
    const marker = JSON.stringify([
      identity(change),
      fieldFamily(change.field),
      change.oldValue,
      change.newValue,
      change.kind ?? null,
    ]);
    const existingIndex = exactIndexes.get(marker);
    if (existingIndex === undefined) {
      exactIndexes.set(marker, result.length);
      result.push(change);
      continue;
    }
    if (fieldPriority(change.field) > fieldPriority(result[existingIndex]!.field)) {
      result[existingIndex] = change;
    }
  }

  return result;
}
