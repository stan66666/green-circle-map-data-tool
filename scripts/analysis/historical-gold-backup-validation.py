"""Verify current frozen output survives an isolated SHA-complete backup/restore."""
import gzip, json, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from packaging_history import HistoryStore
from storage_lifecycle import StorageLifecycle
from coverage_ledger import atomic_json, file_hash, validate_run
from snapshot_identity import snapshot_identity
WORK = Path(sys.argv[1]).resolve()
assert WORK.is_relative_to(ROOT / '.packaging/work/managed')
read = lambda p: json.loads(Path(p).read_text(encoding='utf-8'))
source = WORK / 'v903'; manifest = read(source / 'artifacts/manifest.json')
assert manifest['snapshotIdentity'] == snapshot_identity(manifest['mapSha256'])
started = time.perf_counter(); store = HistoryStore(ROOT)
snapshot = 'historical-gold-frozen-final-20261003'
creation = store.create(source, snapshot, 'Historical Gold closure frozen Parser evidence backup',
    {'sourceSha256': manifest['mapSha256'], 'snapshotIdentity': manifest['snapshotIdentity'], 'gate': 'pending-final-closure'}, keep_milestone=True)
verification = store.verify(snapshot)
lifecycle = StorageLifecycle(ROOT)
owner = lifecycle.begin('Historical Gold SHA-complete backup restore check', 'hr-20261003')
target = Path(owner['path']) / 'r'
restoration = store.restore(snapshot, target)
archive = read(ROOT / '.packaging/snapshots' / snapshot / 'manifest.json')
assert all(file_hash(target / entry['path']) == entry['sha256'] for entry in archive['files'])
pointer = read(target / 'artifacts/coverage/manifest.json')
ledger = validate_run(target, target / 'artifacts/coverage/runs' / pointer['coverageRunId'])
assert ledger['valid']
assert read(target / 'artifacts/manifest.json')['snapshotIdentity'] == manifest['snapshotIdentity']
assert gzip.decompress((source / 'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()) == gzip.decompress((target / 'artifacts/common_facts/common_fact_layer.json.gz').read_bytes())
retirement = lifecycle.finish(owner['workspaceId'], True)
result = {'status': 'PASS', 'seconds': time.perf_counter() - started, 'snapshotId': snapshot,
    'filesVerified': archive['fileCount'], 'logicalBytes': archive['logicalBytes'], 'verification': verification,
    'restore': restoration, 'ledger': ledger, 'everyFileShaVerified': True, 'commonGraphAndSemanticProofEqual': True,
    'snapshotIdentityCurrent': True, 'restoreWorkspaceRetirement': retirement}
atomic_json(WORK / 'backup-review-result.json', result)
print(json.dumps(result))
