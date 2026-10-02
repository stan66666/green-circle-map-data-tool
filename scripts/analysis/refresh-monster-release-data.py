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
from build_monster_repository import build_monster_repository
from build_common_fact_layer import build_common_fact_layer
from parse_registered_map import _publish_artifact, audit_artifact

args = argparse.ArgumentParser(description=__doc__)
args.add_argument('--keep-milestone', action='store_true',
                   help='显式保留本轮 before/after 完整快照；默认只用临时 workspace')
KEEP_MILESTONE = args.parse_args().keep_milestone
workspace = TaskWorkspace(root, 'refresh monster repository release data', auto_finish_on_exit=True)
run = workspace.path
store = HistoryStore(root)
snapshot_id = 'monster-release-47'
if KEEP_MILESTONE and (store.snapshots_root / snapshot_id).exists():
    raise RuntimeError(f'历史 snapshot 已存在，拒绝覆盖：{snapshot_id}')
with sqlite3.connect(f'file:{(root / "app_data/database/green-circle.db").as_posix()}?mode=ro', uri=True) as db:
    db.row_factory = sqlite3.Row
    maps = [dict(r) for r in db.execute('select * from maps')]
for row in maps:
    before_id = f'{snapshot_id}-before-{row["id"]}'
    if KEEP_MILESTONE and (store.snapshots_root / before_id).exists():
        raise RuntimeError(f'更新前 snapshot 已存在，拒绝覆盖：{before_id}')
before_snapshot_ids = []
for row in maps:
    target = (Path(row['data_directory']) / 'artifacts').resolve()
    assert target == (root / 'app_data/maps' / row['id'] / 'artifacts').resolve()
    stage = run / row['id'] / 'artifacts'
    shutil.copytree(target, stage)
    before_id = f'{snapshot_id}-before-{row["id"]}'
    if KEEP_MILESTONE:
        purpose = f'Monster repository release before-state for {row["version"]}'
        store.create(stage, before_id, purpose, {
            'mapId': row['id'], 'mapVersion': row['version'], 'mapSha256': row['file_hash'],
            'parserVersion': '46', 'phase': 'before',
        }, keep_milestone=True)
        store.promote(before_id, before_id, purpose)
        before_snapshot_ids.append(before_id)
    manifest = json.loads((stage / 'manifest.json').read_text(encoding='utf-8'))
    assert manifest['parserVersion'] == '46' and manifest['mapSha256'] == row['file_hash']
    build_monster_repository(stage, row['file_hash'], stage / 'monsters')
    common = build_common_fact_layer(stage, row['file_hash'])
    audit_artifact(stage, row['file_hash'], {})
    manifest['parserVersion'] = '47'
    manifest['parsedAt'] = datetime.now(timezone.utc).isoformat()
    for key, source in [('commonFactEntities','entities'),('commonFactRelations','relations'),('commonFacts','facts')]:
        manifest['counts'][key] = common[source]
    for name in ['manifest.json', 'version_info.json']:
        (stage / name).write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Prepared ' + row['version'], flush=True)
for row in maps:
    _publish_artifact(run / row['id'] / 'artifacts', Path(row['data_directory']) / 'artifacts')
if KEEP_MILESTONE:
    purpose = 'Monster repository release output'
    store.create(run, snapshot_id, purpose, {
        'parserVersion': '47', 'mapIds': [row['id'] for row in maps],
        'phase': 'after', 'beforeSnapshotIds': before_snapshot_ids,
    }, keep_milestone=True)
    store.promote(snapshot_id, snapshot_id, purpose)
workspace.finish(succeeded=True)
print('Published all 17 maps', flush=True)
