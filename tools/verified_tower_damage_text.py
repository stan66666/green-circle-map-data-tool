"""Source-verified Chinese formulas for tower mechanics spanning several JASS calls."""
import re
import json
from pathlib import Path

UNRESOLVED_SKILLS = frozenset(json.loads((Path(__file__).parent / 'data/comparison-proof-policy.json').read_text(encoding='utf-8'))['unprovenFixedFormulaSkills'])


def _has(source: str, *parts: str) -> bool:
    return all(part in source for part in parts)


def resolve_verified_tower_damage(source: str) -> dict[str, str]:
    """Fail closed: global markers do not prove binding, branches or constants.

    The old descriptions remain historical evidence, not an extraction rule.
    Re-enabling requires a local, complete source proof, including bindings,
    trigger, targets, branch conditions, damage calls and object dependencies.
    Phase 1 deliberately does not build a full JASS call graph.
    """
    return {}


def _legacy_marker_candidates(source: str) -> dict[str, str]:
    result: dict[str, str] = {}

    if _has(source, '$6E303633', 'GetHeroStatBJ(bj_HEROSTAT_STR', '*90)') and re.search(r'I2R\(\w+\*50\)', source):
        result['A0JC'] = '\n'.join((
            '雷霆每次攻击造成两段范围伤害：',
            '属性伤害 = 基础力量 × 档位倍率；力量＜100时×6，≥100时×12，≥200时×30，≥300时×60，≥400时×90。',
            '成长伤害 = 雷霆累计击杀数 × 50。',
            '两段范围均为200；属性段为普通攻击类型、普通伤害，成长段为普通攻击类型、强化伤害。',
        ))
    if _has(source, '$6E303634', 'GetHeroStatBJ(bj_HEROSTAT_AGI', '*120)', 'I2R(Jv*50)'):
        result['A0JB'] = '\n'.join((
            '战霆每次攻击造成两段范围伤害：',
            '属性伤害 = 基础敏捷 × 档位倍率；敏捷＜100时×10，≥100时×30，≥200时×60，≥300时×90，≥400时×120。',
            '成长伤害 = 战霆累计击杀数 × 50。',
            '两段范围均为250；属性段为魔法攻击类型、普通伤害，成长段为魔法攻击类型、强化伤害。',
        ))
    if _has(source, '$6E303635', 'GetHeroStatBJ(bj_HEROSTAT_INT', '*150)', 'I2R(Ju*50)'):
        result['A0JE'] = '\n'.join((
            '怒霆每次攻击造成两段范围伤害：',
            '属性伤害 = 基础智力 × 档位倍率；智力≥400时×150，≥300时×100，≥200时×60；其余情况下，基础敏捷≥100时×30，否则×15。',
            '成长伤害 = 怒霆累计击杀数 × 50。',
            '两段范围均为300；属性段为混乱攻击类型、普通伤害，成长段为混乱攻击类型、强化伤害。',
            '“智力不足200后改查敏捷”是地图脚本的实际判定。',
        ))

    if _has(source, '$41304E43') and re.search(r'I2R\(\w+\*2\).*?I2R\(\w+\*1\).*?if \w+>10 then', source, re.S):
        result['A0NC'] = '\n'.join((
            '开启后每次攻击：伤害 = 基础敏捷 × 当前累计攻击次数 ×（点金等级−1）。',
            '基础敏捷达到450时伤害翻倍。累计攻击次数每次攻击加1，超过10后归零。',
            '范围150，普通攻击类型、强化伤害（计算护甲）。',
            '另有每10次攻击触发的单体伤害：基础敏捷 × 500，英雄攻击类型、强化伤害。',
        ))

    normal_infernal = re.search(
        r'GetHeroAgi\((\w+),false\)\*\(GetHeroLevel\(\1\)\*\(5\+(\w+)\*2\)\)',
        source,
    )
    transformed_infernal = re.search(
        r'GetHeroAgi\((\w+),false\)\*\(GetHeroLevel\(\1\)\*\(6\+(\w+)\*3\)\)',
        source,
    )
    if (normal_infernal and transformed_infernal
            and normal_infernal.group(2) == transformed_infernal.group(2)):
        result['A0O0'] = '\n'.join((
            '普通地狱火：每次落点伤害 = 基础敏捷 × 英雄等级 ×（5 + 2×终极强化状态）。',
            '变身地狱火：每次落点伤害 = 基础敏捷 × 英雄等级 ×（6 + 3×终极强化状态）。',
            '范围250，混乱攻击类型；伤害类型按地图脚本中的形态分支结算。',
        ))

    if (re.search(r'GetUnitStateSwap\(ConvertUnitState\(21\),(\w+)\)\*\(18\.\+I2R\(\w+\)\*3\.\)', source)
            and re.search(r'GetUnitStateSwap\(ConvertUnitState\(21\),\w+\)\*12\.', source)):
        result['A0QI'] = '\n'.join((
            '持续轰炸时每0.2秒生成4个随机落点；每个落点伤害 = 当前攻击力 ×（18 + 3×巨型火炮弹状态）。',
            '每个落点范围150，混乱攻击类型、普通伤害；4个落点重叠时可分别造成伤害。',
            '自动轰炸的额外落点按基础敏捷分档：敏捷＜70/≥70/≥140/≥210时，倍率分别为2/5/8/12；未获得巨型火炮弹时对应倍率为0.66/1.66/2.66/4。',
        ))

    if _has(source, '$41303536', '30.+GetUnitStateSwap(UNIT_STATE_MANA,GetAttacker())', '*15.'):
        result['A056'] = '\n'.join((
            '神圣攻击1级：伤害 = 当前魔法值 + 45（30 + 第一成长阶段×15）。',
            '范围250；攻击类型随神圣塔当前形态变化，伤害类型为普通伤害。',
        ))

    if _has(source, '$4130334F', '*200.', 'GetRandomInt(1,100)<=25'):
        result['A03O'] = '\n'.join((
            '脚本追加伤害：技能1～10级时，每次攻击有25%概率额外造成 200 × 技能等级² 点普通伤害。',
            '原生致命一击另有15%触发率；1～11级的攻击倍率依次为8/9/10/11/12/14/18/20/40/60/120。',
            '两部分独立判定，不能把25%追加伤害当成15%致命一击的倍率。',
        ))

    if _has(source, '$41304342', 'GetUnitStateSwap(ConvertUnitState(18)',
            'GetUnitStateSwap(ConvertUnitState(19)', 'GetRandomInt(1,100)<=15'):
        result['A0CB'] = '\n'.join((
            '攻击触发：15%概率造成（攻击下限 + 攻击上限）× 会心一击等级² 的300范围伤害，英雄攻击类型、普通伤害。',
            '施法追加：施放治疗守卫、献祭或死亡凋零时，再造成同一公式的300范围伤害，英雄攻击类型、强化伤害；另一项法术仅有5%概率触发该追加伤害。',
        ))

    if _has(source, '$41304B51', '/50*', '*120)', 'set HQ['):
        result['A0KQ'] = '\n'.join((
            '每次攻击追加伤害 = 整数取整（内部最大伤害 ÷ 50）×（天之神力等级−1）+ 120×（天之神力等级−1）。',
            '也就是每升1级增加“内部最大伤害的约2% + 120”；范围300，英雄攻击类型、强化伤害。',
            '内部最大伤害由当前攻击力和天神塔的雷系成长数据共同计算。',
        ))
    if (_has(source, '$41303657', '*(GetUnitAbilityLevelSwapped($41303657', '*2+6)')
            and re.search(r'set \w+=ATTACK_TYPE_CHAOS', source)):
        result['A06W'] = '\n'.join((
            '主动释放伤害 = 最近一次攻击时记录的魔法值 ×（2×技能等级 + 6）。',
            '1～4级倍率依次为8/10/12/14；范围900。',
            '每次释放等概率随机为普通、穿刺、魔法或混乱攻击类型，伤害类型均为普通伤害。',
        ))

    centaur = _has(
        source,
        '$41304238', '$41304241', '$41304242',
        '*900.+(30.+800.', '90000.+(30.+800.', ')*5.',
    )
    if centaur:
        result['A0B8'] = '\n'.join((
            '雷霆基础伤害 = 另类塔数量² × 900 + 30 + 800×（雷怒等级−1）；另类塔按最多10座计算。',
            '普通雷霆造成1倍基础伤害；爆雷造成5倍基础伤害。英雄攻击类型、普通伤害。',
        ))
        result['A0BA'] = '\n'.join((
            '爆雷不另设基础伤害；触发后把本次雷霆伤害提高到5倍。',
            '触发概率 =（2×爆雷等级 + 4）÷180；目标带有指定雷系状态时必定触发。',
        ))
        result['A0BB'] = '\n'.join((
            '雷怒不单独造成伤害；它给雷霆基础伤害增加 800×（雷怒等级−1）。',
            '该加成随后也会被爆雷的5倍倍率放大。',
        ))

    classified = _has(source, '$41304331', '*24.', '*3.', '$41304348', '*12.8', '*1.6')
    if classified:
        prefix = '基础系数 = 内部技能等级² ×（500 + 地图加成）；地图加成为0或100。'
        chance = '强化触发率 = 献祭计数 + 4%。'
        result['A0C1'] = '\n'.join((
            prefix, chance,
            '施放治疗守卫时：通常造成基础系数×3；强化触发时改为基础系数×24。范围400，魔法攻击类型、普通伤害。',
            '召唤出的守卫还按技能等级使用其对象数据中的持续范围效果。',
        ))
        result['A0CH'] = '\n'.join((
            prefix, chance,
            '施放死亡凋零时：通常造成基础系数×1.6；强化触发时改为基础系数×12.8。范围400，穿刺攻击类型、普通伤害。',
            '技能2级另造成800点范围200伤害；3级及以上另造成10000点范围200伤害，普通攻击类型、普通伤害。',
        ))
    return result
