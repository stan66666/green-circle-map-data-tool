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

export function compactSkillDescriptionLines(
  descriptions: string[],
  summaryLines: string[],
): string[] {
  const clauses = splitClauses(descriptions.length > 0 ? descriptions : summaryLines);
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
