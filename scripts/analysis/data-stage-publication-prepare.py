"""Prepare immutable per-file publication receipts. Read-only to formal map data."""
import hashlib
import json
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from snapshot_identity import snapshot_identity
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
baseline=json.loads((OUT/'baseline.json').read_text(encoding='utf-8'))
recovery=json.loads((OUT/'recovery-baseline.json').read_text(encoding='utf-8'))
assert sha(Path(recovery['archive']))==recovery['archiveSha256']
assert sha(ROOT/'app_data/database/green-circle.db')==baseline['databaseSha256']
protected={r['path']:r for r in recovery['files'] if r['path'].startswith('app_data/maps/')}
current={p.relative_to(ROOT).as_posix():p for m in baseline['maps'] for p in (Path(m['data_directory'])/'artifacts').rglob('*') if p.is_file()}
assert set(current)==set(protected),'Formal artifact inventory changed; do not overwrite concurrent work'
for name,p in current.items():assert sha(p)==protected[name]['sha256'],f'Formal artifact changed: {name}'
diff=json.loads((OUT/'artifact-diff.json').read_text(encoding='utf-8'))
assert len(diff['maps'])==len(baseline['maps'])==20
receipt=[]
for row in diff['maps']:
    m=next(m for m in baseline['maps'] if m['id']==row['mapId'])
    destination=Path(m['data_directory'])/'artifacts'
    assert destination.resolve()==(ROOT/'app_data/maps'/m['id']/'artifacts').resolve()
    assert row['oldRawMembersPreserved'] and not row['missingModules']
    for module in row['semanticChanges']:
        assert not any(c['field'] in ['tower_id','name','category','stats','forms','skill_inventory'] for c in module['changes']), 'Unexpected tower/object identity or stat change'
    source=Path(row['target'])/'artifacts'
    assert source.resolve().is_relative_to((ROOT/'.packaging/work/managed').resolve())
    manifest=json.loads((source/'manifest.json').read_text(encoding='utf-8'))
    assert manifest['snapshotIdentity']==snapshot_identity(m['file_hash'])
    old_files={p.relative_to(destination).as_posix():sha(p) for p in destination.rglob('*') if p.is_file()}
    new_files={p.relative_to(source).as_posix():sha(p) for p in source.rglob('*') if p.is_file()}
    receipt.append({'mapId':m['id'],'version':m['version'],'originalMapSha256':m['file_hash'],'source':str(source),'destination':str(destination),'oldFiles':old_files,'newFiles':new_files,'removedFromLiveButRetainedInRecovery':sorted(old_files.keys()-new_files.keys())})
target=OUT/'publication-prepared.json'
assert not target.exists(),'Prepared receipt exists; inspect it instead of overwriting'
target.write_text(json.dumps({'scope':'PREPARED_ONLY; no production writes. Requires completed pair gates and explicit reviewed replacement execution.','recovery':recovery['archive'],'databaseSha256':baseline['databaseSha256'],'maps':receipt},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'prepared':len(receipt),'protectedFiles':len(protected),'formalWrites':0}))
