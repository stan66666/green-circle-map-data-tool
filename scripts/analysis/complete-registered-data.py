"""Rebuild all selectable maps, including archived history; retain backups."""
import concurrent.futures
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

RUN = ROOT / '.packaging' / 'work' / 'verified-tower-damage-50'
STORE = HistoryStore(ROOT)
SNAPSHOT_ID = 'verified-tower-damage-50'
BEFORE_SNAPSHOT_ID = f'{SNAPSHOT_ID}-before'
if (STORE.snapshots_root / SNAPSHOT_ID).exists():
    raise RuntimeError(f'历史 snapshot 已存在，拒绝覆盖：{SNAPSHOT_ID}')
if (STORE.snapshots_root / BEFORE_SNAPSHOT_ID).exists():
    raise RuntimeError(f'更新前 snapshot 已存在，拒绝覆盖：{BEFORE_SNAPSHOT_ID}')
if RUN.exists():
    raise RuntimeError(f'发现未完成的 work 目录，先检查再处理：{RUN}')
RUN.mkdir(parents=True)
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

STORE.create(
    RUN / 'before',
    BEFORE_SNAPSHOT_ID,
    'Formal map artifacts immediately before verified tower damage publication',
    {
        'mapIds': [row['id'] for row in maps],
        'mapVersions': [row['version'] for row in maps],
        'mapSha256': {row['id']: row['file_hash'] for row in maps},
        'phase': 'before',
    },
)
for row in maps:
    target = (Path(row['data_directory']) / 'artifacts').resolve()
    _publish_artifact(RUN / row['id'] / 'artifacts', target)
    print(f"Published {row['version']}", flush=True)
(RUN / 'completed.json').write_text(json.dumps([{'id': row['id'], 'version': row['version']} for row in maps], indent=2), encoding='utf-8')
shutil.rmtree(RUN / 'before')
STORE.create(
    RUN,
    SNAPSHOT_ID,
    'Verified tower damage rebuild output',
    {
        'mapIds': [row['id'] for row in maps],
        'mapVersions': [row['version'] for row in maps],
        'parserVersion': json.loads((ROOT / 'config/map-parser.json').read_text(encoding='utf-8'))['parserVersion'],
        'phase': 'after',
        'beforeSnapshotId': BEFORE_SNAPSHOT_ID,
    },
)
shutil.rmtree(RUN)
