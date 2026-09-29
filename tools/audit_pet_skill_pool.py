"""Export source-backed native parameters and role-specific pet damage formulas."""
import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifacts', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    repository = json.loads((args.artifacts / 'monsters/monster_repository.json').read_text(encoding='utf-8'))
    source = (args.artifacts / 'raw/war3map.j').read_text(encoding='utf-8').splitlines()
    pools = {role: rule['randomSkillPool'] for role, rule in repository['captureRules'].items()}
    names = list(dict.fromkeys(skill['name'] for pool in pools.values() for skill in pool))
    lines = ['# 兽王与伏魔宝宝随机技能数据', '', f"地图 SHA256：{repository['mapSha256']}", '',
             f"兽王随机池{len(pools['beastmaster'])}项，伏魔随机池{len(pools['fumo'])}项。", '',
             '技能本体参数来自该地图的物编和继承配置；追加伤害来自各自主塔的宝宝施法触发器。公式数值是护甲等因素结算前的伤害。', '',
             '兽王随从等级是成长记录值；伏魔公式若读取第一只宝宝的成长值，就不能替换成当前施法宝宝的等级。', '']
    for name in names:
        lines += [f'## {name}', '']
        for role, label in (('beastmaster', '兽王'), ('fumo', '伏魔')):
            skill = next((item for item in pools[role] if item['name'] == name), None)
            lines += [f'### {label}', '']
            if not skill:
                lines += ['不在该塔的普通随机技能池中。', '']
                continue
            lines.append(skill['chanceText'])
            for ability in skill['abilities']:
                lines += ['', f"- 技能本体：{ability['actualEffectText'] or '未核实'}",
                          f"- 冷却：{ability['cooldownText'] or '未解析'}；持续：{ability['durationText'] or '未解析'}"]
                for effect in ability['scriptDamageEffects']:
                    assert effect['rawFormula'] in source[effect['sourceLine'] - 1]
                    lines += [f"- 追加公式：{effect['formula']}；{effect['condition']}",
                              f"- {effect['centerText']}；范围{effect['areaText']}；延迟{effect['delayText']}；{effect['attackType']}攻击，{effect['damageType']}",
                              f"- 公式来源：war3map.j:{effect['sourceLine']}（{effect['sourceFunction']}）"]
            lines.append('')
    lines += ['## 原生机制参考', '',
              '只用于解释字段含义，不使用官方标准技能数值覆盖本地图数值。', '',
              '- [火焰雨按波计算](https://classic.battle.net/war3/neutral/pitlord.shtml)',
              '- [暴风雪按波计算](https://classic.battle.net/war3/human/units/archmage.shtml)',
              '- [霜冻新星目标与范围伤害](https://classic.battle.net/war3/undead/units/lich.shtml)', '']
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / 'pet-skill-pool.md').write_text('\n'.join(lines), encoding='utf-8')
    (args.output / 'pet-skill-pool.json').write_text(json.dumps({
        'mapHash': repository['mapSha256'], 'pools': pools,
    }, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({role: {'skills': len(pool), 'nativeEffectsMissing': sum(not a['actualEffectText'] for s in pool for a in s['abilities']),
                            'scriptDamageSegments': sum(len(a['scriptDamageEffects']) for s in pool for a in s['abilities'])}
                      for role, pool in pools.items()}))


if __name__ == '__main__':
    main()
