import type { CommonFactDomainChange, CommonFactDomainGroup, PlayerChangeDirection } from '../types/comparison.js';

export type ChangeFilter = 'all' | 'buff' | 'nerf' | 'structural' | 'content' | 'monsters' | 'pets' | 'review';
export interface FilterableChange {
  field: string;
  skillName?: string | null;
  subjectName?: string;
  kind?: string;
  direction?: PlayerChangeDirection;
}

export function matchesChange(change: FilterableChange, scope: ChangeFilter): boolean {
  if (scope === 'review') return change.kind === 'uncertain';
  if (scope === 'buff' || scope === 'nerf') return change.kind !== 'uncertain' && (change.direction === scope || change.direction === 'mixed');
  if (scope === 'structural') return change.kind === 'added' || change.kind === 'removed';
  if (scope === 'content') return change.kind !== 'uncertain' && (change.kind ?? 'modified') === 'modified' && (!change.direction || change.direction === 'neutral');
  return true;
}

export function filterChanges<T extends FilterableChange>(name: string, changes: T[], scope: ChangeFilter, query: string): T[] {
  const needle = query.trim().toLocaleLowerCase();
  const ownerMatches = name.toLocaleLowerCase().includes(needle);
  return changes.filter(change => matchesChange(change, scope) && (ownerMatches ||
    `${change.skillName ?? ''} ${change.subjectName ?? ''} ${change.field}`.toLocaleLowerCase().includes(needle)));
}

export function supplementalDisplayChange(change: CommonFactDomainChange) {
  return { ...change, kind: change.certainty === 'uncertain' ? 'uncertain' : change.kind, direction: 'neutral' as const };
}

export function filterSupplementalGroups(groups: CommonFactDomainGroup[], scope: ChangeFilter, query: string): CommonFactDomainGroup[] {
  return groups.filter(group => scope !== 'pets' || group.domain === 'pet')
    .filter(group => scope !== 'monsters' || group.domain === 'monster')
    .map(group => ({ ...group, changes: group.changes.filter(change =>
      filterChanges(group.ownerName, [supplementalDisplayChange(change)], scope, query).length > 0) }))
    .filter(group => group.changes.length > 0);
}
