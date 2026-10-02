import policy from '../../../../tools/data/comparison-proof-policy.json' with { type: 'json' };
import type { ActualMapEvidenceDocument } from '../types/map-artifact.js';
import type { CommonFactLayerDocument } from '@/shared/types/common-fact-layer.js';

const unsupported = new Set(policy.unprovenFixedFormulaSkills);
const pending = '无法确认完整伤害公式（证据不足，需人工核对）';

// Historical bytes remain untouched. Their original facts/metric can still be
// inspected, but known unsafe assertions are not trusted by the interpretation.
export function constrainLegacyEvidence(evidence: ActualMapEvidenceDocument): void {
  for (const tower of [...evidence.hero_towers, ...evidence.growth_towers]) {
    for (const skill of tower.skills) {
      for (const field of Object.keys(skill.fields)) {
        if (unsupported.has(skill.skill_key) && (field === 'damage' || /^ability:[^:]+:damage$/u.test(field))) skill.fields[field] = pending;
        if (/用户确认/u.test(String(skill.fields[field]))) skill.fields[field] = '无法确认：旧人工结论未核验当前源码适用范围';
      }
    }
  }
}

export function constrainLegacyFacts(document: CommonFactLayerDocument): CommonFactLayerDocument {
  const result = structuredClone(document);
  for (const fact of result.facts) {
    const skillId = fact.subjectId.startsWith('skill:') ? fact.subjectId.split(':')[2] : '';
    if (unsupported.has(skillId) && /^skill\.(actual|comparison)\.damage$/u.test(fact.fieldPath)
      || typeof fact.value === 'string' && /用户确认/u.test(fact.value)
      || /^monster\.(basicAttackAudit|captureEligibility)/u.test(fact.fieldPath) && /(?:manual|status|label|Chance|eligible)/u.test(fact.fieldPath)) {
      fact.knowledgeState = 'unknown';
    }
  }
  return result;
}
