"""Refresh only the common-fact builder in a completed, unpublished latest-five stage."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import reparse_history as history
import backfill_common_fact_layers as common

stage = history.guarded_stage(Path(sys.argv[1]))
report_path = stage / 'reparse-report.json'
report = common.read_json(report_path)
assert report.get('finishedAt') and report.get('latestCount') == 5
assert not (stage / 'publication.json').exists() and not (stage / 'formal-backup').exists()
maps = history.inventory(5)
assert [r['mapId'] for r in report['maps']] == [r['id'] for r in maps]
hashes = {p.name: history.parser.file_sha256(p) for p in (ROOT / 'tools').glob('*.py')}
assert {k for k in hashes if hashes[k] != report['codeHashes'].get(k)} == {'build_common_fact_layer.py'}
assert history.parser.file_sha256(history.DATABASE) == report['formalDatabaseSha256']
assert not (stage / 'before-common-refresh-report.json').exists()
(stage / 'before-common-refresh-report.json').write_bytes(report_path.read_bytes())
for row, item in zip(maps, report['maps']):
    artifact = stage / row['id'] / 'artifacts'
    manifest = common.read_json(artifact / 'manifest.json')
    assert manifest == item['manifest']
    common.rebuild_map(row['id'], artifact, manifest, stage / 'common-fact-work')
    item['manifest'] = common.read_json(artifact / 'manifest.json')
    item['validatedGraph'] = common.validate_common_layer(artifact, row['file_hash'])
    print('Refreshed common facts: ' + row['version'], flush=True)
report['postprocess'] = {'builder': 'build_common_fact_layer.py', 'previousCodeHashes': report['codeHashes'], 'reason': 'Stable random-pet ability identities; source lines remain provenance, not balance fields'}
report['codeHashes'] = hashes
common.write_json_atomic(report_path, report)
