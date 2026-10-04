interface DataChange {
  engineBinding?: { abilityId: string; engineFields: string[] };
  field: string;
  oldValue: string;
  newValue: string;
  skillName?: string | null;
  subjectName?: string;
  identity?: { entityId: string; skillId?: string | null; fieldId: string };
}

const textFields = new Set(['实际效果', '游戏内中文说明']);
const canonical = (value: string) => value.replace(/\|c[0-9a-f]{8}|\|r/giu, '')
  .replace(/\|n/giu, '。').replace(/CD/giu, '冷却').replace(/[乘×*]/gu, '×')
  .replace(/[；;，,]/gu, '，').replace(/\s+/gu, '').replace(/[。；，]+$/gu, '');
const owner = (change: DataChange) => JSON.stringify([
  change.identity?.entityId ?? '', change.identity?.skillId ?? change.skillName ?? change.subjectName ?? '',
]);
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Comparison semantics: bound aliases become one event. Full source rows stay
 * in the raw fact ledger and in the aggregation's projection evidence. */
export function aggregateSemanticChanges<T extends DataChange>(changes: T[]): { changes: T[]; projections: T[] } {
  const distinct = changes.filter(change => canonical(change.oldValue) !== canonical(change.newValue));
  const result: T[] = [];
  const seen = new Set<string>();
  for (const change of distinct) {
    const fieldId = change.identity?.fieldId ?? '';
    // Slot 1 is an explicit projection of a unit's main weapon. Slot 2 and
    // different forms remain separate even when their numbers happen to match.
    const weapon = fieldId.match(/^(unit\.form:[^:]+):weapon:1:(.+)$/u);
    if (weapon && distinct.some(other => other.identity?.fieldId === `${weapon[1]}:${weapon[2]}`
      && owner(other) === owner(change) && other.oldValue === change.oldValue && other.newValue === change.newValue)) continue;

    const rawCooldown = fieldId.match(/^(?:ability:([^:]+):)?value\.Cool(\d+)$/u);
    if (rawCooldown) {
      const levelNames = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一'];
      const level = levelNames[Number(rawCooldown[2])];
      const aggregateKey = rawCooldown[1] ? `ability:${rawCooldown[1]}:cooldown` : 'cooldown';
      const aggregate = distinct.find(other => owner(other) === owner(change)
        && (other.identity?.fieldId === aggregateKey || other.engineBinding?.abilityId === (rawCooldown[1] ?? change.identity?.skillId)
          && other.engineBinding?.engineFields.includes(`Cool${rawCooldown[2]}`)));
      const scalar = (value: string) => Number(value.replace(/秒$/u, '')).toString();
      if (aggregate?.engineBinding && level && canonical(aggregate.oldValue).includes(`${level}级${scalar(change.oldValue)}秒`)
        && canonical(aggregate.newValue).includes(`${level}级${scalar(change.newValue)}秒`)) continue;
      if (aggregate?.engineBinding && canonical(aggregate.oldValue) === `${scalar(change.oldValue)}秒`
        && canonical(aggregate.newValue) === `${scalar(change.newValue)}秒`) continue;
    }

    if (textFields.has(change.field)) {
      let before = canonical(change.oldValue), after = canonical(change.newValue);
      // Drop a prose projection only when replacing the SAME bound property's
      // values makes both texts identical. Never infer equivalence from numbers.
      for (const data of distinct.filter(other => owner(other) === owner(change) && !textFields.has(other.field))) {
        const old = canonical(data.oldValue), next = canonical(data.newValue);
        if (data.field === '实际伤害' && old && next && before.includes(old) && after.includes(next)) {
          before = before.replaceAll(old, '<伤害>'); after = after.replaceAll(next, '<伤害>');
        } else if (data.field === '冷却' && /^\d+(?:\.\d+)?秒?$/u.test(old) && /^\d+(?:\.\d+)?秒?$/u.test(next)) {
          before = before.replace(new RegExp(`冷却${escape(old.replace(/秒$/u, ''))}秒?`, 'gu'), '<冷却>');
          after = after.replace(new RegExp(`冷却${escape(next.replace(/秒$/u, ''))}秒?`, 'gu'), '<冷却>');
        }
      }
      if (before === after) continue;
    }
    const marker = JSON.stringify([owner(change), textFields.has(change.field) ? '说明与效果' : change.field,
      canonical(change.oldValue), canonical(change.newValue),
      textFields.has(change.field) ? '' : fieldId]);
    if (seen.has(marker)) continue;
    seen.add(marker); result.push(change);
  }
  const kept = new Set(result);
  return { changes: result, projections: changes.filter(change => !kept.has(change)) };
}
