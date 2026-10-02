"""Rebuild context-aware facts in staging, preserving all registered map snapshots."""
import json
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
from build_common_fact_layer import build_common_fact_layer, BUILDER_VERSION
from parse_registered_map import _publish_artifact, audit_artifact

version = json.loads((root/'config/map-parser.json').read_text(encoding='utf-8'))['parserVersion']
args = argparse.ArgumentParser(description=__doc__)
args.add_argument('--keep-milestone', action='store_true',
                   help='显式保留本轮 before/after 完整快照；默认只用临时 workspace')
KEEP_MILESTONE = args.parse_args().keep_milestone
workspace = TaskWorkspace(root, f'rebuild common fact contexts for parser {version}', auto_finish_on_exit=True)
run = workspace.path
store = HistoryStore(root)
snapshot_id = f'common-fact-contexts-{version}'
if KEEP_MILESTONE and (store.snapshots_root / snapshot_id).exists():
    raise RuntimeError(f'历史 snapshot 已存在，拒绝覆盖：{snapshot_id}')
with sqlite3.connect(f'file:{(root/"app_data/database/green-circle.db").as_posix()}?mode=ro',uri=True) as db:
    db.row_factory=sqlite3.Row
    maps=[dict(row) for row in db.execute('select * from maps')]
for row in maps:
    before_id = f'{snapshot_id}-before-{row["id"]}'
    if KEEP_MILESTONE and (store.snapshots_root / before_id).exists():
        raise RuntimeError(f'更新前 snapshot 已存在，拒绝覆盖：{before_id}')
before_snapshot_ids = []
for row in maps:
    target=(Path(row['data_directory'])/'artifacts').resolve()
    assert target == (root/'app_data/maps'/row['id']/'artifacts').resolve()
    stage=run/row['id']/'artifacts'
    shutil.copytree(target,stage)
    before_id = f'{snapshot_id}-before-{row["id"]}'
    if KEEP_MILESTONE:
        purpose = f'Parser {version} common-fact rebuild before-state for {row["version"]}'
        store.create(stage, before_id, purpose, {
            'mapId': row['id'], 'mapVersion': row['version'], 'mapSha256': row['file_hash'],
            'parserVersion': version, 'phase': 'before',
        }, keep_milestone=True)
        store.promote(before_id, before_id, purpose)
        before_snapshot_ids.append(before_id)
    manifest=json.loads((stage/'manifest.json').read_text(encoding='utf-8'))
    assert manifest['mapSha256']==row['file_hash']
    common=build_common_fact_layer(stage,row['file_hash'])
    pipeline_path=stage/'audit/pipeline_report.json'
    pipeline=json.loads(pipeline_path.read_text(encoding='utf-8'))
    pipeline['pipeline']['commonFactLayer']=common
    pipeline_path.write_text(json.dumps(pipeline,ensure_ascii=False,indent=2),encoding='utf-8')
    audit_artifact(stage,row['file_hash'],{})
    manifest.update(parserVersion=version,commonFactBuilderVersion=BUILDER_VERSION,parsedAt=datetime.now(timezone.utc).isoformat())
    for key,source in [('commonFactEntities','entities'),('commonFactRelations','relations'),('commonFacts','facts')]:
        manifest['counts'][key]=common[source]
    for name in ['manifest.json','version_info.json']:
        (stage/name).write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Prepared '+row['version'],flush=True)
for row in maps:
    _publish_artifact(run/row['id']/'artifacts',Path(row['data_directory'])/'artifacts')
if KEEP_MILESTONE:
    purpose = f'Parser {version} context-aware common-fact output'
    store.create(run, snapshot_id, purpose, {
        'parserVersion': version, 'builderVersion': BUILDER_VERSION,
        'mapIds': [row['id'] for row in maps], 'beforeSnapshotIds': before_snapshot_ids,
        'phase': 'after',
    }, keep_milestone=True)
    store.promote(snapshot_id, snapshot_id, purpose)
workspace.finish(succeeded=True)
print(f'Published {len(maps)} maps at parser {version}',flush=True)
