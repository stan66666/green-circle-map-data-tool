"""Guarded all-20 compressed runtime publication, without copying any expanded artifact tree."""
import hashlib,json,os,sys,time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'));from snapshot_identity import snapshot_identity
def long(p):return Path('\\\\?\\'+str(p.resolve()))
def sha(p):
 with long(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def inventory(root):
 result={}
 for current,dirs,files in os.walk(long(root),followlinks=False):
  for name in dirs+files:
   p=Path(current)/name;assert not p.is_symlink() and not p.is_junction(),'Reparse path'
  for name in files:
   p=Path(current)/name
   with p.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
   result[p.relative_to(long(root)).as_posix()]=digest
 return result
def move(a,b):
 for attempt in range(8):
  try:os.rename(long(a),long(b));return
  except PermissionError:
   if attempt==7:raise
   time.sleep(.075*(attempt+1))
prepared=json.loads((OUT/'compressed-prepared.json').read_text(encoding='utf-8'));old=json.loads((OUT/'publication-prepared.json').read_text(encoding='utf-8'))
gate=json.loads((OUT/'compressed-comparisons.json').read_text(encoding='utf-8'))
assert prepared['status']==gate['status']=='PASS' and len(gate['pairs'])==21
assert all(p['wholeReportEqual'] for p in gate['pairs'])
assert json.loads((OUT/'package-backup-restart/result.json').read_text(encoding='utf-8'))['status']=='PASS'
recovery=json.loads((OUT/'recovery-baseline.json').read_text(encoding='utf-8'));assert sha(Path(recovery['archive']))==recovery['archiveSha256']
db=ROOT/'app_data/database/green-circle.db';assert sha(db)==prepared['databaseSha256']
assert prepared['physicalBytes']<=prepared['oldFormalBytes']
receipt=OUT/'compressed-publication.json';assert not receipt.exists()
backup=Path(prepared['workspace']['path'])/'.before-formal'
assert not backup.exists()
journal={'status':'PREPARING','scope':'Move-only replacement of all 20 consistent derived artifact trees. Database/original maps/private/history untouched. Old trees stay in owned workspace until final regression; before.zip remains exact recovery.','databaseSha256':prepared['databaseSha256'],'oldFormalBytes':prepared['oldFormalBytes'],'newFormalBytes':prepared['physicalBytes'],'maps':[]}
def save():receipt.write_text(json.dumps(journal,ensure_ascii=False,indent=2),encoding='utf-8')
for m in prepared['maps']:
 prior=next(r for r in old['maps'] if r['mapId']==m['mapId']);source=Path(m['root']);dest=Path(m['destination'])
 assert source.resolve().is_relative_to((ROOT/'.packaging/work/managed/dscompact/data').resolve())
 assert dest.resolve()==(ROOT/'app_data/maps'/m['mapId']/'artifacts').resolve()
 assert inventory(dest)==prior['oldFiles'],'Concurrent formal change'
 assert inventory(source)=={p:r['sha256'] for p,r in m['physicalFiles'].items()},'Compressed stage changed'
 manifest=json.loads(long(source/'manifest.json').read_text(encoding='utf-8'))
 expected=snapshot_identity(m['sourceSha256']);stored=manifest['snapshotIdentity']
 assert {k:v for k,v in stored.items() if k not in ['adapterSha256','domainAdapterVersion']}=={k:v for k,v in expected.items() if k not in ['adapterSha256','domainAdapterVersion']},'Extraction identity changed'
 journal['maps'].append({'mapId':m['mapId'],'version':m['version'],'destination':str(dest),'incoming':str(source),'old':str(backup/m['mapId']/'artifacts'),'state':'PREPARED','historicalFilesPreserved':m['historicalFilesPreserved'],'physicalFiles':m['physicalFiles']})
save()
try:
 for m,row in zip(prepared['maps'],journal['maps']):
  prior=next(r for r in old['maps'] if r['mapId']==m['mapId']);dest=Path(row['destination']);source=Path(row['incoming']);held=Path(row['old'])
  assert sha(db)==prepared['databaseSha256'];assert inventory(dest)==prior['oldFiles'],'Concurrent change before move'
  long(held.parent).mkdir(parents=True,exist_ok=True)
  move(dest,held);row['state']='OLD_HELD';save()
  move(source,dest);row['state']='APPLIED';save()
  assert inventory(dest)=={p:r['sha256'] for p,r in row['physicalFiles'].items()};row['state']='APPLIED_VERIFIED';save()
 assert sha(db)==prepared['databaseSha256'];journal['status']='PASS';save()
 print(json.dumps({'status':'PASS','mapsApplied':len(journal['maps']),'formalRuntimeBytesSaved':prepared['oldFormalBytes']-prepared['physicalBytes'],'databaseUnchanged':True}),flush=True)
except Exception as error:
 journal['error']=str(error);save()
 for row in reversed(journal['maps']):
  dest=Path(row['destination']);source=Path(row['incoming']);held=Path(row['old'])
  if row['state'] in ['APPLIED','APPLIED_VERIFIED']:move(dest,source);move(held,dest);row['state']='ROLLED_BACK'
  elif row['state']=='OLD_HELD':move(held,dest);row['state']='ROLLED_BACK'
  save()
 journal['status']='FAILED_ROLLED_BACK';save();raise
