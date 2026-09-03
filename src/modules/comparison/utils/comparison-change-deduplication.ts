interface ComparisonTextChange {
  field: string;
  oldValue: string;
  newValue: string;
}

function segmentKey(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('zh-CN')
    .replace(/\s+/gu, '')
    .replace(/[。.!！?？]+$/gu, '');
}

function uniqueSegments(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const rawSegment of value.split(/[；;\r\n]+/u)) {
    const segment = rawSegment.trim();
    const key = segmentKey(segment);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(segment);
  }
  return result;
}

function semanticSegments(value: string): string[] {
  const segments: string[] = [];
  const withoutBrackets = value.replace(/【([^】]+)】|\[([^\]]+)\]/gu, (_match, chinese, square) => {
    const text = String(chinese ?? square ?? '').trim();
    if (text) segments.push(text);
    return '；';
  });
  segments.push(...withoutBrackets.split(/[；;。.!！?？，,\r\n]+/u));
  const seen = new Set<string>();
  return segments
    .map((segment) => segment.trim())
    .filter((segment) => {
      const key = segmentKey(segment);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function numericSkeleton(value: string): string {
  return segmentKey(value).replace(/\d+(?:\.\d+)?(?:[%％])?/gu, '#');
}

const NUMBER_PATTERN = /\d+(?:\.\d+)?(?:[%％])?/gu;

function numericChangePairs(oldValue: string, newValue: string): Set<string> {
  const result = new Set<string>();
  const oldSegments = semanticSegments(oldValue);
  const newSegments = semanticSegments(newValue);
  const usedNew = new Set<number>();
  for (const oldSegment of oldSegments) {
    const newIndex = newSegments.findIndex((newSegment, index) =>
      !usedNew.has(index) && numericSkeleton(oldSegment) === numericSkeleton(newSegment),
    );
    if (newIndex < 0) continue;
    usedNew.add(newIndex);
    const oldNumbers = oldSegment.match(NUMBER_PATTERN) ?? [];
    const newNumbers = newSegments[newIndex].match(NUMBER_PATTERN) ?? [];
    if (oldNumbers.length !== newNumbers.length) continue;
    oldNumbers.forEach((oldNumber, index) => {
      const newNumber = newNumbers[index];
      if (newNumber !== undefined && oldNumber !== newNumber) {
        result.add(`${oldNumber}\u0000${newNumber}`);
      }
    });
  }
  return result;
}

function boundedDifference(value: string, other: string): string {
  if (value.length <= 52) return value;
  let start = 0;
  const sharedLength = Math.min(value.length, other.length);
  while (start < sharedLength && value[start] === other[start]) start += 1;
  let suffix = 0;
  while (
    suffix < value.length - start
    && suffix < other.length - start
    && value[value.length - 1 - suffix] === other[other.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const from = Math.max(0, start - 16);
  const to = Math.min(value.length, value.length - suffix + 16);
  return `${from > 0 ? '…' : ''}${value.slice(from, to)}${to < value.length ? '…' : ''}`;
}

function compactSemanticValues(
  oldValue: string,
  newValue: string,
): { oldValue: string; newValue: string } | null {
  if (oldValue === '无' || newValue === '已删除') {
    return { oldValue, newValue };
  }
  const oldSegments = semanticSegments(oldValue);
  const newSegments = semanticSegments(newValue);
  const oldKeys = new Set(oldSegments.map(segmentKey));
  const newKeys = new Set(newSegments.map(segmentKey));
  const removed = oldSegments.filter((segment) =>
    segment !== '无' && !newKeys.has(segmentKey(segment)),
  );
  const added = newSegments.filter((segment) =>
    segment !== '已删除' && !oldKeys.has(segmentKey(segment)),
  );
  if (removed.length === 0 && added.length === 0) return null;

  const oldParts: string[] = [];
  const newParts: string[] = [];
  const usedAdded = new Set<number>();
  for (const oldSegment of removed) {
    const numericMatch = added.findIndex((newSegment, index) =>
      !usedAdded.has(index)
      && numericSkeleton(oldSegment) === numericSkeleton(newSegment),
    );
    if (numericMatch >= 0) {
      const newSegment = added[numericMatch];
      usedAdded.add(numericMatch);
      oldParts.push(boundedDifference(oldSegment, newSegment));
      newParts.push(boundedDifference(newSegment, oldSegment));
      continue;
    }
    oldParts.push(boundedDifference(oldSegment, ''));
    newParts.push('已删除');
  }
  added.forEach((segment, index) => {
    if (usedAdded.has(index)) return;
    oldParts.push('无');
    newParts.push(boundedDifference(segment, ''));
  });
  return {
    oldValue: [...new Set(oldParts)].join('；'),
    newValue: [...new Set(newParts)].join('；'),
  };
}

function compactValue(value: string): string {
  const segments = uniqueSegments(value);
  return segments.length > 0 ? segments.join('；') : value.trim();
}

function canonicalValue(value: string): string {
  return uniqueSegments(value).map(segmentKey).sort().join('\u0001');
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

function segmentSet(value: string): Set<string> {
  return new Set(uniqueSegments(value).map(segmentKey));
}

function isSubset(subset: Set<string>, superset: Set<string>): boolean {
  return [...subset].every((segment) => superset.has(segment));
}

function containsChange<T extends ComparisonTextChange>(
  candidate: T,
  other: T,
  candidateIndex: number,
  otherIndex: number,
): boolean {
  const candidateOld = segmentSet(candidate.oldValue);
  const candidateNew = segmentSet(candidate.newValue);
  const otherOld = segmentSet(other.oldValue);
  const otherNew = segmentSet(other.newValue);
  if (!isSubset(otherOld, candidateOld) || !isSubset(otherNew, candidateNew)) return false;

  const strictlyRicher = candidateOld.size > otherOld.size || candidateNew.size > otherNew.size;
  return strictlyRicher || otherIndex < candidateIndex;
}

export function deduplicateComparisonChanges<T extends ComparisonTextChange>(
  changes: T[],
  identity: (change: T) => string,
): T[] {
  const compacted: T[] = [];
  for (const change of changes) {
    const semantic = fieldFamily(change.field) === '技能说明与效果'
      ? compactSemanticValues(change.oldValue, change.newValue)
      : undefined;
    if (semantic === null) continue;
    compacted.push({
      ...change,
      oldValue: semantic?.oldValue ?? compactValue(change.oldValue),
      newValue: semantic?.newValue ?? compactValue(change.newValue),
    });
  }
  const exact: T[] = [];
  const exactIndexes = new Map<string, number>();

  for (const change of compacted) {
    const marker = [
      identity(change),
      fieldFamily(change.field),
      canonicalValue(change.oldValue),
      canonicalValue(change.newValue),
    ].join('\u0000');
    const existingIndex = exactIndexes.get(marker);
    if (existingIndex === undefined) {
      exactIndexes.set(marker, exact.length);
      exact.push(change);
      continue;
    }
    if (fieldPriority(change.field) > fieldPriority(exact[existingIndex].field)) {
      exact[existingIndex] = change;
    }
  }

  const withoutStructuredRepeats = exact.filter((candidate) => {
    if (fieldFamily(candidate.field) === '技能说明与效果') return true;
    if (/概率/u.test(candidate.field)) return true;
    const pairs = numericChangePairs(candidate.oldValue, candidate.newValue);
    if (pairs.size === 0) return true;
    return !exact.some((other) => {
      if (
        identity(candidate) !== identity(other)
        || fieldFamily(other.field) !== '技能说明与效果'
      ) return false;
      const semanticPairs = numericChangePairs(other.oldValue, other.newValue);
      return [...pairs].every((pair) => semanticPairs.has(pair));
    });
  });

  const concise = withoutStructuredRepeats.filter((candidate, candidateIndex) =>
    !withoutStructuredRepeats.some((other, otherIndex) =>
      candidateIndex !== otherIndex
      && identity(candidate) === identity(other)
      && fieldFamily(candidate.field) === fieldFamily(other.field)
      && containsChange(candidate, other, candidateIndex, otherIndex),
    ),
  );
  return concise.map((candidate) => {
    const preferredField = exact
      .filter((other) =>
        identity(candidate) === identity(other)
        && fieldFamily(candidate.field) === fieldFamily(other.field),
      )
      .map((other) => other.field)
      .sort((left, right) => fieldPriority(right) - fieldPriority(left))[0];
    return preferredField && fieldPriority(preferredField) > fieldPriority(candidate.field)
      ? { ...candidate, field: preferredField }
      : candidate;
  });
}
