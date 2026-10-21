"""Refresh the projected matrix from isolated data without equating presence with proof."""
from collections import Counter
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
matrix=json.loads((OUT/'coverage-matrix.json').read_text(encoding='utf-8'))
prepared=json.loads((OUT/'publication-prepared.json').read_text(encoding='utf-8'))
maps={m['mapId']:m for m in prepared['maps']};cache={};updates=0;bounded=0
for row in matrix['fields']:
    if not row.get('skillId'):continue
    key=(row['mapId'],row['category'],row['towerId'])
    if key not in cache:
        category={'hero':'hero_towers','growth':'growth_towers','classified':'classified_towers'}[row['category']]
        p=Path(maps[row['mapId']]['source'])/'tower_database'/category/(row['towerId']+'.json')
        cache[key]={s['skill_id']:s for s in json.loads(p.read_text(encoding='utf-8')).get('skills',[])} if p.exists() else {}
    skill=cache[key].get(row['skillId'])
    if not skill:continue
    value=skill.get('actual_data',{}).get(row['field'])
    if value is not None and value!=row.get('value'):
        row['beforeValue']=row.get('value');row['value']=value;row['extractionChanged']=True;updates+=1
    origin=skill.get('field_origins',{}).get(row['field']);row['fieldOrigin']=origin
    proof=skill.get('formula_coverage',{})
    if proof.get('status')=='bounded' and proof.get('mapSha256')==row['mapSha256'] and proof.get('towerId')==row['towerId'] and origin=='reviewed_script':
        row['status']='BOUNDED_LOCAL_SOURCE_CALCULATION';row['proof']=proof;bounded+=1
    elif isinstance(value,str) and ('无法确认' in value or '未找到' in value):row['status']='UNKNOWN'
    elif row['status']!='NOT_APPLICABLE':row['status']='STRUCTURED_NEEDS_SOURCE_REVIEW'
matrix['scope']='Current isolated projected fields. Bounded local calculations are not full upstream/native/gameplay proof; explicit raw fields are catalogued separately.'
matrix['statusCounts']=dict(Counter(r['status'] for r in matrix['fields']))
matrix['productionApplied']=False
(OUT/'coverage-matrix-after.json').write_text(json.dumps(matrix,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'rows':len(matrix['fields']),'extractionValueUpdates':updates,'boundedLocalFields':bounded,'counts':matrix['statusCounts']}))
