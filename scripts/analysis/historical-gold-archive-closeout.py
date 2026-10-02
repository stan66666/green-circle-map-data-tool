"""Archive verified local evidence and retire only this owned temporary workspace."""
import json, shutil, subprocess, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from coverage_ledger import atomic_json, file_hash
from packaging_history import HistoryStore
from storage_lifecycle import StorageLifecycle
WORK = Path(sys.argv[1]).resolve()
assert WORK == ROOT / '.packaging/work/managed/hg-20261003/data'
read = lambda p: json.loads(Path(p).read_text(encoding='utf-8'))
gate = read(WORK / 'gate-final.json')
assert gate['historicalGoldReview'] == gate['freshMapValidation'] == 'PASS' and gate['readyForFinalCheckpoint']
final_documents = ['historical-gold-review.md','historical-gold-review.json','fresh-map-post-phase3-repair.md','fresh-map-post-phase3-repair.json']
copies = WORK / 'final-documents'; copies.mkdir(exist_ok=True)
for name in final_documents: shutil.copy2(ROOT / 'docs' / name, copies / name)
document_hashes = {name:file_hash(ROOT / 'docs' / name) for name in final_documents}
before = read(WORK / 'protection-start.json')
assert {p:file_hash(p) for p in before} == before
read_only = ROOT / '.packaging/audits/historical-gold-review-20261003'; read_only.mkdir(exist_ok=True)
atomic_json(read_only / 'protected-private.json', before)
atomic_json(read_only / 'gate-final.json', gate)
started = time.perf_counter(); store = HistoryStore(ROOT)
snapshot = 'historical-gold-review-final-20261003'
creation = store.create(WORK,snapshot,'Historical Gold and Fresh Map final source/evidence regression closure',
    {'historicalGoldReview':'PASS','freshMapValidation':'PASS','head':'06e1b34f5f3baf473ecc3beeaf9285f375078b33',
     'rules':read(ROOT/'config/snapshot-rule-identity.json'),'reportHashes':document_hashes},keep_milestone=True)
verification = store.verify(snapshot)
assert verification['valid']
promotion = store.promote(snapshot,snapshot,'Historical Gold final verified evidence checkpoint')
after = {p:file_hash(p) for p in before}; assert after == before
assert not subprocess.check_output(['git','diff','--cached','--name-only'],cwd=ROOT,text=True).strip()
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip() == '06e1b34f5f3baf473ecc3beeaf9285f375078b33'
for name, expected in document_hashes.items(): assert file_hash(ROOT/'docs'/name) == expected
retirement = StorageLifecycle(ROOT).finish('hg-20261003',True)
receipt = {'historicalGoldReview':'PASS','freshMapValidation':'PASS','readyForFinalCheckpoint':True,
    'archive':creation,'verification':verification,'promotion':promotion,'retirement':retirement,
    'protectedAfterArchiveUnchanged':len(after),'documentHashes':document_hashes,'headUnchanged':True,'stagedEmpty':True,
    'seconds':time.perf_counter()-started}
atomic_json(read_only/'closeout.json',receipt)
print(json.dumps({'snapshotId':snapshot,'files':creation['fileCount'],'logicalBytes':creation['logicalBytes'],
    'protectedAfterArchiveUnchanged':len(after),'seconds':receipt['seconds'],'workspaceRetired':retirement['removed']}))
