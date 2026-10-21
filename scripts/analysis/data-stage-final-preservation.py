"""Verify exact published physical bytes, protected originals and recovery before retiring only our held old trees."""
import hashlib,json,os,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
def long(p):
 value=str(p.resolve());return Path(value if value.startswith('\\\\?\\') else '\\\\?\\'+value)
def sha(p):
 with long(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
publication=json.loads((OUT/'compressed-publication.json').read_text(encoding='utf-8'));assert publication['status']=='PASS'
count=0
for m in publication['maps']:
 base=Path(m['destination']);actual={}
 for current,dirs,files in os.walk(long(base)):
  for name in files:
   p=Path(current)/name;actual[p.relative_to(long(base)).as_posix()]=sha(p)
 expected={name:value['sha256'] for name,value in m['physicalFiles'].items()}
 assert actual==expected,'Published artifact bytes changed '+m['mapId']
 count+=len(actual)
sources=json.loads((ROOT/'docs/audits/project-maintenance-2026-10-11/sources.json').read_text(encoding='utf-8'))
for m in sources['maps']:
 for s in m['originals']:assert sha(ROOT/s['path'])==s['sha256']
assert sha(ROOT/'app_data/database/green-circle.db')==publication['databaseSha256']
before=json.loads((OUT/'recovery-baseline.json').read_text(encoding='utf-8'))
assert sha(Path(before['archive']))==before['archiveSha256']
current=json.loads((OUT/'space/staged-archive.json').read_text(encoding='utf-8'))
assert sha(Path(current['archive']))==current['archiveSha256']
receipt={'status':'PASS','publishedMaps':len(publication['maps']),'physicalFilesVerified':count,'originalMapsUnchanged':len(sources['maps']),'databaseSha256':publication['databaseSha256'],'bothRecoveryArchivesUnchanged':True}
(OUT/'final-preservation.json').write_text(json.dumps(receipt,indent=2),encoding='utf-8');print(json.dumps(receipt),flush=True)
if '--retire-held' in sys.argv:
 log=(OUT/'public-tests-compressed-accepted.log').read_text(encoding='utf-8')
 assert '127 passed' in log and '705 passed' in log
 profile=(OUT/'profile-all-maps-recheck.log').read_text(encoding='utf-8')
 assert '10 passed' in profile and 'failed' not in profile.lower()
 assert json.loads((OUT/'compressed-runtime-ui/result.json').read_text(encoding='utf-8'))['status']=='PASS'
 sys.path.insert(0,str(ROOT/'tools'));from storage_lifecycle import StorageLifecycle
 marker=json.loads((ROOT/'.packaging/work/managed/dscompact/.lifecycle.json').read_text(encoding='utf-8'))
 assert marker['kind']=='TEMP' and marker['state']=='running' and marker['createdAt'].startswith('2026-10-11T')
 result=StorageLifecycle(ROOT).finish('dscompact',succeeded=True)
 (OUT/'space/held-before-retired.json').write_text(json.dumps(result,indent=2),encoding='utf-8');print(json.dumps(result),flush=True)
