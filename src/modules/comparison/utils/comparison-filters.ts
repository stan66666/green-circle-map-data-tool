import type { CommonFactDomainChange, CommonFactDomainGroup, PlayerChangeDirection } from '../types/comparison.js';
import type { ChangeAssessment } from './change-assessment.js';

export type ChangeFilter = 'all' | 'buff' | 'nerf' | 'structural' | 'content' | 'monsters' | 'pets' | 'review' | 'supplement';
export interface FilterableChange {
  sourceProof?: {scope:string};
  evidenceKind?: 'map_description' | 'source_data';
  assessment?: ChangeAssessment;
  field: string;
  skillName?: string | null;
  subjectName?: string;
  kind?: string;
  direction?: PlayerChangeDirection;
}

export function matchesChange(change: FilterableChange, scope: ChangeFilter): boolean {
  if (scope === 'supplement') return change.assessment === 'data_supplement';
  if (scope === 'review') return change.assessment ? change.assessment === 'needs_review' : change.kind === 'uncertain';
  if (scope === 'all' && (change.evidenceKind === 'map_description' && change.sourceProof?.scope !== 'map_text' || change.kind === 'uncertain' || change.assessment && change.assessment !== 'confirmed_change')) return false;
  if (change.assessment && change.assessment !== 'confirmed_change' && ['buff', 'nerf', 'structural', 'content'].includes(scope)) return false;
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
    .filter(group => scope === 'review' || scope === 'supplement' || group.domain !== 'unassigned')
    .map(group => ({ ...group, changes: group.changes.filter(change =>
      filterChanges(group.ownerName, [supplementalDisplayChange(change)], scope, query).length > 0) }))
    .filter(group => group.changes.length > 0);
}
