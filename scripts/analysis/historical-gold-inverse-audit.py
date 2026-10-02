"""Inspect all Common/raw and unknown event buckets, beyond displayed gameplay rows."""
import collections, json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
WORK = Path(sys.argv[1]).resolve()
assert WORK.is_relative_to(ROOT / '.packaging/work/managed')
read = lambda n: json.loads((WORK / n).read_text(encoding='utf-8'))
stable = lambda v: json.dumps(v, sort_keys=True, ensure_ascii=True, separators=(',', ':'))
multiset = lambda vs: collections.Counter(stable(v) for v in vs)
swap_kind = lambda s: {'added':'removed', 'removed':'added', 'knowledge_gain':'coverage_regression',
    'unknown_mechanic_added':'unknown_observation_removed', 'unknown_observation_removed':'unknown_mechanic_added',
    'coverage_regression':'knowledge_gain', 'PARSER_COVERAGE_REGRESSION':'KNOWLEDGE_GAIN',
    'KNOWLEDGE_GAIN':'PARSER_COVERAGE_REGRESSION'}.get(s, s)
rows = []
for pair in ('candidate', 'fresh', 'known-good'):
    f = read(pair + '-final-report.json'); r = read(pair + '-final-reverse.json')
    buckets = []
    def value(v, key): return {'present': key in v, 'value': v.get(key)}
    def common(v, reverse=False):
        return {'id': v['factId'], 'kind': swap_kind(v['kind']) if reverse else v['kind'],
            'old': value(v, 'newValue' if reverse else 'oldValue'), 'new': value(v, 'oldValue' if reverse else 'newValue'),
            'oldStatus': v.get('currentStatus' if reverse else 'baselineStatus'),
            'newStatus': v.get('baselineStatus' if reverse else 'currentStatus'),
            'runtimeEffectState': v.get('runtimeEffectState')}
    for bucket in ('changes', 'rawChanges', 'projections', 'provenanceChanges'):
        a = multiset(common(v, True) for v in f['commonFactComparison'][bucket])
        b = multiset(common(v) for v in r['commonFactComparison'][bucket])
        buckets.append({'bucket': bucket, 'count': sum(a.values()), 'symmetric': a == b})
    def knowledge(v, reverse=False):
        return {'id': v['factId'], 'type': swap_kind(v['type']) if reverse else v['type'],
                'oldState': v.get('currentState' if reverse else 'baselineState'),
                'newState': v.get('baselineState' if reverse else 'currentState'),
                'old': value(v, 'newValue' if reverse else 'oldValue'),
                'new': value(v, 'oldValue' if reverse else 'newValue'), 'direction': v.get('gameplayDirection')}
    a = multiset(knowledge(v, True) for v in f['commonFactComparison']['knowledgeEvents'])
    b = multiset(knowledge(v) for v in r['commonFactComparison']['knowledgeEvents'])
    buckets.append({'bucket': 'knowledgeEvents', 'count': sum(a.values()), 'symmetric': a == b,
        'unmatchedForward': list((a-b).elements())[:3], 'unmatchedReverse': list((b-a).elements())[:3]})
    def unknown(v, reverse=False):
        return {'type': swap_kind(v['type']) if reverse else v['type'],
            'knownFactId': v.get('factId') if not v.get('baselineFactId') and not v.get('currentFactId') else None,
            'old': v.get('currentFactId' if reverse else 'baselineFactId'),
            'new': v.get('baselineFactId' if reverse else 'currentFactId'),
            'sourceEvidenceIds': sorted(v.get('sourceEvidenceIds', [])),
            'relatedGapIds': sorted(v.get('relatedGapIds', [])),
            'confirmed': v.get('gameplayEffectConfirmed'), 'direction': v.get('gameplayDirection')}
    if f.get('dataCoverageComparison'):
        a = multiset(unknown(v, True) for v in f['dataCoverageComparison']['events'])
        b = multiset(unknown(v) for v in r['dataCoverageComparison']['events'])
        buckets.append({'bucket': 'unknownEvents', 'count': sum(a.values()), 'symmetric': a == b,
            'unmatchedForward': list((a-b).elements())[:3], 'unmatchedReverse': list((b-a).elements())[:3]})
    rows.append({'pair': pair, 'buckets': buckets})
result = {'status': 'PASS' if all(b['symmetric'] for row in rows for b in row['buckets']) else 'FAIL', 'pairs': rows}
(WORK / 'full-inverse-review.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps(result)); sys.exit(0 if result['status'] == 'PASS' else 1)
