"""Frozen Parser and cache receipts in an explicitly owned isolated workspace."""
import collections, gzip, json, os, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from coverage_ledger import atomic_json, file_hash, validate_run, read_jsonl
from snapshot_identity import snapshot_identity, rule_identity
from parse_registered_map import parse_registered_map
from script_semantics import ScriptIndex, operand_proofs

WORK = Path(sys.argv[1]).resolve()
assert WORK.is_relative_to(ROOT / '.packaging/work/managed')
read = lambda p: json.loads(Path(p).read_text(encoding='utf-8'))
mode = sys.argv[2]
if mode == 'frozen':
    directory = WORK / 'v903'
    manifest = read(directory / 'artifacts/manifest.json')
    source = directory / 'source' / manifest['sourceFile']
    binary = WORK / 'parser-build/dist/green-circle-parser/green-circle-parser.exe'
    scratch = WORK / 'scratch'; scratch.mkdir(exist_ok=True)
    env = {**os.environ, 'TEMP': str(scratch), 'TMP': str(scratch)}
    command = [str(binary), '--map-path', str(source), '--output-directory', str(directory),
               '--expected-sha256', manifest['mapSha256'], '--map-id', manifest['mapId'],
               '--map-version', 'V9.0.3', '--force']
    start = time.perf_counter()
    with (WORK / 'frozen-review.log').open('w', encoding='utf-8') as output:
        result = subprocess.run(command, env=env, stdout=output, stderr=subprocess.STDOUT)
    seconds = time.perf_counter() - start
    assert result.returncode == 0
    updated = read(directory / 'artifacts/manifest.json')
    pointer = read(directory / 'artifacts/coverage/manifest.json')
    run = directory / 'artifacts/coverage/runs' / pointer['coverageRunId']
    validation = validate_run(directory, run)
    assert validation['valid']
    identity = updated['snapshotIdentity'] == snapshot_identity(updated['mapSha256'])
    assert identity and file_hash(source) == manifest['mapSha256']
    inventory = read(run / 'source_inventory.json')['members']
    records, _ = read_jsonl(run / 'processing_results.jsonl')
    graph = json.loads(gzip.decompress((directory / 'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()))
    record = {'status': 'PASS', 'seconds': seconds, 'exitCode': result.returncode, 'parserExecutableSha256': file_hash(binary),
        'snapshotIdentityCurrent': identity, 'rules': rule_identity(), 'ledger': validation,
        'sourceSha256': updated['mapSha256'], 'semanticProofCount': sum('semanticProof' in f for f in graph['facts']),
        'members': dict(collections.Counter(m['readStatus'] for m in inventory if m['sourceKind'] == 'archive_member')),
        'processing': dict(collections.Counter(r['status'] for r in records)),
        'logicalArtifactBytes': sum(p.stat().st_size for p in directory.rglob('*') if p.is_file())}
    # Bound the proof overhead independently; no effect/runtime claims.
    text = (directory / 'artifacts/raw/war3map.j').read_text(encoding='utf-8-sig')
    start = time.perf_counter(); index = ScriptIndex(text); index_seconds = time.perf_counter() - start
    start = time.perf_counter()
    for fact in graph['facts']:
        if fact.get('semanticProof'): operand_proofs(fact.get('values', fact.get('value')), index)
    proof_seconds = time.perf_counter() - start
    record['semanticProofOverhead'] = {'scopeWriteIndexSeconds': index_seconds, 'operandProofSeconds': proof_seconds,
        'cacheEntries': len(index.cache), 'sourceScans': 1, 'note': 'isolated replay measurement, not a controlled full-parser speed comparison'}
    atomic_json(WORK / 'frozen-review-result.json', record)
    print(json.dumps(record))
elif mode == 'cache':
    receipts = []
    for name in ('v901', 'v902', 'v903'):
        directory = WORK / name; manifest = read(directory / 'artifacts/manifest.json')
        before = {p.relative_to(directory).as_posix(): file_hash(p)
                  for layer in ('common_facts', 'coverage/facts', 'coverage/mechanics')
                  for p in (directory / 'artifacts' / layer).rglob('*') if p.is_file() and p.name != 'processing.json'}
        start = time.perf_counter()
        result = parse_registered_map(directory / 'source' / manifest['sourceFile'], directory, manifest['mapSha256'],
                                      manifest['mapId'], force=False, map_version=manifest['detectedMapVersion'])
        unchanged = all(file_hash(directory / key) == sha for key, sha in before.items())
        assert result['cache_hit'] and unchanged
        pointer = read(directory / 'artifacts/coverage/manifest.json')
        validation = validate_run(directory, directory / 'artifacts/coverage/runs' / pointer['coverageRunId'])
        assert validation['valid']
        receipts.append({'sample': name, 'seconds': time.perf_counter() - start, 'cacheHit': True,
                         'factMechanicAndProofBytesUnchanged': unchanged, 'ledger': validation})
    atomic_json(WORK / 'parser-cache-review.json', {'status': 'PASS', 'receipts': receipts})
    print(json.dumps(receipts))
else: raise ValueError(mode)
