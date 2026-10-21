"""Archive exactly the verified current staged results; no formal writes or cleanup here."""
import hashlib,json,os,sys,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from snapshot_identity import snapshot_identity
from storage_lifecycle import _assert_plain_tree
prepared=json.loads((OUT/'publication-prepared.json').read_text(encoding='utf-8'))
archive=ROOT/'.packaging/rollback/data-stage-2026-10-11/verified-staged-artifacts.zip'
receipt=OUT/'space/staged-archive.json'
assert not archive.exists() and not receipt.exists(),'Never overwrite existing archive'
rows=[];entries={};total=0
with zipfile.ZipFile(archive,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6,allowZip64=True) as z:
 for m in prepared['maps']:
  source=Path(m['source']);_assert_plain_tree(source)
  assert source.resolve().is_relative_to((ROOT/'.packaging/work/managed').resolve())
  actual={p.relative_to(source).as_posix() for p in source.rglob('*') if p.is_file()}
  assert actual==set(m['newFiles'])
  assert json.loads((source/'manifest.json').read_text(encoding='utf-8'))['snapshotIdentity']==snapshot_identity(m['originalMapSha256'])
  for name,expected in m['newFiles'].items():
   member=m['mapId']+'/artifacts/'+name;digest=hashlib.sha256();size=0
   with (source/name).open('rb') as src,z.open(member,'w',force_zip64=True) as dst:
    while chunk:=src.read(1024*1024):digest.update(chunk);size+=len(chunk);dst.write(chunk)
   assert digest.hexdigest()==expected,'Current staged file changed: '+member
   entries[member]={'sha256':expected,'bytes':size};total+=size
  rows.append({'mapId':m['mapId'],'version':m['version'],'oldLocation':str(source),'archivePrefix':m['mapId']+'/artifacts/','sourceSha256':m['originalMapSha256']})
  print(json.dumps({'archivedVersion':m['version'],'completedMaps':len(rows)},ensure_ascii=False),flush=True)
 # Preserve the actual source/config inputs that determine the current identity.
 inputs=[*(ROOT/'tools').glob('*.py'),*(ROOT/'tools/data').rglob('*'),ROOT/'config/map-parser.json',*(ROOT/'src/shared/types').glob('*.ts'),*(ROOT/'src/modules/comparison/services').glob('*.ts'),*(ROOT/'src/modules/comparison/utils').glob('*.ts')]
 for p in sorted(set(inputs)):
  if not p.is_file():continue
  member='rule-sources/'+p.relative_to(ROOT).as_posix();data=p.read_bytes();z.writestr(member,data);entries[member]={'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)}
# Independent decoded-byte verification, not merely ZIP metadata or CRC.
with zipfile.ZipFile(archive) as z:
 assert set(z.namelist())==set(entries)
 for member,expected in entries.items():
  digest=hashlib.sha256();size=0
  with z.open(member) as src:
   while chunk:=src.read(1024*1024):digest.update(chunk);size+=len(chunk)
  assert digest.hexdigest()==expected['sha256'] and size==expected['bytes'],member
with archive.open('rb') as f:archive_sha=hashlib.file_digest(f,'sha256').hexdigest()
result={'status':'PASS','archive':str(archive),'archiveSha256':archive_sha,'archiveBytes':archive.stat().st_size,'originalCurrentArtifactBytes':total,'fileCount':len(entries),'maps':rows,'files':entries,'cleanupApplied':False,'restore':'Verify archive SHA; extract only the selected mapId/artifacts prefix into a new owned location; verify every file against this receipt and exact snapshotIdentity. Never extract over formal data or concurrent changes.'}
receipt.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in result.items() if k in ['status','archiveBytes','originalCurrentArtifactBytes','fileCount','cleanupApplied']}),flush=True)
