import { describe, expect, it } from 'vitest';

import { invertDifference } from '../comparison-inversion.js';

describe('comparison inversion contract', () => {
  it('maps entity addition to removal with explicit presence semantics', () => {
    expect(invertDifference({
      kind: 'added',
      oldValue: 'ABSENT',
      newValue: 'PRESENT',
      valueSemantics: 'entity-presence' as const,
    })).toEqual({
      kind: 'removed',
      oldValue: 'PRESENT',
      newValue: 'ABSENT',
      valueSemantics: 'entity-presence',
    });
  });

  it('swaps literal formula values without rewriting their syntax', () => {
    expect(invertDifference({
      kind: 'modified',
      oldValue: 'a + b',
      newValue: 'a - b',
      direction: 'nerf',
    })).toEqual({
      kind: 'modified',
      oldValue: 'a - b',
      newValue: 'a + b',
      direction: 'buff',
    });
  });

  it('keeps uncertain classification and neutral direction while swapping evidence', () => {
    expect(invertDifference({
      kind: 'uncertain',
      oldValue: null,
      newValue: [],
      direction: 'neutral',
    })).toEqual({
      kind: 'uncertain',
      oldValue: [],
      newValue: null,
      direction: 'neutral',
    });
  });
});
