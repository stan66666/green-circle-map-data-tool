/** Format legacy verbal arithmetic without rewriting ordinary Chinese prose. */
export function formatGameDataText(value: string): string {
  const parameter = '(?:技能等级|英雄等级|随从等级|等级|排行榜名次|火焰强化等级|累计攻击值|玩家系数|力量|敏捷|智力|当前魔法值|主塔当前魔法|生命上限|最大生命值|攻击力)';
  const left = `(?:[0-9）)]|${parameter})`;
  const right = `(?:[0-9（(]|${parameter})`;
  const operators: Array<[string, string]> = [['除以', '÷'], ['乘', '×'], ['加', '+'], ['减', '−']];
  let result = value;
  for (const [word, symbol] of operators) {
    result = result.replace(new RegExp(`(${left})\\s*${word}\\s*(?=${right})`, 'gu'), `$1 ${symbol} `);
  }
  // Keep slash-separated level values, probabilities and hyphenated ranges intact.
  result = result.replace(new RegExp(`(${left})\\s*([×*+÷])\\s*(?=${right})`, 'gu'),
    (_, operand: string, operator: string) => `${operand} ${operator === '*' ? '×' : operator} `);
  return result;
}
