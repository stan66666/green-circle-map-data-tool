"""Encode the manually examined four local source paths, without promoting native semantics."""
import hashlib
import json
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[2]
RAW=ROOT/'app_data/maps/63daf711-7a7d-432e-8934-1bd22793c980/artifacts/raw'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
s=(RAW/'war3map.j').read_text(encoding='utf-8')
functions={m[1]:{'start':s[:m.start()].count('\n')+1,'end':s[:m.end()].count('\n')+1,'sha256':hashlib.sha256(m.group().encode()).hexdigest(),'source':m.group()} for m in re.finditer(r'^function (\w+)[^\n]*\n.*?^endfunction',s,re.M|re.S)}
def lines(*names):return sorted({line for name in names for line in range(functions[name]['start'],functions[name]['end']+1)})
assert 'GetSpellAbilityId()==$41304D44 or GetSpellAbilityId()==$41304D45' in functions['Baf']['source']
assert 'TriggerAddAction(i1,function Bai)' in functions['Baj']['source']
assert '*240.*KM[' in functions['Bai']['source'] and '*150.*I2R(KL[' in functions['Bai']['source']
assert 'TriggerAddAction(am,function BIX)' in functions['BIY']['source']
assert 'TriggerAddAction(bl,function BJo)' in functions['BJp']['source']
abilities={}
for ability in ['A0M8','A0MA']:
    abilities[ability]={'towerId':'h05R','fields':{},'formulaModel':{},'proofId':f'V904-mammoth-{ability}-local-20261011','sourceLines':lines('Baf','Bai','Baj','Bak','Bal','Bam'),
                        'remainingUnknowns':['UnitDamagePointLoc native/BJ target selection and armor resolution not certified in game','Shared per-player cache and global location behavior recorded; multi-player ordering not certified']}
abilities['A0KQ']={'towerId':'n00W','proofId':'V904-tiantsen-A0KQ-local-20261011','fields':{
    'damage':'每次攻击的追加伤害调用数值 =（记录的内部上限按脚本整数运算 ÷ 50）×（技能等级−1）+ 120×（技能等级−1）。内部上限在追加调用前由雷系技能等级×40×（10+三项状态计数之和）加扩展状态读取值计算；扩展状态的原生含义尚未核实，不能把它直接等同实际攻击力。范围300；以下不包含原生护甲和命中结算。',
    'effect':'攻击事件有独立追加伤害调用；升级按钮只改变等级，不能把升级时的说明文字当作这次伤害。',
    'attack_type':'英雄攻击类型（追加伤害调用）','damage_type':'强化伤害（脚本调用；实际护甲结算未认证）'},
    'formulaModel':{'kind':'local_damage_call','expression':'I2R(HQ[player]/50*(level-1)+(level-1)*120)','HQ':'A06X_level*(40*(10+Dy[player]+DY[player]+Gq[player]))+R2I(GetUnitStateSwap(ConvertUnitState(21),attacker))','callRadius':300,'attackType':'ATTACK_TYPE_HERO','damageType':'DAMAGE_TYPE_ENHANCED','upstreamExtendedState21':'UNKNOWN','labelDivisor':33,'actualDivisor':50},
    'sourceLines':sorted(set(range(22225,22247))|set(range(22552,22557))|set(range(10668,10671))),
    'remainingUnknowns':['Extended native state 21 meaning','Upstream state counter semantics','Full event ordering and final native hit/armor behavior']}
abilities['A06W']={'towerId':'n00W','proofId':'V904-tiantsen-A06W-local-20261011','fields':{
    'damage':'施法伤害调用数值 = 按玩家保存的最近攻击事件魔法值整数缓存 ×（2×技能等级+6）；1～4级倍率为8、10、12、14，范围900。脚本显示文字读取当前魔法值，但实际伤害调用读取缓存；自动施法指令位于本次攻击缓存更新之前，不能保证等于这次攻击或施法时的当前魔法值。原生命中与护甲结算未作实机认证。',
    'effect':'按玩家共享的攻击事件魔法缓存参与施法伤害；当前魔法值文字只作提示，不替代缓存公式。',
    'attack_type':'普通、穿刺、魔法、混乱各25%（每次施法随机）','damage_type':'普通伤害（脚本调用；实际护甲结算未认证）'},
    'formulaModel':{'kind':'local_damage_call','expression':'I2R(HR[player]*(level*2+6))','cacheWrite':'HR[player]=R2I(GetUnitStateSwap(UNIT_STATE_MANA,attacker))','cacheScope':'per-player shared','cacheInitial':0,'automaticOrderBeforeCacheWrite':True,'callRadius':900,'attackTypeBranches':['ATTACK_TYPE_MELEE','ATTACK_TYPE_PIERCE','ATTACK_TYPE_MAGIC','ATTACK_TYPE_CHAOS'],'damageType':'DAMAGE_TYPE_NORMAL','randomRange':[1,4]},
    'sourceLines':sorted(set(range(22225,22234))|set(lines('BJn','BJo','BJp'))),
    'remainingUnknowns':['Synchronous or deferred engine order timing','Multiple units sharing a player cache','Full native hit/armor behavior and debuff implementation']}
dependencies={name:sha(RAW/name) for name in ['war3map.j','Units__UnitAbilities.slk','Units__AbilityData.slk','Units__CampaignUnitStrings.txt','Units__CampaignAbilityStrings.txt']}
profile={'version':'V9.0.4','scope':'Exact original/raw-member local static calculations only; full map and gameplay coverage false','dependencies':dependencies,'mammothBlockSha256':functions['Bai']['sha256'],'abilities':abilities}
target=ROOT/'tools/data/bounded-combat-reviews.json'
if target.exists():raise ValueError('Review registry already exists; no overwrite')
target.write_text(json.dumps({'schemaVersion':1,'maps':{'79e24fd893c8a745b986924be355a05407eb9d57ad1404082787a23bbd66cdbf':profile}},ensure_ascii=False,indent=2),encoding='utf-8')
(ROOT/'docs/audits/data-stage-2026-10-11/local-proof-witnesses.json').write_text(json.dumps({'functions':{k:v for k,v in functions.items() if k in ['Baf','Bai','Baj','BIX','BIY','BJn','BJo','BJp']},'review':profile},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'map':'V9.0.4','abilities':list(abilities),'sourceDependencies':len(dependencies),'nativeCertification':False}))
