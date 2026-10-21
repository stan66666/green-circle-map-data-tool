"""Verify our receipts, retain the reviewed candidate, retire only our managed runs."""
import hashlib
import json
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT/'docs/audits/project-maintenance-2026-10-11'
sys.path.insert(0, str(ROOT/'tools'))
from storage_lifecycle import StorageLifecycle

def read(name): return json.loads((OUT/name).read_text(encoding='utf-8-sig'))
def sha(file):
    with file.open('rb') as stream: return hashlib.file_digest(stream, 'sha256').hexdigest()
def save(name, value): (OUT/name).write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')

receipt = read('package.json')
candidate = Path(receipt['root']).resolve()
managed = (ROOT/'.packaging/work/managed').resolve()
assert candidate.is_relative_to(managed)
actual = {}
for file in candidate.rglob('*'):
    if file.is_symlink() or file.lstat().st_file_attributes & 0x400: raise ValueError('Unexpected reparse member')
    if file.is_file(): actual[file.relative_to(candidate).as_posix()] = sha(file)
expected = {file['path']: file['sha256'] for file in receipt['files']}
assert actual == expected, 'Candidate differs from receipt'
assert read('package-ui/runtime.json')['originalMainRestored']
assert read('package-ui/runtime.json')['errors'] == []
baseline_hash = read('baseline/database.json')['sha256']
assert sha(ROOT/'app_data/database/green-circle.db') == baseline_hash
target = ROOT/'.packaging/review-candidates/project-maintenance-2026-10-11'
if target.exists(): raise ValueError('Review candidate already exists; no overwrite')
target.parent.mkdir(parents=True, exist_ok=True)
assert target.parent.resolve().is_relative_to((ROOT/'.packaging').resolve())
shutil.move(str(candidate), str(target))
receipt.update(previousManagedRoot=str(candidate), root=str(target), retention='Explicit local review artifact; not a release; do not purge without rechecking references')
save('package.json', receipt)
manager = StorageLifecycle(ROOT)
retired = []
for workspace in [receipt['workspace'], read('package-initial.json')['workspace'], read('parser-workspace.json')]:
    resolved = Path(workspace['path']).resolve()
    assert resolved.is_relative_to(managed) and resolved.name == 'data'
    retired.append(manager.finish(workspace['workspaceId'], True))
cleanup = read('cleanup.json')
intact = sum(sha(ROOT/item['destination']) == item['sha256'] for item in cleanup['items'])
assert intact == len(cleanup['items'])
save('final-integrity.json', {'formalDatabaseSha256':baseline_hash, 'databaseUnchanged':True, 'quarantineFilesIntact':intact, 'candidateReceiptVerified':True, 'candidateRoot':str(target), 'retiredOwnManagedRuns':retired, 'cleanupPermanentDeletionCount':0, 'temporaryTestRunPayloadsRetiredSeparately':True, 'published':False})
print(json.dumps({'candidateRoot':str(target), 'databaseUnchanged':True, 'quarantineFilesIntact':intact}, ensure_ascii=False))
