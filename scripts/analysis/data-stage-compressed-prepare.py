"""Stream verified staged members directly into compact runtime storage; no unpacked full copy."""
import gzip,hashlib,json,os,sys,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from storage_lifecycle import StorageLifecycle
def long(p):return Path('\\\\?\\'+str(p.resolve()))
def sha(p):
 with long(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
archive=json.loads((OUT/'space/staged-archive.json').read_text(encoding='utf-8'))
prepared=json.loads((OUT/'publication-prepared.json').read_text(encoding='utf-8'))
assert sha(Path(archive['archive']))==archive['archiveSha256']
assert sha(ROOT/'app_data/database/green-circle.db')==prepared['databaseSha256']
receipt=OUT/'compressed-prepared.json';assert not receipt.exists()
workspace=StorageLifecycle(ROOT).begin('data-stage verified compact runtime storage',workspace_id='dscompact')
base=Path(workspace['path']);rows=[];total=0;old_total=0
def save():receipt.write_text(json.dumps({'status':'PREPARING','workspace':workspace,'physicalBytes':total,'oldFormalBytes':old_total,'databaseSha256':prepared['databaseSha256'],'maps':rows},ensure_ascii=False,indent=2),encoding='utf-8')
with zipfile.ZipFile(archive['archive']) as z:
 for m in prepared['maps']:
  root=base/m['mapId']/'artifacts';long(root).mkdir(parents=True,exist_ok=True)
  index={'schemaVersion':1,'sourceSha256':m['originalMapSha256'],'files':{}}
  physical={};virtual={};old=Path(m['destination'])
  for name,expected in m['oldFiles'].items():
   source=old/name;assert sha(source)==expected,'Concurrent formal change '+str(source)
   old_total+=long(source).stat().st_size
  names=list(m['newFiles'])+sorted(set(m['oldFiles'])-set(m['newFiles']))
  for name in names:
   historical=name not in m['newFiles']
   if historical:assert name.startswith('coverage/'),'Non-coverage history unexpectedly missing'
   expected=m['oldFiles'][name] if historical else m['newFiles'][name]
   relative=name[len('coverage/'):] if name.startswith('coverage/') else None
   compressed=relative is not None and relative!='manifest.json'
   target=root/'coverage'/'.store'/f'{expected}.gz' if compressed else root/name
   long(root/name).parent.mkdir(parents=True,exist_ok=True)
   long(target).parent.mkdir(parents=True,exist_ok=True)
   duplicate=compressed and target.relative_to(root).as_posix() in physical
   digest=hashlib.sha256();size=0
   source=long(old/name).open('rb') if historical else z.open(m['mapId']+'/artifacts/'+name)
   with source:
    if duplicate:
     while chunk:=source.read(1024*1024):digest.update(chunk);size+=len(chunk)
    else:
     with long(target).open('xb') as dst:
      stream=gzip.GzipFile(filename='',mode='wb',compresslevel=6,fileobj=dst,mtime=0) if compressed else dst
      while chunk:=source.read(1024*1024):digest.update(chunk);size+=len(chunk);stream.write(chunk)
      if compressed:stream.close()
   assert digest.hexdigest()==expected,name
   if not historical:assert size==archive['files'][m['mapId']+'/artifacts/'+name]['bytes']
   physical_name=target.relative_to(root).as_posix()
   physical[physical_name]={'sha256':sha(target),'bytes':long(target).stat().st_size}
   virtual[name]={'sha256':expected,'bytes':size,'historical':historical}
   if compressed:
    # Independent decoded validation before this storage can be made visible.
    with gzip.open(long(target),'rb') as check:assert hashlib.file_digest(check,'sha256').hexdigest()==expected
    index['files'][relative]={'storedPath':f'.store/{expected}.gz','sha256':expected,'bytes':size,'compressedSha256':physical[physical_name]['sha256'],'compressedBytes':physical[physical_name]['bytes']}
  marker=root/'coverage/.storage-index.json';long(marker).write_text(json.dumps(index,separators=(',',':')),encoding='utf-8')
  physical['coverage/.storage-index.json']={'sha256':sha(marker),'bytes':long(marker).stat().st_size}
  amount=sum(p['bytes'] for p in physical.values());total+=amount
  rows.append({'mapId':m['mapId'],'version':m['version'],'sourceSha256':m['originalMapSha256'],'root':str(root),'destination':m['destination'],'physicalBytes':amount,'physicalFiles':physical,'virtualFiles':virtual,'historicalFilesPreserved':sum(v['historical'] for v in virtual.values())})
  save();print(json.dumps({'version':m['version'],'mapsCompleted':len(rows),'physicalBytes':total,'oldFormalBytesSoFar':old_total}),flush=True)
assert total<=old_total,'Runtime storage would rebound; do not apply'
result=json.loads(receipt.read_text(encoding='utf-8'));result['status']='PASS';result['runtimeBytesSaved']=old_total-total
receipt.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'status':'PASS','maps':len(rows),'physicalBytes':total,'oldFormalBytes':old_total,'saved':old_total-total}),flush=True)
