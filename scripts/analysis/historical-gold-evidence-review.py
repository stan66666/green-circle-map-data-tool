"""Source-bound review ledger. Observation only: never execute JASS or infer runtime equivalence."""
import collections, gzip, hashlib, json, re, sqlite3, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from analyze_w3x import MpqArchive
from coverage_ledger import atomic_json, file_hash
from script_semantics import ScriptIndex, operand_proofs, strip_comment

WORK = Path(sys.argv[1]).resolve()
assert WORK.is_relative_to(ROOT / '.packaging/work/managed')
read = lambda p: json.loads(Path(p).read_text(encoding='utf-8'))
digest = lambda b: hashlib.sha256(b).hexdigest()

class Source:
    def __init__(self, source, artifacts):
        self.map_sha = file_hash(source)
        self.raw = MpqArchive(source).read_file('war3map.j')
        assert self.raw is not None
        self.raw_sha = digest(self.raw)
        try: self.text = self.raw.decode('utf-8-sig')
        except UnicodeDecodeError: self.text = self.raw.decode('latin1')
        persisted = (artifacts / 'raw/war3map.j').read_text(encoding='utf-8-sig')
        assert persisted.replace('\r\n', '\n') == self.text.replace('\r\n', '\n'), 'Raw JASS differs from original W3X'
        self.index = ScriptIndex(self.text)
        self.calls = collections.defaultdict(list)
        self.incoming = collections.defaultdict(list)
        self.branches = collections.defaultdict(list)
        self.dynamic = collections.defaultdict(list)
        for line, function in self.index.line_scopes.items():
            text = strip_comment(self.index.lines[line - 1])
            names = set(re.findall(r'\b(\w+)\s*\(', text) + re.findall(r'\bfunction\s+(\w+)', text))
            for name in sorted(names):
                ref = {'line': line, 'function': function, 'target': name, 'text': text}
                self.calls[function].append(ref)
                if name in self.index.scopes: self.incoming[name].append(ref)
                if name in {'ExecuteFunc', 'TriggerExecute', 'ForGroup', 'ForForce', 'TimerStart', 'GetRandomInt', 'GetRandomReal'}:
                    self.dynamic[function].append(ref)
            if re.match(r'(if|elseif|else|endif|loop|endloop|exitwhen)\b', text):
                self.branches[function].append({'line': line, 'text': text})

    def closure(self, expression, context):
        scope = context.get('sourceFunction')
        at = context.get('sourceLine')
        proof = self.index.prove(expression, scope, at)
        todo = [(name, scope) for name in re.findall(r'\b[A-Za-z_]\w*\b', expression)]
        seen = set(); nodes = []; functions = set()
        while todo:
            name, use_scope = todo.pop()
            key = (use_scope, name)
            if key in seen: continue
            seen.add(key)
            local = self.index.scopes.get(use_scope, {}).get('locals', {}).get(name)
            entry = local if local is not None else self.index.globals.get(name)
            if entry is None: continue
            writes = []
            if isinstance(entry, dict):
                for line, rhs, depth, writer in entry['writes']:
                    writes.append({'line': line, 'rhs': rhs, 'branchDepth': depth, 'function': writer,
                                   'text': self.index.lines[line - 1]})
                    if writer: functions.add(writer)
                    todo.extend((dependency, writer) for dependency in re.findall(r'\b[A-Za-z_]\w*\b', rhs))
            nodes.append({'symbol': name, 'useScope': use_scope, 'binding': 'local' if local is not None else 'global',
                          'parameter': entry == 'parameter', 'array': bool(isinstance(entry, dict) and entry.get('array')),
                          'writesRef': f'locals/{use_scope}/{name}' if local is not None else f'globals/{name}',
                          'writeCount': len(writes)})
        if scope: functions.add(scope)
        # Static call and callback reachability is recorded, never called runtime reachability.
        pending = list(functions)
        while pending:
            function = pending.pop()
            for ref in self.calls[function]:
                target = ref['target']
                if target in self.index.scopes and target not in functions:
                    functions.add(target); pending.append(target)
        return {'expression': expression, 'context': context, 'semanticProof': proof,
                'sourceAtLocation': [{'line': number, 'text': self.index.lines[number - 1]}
                    for number in range(max(1, at - 2), min(len(self.index.lines), at + 2) + 1)]
                    if isinstance(at, int) else [],
                'aliasDependencyGraph': nodes, 'functions': sorted(functions),
                'scopeIndexRef': self.raw_sha + '-scope-index.json',
                'callsRef': 'scopeIndex.functions[functions].calls',
                'incomingCallOrCallbackCandidatesRef': 'scopeIndex.functions[functions].incoming',
                'branchesRef': 'scopeIndex.functions[functions].branches',
                'dynamicRisksRef': 'scopeIndex.functions[functions].dynamicRisks',
                'dynamicDispatchElsewhereInSource': self.index.dynamic_dispatch,
                'runtimeReachability': 'unproven', 'executionSimulated': False}

    def persist_index(self):
        atomic_json(WORK / (self.raw_sha + '-scope-index.json'), {
            'mapSha256': self.map_sha, 'rawJassSha256': self.raw_sha,
            'globals': self.index.globals,
            'locals': {name: s['locals'] for name, s in self.index.scopes.items()},
            'functions': {name: {'start': s['start'], 'end': s['end'], 'calls': self.calls[name],
                'incoming': self.incoming[name], 'branches': self.branches[name], 'dynamicRisks': self.dynamic[name]}
                for name, s in self.index.scopes.items()},
            'writeEncoding': ['line', 'rhs', 'branchDepth', 'function'], 'runtimeReachability': 'unproven'})

    def review_value(self, value):
        rows = []
        def visit(v, path='$', context=None):
            context = context or {}
            if isinstance(v, list):
                for i, child in enumerate(v): visit(child, f'{path}[{i}]', context)
            elif isinstance(v, dict):
                context = {**context, **{k: v[k] for k in ('sourceFile', 'sourceFunction', 'sourceLine') if k in v}}
                for key, child in v.items():
                    if re.fullmatch(r'raw[A-Z_]\w*', key) and isinstance(child, str):
                        rows.append({'path': path + '.' + key, **self.closure(child, context)})
                    else: visit(child, path + '.' + key, context)
            elif isinstance(v, str):
                alias = re.match(r'^([A-Za-z_]\w*)\s*[;；]', v)
                if alias: rows.append({'path': path, **self.closure(alias[1], context)})
        visit(value)
        return rows

def graph(name):
    return json.loads(gzip.decompress((WORK / name / 'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()))

started = time.perf_counter()
sources = {}
facts = {}
for name in ('v901', 'v902'):
    document = graph(name)
    source = next((WORK / name / 'source').glob('*.w3x'))
    sources[name] = Source(source, WORK / name / 'artifacts')
    sources[name].persist_index()
    assert document['mapSha256'] == sources[name].map_sha
    facts[name] = {f['id']: f for f in document['facts']}

prior = read(WORK / 'historical-candidate-reconciliation.json')
old_rows = [row for row in prior['rows'] if row['newAssessment'] != 'confirmed_change']
ledger = []
for row in old_rows:
    sides = {}
    for name in ('v901', 'v902'):
        fact = facts[name][row['factId']]
        source = sources[name]
        proof = fact.get('semanticProof')
        assert proof and proof['sourceSha256'] == source.map_sha and proof['scriptHash'] == source.raw_sha
        value = fact.get('values', fact.get('value'))
        closures = source.review_value(value)
        assert closures, row['factId']
        sides[name] = {'sourceSha256': source.map_sha, 'rawJassSha256': source.raw_sha,
                       'semanticProof': proof, 'canonicalValue': value, 'rawEvidence': closures,
                       'canonicalSemanticValue': {'playerEffect': 'unknown',
                           'provenOperands': {k: p['canonical'] for k, p in proof['operands'].items() if p['state'] == 'proven'}},
                       'coverageState': {'knowledgeState': fact.get('knowledgeState'), 'status': fact['status'],
                                         'sourcePresence': fact.get('sourcePresence'), 'runtimeBinding': 'unproven'}}
    # Unknown is a reviewed disposition. Equal wording or numeric-looking ASTs
    # cannot discharge ambiguous globals, branches, callbacks and dependency edges.
    unresolved = [r for side in sides.values() for r in side['rawEvidence'] if r['semanticProof']['state'] != 'proven']
    assert unresolved, 'This event has all operand proofs; perform a separate effect review before adopting Gold'
    ledger.append({'eventId': row['before']['semanticEventId'], 'factId': row['factId'],
                   'subject': {'id': row['before']['subjectId'], 'name': row['before']['subjectName']},
                   'field': row['fieldPath'], 'sides': sides, 'previousClassification': 'confirmed_gameplay_change',
                   'currentClassification': row['newAssessment'], 'finalReviewedClassification': 'unknown_needs_review',
                   'finalProof': {'twoSidedSourceVerified': True, 'twoSidedEffectProven': False,
                                  'unresolvedReasons': sorted({r['semanticProof'].get('reason', 'unknown') for r in unresolved})},
                   'reviewReason': '原图引用、写入和静态调用闭包已记录；未闭合的作用域/全局多写/动态绑定不支持玩法差异或等价结论。事件保留在 review 通道。'})
assert len(ledger) == 21 and len({r['eventId'] for r in ledger}) == 21
atomic_json(WORK / 'historical-21-source-review.json', ledger)

report = read(WORK / 'historical-879-881-report.json')
extras = [c for group in report['commonFactDomainCoverage']['groups'] for c in group['changes'] if c['ownerId'] == 'repository:monsters']
assert len(extras) == 2
db = sqlite3.connect(f'file:{(ROOT / "app_data/database/green-circle.db").as_posix()}?mode=ro', uri=True)
db.row_factory = sqlite3.Row
try:
    maps = {r['id']: dict(r) for r in db.execute('SELECT * FROM maps')}
finally: db.close()
historic_sources = {}
for name, map_id in [('v879','5af54bd3-b387-4ed6-982d-5cc1d3e5d355'),('v881','7961faf2-4336-4922-8a3f-540e8a8e1e68')]:
    directory = ROOT / 'app_data/maps' / map_id
    source = next((directory / 'source').glob('*.w3x'))
    historic_sources[name] = Source(source, directory / 'artifacts')
    historic_sources[name].persist_index()
extra_ledger = []
for change in extras:
    event = next(c for c in report['commonFactComparison']['changes'] if c['factId'] == change['id'].split(':monster:')[0])
    sides = {name: {'sourceSha256': source.map_sha, 'rawJassSha256': source.raw_sha,
                     'canonicalValue': event['oldValue' if name == 'v879' else 'newValue'],
                     'rawEvidence': source.review_value(event['oldValue' if name == 'v879' else 'newValue'])}
             for name, source in historic_sources.items()}
    assert all(s['rawEvidence'] for s in sides.values())
    for name, side in sides.items():
        side['persistedSemanticProof'] = None
        side['reviewSemanticProof'] = {'derivedDuringThisReview': True,
            'sourceSha256': side['sourceSha256'], 'scriptHash': side['rawJassSha256'],
            'operands': {r['path']: r['semanticProof'] for r in side['rawEvidence']}}
        side['coverageState'] = {'sourceVerifiedFromOriginalW3X': True, 'runtimeEffect': 'unknown',
            'originalFactStatus': event['baselineStatus' if name == 'v879' else 'currentStatus']}
    extra_ledger.append({'eventId': event['semanticEventId'], 'factId': event['factId'], 'field': event['fieldPath'],
                         'sides': sides, 'previousClassification': 'suppressed_as_equal_without_binding_proof',
                         'currentClassification': event['assessment'], 'finalReviewedClassification': 'unknown_needs_review',
                         'reason': '旧 adapter 仅按中文含义/去除 rawCenter/改写 rawFormula 视作等价；原图绑定未获得严格双边证明，故必须保留 review。'})
atomic_json(WORK / 'historical-2-source-review.json', extra_ledger)
atomic_json(WORK / 'source-review-summary.json', {'historical21': dict(collections.Counter(r['finalReviewedClassification'] for r in ledger)),
    'historical2': [{'eventId': r['eventId'], 'field': r['field'], 'disposition': r['finalReviewedClassification']} for r in extra_ledger],
    'sourceSha256': {n: {'map': s.map_sha, 'rawJass': s.raw_sha} for n,s in {**sources,**historic_sources}.items()},
    'seconds': time.perf_counter() - started, 'indexPolicy': 'one symbol/write/call/branch index per source; cached proof; static reachability only'})
print(json.dumps(read(WORK / 'source-review-summary.json'), ensure_ascii=True))
