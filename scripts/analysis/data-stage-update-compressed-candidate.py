"""Update only the small current Electron closure in the existing local candidate."""
import gzip,hashlib,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
package=json.loads((OUT/'package-publication-fix.json').read_text(encoding='utf-8'));delta=json.loads((OUT/'candidate-incremental-backup-fix.json').read_text(encoding='utf-8'))
candidate=Path(package['root']);prefix='resources/app/dist/electron/';destination=candidate/prefix
assert candidate.resolve().is_relative_to((ROOT/'.packaging/work/managed').resolve())
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
expected={r['path']:r['sha256'] for r in package['files']}
for row in delta['changes']:expected[row['path']]=row['newSha256']
for name,digest in expected.items():
 if name.startswith(prefix):assert sha(candidate/name)==digest,'Concurrent candidate change '+name
receipt=OUT/'candidate-incremental-compressed.json';assert not receipt.exists()
recovery=OUT/'candidate-before-compressed';recovery.mkdir(exist_ok=False)
old=[]
for p in destination.iterdir():
 if not p.is_file():continue
 data=p.read_bytes();saved=recovery/(p.name+'.gz');saved.write_bytes(gzip.compress(data));assert hashlib.sha256(gzip.decompress(saved.read_bytes())).hexdigest()==hashlib.sha256(data).hexdigest()
 old.append({'name':p.name,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'recovery':str(saved)})
new=[]
for p in (ROOT/'dist/electron').iterdir():
 if not p.is_file():continue
 shutil.copy2(p,destination/p.name);assert sha(destination/p.name)==sha(p)
 new.append({'name':p.name,'sha256':sha(p),'bytes':p.stat().st_size})
incoming={r['name'] for r in new}
for r in old:
 if r['name'] not in incoming:
  p=destination/r['name'];assert sha(p)==r['sha256'];p.unlink()
receipt.write_text(json.dumps({'scope':'LOCAL CANDIDATE INCREMENTAL ELECTRON CLOSURE ONLY; no parser/renderer/map/runtime copies or repeated packaging. Original receipt plus two deltas form reviewed identity. Not released.','root':str(candidate),'previous':old,'installed':new},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'installedFiles':len(new),'installedBytes':sum(r['bytes'] for r in new),'recoveryFiles':len(old)}))
