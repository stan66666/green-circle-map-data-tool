"""Update only the small current Electron closure in the existing local candidate."""
import gzip,hashlib,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
prior=json.loads((OUT/'candidate-incremental-compressed.json').read_text(encoding='utf-8'))
candidate=Path(prior['root']);destination=candidate/'resources/app/dist/electron'
assert candidate.resolve().is_relative_to((ROOT/'.packaging/work/managed').resolve())
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert {p.name for p in destination.iterdir() if p.is_file()}=={r['name'] for r in prior['installed']}
for row in prior['installed']:assert sha(destination/row['name'])==row['sha256']
receipt=OUT/'candidate-incremental-status.json';assert not receipt.exists()
recovery=OUT/'candidate-before-status';recovery.mkdir(exist_ok=False)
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
receipt.write_text(json.dumps({'scope':'LOCAL CANDIDATE INCREMENTAL ELECTRON CLOSURE ONLY; no parser/renderer/map/runtime copies or repeated packaging. Original receipt plus three deltas form reviewed identity. Not released.','root':str(candidate),'previous':old,'installed':new},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'installedFiles':len(new),'installedBytes':sum(r['bytes'] for r in new),'recoveryFiles':len(old)}))
