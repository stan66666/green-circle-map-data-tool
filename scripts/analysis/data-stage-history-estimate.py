"""Bounded read-only size projection using the existing history store's compression policy."""
import gzip,json,zlib,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11/space'
sys.path.insert(0,str(ROOT/'tools'));from packaging_history import TEXT_EXTENSIONS,ALREADY_COMPRESSED
groups={};rows=[]
with gzip.open(OUT/'historical-tree-files.jsonl.gz','rt',encoding='utf-8') as f:
 for line in f:
  row=json.loads(line);rows.append(row)
  if not row['existingVerifiedRecoveryBlob']:groups.setdefault(row['sha256'],row)
seen=set();results=[];compressed={}
for root in ['.packaging/comparison-data-repair-20261004','.packaging/gate-reports','.packaging/hotfix-20261004','.packaging/final-closeout-20261004','.packaging/release']:
 selected=[r for r in rows if r['root']==root];additional=0;unique=0
 for r in selected:
  if r['existingVerifiedRecoveryBlob'] or r['sha256'] in seen:continue
  seen.add(r['sha256']);p=ROOT/r['root']/r['path'];unique+=r['bytes'];size=r['bytes']
  if p.suffix.lower() in TEXT_EXTENSIONS and p.suffix.lower() not in ALREADY_COMPRESSED:
   compressor=zlib.compressobj(6,zlib.DEFLATED,31);count=0
   with Path('\\\\?\\'+str(p)).open('rb') as f:
    while chunk:=f.read(1024*1024):count+=len(compressor.compress(chunk))
   count+=len(compressor.flush());size=min(size,count)
  additional+=size;compressed[r['sha256']]=size
 amount=sum(r['bytes'] for r in selected)
 results.append({'path':root,'originalBytes':amount,'newUniqueLogicalBytes':unique,'projectedAdditionalStoredBytes':additional,'projectedNetSavings':amount-additional,'scope':'Ordered union across these exact five roots; excludes small new path manifests. Streams gzip into a byte counter only; no archives or payload copies. Projection depends on unchanged source SHAs and actual history-store outcomes.'})
 print(json.dumps(results[-1]),flush=True)
(OUT/'historical-size-projection.json').write_text(json.dumps({'status':'READ_ONLY_PROJECTION_NOT_RECLAIMED','rows':results,'originalBytes':sum(r['originalBytes'] for r in results),'projectedAdditionalBytes':sum(r['projectedAdditionalStoredBytes'] for r in results),'projectedNetSavings':sum(r['projectedNetSavings'] for r in results)},ensure_ascii=False,indent=2),encoding='utf-8')
