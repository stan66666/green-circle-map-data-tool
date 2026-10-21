"""Recoverable baseline before parser edits or any future formal artifact publication."""
import hashlib
import json
from pathlib import Path
import sqlite3
import zipfile

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11'
baseline=json.loads((OUT/'baseline.json').read_text(encoding='utf-8'))
target=ROOT/'.packaging/rollback/data-stage-2026-10-11'
target.mkdir(parents=True,exist_ok=False)
def sha(p):
    with p.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
database=ROOT/'app_data/database/green-circle.db'
assert sha(database)==baseline['databaseSha256']
files=[database]
files.extend(p for p in (ROOT/'tools').rglob('*') if p.is_file() and p.suffix in {'.py','.json'} and 'beastmaster' not in str(p).lower())
files.append(ROOT/'scripts/build-map-parser.ps1')
for m in baseline['maps']:
    folder=ROOT/'app_data/maps'/m['id']/'artifacts'
    assert folder.resolve().is_relative_to((ROOT/'app_data/maps').resolve())
    files.extend(p for p in folder.rglob('*') if p.is_file())
receipts=[]
with zipfile.ZipFile(target/'before.zip','x',compression=zipfile.ZIP_DEFLATED,compresslevel=1) as archive:
    for p in sorted(set(files)):
        if p.is_symlink() or p.lstat().st_file_attributes&0x400:raise ValueError('Reparse baseline member')
        data=p.read_bytes();digest=hashlib.sha256(data).hexdigest()
        name=p.relative_to(ROOT).as_posix()
        if name in baseline['toolsHashes']:assert digest==baseline['toolsHashes'][name],name
        archive.writestr(name,data)
        assert sha(p)==digest,'Concurrent change during baseline: '+name
        receipts.append({'path':name,'sha256':digest,'bytes':len(data)})
assert sha(database)==baseline['databaseSha256']
with zipfile.ZipFile(target/'before.zip') as archive:assert archive.testzip() is None
receipt={'scope':'Pre-data-stage exact production artifacts/database and non-private parser source baseline; recovery is selective and must not overwrite concurrent changes','archive':str(target/'before.zip'),'archiveSha256':sha(target/'before.zip'),'archiveBytes':(target/'before.zip').stat().st_size,'files':receipts,'fileCount':len(receipts),'databaseSha256':baseline['databaseSha256'],'productionArtifactWrites':0,'sourceOnlyOrIsolatedUntilValidation':True}
(OUT/'recovery-baseline.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in receipt.items() if k!='files'},ensure_ascii=False))
