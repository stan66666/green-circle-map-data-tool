import rules from '../../../../tools/data/monster-display-rules.json' with { type: 'json' };

export function isMonsterGameplayAbility(value: unknown): boolean {
  if (!value || typeof value !== 'object') return true;
  const item = value as Record<string, unknown>;
  const parameters = item.rawParameters as Record<string, unknown> | undefined;
  return !rules.excludedAbilityIds.includes(String(item.abilityId ?? ''))
    && !rules.excludedAbilityCodes.includes(String(parameters?.code ?? ''));
}
