import type { CommonFactRecord } from '@/shared/types/common-fact-layer.js';
import { hasUnresolvedData } from './change-assessment.js';

export function knowledgeState(fact: CommonFactRecord | undefined): string {
  if (!fact) return 'missing';
  if (fact.sourcePresence?.state === 'absent' && fact.sourcePresence.evidenceId) return 'source_absent';
  if (fact.knowledgeState) return fact.knowledgeState;
  if (fact.status !== 'confirmed') return fact.status;
  const value = 'values' in fact ? fact.values : fact.value;
  if (value === null || value === undefined) return 'unknown';
  if (typeof value === 'string' && /不适用/u.test(value)) return 'not_applicable';
  if (value === '' || Array.isArray(value) && value.length === 0
    || typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) return 'empty';
  return typeof value === 'string' && hasUnresolvedData(value) ? 'unknown' : 'known';
}

export function isKnownState(state: string): boolean {
  return ['known', 'empty', 'not_applicable', 'source_absent'].includes(state);
}

// Source coordinates, hashes and reviewer annotations are evidence, never
// gameplay values. Arrays retain ordering: reordering branches can matter.
export function semanticValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(semanticValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !/^(?:source_?(?:line|lines|file|files|type|function)|script_?fingerprint|evidence_?id|generated_?at|parsed_?at|review_?notes|manual_?confirmed|manual_?decision_?status)$/iu.test(key))
    .map(([key, child]) => [key, semanticValue(child)]));
}
