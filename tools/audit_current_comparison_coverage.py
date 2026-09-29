"""Read-only comparison coverage audit for the selected local map artifacts."""
import json
import re
from pathlib import Path
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/audits/comparison-coverage-2026-09-10'
OLD = ROOT / 'app_data/maps/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts'
NEW = ROOT / 'app_data/maps/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts'
def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))
def units(data):
    result = {}
    def walk(v):
        if isinstance(v, dict):
            key = v.get('monsterId') or v.get('unitId')
            if key and 'attackForms' in v:
                result.setdefault(key, v)
            for child in v.values(): walk(child)
        elif isinstance(v, list):
            for child in v: walk(child)
    walk(data)
    return result

old, new = [read(p / 'monsters/monster_repository.json') for p in (OLD, NEW)]
a, b = units(old), units(new)
gaps = []
def check(owner, field, x, y):
    if x != y:
        gaps.append(dict(owner=owner, field=field, old=x, new=y))
for key in sorted(a.keys() & b.keys()):
    x, y = a[key], b[key]
    owner = f'{key} {y.get("name")}'
    for field in ['level', 'moveSpeed', 'petAttackVariants', 'castTiming', 'captureEligibility']:
        check(owner, field, x.get(field), y.get(field))
    aa, bb = [{r['slot']: r for r in v.get('attackForms', [])} for v in (x, y)]
    for slot in aa.keys() & bb.keys():
        for field in ['interval', 'attackType', 'range', 'targets', 'weaponType', 'enabledState']:
            check(owner, f'attack{slot}.{field}', aa[slot].get(field), bb[slot].get(field))
    aa, bb = [{r['abilityId']: r for r in v.get('retainedAbilities', [])} for v in (x, y)]
    for skill in aa.keys() & bb.keys():
        for field in ['cooldownText', 'rangeText', 'areaText', 'durationText', 'targetText', 'scriptDamageEffects']:
            check(owner, f'{skill}.{field}', aa[skill].get(field), bb[skill].get(field))

one_sided = []
actual_diffs = []
for category in ['hero_towers', 'growth_towers']:
    for path in (NEW / 'tower_database' / category).glob('*.json'):
        prior = OLD / 'tower_database' / category / path.name
        if not prior.exists(): continue
        x, y = read(prior), read(path)
        aa, bb = [{s['skill_id']: s for s in v['skills']} for v in (x, y)]
        for skill in aa.keys() & bb.keys():
            af, bf = [v.get('comparison_fields', {}) for v in (aa[skill], bb[skill])]
            for field in af.keys() ^ bf.keys():
                one_sided.append(dict(tower=path.stem, skill=skill, field=field, old=af.get(field), new=bf.get(field)))
            for field in aa[skill]['actual_data'].keys() | bb[skill]['actual_data'].keys():
                av, bv = aa[skill]['actual_data'].get(field), bb[skill]['actual_data'].get(field)
                if av != bv: actual_diffs.append(dict(tower=path.stem, skill=skill, field=field, old=av, new=bv))

def functions(root):
    text = (root / 'raw/war3map.j').read_text(encoding='utf-8-sig', errors='replace')
    return {m[1]: re.sub(r'\s+', '', m[2]) for m in re.finditer(r'^function (\w+)(.*?)^endfunction', text, re.M | re.S)}
af, bf = functions(OLD), functions(NEW)
changed = sorted(k for k in af.keys() & bf.keys() if af[k] != bf[k])
report = read(OUT / 'report.json')
result = dict(scope='V8.8.1 -> V8.8.2; candidate gaps require source confirmation',
    monsterCount=[len(a), len(b)], ignoredMonsterFieldChanges=gaps,
    oneSidedTowerFields=one_sided, actualTowerFieldChanges=actual_diffs,
    changedRawFunctions=changed, addedRawFunctions=sorted(bf.keys()-af.keys()),
    reportSummary={k:v for k,v in report.items() if 'summary' in k.lower()})
(OUT / 'coverage.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(dict(monsterCount=result['monsterCount'], ignoredMonsterFields=Counter(g['field'].split('.')[-1] for g in gaps),
    oneSidedTowerFields=len(one_sided), actualTowerFieldChanges=len(actual_diffs), changedRawFunctions=len(changed),
    addedRawFunctions=len(result['addedRawFunctions']), reportSummary=result['reportSummary']), ensure_ascii=False, indent=2))
