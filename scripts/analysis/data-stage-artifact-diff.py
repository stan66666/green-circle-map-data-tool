"""Inspect isolated semantic projections against the protected formal baseline."""
import hashlib
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11'
baseline=json.loads((OUT/'baseline.json').read_text(encoding='utf-8'))
maps={m['id']:m for m in baseline['maps']}
rows={}
for name in ['isolated-parses.json','refresh-isolated-parses.json','final879-isolated-parses.json','final881-isolated-parses.json','final882-isolated-parses.json','prior-isolated-parses.json','latest-isolated-parses.json']:
    p=OUT/name
    if p.is_file():
        for m in json.loads(p.read_text(encoding='utf-8'))['maps']:
            if m['exitCode']==0:rows[m['mapId']]=m
results=[]
for map_id,row in rows.items():
    old=Path(maps[map_id]['data_directory'])/'artifacts'
    new=Path(row['target'])/'artifacts'
    oldmods={p.relative_to(old/'tower_database').as_posix():p for p in (old/'tower_database').rglob('*.json') if p.name!='index.json'}
    newmods={p.relative_to(new/'tower_database').as_posix():p for p in (new/'tower_database').rglob('*.json') if p.name!='index.json'}
    changes=[]
    for key in sorted(oldmods.keys()&newmods.keys()):
        a=json.loads(oldmods[key].read_text(encoding='utf-8'));b=json.loads(newmods[key].read_text(encoding='utf-8'))
        diffs=[]
        for field in ['tower_id','name','category','stats','forms']:
            if a.get(field)!=b.get(field):diffs.append({'field':field,'old':a.get(field),'new':b.get(field)})
        askills={s['skill_id']:s for s in a.get('skills',[])};bskills={s['skill_id']:s for s in b.get('skills',[])}
        if askills.keys()!=bskills.keys():diffs.append({'field':'skill_inventory','old':sorted(askills),'new':sorted(bskills)})
        for sid in askills.keys()&bskills.keys():
            aa=askills[sid].get('actual_data',{});bb=bskills[sid].get('actual_data',{})
            for field in sorted(aa.keys()|bb.keys()):
                if aa.get(field)!=bb.get(field):diffs.append({'skill':sid,'field':field,'old':aa.get(field),'new':bb.get(field)})
        if diffs:changes.append({'module':key,'changes':diffs})
    oldraw={p.relative_to(old/'raw').as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in (old/'raw').rglob('*') if p.is_file()}
    newraw={p.relative_to(new/'raw').as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in (new/'raw').rglob('*') if p.is_file()}
    results.append({'version':row['version'],'mapId':map_id,'target':row['target'],'rawMembersExact':oldraw==newraw,
                    'oldRawMembersPreserved':all(newraw.get(k)==v for k,v in oldraw.items()),
                    'addedRawMembers':sorted(newraw.keys()-oldraw.keys()),
                    'oldModules':len(oldmods),'newModules':len(newmods),'missingModules':sorted(oldmods.keys()-newmods.keys()),'addedModules':sorted(newmods.keys()-oldmods.keys()),'semanticChanges':changes})
(OUT/'artifact-diff.json').write_text(json.dumps({'scope':'Projection/explicit raw-member preservation; not full semantic or gameplay validation','maps':results},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps([{'version':r['version'],'rawExact':r['rawMembersExact'],'missing':len(r['missingModules']),'changedModules':len(r['semanticChanges'])} for r in results]))
