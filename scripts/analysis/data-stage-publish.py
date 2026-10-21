"""Guarded, recoverable replacement of reviewed derived artifacts only."""
import hashlib,json,os,shutil,sys,time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from snapshot_identity import snapshot_identity
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def inventory(p):
 result={}
 for f in p.rglob('*'):
  assert not f.is_symlink() and not (hasattr(f,'is_junction') and f.is_junction()),str(f)
  if f.is_file():result[f.relative_to(p).as_posix()]=sha(f)
 return result
def move(a,b):
 for attempt in range(8):
  try:os.rename(a,b);return
  except PermissionError:
   if attempt==7:raise
   time.sleep(.075*(attempt+1))
prepared=json.loads((OUT/'publication-prepared.json').read_text(encoding='utf-8'))
recovery=json.loads((OUT/'recovery-baseline.json').read_text(encoding='utf-8'))
assert sha(Path(recovery['archive']))==recovery['archiveSha256']
assert sha(ROOT/'app_data/database/green-circle.db')==prepared['databaseSha256']
assert json.loads((OUT/'package-recovery/import-compare.json').read_text(encoding='utf-8'))['status']=='PASS'
assert json.loads((OUT/'package-backup-restore/result.json').read_text(encoding='utf-8'))['status']=='PASS'
for name in ['comparisons-after-all-pairs-1-6','comparisons-after-all-pairs-7-12','comparisons-after-all-pairs-13-19','cross-comparisons']:
 gate=json.loads((OUT/name/'summary.json').read_text(encoding='utf-8'))
 assert not gate.get('errors'),name
receipt=OUT/'publication-applied.json'
assert not receipt.exists(),'Already applied; inspect receipt instead of repeating'
old_root=ROOT/'.packaging/rollback/data-stage-2026-10-11/live-before'
incoming_root=ROOT/'.packaging/rollback/data-stage-2026-10-11/incoming'
assert not old_root.exists() and not incoming_root.exists(),'Never overwrite partial publication; recover from journal'
journal={'scope':'Derived artifacts only; original maps and database unchanged; complete old trees retained. Missing historical coverage files preserved in live union.','status':'PREPARING','maps':[],'databaseSha256':prepared['databaseSha256']}
def save():receipt.write_text(json.dumps(journal,ensure_ascii=False,indent=2),encoding='utf-8')
# Validate every input before any formal mutation.
for m in prepared['maps']:
 dest=Path(m['destination']);source=Path(m['source'])
 assert dest.resolve()==(ROOT/'app_data/maps'/m['mapId']/'artifacts').resolve()
 assert source.resolve().is_relative_to((ROOT/'.packaging/work/managed').resolve())
 assert inventory(dest)==m['oldFiles'],'Concurrent formal artifact change: '+m['mapId']
 assert inventory(source)==m['newFiles'],'Staged artifact changed: '+m['mapId']
 assert json.loads((source/'manifest.json').read_text(encoding='utf-8'))['snapshotIdentity']==snapshot_identity(m['originalMapSha256'])
 missing=set(m['oldFiles'])-set(m['newFiles'])
 assert all(n.startswith('coverage/') for n in missing),'Unexpected missing accepted file'
 save()
 old=old_root/m['mapId']/'artifacts';incoming=incoming_root/m['mapId']/'artifacts'
 shutil.copytree(source,incoming)
 for name in missing:
  target=incoming/name;target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(dest/name,target)
 expected={**{n:m['oldFiles'][n] for n in missing},**m['newFiles']}
 assert inventory(incoming)==expected
 journal['maps'].append({'mapId':m['mapId'],'version':m['version'],'destination':str(dest),'recovery':str(old),'incoming':str(incoming),'state':'PREPARED','historicalFilesPreserved':len(missing),'files':expected})
save()
try:
 for m,row in zip(prepared['maps'],journal['maps']):
  dest=Path(row['destination']);old=Path(row['recovery']);incoming=Path(row['incoming'])
  assert sha(ROOT/'app_data/database/green-circle.db')==prepared['databaseSha256']
  assert inventory(dest)==m['oldFiles'],'Concurrent change immediately before replacement'
  old.parent.mkdir(parents=True,exist_ok=True)
  move(dest,old);row['state']='OLD_RETAINED';save()
  try:move(incoming,dest)
  except Exception:move(old,dest);row['state']='ROLLED_BACK';save();raise
  assert inventory(dest)==row['files']
  row['state']='APPLIED_VERIFIED';save()
 assert sha(ROOT/'app_data/database/green-circle.db')==prepared['databaseSha256']
 journal['status']='PASS';save()
 print(json.dumps({'status':'PASS','mapsApplied':len(journal['maps']),'oldTreesRetained':len(journal['maps']),'databaseUnchanged':True}))
except Exception as exc:
 journal['status']='FAILED_PARTIAL_STOP';journal['error']=str(exc);save();raise
