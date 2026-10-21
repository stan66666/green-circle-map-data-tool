"""Recover only the owned failed QA runtime from its verified minimal backup."""
import hashlib,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];AUDIT=ROOT/'docs/audits/data-stage-2026-10-11'
ROOT=Path('\\\\?\\'+str(ROOT));AUDIT=ROOT/'docs/audits/data-stage-2026-10-11'
runtime=AUDIT/'package-import-resumed/appdata-1791706705518/green-circle-map-manager-user-v1/app_data'
backup=runtime/'backups/full-backup-2026-10-11T11-18-01-169Z'
out=AUDIT/'package-backup-restore-retry'
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
manifest=json.loads((backup/'manifest.json').read_text(encoding='utf-8'))
assert sha(backup/'green-circle.db')==manifest['databaseSha256']
db=runtime/'database/green-circle.db'
assert not db.exists(),'Never overwrite an existing QA database'
receipt={'scope':'Owned QA runtime only. Exact original minimal backup used; formal data untouched. Large held parsed artifacts are not copied.','databaseSha256':manifest['databaseSha256'],'files':[]}
for r in manifest['files']:
 p=backup/'maps'/r['path'];assert sha(p)==r['sha256']
 live=runtime/'maps'/r['path'];assert live.resolve().is_relative_to((runtime/'maps').resolve())
 if live.exists():assert sha(live)==r['sha256']
 else:live.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,live)
 receipt['files'].append(r)
old=runtime/'maps.before-restore'
if old.exists():
 target=out/'failed-maps-before-restore';assert not target.exists();old.rename(target)
 receipt['oldRetainedTree']=str(target)
db.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(backup/'green-circle.db',db);assert sha(db)==manifest['databaseSha256']
receipt['status']='PASS'
(out/'owned-qa-recovery.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'status':'PASS','minimalFilesRecovered':len(receipt['files']),'databaseBytes':db.stat().st_size,'formalWrites':0}))
