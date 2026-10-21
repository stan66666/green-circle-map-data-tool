"""Retire an explicit allowlist of this stage's regenerable managed workspaces."""
import hashlib,json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from storage_lifecycle import StorageLifecycle
archive=json.loads((OUT/'space/staged-archive.json').read_text(encoding='utf-8'))
assert archive['status']=='PASS' and len(archive['maps'])==20
with Path(archive['archive']).open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==archive['archiveSha256']
assert json.loads((OUT/'package-recovery/import-compare.json').read_text(encoding='utf-8'))['status']=='PASS'
allow=['ds11','ds879','ds881','ds882','ds904','dsprior','dsrefresh','dsparser','task-20261011T080210Z-90675272','task-20261011T081102Z-6988b161']
processes=json.loads((OUT/'space/processes-before-retire.json').read_text(encoding='utf-8-sig'))
if isinstance(processes,dict):processes=[processes]
for name in allow:
 directory=ROOT/'.packaging/work/managed'/name
 assert directory.resolve().parent==(ROOT/'.packaging/work/managed').resolve()
 marker=json.loads((directory/'.lifecycle.json').read_text(encoding='utf-8'))
 assert marker['workspaceId']==name and marker['kind']=='TEMP' and marker['state']=='running'
 assert marker['createdAt'].startswith('2026-10-11T'), 'Not this stage'
 assert all(str(directory).lower() not in (p.get('CommandLine') or '').lower() for p in processes),'Live process references '+name
record={'scope':'Only this stage explicit managed roots. Current 20 artifacts preserved in verified compressed archive. Old superseded/partial generated outputs are regenerable from original protected maps, archived rule inputs and retained logs. Formal/user/private/history roots are excluded.','allowlist':allow,'archive':archive['archive'],'archiveSha256':archive['archiveSha256'],'results':[]}
receipt=OUT/'space/retired.json';assert not receipt.exists()
receipt.write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
for name in allow:
 result=StorageLifecycle(ROOT).finish(name,succeeded=True)
 record['results'].append(result)
 receipt.write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
 print(json.dumps(result,ensure_ascii=False),flush=True)
print(json.dumps({'retired':len(record['results']),'archivedCurrentMaps':20}),flush=True)
