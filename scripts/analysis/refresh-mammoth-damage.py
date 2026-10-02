"""Refresh only source-resolved mammoth damage and the dependent common facts."""
import json
import hashlib
import argparse
from pathlib import Path
import shutil
import sqlite3
import sys
from datetime import datetime, timezone

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'tools'))
from packaging_history import HistoryStore
from storage_lifecycle import TaskWorkspace
from mammoth_damage_text import resolve_mammoth_damage
from build_common_fact_layer import build_common_fact_layer
from parse_registered_map import _publish_artifact, audit_artifact

args = argparse.ArgumentParser(description=__doc__)
args.add_argument('--keep-milestone', action='store_true',
                   help='显式保留本轮 before/after 完整快照；默认只用临时 workspace')
KEEP_MILESTONE = args.parse_args().keep_milestone
workspace = TaskWorkspace(root, 'refresh mammoth damage and dependent facts', auto_finish_on_exit=True)
run = workspace.path
store = HistoryStore(root)
snapshot_id = 'mammoth-damage-49'
if KEEP_MILESTONE and (store.snapshots_root / snapshot_id).exists():
    raise RuntimeError(f'历史 snapshot 已存在，拒绝覆盖：{snapshot_id}')
with sqlite3.connect(f'file:{(root/"app_data/database/green-circle.db").as_posix()}?mode=ro', uri=True) as db:
    db.row_factory = sqlite3.Row
    maps = [dict(row) for row in db.execute('select * from maps')]
for row in maps:
    before_id = f'{snapshot_id}-before-{row["id"]}'
    if KEEP_MILESTONE and (store.snapshots_root / before_id).exists():
        raise RuntimeError(f'更新前 snapshot 已存在，拒绝覆盖：{before_id}')

def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

for row in maps:
    target = (Path(row['data_directory']) / 'artifacts').resolve()
    assert target == (root/'app_data/maps'/row['id']/'artifacts').resolve()
    stage = run/row['id']/'artifacts'
    shutil.copytree(target, stage, dirs_exist_ok=True)
    before_id = f'{snapshot_id}-before-{row["id"]}'
    if KEEP_MILESTONE:
        purpose = f'Mammoth damage refresh before-state for {row["version"]}'
        store.create(stage, before_id, purpose, {
            'mapId': row['id'], 'mapVersion': row['version'],
            'mapSha256': row['file_hash'], 'parserVersion': '48', 'phase': 'before',
        }, keep_milestone=True)
        store.promote(before_id, before_id, purpose)
    resolved = resolve_mammoth_damage((stage/'raw/war3map.j').read_text(encoding='utf-8'))
    assert set(resolved) == {'A0M8', 'A0MA'}, row['version']
    evidence_path = stage/'player_profiles/comparison_evidence.json'
    evidence = json.loads(evidence_path.read_text(encoding='utf-8'))
    tower = next(t for t in evidence['hero_towers'] if t['tower_key'] == 'h05R')
    module_path = stage/'tower_database/hero_towers/h05R.json'
    module = json.loads(module_path.read_text(encoding='utf-8'))
    for skill_id, value in resolved.items():
        skill = next(s for s in tower['skills'] if s['skill_key'] == skill_id)
        skill['fields']['damage'] = value['text']
        for key in skill['fields']:
            if key.startswith('ability:') and key.endswith(':damage'):
                skill['fields'][key] = value['text']
        for line in value['source_lines']:
            ref = dict(ability_id=skill_id, raw_field='', source_file='war3map.j', source_line=str(line), source_type='script_calculation')
            if ref not in skill['sources']:
                skill['sources'].append(ref)
        record = next(s for s in module['skills'] if s['skill_id'] == skill_id)
        record['actual_data']['damage'] = value['text']
        record['comparison_fields'] = skill['fields'].copy()
        record['sources'] = skill['sources'].copy()
        for ability in record['abilities']:
            if f"ability:{ability['ability_id']}:damage" in skill['fields']:
                ability['actual_data']['damage'] = value['text']
    save(evidence_path, evidence)
    save(module_path, module)
    index_path = stage/'tower_database/index.json'
    index = json.loads(index_path.read_text(encoding='utf-8'))
    next(t for t in index['hero_towers'] if t['tower_id'] == 'h05R')['sha256'] = hashlib.sha256(module_path.read_bytes()).hexdigest()
    save(index_path, index)
    common = build_common_fact_layer(stage, row['file_hash'])
    pipeline_path = stage/'audit/pipeline_report.json'
    pipeline = json.loads(pipeline_path.read_text(encoding='utf-8'))
    pipeline['pipeline']['commonFactLayer'] = common
    save(pipeline_path, pipeline)
    audit_artifact(stage, row['file_hash'], {})
    manifest = json.loads((stage/'manifest.json').read_text(encoding='utf-8'))
    manifest.update(parserVersion='49', parsedAt=datetime.now(timezone.utc).isoformat())
    for key, source in [('commonFactEntities','entities'),('commonFactRelations','relations'),('commonFacts','facts')]:
        manifest['counts'][key] = common[source]
    for name in ['manifest.json', 'version_info.json']:
        save(stage/name, manifest)
    print('Prepared ' + row['version'], flush=True)
for row in maps:
    _publish_artifact(run/row['id']/'artifacts', Path(row['data_directory'])/'artifacts')
if KEEP_MILESTONE:
    purpose = 'Source-resolved mammoth damage and dependent common-fact results'
    store.create(run, snapshot_id, purpose, {
        'parserVersion': '49', 'mapIds': [row['id'] for row in maps], 'phase': 'after',
        'beforeSnapshotIds': [f'{snapshot_id}-before-{row["id"]}' for row in maps],
    }, keep_milestone=True)
    store.promote(snapshot_id, snapshot_id, purpose)
workspace.finish(succeeded=True)
print(f'Published {len(maps)} maps', flush=True)
