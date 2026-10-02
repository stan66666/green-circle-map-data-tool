"""Rebuild all selectable maps, including archived history; retain backups."""
import concurrent.futures
import argparse
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from packaging_history import HistoryStore
from parse_registered_map import _publish_artifact
from storage_lifecycle import TaskWorkspace

ARGS = argparse.ArgumentParser(description=__doc__)
ARGS.add_argument('--keep-milestone', action='store_true',
                  help='显式保留本轮 before/after 完整快照；默认只用临时 workspace')
KEEP_MILESTONE = ARGS.parse_args().keep_milestone
WORKSPACE = TaskWorkspace(ROOT, 'rebuild all registered map artifacts', auto_finish_on_exit=True)
RUN = WORKSPACE.path
STORE = HistoryStore(ROOT)
SNAPSHOT_ID = 'verified-tower-damage-50'
BEFORE_SNAPSHOT_ID = f'{SNAPSHOT_ID}-before'
if KEEP_MILESTONE and (STORE.snapshots_root / SNAPSHOT_ID).exists():
    raise RuntimeError(f'历史 snapshot 已存在，拒绝覆盖：{SNAPSHOT_ID}')
if KEEP_MILESTONE and (STORE.snapshots_root / BEFORE_SNAPSHOT_ID).exists():
    raise RuntimeError(f'更新前 snapshot 已存在，拒绝覆盖：{BEFORE_SNAPSHOT_ID}')
with sqlite3.connect(f'file:{(ROOT / "app_data/database/green-circle.db").as_posix()}?mode=ro', uri=True) as database:
    database.row_factory = sqlite3.Row
    maps = [dict(row) for row in database.execute('SELECT * FROM maps')]

def build(row):
    destination = RUN / row['id']
    command = [sys.executable, str(ROOT / 'tools/parse_registered_map.py'),
               '--map-path', row['repository_file_path'], '--output-directory', str(destination),
               '--expected-sha256', row['file_hash'], '--map-id', row['id'],
               '--map-version', row['version']]
    result = subprocess.run(command, cwd=ROOT, capture_output=True)
    destination.mkdir(parents=True, exist_ok=True)
    (destination / 'parse.log').write_bytes(result.stdout + result.stderr)
    if result.returncode:
        raise RuntimeError(f"{row['version']} failed: {destination / 'parse.log'}")
    print(f"Built {row['version']}", flush=True)
    return row

with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
    list(executor.map(build, maps))

# Publish only after every source map passes extraction and hash checks.
for row in maps:
    target = (Path(row['data_directory']) / 'artifacts').resolve()
    expected = (ROOT / 'app_data/maps' / row['id'] / 'artifacts').resolve()
    if target != expected or not target.is_relative_to(ROOT):
        raise RuntimeError(f'Unexpected artifact path: {target}')
    backup = RUN / 'before' / row['id'] / 'artifacts'
    if backup.exists():
        raise RuntimeError(f'Backup already exists: {backup}')
    shutil.copytree(target, backup)

if KEEP_MILESTONE:
    before_purpose = 'Formal map artifacts immediately before verified tower damage publication'
    STORE.create(RUN / 'before', BEFORE_SNAPSHOT_ID, before_purpose, {
        'mapIds': [row['id'] for row in maps],
        'mapVersions': [row['version'] for row in maps],
        'mapSha256': {row['id']: row['file_hash'] for row in maps},
        'phase': 'before',
    }, keep_milestone=True)
    STORE.promote(BEFORE_SNAPSHOT_ID, BEFORE_SNAPSHOT_ID, before_purpose)
for row in maps:
    target = (Path(row['data_directory']) / 'artifacts').resolve()
    _publish_artifact(RUN / row['id'] / 'artifacts', target)
    print(f"Published {row['version']}", flush=True)
(RUN / 'completed.json').write_text(json.dumps([{'id': row['id'], 'version': row['version']} for row in maps], indent=2), encoding='utf-8')
shutil.rmtree(RUN / 'before')
if KEEP_MILESTONE:
    after_purpose = 'Verified tower damage rebuild output'
    STORE.create(RUN, SNAPSHOT_ID, after_purpose, {
        'mapIds': [row['id'] for row in maps],
        'mapVersions': [row['version'] for row in maps],
        'parserVersion': json.loads((ROOT / 'config/map-parser.json').read_text(encoding='utf-8'))['parserVersion'],
        'phase': 'after', 'beforeSnapshotId': BEFORE_SNAPSHOT_ID,
    }, keep_milestone=True)
    STORE.promote(SNAPSHOT_ID, SNAPSHOT_ID, after_purpose)
WORKSPACE.finish(succeeded=True)
