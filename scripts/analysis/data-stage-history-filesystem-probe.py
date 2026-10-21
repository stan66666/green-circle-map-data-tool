"""Exercise the normal restoration writer on small text/binary/long-path samples; no full archive expansion."""
import copy,hashlib,json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11/space'
sys.path.insert(0,str(ROOT/'tools'))
from packaging_history import HistoryStore
from storage_lifecycle import StorageLifecycle
def long(p):
 v=str(p.absolute());return Path(v if v.startswith('\\\\?\\') else '\\\\?\\'+v)
receipt=json.loads((OUT/'history-compacted.json').read_text(encoding='utf-8'));assert receipt['status']=='PASS'
lifecycle=StorageLifecycle(ROOT);workspace=lifecycle.begin('Small normal restoration filesystem probe',workspace_id='dshistprobe')
store=HistoryStore(long(ROOT));rows=[]
for source in receipt['rows']:
 manifest=json.loads(Path(source['manifestPath']).read_text(encoding='utf-8'))
 small=[f for f in manifest['files'] if f['size']<500000]
 selected=[]
 for candidates in [[f for f in small if f['compressed']],[f for f in small if not f['compressed']],sorted(small,key=lambda f:len(f['path']),reverse=True)]:
  if candidates and candidates[0] not in selected:selected.append(candidates[0])
 subset=copy.deepcopy(manifest);subset['files']=selected
 directories={parent.as_posix() for f in selected for parent in Path(f['path']).parents if parent.as_posix()!='.'}
 subset['directories']=[d for d in manifest['directories'] if d['path'] in directories]
 destination=long(Path(workspace['path'])/source['snapshotId'])
 # Same verified object decoder and file/directory writer as normal restore().
 store._restore_contents(subset,destination)
 for f in selected:
  file=destination/f['path']
  with file.open('rb') as stream:digest=hashlib.file_digest(stream,'sha256').hexdigest()
  assert digest==f['sha256'] and file.stat().st_size==f['size']
  rows.append({'snapshotId':source['snapshotId'],'path':f['path'],'sha256':digest,'bytes':f['size'],'compressed':f['compressed']})
result={'status':'PASS','scope':'Small actual filesystem restores through normal writer, supplemental to every-file streaming restore verification; no full expanded historical trees.','files':rows,'retirement':lifecycle.finish(workspace['workspaceId'],succeeded=True)}
(OUT/'history-filesystem-probe.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps({'status':'PASS','files':len(rows),'bytes':sum(r['bytes'] for r in rows)}))
