const numericTokenPattern = /\d+(?:\.\d+)?%?/g;

function cleanClause(value: string): string {
  return value
    .trim()
    .replace(/^-{2,}\s*/u, '')
    .replace(/[。；;]+$/u, '')
    .trim();
}

function splitClauses(lines: string[]): string[] {
  return lines
    .flatMap((line) => line.split(/[；;\n]+/u))
    .map(cleanClause)
    .filter(Boolean)
    .filter((line) => line !== '已升级至最大值' && line !== '已吸收最大个数');
}

function numericSkeleton(value: string): string {
  return value.replace(numericTokenPattern, '#');
}

function numericValue(value: string): number {
  return Number(value.replace('%', ''));
}

function isMonotonic(values: string[]): boolean {
  const numbers = values.map(numericValue);
  const ascending = numbers.every((value, index) => index === 0 || value >= numbers[index - 1]!);
  const descending = numbers.every((value, index) => index === 0 || value <= numbers[index - 1]!);
  return ascending || descending;
}

function compactRange(first: string, last: string): string | null {
  if (numericSkeleton(first) !== numericSkeleton(last)) return null;
  const firstValues = first.match(numericTokenPattern) ?? [];
  const lastValues = last.match(numericTokenPattern) ?? [];
  if (firstValues.length === 0 || firstValues.length !== lastValues.length) return null;
  let index = 0;
  return first.replace(numericTokenPattern, (value) => {
    const finalValue = lastValues[index++] ?? value;
    return value === finalValue ? value : `${value}→${finalValue}`;
  });
}

function compactCriticalStrikeTiers(clauses: string[]): string | null {
  if (clauses.length < 3) return null;
  const pattern = /^给予(\d+(?:\.\d+)?%)的概率使得((?:剑圣的)?攻击)能造成(\d+(?:\.\d+)?)倍于一般攻击的伤害值[。.\s]*(?:\[([^\]]+)\])?$/u;
  const matches = clauses.map((clause) => pattern.exec(clause));
  if (matches.some((match) => !match)) return null;
  const typedMatches = matches as RegExpExecArray[];
  const attackSubjects = new Set(typedMatches.map((match) => match[2]));
  const notes = new Set(typedMatches.map((match) => cleanClause(match[4] ?? '')));
  if (attackSubjects.size !== 1 || notes.size > 1) return null;
  const subject = typedMatches[0]![2] === '剑圣的攻击' ? '剑圣暴击档位' : '暴击档位';
  const tiers = typedMatches.map((match) => `${match[1]}×${match[3]}`).join('、');
  const note = [...notes][0];
  return `${subject}：${tiers}${note ? `；${note}` : ''}`;
}

function percentageRange(match: RegExpExecArray | null): string | null {
  if (!match?.[1]) return null;
  return match[2] ? `${match[1]}-${match[2]}` : match[1];
}

function compactMammothThunder(descriptions: string[]): string[] | null {
  const source = descriptions.join('；');
  if (!source.includes('学习后元神可释放此技能') || !source.includes('元神可释放此技能')) {
    return null;
  }

  const formula = /最大\[([^\]]+)\][（(](?:最小|最低)(\d+(?:\.\d+)?%)[）)]/u.exec(source);
  const cooldown = /冷却(\d+(?:\.\d+)?)秒/u.exec(source);
  const cap = /不能超过(\d+)个/u.exec(source);
  const armor = /降低敌人(\d+(?:\.\d+)?)点护甲/u.exec(source);
  const slowMatches = [...source.matchAll(/降低(\d+(?:\.\d+)?%)(?:-(\d+(?:\.\d+)?%))?移动速度/gu)];
  const primarySlow = percentageRange(slowMatches[0] ?? null);
  const spiritSlows = slowMatches.slice(1)
    .flatMap((match) => [match[1], match[2]].filter((value): value is string => Boolean(value)))
    .filter((value, index, values) => values.indexOf(value) === index);
  const criticalMatches = [...source.matchAll(/\[(\d+(?:\.\d+)?%)几率造成(\d+(?:\.\d+)?)倍最大伤害\]/gu)];
  const primaryCritical = criticalMatches[0];
  const spiritCritical = criticalMatches.slice(1).find((match) => match[2] !== primaryCritical?.[2])
    ?? criticalMatches[1];
  if (
    !formula?.[1] || !formula[2] || !cooldown?.[1]
    || !primarySlow || spiritSlows.length === 0
    || !primaryCritical?.[1] || !primaryCritical[2]
    || !spiritCritical?.[1] || !spiritCritical[2]
  ) {
    return null;
  }

  const criticalLabel = primaryCritical[1] === spiritCritical[1]
    ? `${primaryCritical[1]}几率伤害倍率：猛犸${primaryCritical[2]}倍，元神${spiritCritical[2]}倍`
    : `伤害倍率：猛犸${primaryCritical[1]}几率${primaryCritical[2]}倍，元神${spiritCritical[1]}几率${spiritCritical[2]}倍`;
  const commonParts = [
    `共同效果：最大[${formula[1]}]（最低${formula[2]}）点无视护甲通用伤害`,
    `冷却${cooldown[1]}秒`,
    cap?.[1] ? `最多计算${cap[1]}座原始或另类塔` : '',
    armor?.[1] ? `释放技能降低敌人${armor[1]}点护甲` : '',
  ].filter(Boolean);
  return [
    commonParts.join('；'),
    `减速：猛犸${primarySlow}，元神${spiritSlows.join('或')}；${criticalLabel}`,
  ];
}

function compactMammothSpirit(descriptions: string[]): string[] | null {
  const source = descriptions.join('；');
  if (!source.includes('在地图任意地点召唤元神')) return null;
  const range = /猛犸(\d+(?:\.\d+)?)范围内/u.exec(source);
  const outsideDamage = /范围外释放造成猛犸(\d+(?:\.\d+)?%)的伤害/u.exec(source);
  const duration = /持续(\d+(?:\.\d+)?)秒/u.exec(source);
  const cooldown = /冷却(\d+(?:\.\d+)?)秒/u.exec(source);
  const armor = /降低敌人(\d+(?:\.\d+)?)点护甲/u.exec(source);
  if (!range?.[1] || !outsideDamage?.[1] || !duration?.[1] || !cooldown?.[1]) {
    return null;
  }

  const refresh = source.includes('刷新技能冷却') || source.includes('技能冷却可被刷新');
  const switchable = source.includes('自动释放技能') && source.includes('手动释放技能');
  const additions = [
    switchable ? '自动与手动释放可切换' : '',
    armor?.[1] ? `释放技能降低敌人${armor[1]}点护甲` : '',
  ].filter(Boolean);
  return [
    `可在任意地点召唤元神；猛犸${range[1]}范围内造成同等伤害，范围外造成${outsideDamage[1]}伤害；持续${duration[1]}秒，冷却${cooldown[1]}秒${refresh ? '（可刷新）' : ''}${additions.map((item) => `；${item}`).join('')}`,
  ];
}

function sameOrList(values: Array<{ attribute: string; value: string }>): string {
  const uniqueValues = [...new Set(values.map((item) => item.value))];
  return uniqueValues.length === 1
    ? `当前属性增加${uniqueValues[0]}点`
    : values.map((item) => `${item.attribute}增加${item.value}点`).join('、');
}

function compactAlchemistAttributes(descriptions: string[]): string[] | null {
  const source = descriptions.join('；');
  const gains = [...source.matchAll(/每杀死(\d+)个精英怪物，会增加(\d+(?:\.\d+)?)点(力量|敏捷|智力)/gu)]
    .map((match) => ({ kills: match[1]!, value: match[2]!, attribute: match[3]! }));
  const attributes = [...new Set(gains.map((item) => item.attribute))];
  if (attributes.length !== 3) return null;
  const upgrades = [...source.matchAll(/满级后使用升级增加(\d+(?:\.\d+)?)点(力量|敏捷|智力)/gu)]
    .map((match) => ({ value: match[1]!, attribute: match[2]! }));
  const attack = /每攻击(\d+)次增加\[([^\]]+)\]点金币，并造成\[([^\]]+)\]点无视护甲通用伤害/u.exec(source);
  const flexible = /每杀死(\d+)个敌人会获得(\d+(?:\.\d+)?)点\[灵活属性\]/u.exec(source);
  const cooldown = /冷却(\d+(?:\.\d+)?)秒/u.exec(source);
  if (
    !gains[0]?.kills || upgrades.length !== 3 || !attack?.[1] || !attack[2]
    || !attack[3] || !flexible?.[1] || !flexible[2] || !cooldown?.[1]
  ) {
    return null;
  }

  return [
    `属性可在${attributes.join('、')}之间切换；切换冷却${cooldown[1]}秒`,
    `击杀精英怪：${sameOrList(gains)}；满级升级：${sameOrList(upgrades)}`,
    `每攻击${attack[1]}次：获得[${attack[2]}]点金币，并造成[${attack[3]}]点无视护甲通用伤害`,
    `每击杀${flexible[1]}个敌人：获得${flexible[2]}点灵活属性`,
  ];
}

export function compactSkillDescriptionLines(
  descriptions: string[],
  summaryLines: string[],
): string[] {
  const sourceLines = descriptions.length > 0 ? descriptions : summaryLines;
  const semanticCompaction = compactMammothThunder(sourceLines)
    ?? compactMammothSpirit(sourceLines)
    ?? compactAlchemistAttributes(sourceLines);
  if (semanticCompaction) return semanticCompaction;

  const clauses = splitClauses(sourceLines);
  const unique = [...new Set(clauses)];
  if (unique.length <= 1) return unique;

  const criticalStrikeTiers = compactCriticalStrikeTiers(unique);
  if (criticalStrikeTiers) return [criticalStrikeTiers];

  const groups = new Map<string, string[]>();
  for (const clause of unique) {
    const key = numericSkeleton(clause);
    const group = groups.get(key) ?? [];
    group.push(clause);
    groups.set(key, group);
  }

  const result: string[] = [];
  const handled = new Set<string>();
  for (const clause of unique) {
    const key = numericSkeleton(clause);
    if (handled.has(key)) continue;
    handled.add(key);
    const group = groups.get(key) ?? [clause];
    const numericColumns = (group[0]?.match(numericTokenPattern) ?? [])
      .map((_, index) => group.map((item) => item.match(numericTokenPattern)?.[index] ?? ''));
    const hasMonotonicProgression = numericColumns.every(isMonotonic);
    // Two similar clauses may describe separate hits. Non-monotonic values may be
    // separate probability tiers, so keep every value unless a dedicated formatter
    // above can preserve their correspondence.
    result.push(group.length >= 3 && hasMonotonicProgression
      ? compactRange(group[0]!, group.at(-1)!) ?? group[0]!
      : group.join('；'));
  }
  return result;
}

export function compactSkillDescriptionText(value: string): string {
  return compactSkillDescriptionLines([value], []).join('；');
}

export function splitHighlightedSkillNumbers(value: string): Array<{ text: string; highlighted: boolean }> {
  const parts: Array<{ text: string; highlighted: boolean }> = [];
  const pattern = /\d+(?:\.\d+)?%?(?:→\d+(?:\.\d+)?%?)?/g;
  let offset = 0;
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > offset) parts.push({ text: value.slice(offset, index), highlighted: false });
    parts.push({ text: match[0], highlighted: true });
    offset = index + match[0].length;
  }
  if (offset < value.length) parts.push({ text: value.slice(offset), highlighted: false });
  return parts;
}
