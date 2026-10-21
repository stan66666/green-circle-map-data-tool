"""Read-only logical-byte inventory, all regular files including hidden/git; no reparse traversal."""
import os,stat,json,gzip,datetime,collections
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11/space'
OUT.mkdir(exist_ok=True)
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
groups=collections.defaultdict(lambda:{'bytes':0,'files':0,'directories':0})
errors=[];reparse=[];total={'bytes':0,'files':0,'directories':0}
with gzip.open(OUT/f'files-{stamp}.jsonl.gz','wt',encoding='utf-8') as log:
 def scan(directory,parts):
  try:entries=list(os.scandir(directory))
  except OSError as e:errors.append({'path':'/'.join(parts),'error':str(e)});return
  for entry in entries:
   rel=parts+[entry.name]
   try:
    info=entry.stat(follow_symlinks=False)
    if info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
     reparse.append('/'.join(rel));continue
    keys=['/'.join(rel[:i]) for i in range(1,min(len(rel),4)+1)]
    if entry.is_dir(follow_symlinks=False):
     total['directories']+=1
     for key in keys:groups[key]['directories']+=1
     scan(entry.path,rel)
    elif entry.is_file(follow_symlinks=False):
     total['files']+=1;total['bytes']+=info.st_size
     for key in keys:groups[key]['files']+=1;groups[key]['bytes']+=info.st_size
     log.write(json.dumps({'path':'/'.join(rel),'bytes':info.st_size,'modifiedNs':info.st_mtime_ns,'createdNs':info.st_ctime_ns},ensure_ascii=False)+'\n')
   except OSError as e:errors.append({'path':'/'.join(rel),'error':str(e)})
 scan('\\\\?\\'+str(ROOT),[])
result={'timestampUtc':stamp,'root':str(ROOT),'scope':'Sum regular-file logical bytes, hidden/git included; reparse points excluded; not allocated disk bytes. Concurrent writes may change between observations.','total':total,'errors':errors,'reparseExcluded':reparse,'directories':dict(sorted(groups.items(),key=lambda pair:-pair[1]['bytes']))}
(OUT/f'inventory-{stamp}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'timestamp':stamp,'total':total,'errors':len(errors),'topLevel':{k:v for k,v in result['directories'].items() if '/' not in k}},ensure_ascii=False))
