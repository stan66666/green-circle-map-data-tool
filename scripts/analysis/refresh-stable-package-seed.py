"""Reparse only the disposable share seed with the newly built frozen Parser."""
import json
import os
import pathlib
import re
import shutil
import sqlite3
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from snapshot_identity import snapshot_identity

seed = pathlib.Path(sys.argv[1]).resolve()
binary = pathlib.Path(sys.argv[2]).resolve()
assert seed.is_relative_to(ROOT / '.packaging/work/managed')
assert seed.name == 'seed-app-data' and seed.parent.name == 'resources'
bundled = json.loads((seed / 'bundled-maps.json').read_text(encoding='utf-8'))
map_id = bundled['baselineMapId']
assert '/' not in map_id and '\\' not in map_id and map_id not in ('.', '..')
db = sqlite3.connect((ROOT / 'app_data/database/green-circle.db').as_uri() + '?mode=ro', uri=True)
try:
    row = db.execute('SELECT repository_file_path, file_path, file_hash, version FROM maps WHERE id=?', (map_id,)).fetchone()
finally:
    db.close()
assert row and row[2] == bundled['baselineHash']
source = pathlib.Path(row[0] or row[1])
target = (seed / 'maps' / map_id).resolve()
assert target.is_relative_to(seed / 'maps') and target.name == map_id
artifacts = (target / 'artifacts').resolve()
assert artifacts.parent == target
if artifacts.exists():
    shutil.rmtree('\\\\?\\' + str(artifacts) if os.name == 'nt' else artifacts)
output_directory = '\\\\?\\' + str(target) if os.name == 'nt' else str(target)
subprocess.run([str(binary), '--map-path', str(source), '--output-directory', output_directory,
                '--expected-sha256', row[2], '--map-id', map_id, '--map-version', row[3], '--force'], check=True)
manifest = json.loads((artifacts / 'manifest.json').read_text(encoding='utf-8'))
assert manifest['snapshotIdentity'] == snapshot_identity(row[2])
copied_source = (target / 'source').resolve()
assert copied_source.parent == target and copied_source.name == 'source'
if copied_source.exists():
    shutil.rmtree('\\\\?\\' + str(copied_source) if os.name == 'nt' else copied_source)
def portable_path(value):
    if isinstance(value, dict):
        return {key: portable_path(child) for key, child in value.items()}
    if isinstance(value, list):
        return [portable_path(child) for child in value]
    if isinstance(value, str) and re.match(r'(?i)^(?:[a-z]:[\\/]|\\\\|file://)', value):
        return '[分享包已移除本机路径]/' + pathlib.PureWindowsPath(value).name
    return value
# Human-facing pipeline summary is not the immutable source/evidence ledger.
summary = artifacts / 'audit/pipeline_report.json'
if summary.exists():
    content = json.loads(summary.read_text(encoding='utf-8'))
    summary.write_text(json.dumps(portable_path(content), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
assert not list(seed.rglob('*.w3x')) and not list(seed.rglob('*.w3m'))
print(json.dumps({'status': 'PASS', 'baselineVersion': row[3], 'snapshotIdentityCurrent': True}))
