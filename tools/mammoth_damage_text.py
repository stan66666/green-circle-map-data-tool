"""Expand reviewed mammoth script calculations without guessing unknown versions."""
import hashlib
import json
from pathlib import Path
import re


def damage_block(script):
    return next((m for m in re.finditer(r'function [^\n]+\n.*?endfunction', script, re.S)
                 if 'bj_HEROSTAT_AGI' in m.group() and 'GetSpellAbilityId()==$41304D44' in m.group()), None)


def resolve_mammoth_damage(script, *, additional_reviewed_blocks=()):
    match = damage_block(script)
    if not match:
        return {}
    raw = match.group()
    reviewed = json.loads(Path(__file__).with_name('data').joinpath('mammoth-damage-blocks.json').read_text(encoding='utf-8'))
    if hashlib.sha256(raw.encode()).hexdigest() not in reviewed and hashlib.sha256(raw.encode()).hexdigest() not in additional_reviewed_blocks:
        return {}  # A changed branch requires a new source review, never stale text.
    block = re.sub(r'\[GetConvertedPlayerId\(GetTriggerPlayer\(\)\)\]', '', raw)
    number = r'([0-9.]+)'
    plain = lambda n: format(float(n), 'g')
    result = {}
    for stat, skill, literal, tower_kind in [('AGI', 'A0M8', '41304D44', '原始塔'), ('INT', 'A0MA', '41304D45', '另类塔')]:
        base = re.search(r'set (\w+)=I2R\(GetHeroStatBJ\(bj_HEROSTAT_' + stat + r',GetTriggerUnit\(\),false\)\+(\w+)\)\*' + number + r'\*(?:I2R\()?(\w+)\)?\+' + number, block)
        if not base:
            continue
        value, strength, factor, count, additive = base.groups()
        cap = re.search(r'if ' + count + r'>=' + number + r' then\nset ' + count + '=' + number, block)
        random = re.search(r'set (\w+)=GetRandomReal\(([^\n]+)\)', block)
        if stat == 'INT':
            random = re.search(r'set (\w+)=GetRandomReal\(1\.,' + value + r'\)', block)
        if not cap or not random:
            continue
        random_var = random.group(1)
        segment = block.split('if GetSpellAbilityId()==$' + literal + ' then', 1)[1].split('if GetSpellAbilityId()==$', 1)[0]
        amounts = re.findall(r'call UnitDamagePointLoc\(GetTriggerUnit\(\),[^,]+,[^,]+,[^,]+,([^,]+),', segment)
        chances = re.findall(r'if GetRandomInt\(1,100\)<=' + number, segment)
        distance = re.search(r'DistanceBetweenPoints\([^\n]+\)>=' + number, segment)
        if not distance or len(amounts) not in (2, 4):
            continue
        def render(amount):
            text = re.sub(r'\b' + value + r'\b', '基础伤害', amount)
            text = re.sub(r'\b' + random_var + r'\b', '随机伤害', text)
            text = re.sub(r'\d+(?:\.\d*)?', lambda m: plain(m.group()), text)
            return text.replace('*', ' × ').replace('/', ' ÷ ')
        attribute = '敏捷' if stat == 'AGI' else '智力'
        lines = [f'基础伤害 =（基础{attribute} + 附加力量）× {plain(factor)} × {tower_kind}数量（最多{plain(cap.group(1))}座）+ {plain(additive)}',
                 '随机伤害 = 基础伤害的50%～100%' if stat == 'AGI' else '随机伤害 = 1～基础伤害']
        if len(amounts) == 4 and len(chances) == 2:
            lines += [f'通常：{plain(chances[1])}%概率造成{render(amounts[2])}，否则造成{render(amounts[3])}',
                      f'元神距本体≥{plain(distance.group(1))}：{plain(chances[0])}%概率造成{render(amounts[0])}，否则造成{render(amounts[1])}']
        elif len(amounts) == 2 and not chances:
            lines += [f'通常：造成{render(amounts[1])}', f'元神距本体≥{plain(distance.group(1))}：造成{render(amounts[0])}']
        else:
            continue
        assert f'set {strength}=GetHeroStatBJ(bj_HEROSTAT_STR,GetTriggerUnit(),false)' in block
        lines += ['基础属性不含额外加成。附加力量初始为0；拥有对应强化时，每次施法结算后记录基础力量，供后续施法使用。元神使用本体最近记录的伤害值。以上为护甲结算前伤害。']
        first_line = script[:match.start()].count('\n') + 1
        result[skill] = {'text': '\n'.join(lines), 'source_lines': [first_line + i for i, line in enumerate(raw.splitlines()) if line.startswith(('if ', 'set ')) or 'UnitDamagePointLoc(' in line],
                        'formula_model': {'scope': 'local_damage_call_arguments_only', 'attribute': stat, 'attributeIncludesBonuses': False,
                                          'factor': float(factor), 'additive': float(additive), 'countCap': float(cap.group(1)),
                                          'randomArguments': random.group(2) if stat == 'AGI' else '1,'+value,
                                          'callAmounts': amounts, 'chanceThresholds': [float(c) for c in chances], 'distanceThreshold': float(distance.group(1))}}
    return result
