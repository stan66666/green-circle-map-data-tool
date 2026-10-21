"""Read-only exact-byte evidence for historical expanded trees. No retirement or new payload copies."""
import gzip,hashlib,json,os,stat
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11/space'
targets=['.packaging/comparison-data-repair-20261004','.packaging/gate-reports','.packaging/hotfix-20261004','.packaging/final-closeout-20261004','.packaging/release']
def long(p):return Path('\\\\?\\'+str(p.absolute()))
def sha(p):
 with long(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
objects={}
for p in (ROOT/'.packaging/snapshots').glob('*/manifest.json'):
 m=json.loads(p.read_text(encoding='utf-8'))
 for f in m['files']:objects.setdefault(f['sha256'],f)
checked={};rows=[];processes=json.loads((OUT/'historical-process-references.json').read_text(encoding='utf-8-sig'))
with gzip.open(OUT/'historical-tree-files.jsonl.gz','wt',encoding='utf-8') as log:
 for relative in targets:
  base=ROOT/relative;total=count=matched=unique=0;refs={};uncertain=[]
  for current,dirs,files in os.walk(long(base),followlinks=False):
   for name in dirs+files:
    item=Path(current)/name
    assert not item.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT,'Reparse path '+str(item)
   for name in files:
    p=Path(current)/name;file=p.relative_to(long(base)).as_posix();size=p.stat().st_size
    with p.open('rb') as stream:digest=hashlib.file_digest(stream,'sha256').hexdigest()
    existing=objects.get(digest);verified=False
    if existing and existing['size']==size:
     blob=ROOT/'.packaging'/existing['blobPath']
     if digest not in checked:
      opener=gzip.open if existing['compressed'] else open
      with opener(long(blob),'rb') as stream:checked[digest]=hashlib.file_digest(stream,'sha256').hexdigest()==digest
     verified=checked[digest]
    count+=1;total+=size
    if verified:matched+=size;refs[digest]=existing['blobPath']
    else:unique+=size
    log.write(json.dumps({'root':relative,'path':file,'bytes':size,'sha256':digest,'existingVerifiedRecoveryBlob':existing['blobPath'] if verified else None},ensure_ascii=False)+'\n')
  rows.append({'path':relative,'bytes':total,'files':count,'bytesAlreadyExactlyRecoverableInExistingCAS':matched,'bytesWithoutExistingVerifiedCASMatch':unique,'existingRecoveryObjects':len(refs),'liveProcessReferences':[p for p in processes if p['path']==relative],'purpose':'Historical source/parse/comparison/import/release evidence; not selected by production runtime, but audit references and unique metadata remain protected.','proposal':'Keep all historical reports and unique content. Register a reviewed exact manifest using existing packaging_history; reuse decoded-verified existing CAS objects; preserve unmatched bytes once. Retire the expanded tree only after restore/reference gates and specific authorization.','recovery':'Existing content-addressed blobs are independently decoded and SHA verified. A new exact per-path manifest is still required before retirement; this plan is not itself permission or a completed backup.','minimumPotentialNetSavingsBeforeManifestOverhead':matched,'status':'REVIEW_REQUIRED_NO_FILES_REMOVED'})
  print(json.dumps({k:v for k,v in rows[-1].items() if k in ['path','bytes','files','bytesAlreadyExactlyRecoverableInExistingCAS','bytesWithoutExistingVerifiedCASMatch']},ensure_ascii=False),flush=True)
result={'status':'READ_ONLY_PLAN','scope':'Five exact historical targets; no private test trees, no formal maps/DB, no broad date/name-based deletion. Every matching recovery object decoded and checked; unmatched content preserved.','rows':rows,'verifiedExistingObjects':len(checked),'filesManifest':'historical-tree-files.jsonl.gz','gcDryRun':'history-gc-dry-run.json','allHistoricalObjectsReferenced':True}
(OUT/'historical-cleanup-plan.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
table=['# 历史材料的具体可恢复整理清单','', '只读核实五个目录。没有删除历史文件；不凭日期或目录名判定无用。现有恢复库没有孤儿对象。已有恢复对象必须逐个解压核对 SHA 后，才计入可复用字节。未匹配内容继续保留。','', '| 路径 | 字节 | 文件数 | 已有逐字节恢复对象的字节 | 尚需单份保留的字节 | 当前处理 |','| --- | ---: | ---: | ---: | ---: | --- |']
for r in rows:table.append(f"| `{r['path']}` | {r['bytes']:,} | {r['files']:,} | {r['bytesAlreadyExactlyRecoverableInExistingCAS']:,} | {r['bytesWithoutExistingVerifiedCASMatch']:,} | 具体恢复清单/引用核对后审批收纳，不永久删证据 |")
table+=['','用途：历史解析修复、实际导入测试、旧交付包与回归证据。正式启动不通过这些目录读取当前地图，但历史报告存在直接路径引用；收纳前需要为引用提供明确恢复指引。运行/开发所需的正式地图库、Git、依赖、私人环境不在此清单。','', '方案：复用已有 `tools/packaging_history.py` 的内容寻址仓库；登记精确路径/大小/SHA 清单，只保存尚无匹配的内容。不重新保存所有地图，不再生成整树恢复测试副本。逐文件流式恢复验证后，按清单退役展开目录。预期净节省的保守下限为“已有恢复对象的字节”减清单开销；其余内容压缩所得节省仅在实际测量后计入。','', '恢复：依新快照清单恢复到新拥有的目录，核对每个文件 SHA 和用途；禁止覆盖正式或并发文件。目前没有新快照，不能把这份计划视为恢复已经就绪。','', '逐文件证据：`historical-tree-files.jsonl.gz`；进程核对：`historical-process-references.json`；引用、独有内容和净空间数值：`historical-cleanup-plan.json`。']
(OUT/'HISTORICAL-PLAN.md').write_text('\n'.join(table)+'\n',encoding='utf-8')
