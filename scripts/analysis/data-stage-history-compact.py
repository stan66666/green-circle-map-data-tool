"""User-authorized four-tree retirement using existing CAS and streaming restore verification."""
import gzip,hashlib,json,shutil,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11/space'
sys.path.insert(0,str(ROOT/'tools'))
from packaging_history import HistoryStore,_clear_readonly_for_deletion,_is_reparse
def long(p):return Path('\\\\?\\'+str(p.absolute()))
store=HistoryStore(long(ROOT))
plan=json.loads((OUT/'historical-cleanup-plan.json').read_text(encoding='utf-8'))
allow=['.packaging/comparison-data-repair-20261004','.packaging/gate-reports','.packaging/hotfix-20261004','.packaging/final-closeout-20261004']
baseline={root:{} for root in allow}
with gzip.open(OUT/'historical-tree-files.jsonl.gz','rt',encoding='utf-8') as f:
 for line in f:
  row=json.loads(line)
  if row['root'] in baseline:baseline[row['root']][row['path']]=(row['sha256'],row['bytes'])
receipt=OUT/'history-compacted.json';assert not receipt.exists()
journal={'status':'RUNNING','authorization':'Human explicitly authorized recoverable compaction of these exact four directories on 2026-10-11. Release ZIPs, private trees and formal maps excluded.','scope':'Reuse existing HistoryStore. No full expanded restore copies. Every referenced object is independently streamed through the normal restoration decoder and checked; exact original file/directory inventories are guarded before retirement.','rows':[]}
def save():receipt.write_text(json.dumps(journal,ensure_ascii=False,indent=2),encoding='utf-8')
for relative in allow:
 source=long(ROOT/relative)
 assert source.parent==long(ROOT/'.packaging') and not _is_reparse(source)
 assert store._tree_hashes(source)==baseline[relative],'Concurrent historical source change '+relative
 row=next(r for r in plan['rows'] if r['path']==relative);assert not row['liveProcessReferences']
 snapshot='compact-'+Path(relative).name+'-20261011'
 result=store.create(relative,snapshot,'User-approved recoverable retirement of historical expanded evidence',metadata={'authorization':'2026-10-11 explicit user reply','sourcePlan':'docs/audits/data-stage-2026-10-11/space/historical-cleanup-plan.json','formalRuntimeDependency':False,'recovery':'Use existing HistoryStore restore with a namespaced project root; restore to a new owned directory, never overwrite current formal data.'},keep_milestone=True)
 manifest=store._load_manifest(snapshot)
 expected={e['path']:(e['sha256'],e['size']) for e in manifest['files']}
 assert expected==baseline[relative],'Archived source differs from reviewed plan'
 # A fresh verifier avoids relying on create()'s in-memory cache. This executes
 # the exact same decoder as restoration, without materializing an 8 GB copy.
 verifier=HistoryStore(long(ROOT));verified=verifier.verify(snapshot);assert verified['valid']
 assert store._tree_hashes(source)==expected,'Concurrent change before retirement'
 assert store._tree_directory_paths(source)=={d['path'] for d in manifest['directories']}
 record={'path':relative,'snapshotId':snapshot,'originalBytes':manifest['logicalBytes'],'fileCount':manifest['fileCount'],'manifestPath':str(ROOT/'.packaging/snapshots'/snapshot/'manifest.json'),'manifestSha256':hashlib.sha256(store._manifest_file(snapshot).read_bytes()).hexdigest(),'newObjectBytes':result.get('newObjectBytes'),'creation':result,'verification':verified,'state':'RECOVERY_VERIFIED_SOURCE_GUARDED'}
 journal['rows'].append(record);save()
 # Exact resolved allowlist and plain-tree checks completed; no cross-shell deletion.
 _clear_readonly_for_deletion(source);shutil.rmtree(source)
 assert not source.exists();record['state']='RETIRED';save()
 print(json.dumps({'path':relative,'snapshotId':snapshot,'filesRetired':manifest['fileCount'],'oldBytes':manifest['logicalBytes'],'creation':result},ensure_ascii=False),flush=True)
journal['status']='PASS';save()
