import {
  compactSkillDescriptionLines,
  compactSkillDescriptionText,
} from '../compact-skill-description.js';

describe('compactSkillDescriptionLines', () => {
  it('把同一模板的多档升级压成一行首末数值', () => {
    const descriptions = [
      Array.from({ length: 29 }, (_, index) => {
        const level = index + 1;
        const strength = level <= 9 ? 3 : level <= 19 ? 4 : 5;
        return `${index ? '---' : ''}消耗${strength}点力量+${level * 100}金币 增加${level * 20}点释魂最大攻击力。`;
      }).join('；') + '；已升级至最大值',
    ];

    expect(compactSkillDescriptionLines(descriptions, [])).toEqual([
      '消耗3→5点力量+100→2900金币 增加20→580点释魂最大攻击力',
    ]);
  });

  it('完全相同的重复说明只保留一次', () => {
    const sentence = '消耗1点力量 对怪物释魂后需要点击此吸收技能才能吸收该攻击力，否则可以重新释魂获得新的释魂攻击力。';
    const descriptions = [`${sentence}；---${sentence}；---${sentence}；已吸收最大个数`];

    expect(compactSkillDescriptionLines(descriptions, [])).toEqual([
      sentence.slice(0, -1),
    ]);
  });

  it('模板末档省略消耗时仍保留最高概率', () => {
    const descriptions = [
      '消耗4点力量+50点魔法值 使得每次攻击敌人有6%的几率是最大攻击。[绵羊每级额外提升2%几率]；'
      + '---消耗5点力量+100点魔法值 使得每次攻击敌人有12%的几率是最大攻击。[绵羊每级额外提升2%几率]；'
      + '---消耗12点力量+450点魔法值 使得每次攻击敌人有54%的几率是最大攻击。[绵羊每级额外提升2%几率]；'
      + '使得每次攻击敌人有60%的几率是最大攻击。[绵羊每级额外提升2%几率]',
    ];

    expect(compactSkillDescriptionLines(descriptions, [])).toEqual([
      '消耗4→12点力量+50→450点魔法值 使得每次攻击敌人有6%→54%的几率是最大攻击。[绵羊每级额外提升2%几率]',
      '使得每次攻击敌人有60%的几率是最大攻击。[绵羊每级额外提升2%几率]',
    ]);
  });

  it('单段累计档位只保留一次共同规则并显示首末数值', () => {
    const levels = [90, 100, 110, 120, 130, 140].map((value) =>
      `增加${value}%的攻击速度；不能与加速光环叠加。（每增加一个原始塔类的上限塔，将会增加该技能等级，下一级增加${value + 10}%攻击速度。回收任何上限原始塔类，将会降低该技能等级）`);

    const compacted = compactSkillDescriptionText(levels.join('；'));

    expect(compacted).toContain('增加90%→140%的攻击速度');
    expect(compacted).toContain('下一级增加100%→150%攻击速度');
    expect(compacted.match(/每增加一个原始塔类的上限塔/g)).toHaveLength(1);
    expect(compacted.match(/不能与加速光环叠加/g)).toHaveLength(1);
  });

  it('非线性暴击档位保留全部概率和倍数，只写一次共同规则', () => {
    const shared = '[上限后拥有（1+混乱塔上限个数）%的几率直接杀死神圣护甲敌人。]';
    const description = [
      `给予20%的概率使得攻击能造成3倍于一般攻击的伤害值。 ${shared}`,
      `给予25%的概率使得攻击能造成5倍于一般攻击的伤害值。 ${shared}`,
      `给予10%的概率使得攻击能造成8倍于一般攻击的伤害值。 ${shared}`,
      `给予50%的概率使得攻击能造成4倍于一般攻击的伤害值。 ${shared}`,
    ].join('；');

    const compacted = compactSkillDescriptionText(description);

    expect(compacted).toBe(
      '暴击档位：20%×3、25%×5、10%×8、50%×4；上限后拥有（1+混乱塔上限个数）%的几率直接杀死神圣护甲敌人',
    );
    expect(compacted).not.toContain('20%→50%');
  });

  it('跨中文句号重复的等级规则只显示一次', () => {
    const description = [
      '增加90%的攻击速度。不能与加速光环叠加。',
      '增加120%的攻击速度。不能与加速光环叠加。',
      '增加150%的攻击速度。不能与加速光环叠加。',
    ].join('；');

    const compacted = compactSkillDescriptionText(description);

    expect(compacted).toContain('增加90%→150%的攻击速度');
    expect(compacted.match(/不能与加速光环叠加/g)).toHaveLength(1);
  });
});
