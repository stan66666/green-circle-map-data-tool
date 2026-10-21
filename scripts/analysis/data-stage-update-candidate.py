"""Incremental local candidate update; no repackaging/copying maps/parser binaries."""
import gzip,hashlib,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
package=json.loads((OUT/'package-publication-fix.json').read_text(encoding='utf-8'))
candidate=Path(package['root']);assert candidate.resolve().is_relative_to((ROOT/'.packaging/work/managed').resolve())
prefix='resources/app/dist/electron/'
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
changes=[]
for r in package['files']:
 if not r['path'].startswith(prefix) or not r['path'].endswith('.js'):continue
 old=candidate/r['path'];new=ROOT/'dist/electron'/Path(r['path']).name
 assert sha(old)==r['sha256'],'Concurrent candidate modification'
 new_sha=sha(new)
 if new_sha!=r['sha256']:changes.append((r,old,new,new_sha))
assert [Path(r['path']).name for r,_,_,_ in changes]==['main.js'],'Only reviewed backup transaction main entry may change'
receipt=OUT/'candidate-incremental-backup-fix.json';assert not receipt.exists()
rows=[]
for r,old,new,new_sha in changes:
 preserved=OUT/'package-backup-restore-retry'/('before-'+old.name+'.gz')
 assert not preserved.exists()
 with old.open('rb') as src,gzip.open(preserved,'wb') as dst:shutil.copyfileobj(src,dst)
 with gzip.open(preserved,'rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==r['sha256']
 shutil.copy2(new,old);assert sha(old)==new_sha
 rows.append({'path':r['path'],'oldSha256':r['sha256'],'newSha256':new_sha,'oldCompressedRecovery':str(preserved),'newBytes':new.stat().st_size})
result={'scope':'LOCAL CANDIDATE INCREMENTAL MAIN UPDATE ONLY; existing original package receipt plus this delta form final identity. No repeated packaging or parser/data copies. Not published.','root':str(candidate),'changes':rows}
receipt.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(result))
