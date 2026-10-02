export type ComparisonValueSemantics = 'literal' | 'entity-presence';

export interface InvertibleDifference {
  kind: string;
  oldValue?: unknown;
  newValue?: unknown;
  direction?: string;
  valueSemantics?: ComparisonValueSemantics;
}

const inverseKind: Record<string, string> = {
  added: 'removed',
  removed: 'added',
};

const inverseDirection: Record<string, string> = {
  buff: 'nerf',
  nerf: 'buff',
};

/** Invert a comparison event while preserving literal evidence exactly. */
export function invertDifference<T extends InvertibleDifference>(difference: T): T {
  const kind = inverseKind[difference.kind] ?? difference.kind;
  const inverted = { ...difference, kind } as unknown as Record<string, unknown>;

  if (difference.valueSemantics === 'entity-presence') {
    if (difference.kind === 'added') {
      inverted.oldValue = 'PRESENT';
      inverted.newValue = 'ABSENT';
    } else if (difference.kind === 'removed') {
      inverted.oldValue = 'ABSENT';
      inverted.newValue = 'PRESENT';
    } else {
      throw new Error(`entity-presence difference cannot invert kind: ${difference.kind}`);
    }
  } else if (Object.hasOwn(difference, 'oldValue') || Object.hasOwn(difference, 'newValue')) {
    inverted.oldValue = difference.newValue;
    inverted.newValue = difference.oldValue;
  }

  if (difference.direction) {
    inverted.direction = inverseDirection[difference.direction] ?? difference.direction;
  }

  return inverted as T;
}
