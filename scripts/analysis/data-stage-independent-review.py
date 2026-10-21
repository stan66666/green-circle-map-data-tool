"""Second check uses source call sites and object bindings, independent from text rendering."""
import hashlib
import json
from pathlib import Path
import re
import sys

ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from analyze_w3x import parse_slk
from mammoth_damage_text import damage_block,resolve_mammoth_damage
from bounded_combat_review import load_bounded_combat_review
raw=ROOT/'app_data/maps/63daf711-7a7d-432e-8934-1bd22793c980/artifacts/raw'
s=(raw/'war3map.j').read_text(encoding='utf-8')
functions={m[1]:{'line':s[:m.start()].count('\n')+1,'text':m.group()} for m in re.finditer(r'^function (\w+)[^\n]*\n.*?^endfunction',s,re.M|re.S)}
checks=[]
def check(name,condition,evidence):
    checks.append({'check':name,'passed':bool(condition),'evidence':evidence})
    assert condition,name
def body(name):return functions[name]['text']
check('Mammoth root construction creates combat forms', '$68303552' in body('BaX') and '$48303553' in body('BaX') and '$48303630' in body('BaX'),functions['BaX'])
check('Mammoth configuration grants real combat ability', 'GetSpellAbilityId()==$41304D38' in body('Baa') and 'UnitAddAbilityBJ($41304D44' in body('Baa') and 'GetSpellAbilityId()==$41304D41' in body('Baa') and 'UnitAddAbilityBJ($41304D45' in body('Baa'),functions['Baa'])
check('Mammoth damage event registers selectors and action','EVENT_PLAYER_UNIT_SPELL_EFFECT' in body('Baj') and 'Condition(function Baf)' in body('Baj') and 'function Bai' in body('Baj'),functions['Baj'])
check('Mammoth damage selector uses real MD/ME abilities', 'GetSpellAbilityId()==$41304D44 or GetSpellAbilityId()==$41304D45' in body('Baf'),functions['Baf'])
for name in ['Bab','Baj','Bam','BIY','BJp']:
    check('Main bootstrap registers '+name,'call ExecuteFunc("'+name+'")' in body('B3m') and 'call B3m()' in body('main'),{'bootstrap':functions['B3m']['line'],'entry':functions['main']['line'],'registrar':functions[name]})
bindings=parse_slk(raw/'Units__UnitAbilities.slk')
for unit in ['n00W','n00V','n00U','n00T']:
    check('Tianshen direct object binding '+unit,{'A0KQ','A06W'}.issubset(set(bindings[unit]['abilList'].split(','))),bindings[unit])
check('Tianshen cache written from integer mana','set HR[GetConvertedPlayerId(GetOwningPlayer(GetAttacker()))]=R2I(GetUnitStateSwap(UNIT_STATE_MANA,GetAttacker()))' in body('BIX'),{'sourceLine':22231,'text':s.splitlines()[22230]})
check('Tianshen automatic order precedes cache write',body('BIX').index('call IssueImmediateOrder(GetAttacker(),"thunderclap")')<body('BIX').index('set HR['),{'range':[22225,22233]})
check('Tianshen actual damage uses cache, label uses current mana','I2R(HR[' in body('BJo') and 'R2I(GetUnitStateSwap(UNIT_STATE_MANA,GetSpellAbilityUnit()))' in body('BJo'),{'function':functions['BJo']})
check('Tianshen actual divisor differs from label divisor','/50*(ao-1)' in body('BIX') and '/33*(GetUnitAbilityLevelSwapped($41304B51' in s,{'actualLine':22239,'labelLine':10669})
rules=load_bounded_combat_review(raw,'79e24fd893c8a745b986924be355a05407eb9d57ad1404082787a23bbd66cdbf')
previous=ROOT/'app_data/maps/bb149c38-0111-4c17-bb39-a6108a6d3708/artifacts/raw/war3map.j'
before=resolve_mammoth_damage(previous.read_text(encoding='utf-8'))
for key in ['A0M8','A0MA']:
    check('Local damage expression unchanged V902->V904 '+key,rules[key]['_reviewed_fields']['damage']==before[key]['text'],{'beforeTextSha256':hashlib.sha256(before[key]['text'].encode()).hexdigest(),'afterTextSha256':hashlib.sha256(rules[key]['_reviewed_fields']['damage'].encode()).hexdigest()})
result={'scope':'Independent object/call-site check of four bounded local rules; no full native or gameplay certification','checks':checks,'remainingUnknowns':{key:row['_formula_coverage']['remainingUnknowns'] for key,row in rules.items()},'passed':True}
(OUT/'independent-review.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'checks':len(checks),'passed':True,'nativeCertified':False}))
