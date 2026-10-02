import type { CommonFactRecord, ScriptOperandProof } from '@/shared/types/common-fact-layer.js';
import { semanticValue } from './fact-knowledge.js';

function stable(value: unknown): string | undefined {
  const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, child]) => [k, sort(child)])) : v;
  return JSON.stringify(sort(value));
}
export function hasNestedFormula(value: unknown): boolean {
  return Array.isArray(value) ? value.some(hasNestedFormula)
    : !!value && typeof value === 'object' && Object.entries(value).some(([k, v]) => k === 'rawFormula' || hasNestedFormula(v));
}
export function isScriptAliasValue(value: unknown): boolean {
  return typeof value === 'string' && /^[A-Za-z_]\w*\s*[;；]/u.test(value);
}
export const isRawOperandKey = (key: string): boolean => /^raw(?:[A-Z_]\w*)$/u.test(key);
const containsRawOperand = (value: unknown): boolean => Array.isArray(value) ? value.some(containsRawOperand)
  : !!value && typeof value === 'object' && Object.entries(value).some(([k, v]) => isRawOperandKey(k) || containsRawOperand(v));
export function compareOperand(left: ScriptOperandProof | undefined, right: ScriptOperandProof | undefined): 'equal' | 'changed' | 'unknown' {
  if (left?.state !== 'proven' || right?.state !== 'proven' || !Object.hasOwn(left, 'canonical') || !Object.hasOwn(right, 'canonical')) return 'unknown';
  return stable(left.canonical) === stable(right.canonical) ? 'equal' : 'changed';
}

export function semanticBindingsChanged(left: CommonFactRecord, right: CommonFactRecord): boolean {
  const project = (fact: CommonFactRecord) => Object.fromEntries(Object.entries(fact.semanticProof?.operands ?? {})
    .map(([key, value]) => [key, value.state === 'proven' ? { state: value.state, canonical: value.canonical } : { state: 'unknown' }]));
  return stable(project(left)) !== stable(project(right));
}

// Compare changed bindings even when the source operand spelling is unchanged.
// Unchanged, uninterpreted operands cannot conceal a separate numeric change.
export function compareScriptSemantics(oldFact: CommonFactRecord, newFact: CommonFactRecord): 'equal' | 'changed' | 'unknown' {
  const oldValue = 'values' in oldFact ? oldFact.values : oldFact.value;
  const newValue = 'values' in newFact ? newFact.values : newFact.value;
  const proofs = (f: CommonFactRecord) => f.semanticProof?.evidenceId && f.semanticProof.scriptHash
    && f.semanticProof.ruleVersion === 'unique-static-binding-1' ? f.semanticProof.operands : {};
  const oldProofs = proofs(oldFact), newProofs = proofs(newFact);
  let unknown = false;
  const pair = (a: unknown, b: unknown, path: string): [unknown, unknown] => {
    if (path === '$' && (isRawOperandKey(oldFact.fieldPath.split('.').at(-1) ?? '')
      || /(?:attack_type|damage_type)$/u.test(oldFact.fieldPath) && (isScriptAliasValue(a) || isScriptAliasValue(b)))
      || isRawOperandKey(path.split('.').at(-1) ?? '')) {
      const left = oldProofs[path], right = newProofs[path];
      if (stable(a) === stable(b) && left?.state !== 'proven' && right?.state !== 'proven') return [a, b];
      const result = compareOperand(oldProofs[path], newProofs[path]);
      if (result === 'unknown') { unknown = true; return [a, b]; }
      // Different formula ASTs prove a source expression change, not unequal
      // player effects (commuted products, for example, can still be equal).
      if (result === 'changed' && /rawFormula$/u.test(path === '$' ? oldFact.fieldPath : path)) unknown = true;
      return [oldProofs[path].canonical, newProofs[path].canonical];
    }
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
      const rows = a.map((v, i) => pair(v, b[i], `${path}[${i}]`));
      return [rows.map(r => r[0]), rows.map(r => r[1])];
    }
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      const left = semanticValue(a) as Record<string, unknown>, right = semanticValue(b) as Record<string, unknown>;
      const rows = [...new Set([...Object.keys(left), ...Object.keys(right)])].map(k => [k, pair(left[k], right[k], `${path}.${k}`)] as const);
      return [Object.fromEntries(rows.map(([k, r]) => [k, r[0]])), Object.fromEntries(rows.map(([k, r]) => [k, r[1]]))];
    }
    if (stable(a) === stable(b)) return [semanticValue(a), semanticValue(b)];
    // Structural additions containing raw operands need their own evidence;
    // absence of the old proof is not proof of a gameplay addition/removal.
    if (containsRawOperand(a) || containsRawOperand(b)) unknown = true;
    return [semanticValue(a), semanticValue(b)];
  };
  const [a, b] = pair(oldValue, newValue, '$');
  return unknown ? 'unknown' : stable(a) === stable(b) ? 'equal' : 'changed';
}
