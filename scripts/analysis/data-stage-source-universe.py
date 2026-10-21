"""Explicit original object/field/binding ledger, separate from interpreted player projections."""
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
import analyze_w3x as analyzer
from import_map_version import parse_w3a_ability_mods
baseline=json.loads((OUT/'baseline.json').read_text(encoding='utf-8'))
projected=json.loads((OUT/'object-universe.json').read_text(encoding='utf-8'))['objects']
by_map={m['id']:{o['towerId'] for o in projected if o['mapId']==m['id']} for m in baseline['maps']}
summaries=[]
with gzip.open(OUT/'original-object-fields.jsonl.gz','wt',encoding='utf-8') as ledger:
    for m in baseline['maps']:
        raw=ROOT/'app_data/maps'/m['id']/'artifacts/raw'
        tables={}; hashes={}; field_count=0
        for name in ['Units__UnitData.slk','Units__UnitBalance.slk','Units__UnitWeapons.slk','Units__UnitAbilities.slk','Units__AbilityData.slk','Units__UpgradeData.slk']:
            path=raw/name
            if not path.is_file():continue
            tables[name]=analyzer.parse_slk(path);hashes[name]=hashlib.sha256(path.read_bytes()).hexdigest()
            for oid,fields in tables[name].items():
                field_count+=len(fields)
                ledger.write(json.dumps({'mapId':m['id'],'version':m['version'],'mapSha256':m['file_hash'],'member':name,'memberSha256':hashes[name],'objectId':oid,'explicitFields':fields,'status':'EXPLICIT_SOURCE_VALUES; EFFECTIVE_DEFAULTS_AND_GAMEPLAY_UNKNOWN'},ensure_ascii=False)+'\n')
        units=set().union(*(set(tables.get(n,{})) for n in ['Units__UnitData.slk','Units__UnitBalance.slk','Units__UnitWeapons.slk','Units__UnitAbilities.slk']))
        ability_ids=set(tables.get('Units__AbilityData.slk',{}))
        mods=parse_w3a_ability_mods(analyzer,raw)
        mod_path=raw/'war3map.w3a'
        mod_hash=hashlib.sha256(mod_path.read_bytes()).hexdigest() if mod_path.is_file() else None
        for oid,fields in mods.items():
            field_count+=sum(len(v) for v in fields.values())
            ledger.write(json.dumps({'mapId':m['id'],'version':m['version'],'mapSha256':m['file_hash'],'member':'war3map.w3a','memberSha256':mod_hash,'objectId':oid,'explicitModifications':fields,'status':'EXPLICIT_OVERRIDE_VALUES; BASE_INHERITANCE_AND_EFFECTS_UNKNOWN'},ensure_ascii=False)+'\n')
        bindings=[]
        for oid,row in tables.get('Units__UnitAbilities.slk',{}).items():
            for field in ['abilList','heroAbilList','auto']:
                for ability in row.get(field,'').split(','):
                    if len(ability)!=4 or ability=='____':continue
                    bindings.append({'unitId':oid,'field':field,'abilityId':ability,'definitionPresent':ability in ability_ids or ability in mods,'status':'DIRECT_OBJECT_BINDING; SCRIPT_ADDED_REMOVED_AND_DYNAMIC_BINDINGS_NOT_FULLY_CERTIFIED'})
        summaries.append({'mapId':m['id'],'version':m['version'],'mapSha256':m['file_hash'],'rawUnitObjects':len(units),'projectedTowerObjects':len(by_map[m['id']]),'originalUnitsOutsideTowerProjection':len(units-by_map[m['id']]),'projectedIdsAbsentFromRawUnitTables':sorted(by_map[m['id']]-units),'abilityDefinitionsSLK':len(ability_ids),'abilityOverrideObjects':len(mods),'explicitSourceFieldValues':field_count,'directBindings':bindings,'bindingCount':len(bindings),'bindingsWithoutExtractedDefinition':sum(not b['definitionPresent'] for b in bindings),'sourceMembers':hashes,'scope':'Source object universe includes monsters/builders/dummies/non-tower units; outside projection is not automatically a missing tower. Dynamic JASS bindings, base libraries and effective defaults need separate review.'})
(OUT/'original-object-universe.json').write_text(json.dumps({'maps':summaries,'originalMapCoverageComplete':False,'scope':'Original explicit SLK and ability override objects/fields plus direct bindings; not complete gameplay universe'},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'maps':len(summaries),'explicitFieldValues':sum(m['explicitSourceFieldValues'] for m in summaries),'directBindings':sum(m['bindingCount'] for m in summaries),'projectedIdsAbsentFromRawTables':sum(len(m['projectedIdsAbsentFromRawUnitTables']) for m in summaries),'originalMapCoverageComplete':False}))
