"""Read-only, overlapping gap inventory and declared field coverage; not gameplay certification."""
import csv
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from collections import Counter
from functools import lru_cache

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT/'docs/audits/data-stage-2026-10-11'
OUT.mkdir(parents=True, exist_ok=True)
def read(p): return json.loads(p.read_text(encoding='utf-8-sig'))
@lru_cache(maxsize=None)
def sha(p):
    with p.open('rb') as stream: return hashlib.file_digest(stream,'sha256').hexdigest()
def save(name, value): (OUT/name).write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf-8')
@lru_cache(maxsize=None)
def text(p): return p.read_text(encoding='utf-8',errors='replace') if p.exists() else ''
@lru_cache(maxsize=None)
def source_lines(p): return text(p).splitlines()
def section_name(raw, object_id):
    current = None
    result = []
    for line_no, line in enumerate(raw.splitlines(),1):
        if line.startswith('['): current = line.strip()[1:-1]
        if current == object_id and line.lower().startswith('name='):
            result.append({'line':line_no,'text':line,'source':'Units__CampaignUnitStrings.txt'})
    return result
legacy = read(ROOT/'docs/audits/project-maintenance-2026-10-11/data/project_data_completeness.json')
db = sqlite3.connect((ROOT/'app_data/database/green-circle.db').as_uri()+'?mode=ro',uri=True)
db.row_factory=sqlite3.Row
try: maps=[dict(row) for row in db.execute('SELECT * FROM maps')]
finally: db.close()
map_by_id={m['id']:m for m in maps}
latest=next(v for v in legacy['versions'] if v['mapId']==legacy['summary']['latestMapId'])
gaps=[]; matrix=[]; objects=[]
for version in legacy['versions']:
    m=map_by_id[version['mapId']]
    base=ROOT/'app_data/maps'/m['id']/'artifacts'
    unit_names=text(base/'raw/Units__CampaignUnitStrings.txt')
    for category in ['hero','growth','classified']:
        for file in sorted((base/'tower_database'/f'{category}_towers').glob('*.json')):
            module=read(file); tower=module['tower']; tid=tower['tower_id']
            raw_name=section_name(unit_names,tid)
            objects.append({'mapId':m['id'],'version':m['version'],'mapSha256':m['file_hash'],'category':category,'towerId':tid,'towerName':tower['tower_name'],'nameEvidence':raw_name,'skillCount':len(module['skills']),'scope':'Projected tower universe only; unclassified original objects may remain outside it'})
            anomalies={a['skillId']:a for a in version['towerCategories'][category]['anomalies'] if a['kind'] in {'confirmed_damage_gap','unresolved_damage','unresolved_script_formula'}}
            for skill in module['skills']:
                sources=[]
                for source in skill.get('sources',[]):
                    p=base/'raw'/source.get('source_file','')
                    if not p.is_file(): continue
                    lines=source_lines(p)
                    line=str(source.get('source_line',''))
                    selected=lines[int(line)-1] if line.isdigit() and 0<int(line)<=len(lines) else None
                    sources.append({**source,'sourceSha256':sha(p),'sourceLineText':selected})
                key=skill['skill_id']
                for field in sorted(set(skill.get('expected_fields',[])) | set(skill.get('actual_data',{}))):
                    value=skill.get('actual_data',{}).get(field)
                    applicability=skill.get('field_applicability',{}).get(field)
                    unknown=field in skill.get('unresolved_fields',[]) or not value or any(x in str(value) for x in ['未找到','无法确认','未解析','证据不足'])
                    status='NOT_APPLICABLE' if applicability and str(value).startswith('不适用') else 'UNKNOWN' if unknown else 'STRUCTURED_NEEDS_SOURCE_REVIEW'
                    matrix.append({'mapId':m['id'],'version':m['version'],'mapSha256':m['file_hash'],'category':category,'towerId':tid,'towerName':tower['tower_name'],'skillId':key,'skillName':skill['name'],'boundAbilityIds':[a['ability_id'] for a in skill.get('abilities',[])],'field':field,'value':value,'status':status,'fieldOrigin':skill.get('field_origins',{}).get(field),'formulaCoverage':skill.get('formula_coverage'),'sourceReferenceCount':len(sources),'reviewNotes':skill.get('review_notes',[])})
                if key not in anomalies or m['id'] != latest['mapId']: continue
                old=anomalies[key]
                gaps.append({'id':f"{m['version']}:{category}:{tid}:{key}:damage",'mapId':m['id'],'version':m['version'],'mapSha256':m['file_hash'],'category':category,'towerId':tid,'towerName':tower['tower_name'],'nameEvidence':raw_name,'skillId':key,'skillName':skill['name'],'field':'damage','softwareValue':skill.get('actual_data',{}).get('damage'),'softwareEffect':skill.get('actual_data',{}).get('effect'),'boundAbilityIds':[a['ability_id'] for a in skill.get('abilities',[])],'damageFragments':skill.get('damage_fragments'),'formulaCoverage':skill.get('formula_coverage'),'fieldOrigins':skill.get('field_origins',{}),'screeningKind':old['kind'],'screeningReason':'Legacy heuristic: expected damage field + unknown actual value; confirmed label is based on tooltip numeric regex, not local script proof','classification':'NEEDS_SOURCE_REVIEW','reviewNotes':skill.get('review_notes',[]),'sourceReferences':sources,'comparisonImpact':'Unknown damage cannot certify gameplay equivalence; inspect effect/raw source changes separately','evidenceModule':file.relative_to(ROOT).as_posix()})
comparisons=[]
for pair in ['V9.0.1-V9.0.2','V9.0.2-V9.0.4']:
    report=read(ROOT/f'docs/audits/project-maintenance-2026-10-11/comparison-{pair}.json')
    source=report['sourceReconciliation']
    comparisons.append({'pair':pair,'baseline':report['baseline'],'current':report['current'],'unresolvedMembers':[m for m in source['members'] if m['status']=='unresolved'],'unknownEffectiveFields':[f for f in source['fields'] if f.get('effectiveOldValueUnknown') or f.get('effectiveNewValueUnknown')],'summary':source['summary'],'classification':'Explicit source-presence changes are proven; absent/default/parent effective values remain UNKNOWN; changed JASS member is not gameplay-equivalent'})
save('initial-gaps.json',{'scope':'18 distinct latest-map damage rows including the 14 tooltip-screened candidates; counts overlap','gaps':gaps,'comparisons':comparisons})
save('object-universe.json',{'scope':'Existing projected tower objects across all 20 registered maps; not complete original-map object universe','objects':objects})
save('coverage-matrix.json',{'scope':'Declared/structured projected fields and skill associations; no value marked verified from mere presence','statusCounts':dict(Counter(row['status'] for row in matrix)),'fields':matrix})
with (OUT/'initial-gaps.csv').open('w',encoding='utf-8-sig',newline='') as stream:
    fields=['version','mapSha256','category','towerId','towerName','skillId','skillName','softwareValue','screeningKind','classification']
    writer=csv.DictWriter(stream,fields,extrasaction='ignore');writer.writeheader();writer.writerows(gaps)
save('baseline.json',{'databaseSha256':sha(ROOT/'app_data/database/green-circle.db'),'maps':maps,'toolsHashes':{p.relative_to(ROOT).as_posix():sha(p) for p in (ROOT/'tools').rglob('*') if p.is_file() and p.suffix in {'.py','.json'} and 'beastmaster' not in str(p).lower()},'scope':'Read-only pre-data-stage fingerprints; no production write authorized until isolated validation and recoverable backup'})
summary={'damageRows':len(gaps),'tooltipScreenedSubset':sum(g['screeningKind']=='confirmed_damage_gap' for g in gaps),'affectedTowers':sorted({g['towerName'] for g in gaps}),'maps':len(maps),'projectedObjects':len(objects),'fieldRows':len(matrix),'unknownEffectiveRowsByPair':{r['pair']:len(r['unknownEffectiveFields']) for r in comparisons}}
save('initial-summary.json',summary)
print(json.dumps(summary,ensure_ascii=False))
