"""Restore only current, SHA-verified isolated evidence for the bounded Gold review."""
import hashlib, io, json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from coverage_ledger import safe_path, file_hash, atomic_json
from packaging_history import HistoryStore

WORK = ROOT / '.packaging/work/managed/hg-20261003/data'
SNAPSHOT = 'fresh-map-failure-repair-20261003'
manifest = json.loads((ROOT / '.packaging/snapshots' / SNAPSHOT / 'manifest.json').read_text(encoding='utf-8'))
entries = {e['path']: e for e in manifest['files']}
store = HistoryStore(ROOT)

def data(key):
    buffer = io.BytesIO()
    entry = entries[key]
    sha, size = store._stream_object(entry, buffer)
    assert (sha, size) == (entry['sha256'], entry['size']), key
    return buffer.getvalue()

def restore(key):
    entry = entries[key]
    target = safe_path(WORK, key)
    if target.exists() and file_hash(target) == entry['sha256']:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open('wb') as output:
        sha, size = store._stream_object(entry, output)
    assert (sha, size) == (entry['sha256'], entry['size']), key

selected = {k for k in entries if '/' not in k or k.startswith('before/') and '/source/' in k}
for name in ('v901', 'v902', 'v903'):
    prefix = name + '/'
    coverage = prefix + 'artifacts/coverage/'
    pointer = json.loads(data(coverage + 'manifest.json'))
    run_ids = {pointer['coverageRunId']}
    graph_files = set()
    for layer in ('facts', 'mechanics'):
        layer_manifest = json.loads(data(coverage + layer + '/manifest.json'))
        graph_files.add(coverage + layer + '/' + layer_manifest['graphFile'])
        # The graph and evidence may refer to the preceding full parse run.
        graph = json.loads(data(coverage + layer + '/' + layer_manifest['graphFile']))
        for key in ('coverageRunId', 'sourceRunId'):
            if graph.get(key): run_ids.add(graph[key])
        if layer_manifest.get('sourceRunId'): run_ids.add(layer_manifest['sourceRunId'])
    # Full-parse receipts identify the evidence run, even after a cache attempt.
    receipt = json.loads(data(name + '-parse-result.json'))
    if receipt.get('manifest', {}).get('coverageRunId'):
        run_ids.add(receipt['manifest']['coverageRunId'])
    selected.update(k for k in entries if k.startswith(prefix) and not k.startswith(coverage))
    selected.update(k for k in entries if k.startswith(coverage) and '/runs/' not in k)
    selected.update(graph_files)
    selected.update(k for k in entries if any(k.startswith(coverage + 'runs/' + rid + '/') for rid in run_ids))
for key in sorted(selected): restore(key)
protected = json.loads((ROOT / '.packaging/audits/fresh-map-failure-repair-20261003/protected-files-private.json').read_text(encoding='utf-8'))
current = {p: file_hash(p) for p in protected}
assert current == protected
atomic_json(WORK / 'protection-start.json', current)
atomic_json(WORK / 'restore-receipt.json', {'snapshotId': SNAPSHOT, 'filesVerified': len(selected), 'logicalBytes': sum(entries[k]['size'] for k in selected), 'protectedUnchanged': len(current)})
print(json.dumps({'filesVerified': len(selected), 'protectedUnchanged': len(current)}))
