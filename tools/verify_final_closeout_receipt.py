"""Verify final release receipt against current clean source and built output."""
import hashlib,json,re,subprocess,sys
from pathlib import Path, PurePosixPath
if not __debug__: raise RuntimeError('Receipt verification requires assertions enabled')
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def source_names(names):
    return {n for n in names if n and (n.startswith(('src/','config/','tools/','scripts/','tests/')) or n in ('package.json','package-lock.json','index.html','.gitignore') or n.startswith(('tsconfig','vite','vitest')))}
def verify_v1(r):
    assert r['status']=='PASS'
    assert not subprocess.check_output(['git','status','--porcelain'],cwd=ROOT).strip(), 'dirty source'
    names=subprocess.check_output(['git','ls-files','-z'],cwd=ROOT).decode().split('\0')
    assert source_names(names)==set(r['sourceFiles']), 'incomplete source hash inventory'
    for name,h in r['sourceFiles'].items():
        p=(ROOT/name).resolve();assert p.is_relative_to(ROOT) and p.is_file() and sha(p)==h,name
    assert not r['frozenUnexpectedChanges'] and r['reviewCount']==0
    for name,h in r['frozenFiles'].items():assert sha(ROOT/name)==h,name
    assert sha(ROOT/'app_data/database/green-circle.db')==r['formalDatabaseSha256']=='4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a'
    for name,h in r['buildFiles'].items():assert sha(ROOT/name)==h,name
    for name,h in r['evidenceFiles'].items():assert sha(ROOT/name)==h,name
    out=ROOT/r['evidenceRoot'];ts=json.loads((out/'typescript-tests.json').read_text())
    assert ts['success'] and ts['numTotalTests']>=564 and ts['numPassedTests']==ts['numTotalTests'] and ts['numPendingTests']==0
    py=(out/'python-tests-final.log').read_text(encoding='utf-8-sig');count=re.search(r'Ran (\d+) tests',py)
    assert count and int(count[1])>=531 and re.search(r'(?m)^OK\s*$',py) and 'skipped=' not in py
    for name in ('typescript-tests.exit','python-tests-final.exit','build.exit','electron-verified.exit'):
        assert (out/name).read_text(encoding='utf-8-sig').strip()=='0',name
    ui=json.loads((out/'electron-verified/runtime-checks.json').read_text()); assert not ui['errors'] and set(ui['capturedThemes'])=={'minimal','technology','anime'}
    assert len(ui['screenshots'])>=216 and all(not x['missingImages'] and not any(x.get(k) for k in ('pageOverflow','workspaceOverflow','dialogOverflow')) for x in ui['screenshots'])
    return {'status':'PASS','sourceFiles':len(r['sourceFiles']),'commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()}


THEMES = {'minimal', 'technology', 'anime'}
UI_STEPS = {'emptyImport', 'parsedDetails', 'compareForwardReverse', 'restartReuse', 'delete', 'backupRestore'}
HISTORY_CHECKS = {'inputIdentity', 'forwardReverse', 'historicalBoundaryRecorded', 'unknownRetained'}
DATA_CHECKS = {'knownOmissionsFixed', 'sourceProvenance', 'unknownRetained', 'remainingLimitationsRecorded'}
EXIT_NAMES = ('typescript-tests', 'python-tests-final', 'build', 'public-boundary',
              'ui-business', 'history-validation', 'data-gap-validation')


def _inside(root, name):
    assert isinstance(name, str) and name and '\\' not in name, 'invalid relative path'
    relative = PurePosixPath(name)
    assert not relative.is_absolute() and relative.as_posix() == name and '..' not in relative.parts and ':' not in name, name
    path = (root / name).resolve()
    assert path.is_relative_to(root.resolve()), 'path outside allowed root: ' + name
    return path


def _inventory(root, base):
    assert base.is_dir(), 'missing inventory directory: ' + str(base)
    result = set()
    for path in base.rglob('*'):
        assert not path.is_symlink() and path.resolve().is_relative_to(base.resolve()), 'linked inventory path'
        if path.is_file():
            result.add(path.relative_to(root).as_posix())
    assert result, 'empty inventory'
    return result


def _verify_hashes(root, files, expected):
    assert isinstance(files, dict) and set(files) == expected, 'incomplete hash inventory'
    for name, digest in files.items():
        assert isinstance(digest, str) and re.fullmatch('[0-9a-f]{64}', digest), name
        path = _inside(root, name)
        assert path.is_file() and sha(path) == digest, 'file identity mismatch: ' + name


def _json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def _number(value, minimum=0):
    return type(value) is int and value >= minimum


def _proof_files(report, out, self_name):
    files = report['proofFiles']
    assert isinstance(files, list) and files and len(set(files)) == len(files), 'missing observation files'
    for name in files:
        path = _inside(out, name)
        assert path != out / self_name and path.is_file() and path.stat().st_size, 'invalid observation file'


def _verified_report(out, name, commit):
    report = _json(out / name)
    assert report['status'] == 'PASS' and report['gitCommit'] == commit, name
    assert report['errors'] == [], name + ': errors'
    return report


def _verify_typescript(out):
    ts = _json(out / 'typescript-tests.json')
    assert ts['success'] is True and _number(ts['numTotalTests'], 564), 'TypeScript suite failed or incomplete'
    assert ts['numPassedTests'] == ts['numTotalTests'], 'TypeScript tests not all passed'
    for name in ('numFailedTests', 'numPendingTests', 'numTodoTests', 'numFailedTestSuites', 'numPendingTestSuites'):
        assert ts.get(name, 0) == 0, 'TypeScript pending or failed: ' + name
    suites = ts['testResults']
    assert isinstance(suites, list) and suites, 'missing TypeScript per-test output'
    count = 0
    for suite in suites:
        assert suite['status'] == 'passed', 'TypeScript suite not passed'
        assertions = suite['assertionResults']
        assert all(row['status'] == 'passed' for row in assertions), 'TypeScript assertion not passed'
        count += len(assertions)
    assert count == ts['numTotalTests'], 'incomplete TypeScript per-test output'
    return count


def _verify_python(out):
    log = (out / 'python-tests-final.log').read_text(encoding='utf-8-sig')
    counts = re.findall(r'(?m)^Ran ([0-9]+) tests?\b', log)
    assert len(counts) == 1 and int(counts[0]) >= 531, 'Python suite missing or incomplete'
    assert log.strip().splitlines()[-1] == 'OK', 'Python suite did not end in OK'
    assert not re.search(r'(?im)^\s*(?:FAILED\b|FAIL:|ERROR:)|\bskipped\s*=|\.\.\.\s+skipped\b', log), 'Python failures or skips'
    return int(counts[0])


def _verify_ui(out, commit, build_files):
    ui = _verified_report(out, 'ui-business.json', commit)
    assert ui['buildFiles'] == build_files, 'UI tested a different build'
    assert isinstance(ui['capturedThemes'], list) and set(ui['capturedThemes']) == THEMES, 'missing UI theme'
    screenshots = ui['screenshots']
    assert isinstance(screenshots, list) and {row['theme'] for row in screenshots} == THEMES, 'missing theme screenshot'
    for row in screenshots:
        assert row['missingImages'] == [] and all(row[key] is False for key in ('pageOverflow', 'workspaceOverflow', 'dialogOverflow')), 'UI image or overflow error'
        image = _inside(out, row['path'])
        assert image.is_file(), 'missing screenshot'
        header = image.read_bytes()[:16]
        assert header.startswith((b'\x89PNG\r\n\x1a\n', b'\xff\xd8\xff')) or (header[:4] == b'RIFF' and header[8:12] == b'WEBP'), 'invalid screenshot file'
    steps = ui['steps']
    assert isinstance(steps, dict) and set(steps) == UI_STEPS, 'missing UI business step'
    for step in steps.values():
        assert step['passed'] is True, 'UI business step failed'
        _proof_files(step, out, 'ui-business.json')
    empty, details, compare = (steps[name] for name in ('emptyImport', 'parsedDetails', 'compareForwardReverse'))
    assert type(empty['beforeMapCount']) is int and empty['beforeMapCount'] == 0 and _number(empty['afterMapCount'], 2), 'empty import not proved'
    assert _number(details['readyMaps'], 2) and _number(details['detailViews'], 2), 'parsed details not proved'
    assert _number(compare['forwardComparisons'], 1) and _number(compare['reverseComparisons'], 1), 'forward/reverse comparison not proved'
    reuse = steps['restartReuse']
    assert reuse['restarted'] is True and type(reuse['parserJobs']) is int and reuse['parserJobs'] == 0 and type(reuse['comparisonJobs']) is int and reuse['comparisonJobs'] == 0, 'restart reuse not proved'
    deletion = steps['delete']
    assert all(type(deletion[key]) is int and deletion[key] == 0 for key in ('recordsRemaining', 'managedFilesRemaining', 'comparisonsRemaining')), 'deleted map data remains'
    assert deletion['originalFilesUnchanged'] is True and deletion['otherMapsUnchanged'] is True, 'deletion preservation not proved'
    restore = steps['backupRestore']
    assert restore['restarted'] is True and restore['backupMatches'] is True, 'backup restore not proved'


def _verify_reviews(out, commit, map_hashes):
    history = _verified_report(out, 'history-validation.json', commit)
    data = _verified_report(out, 'data-gap-validation.json', commit)
    for report, filename, checks in ((history, 'history-validation.json', HISTORY_CHECKS),
                                     (data, 'data-gap-validation.json', DATA_CHECKS)):
        assert isinstance(report['scope'], str) and report['scope'].strip(), 'missing bounded verification scope'
        assert isinstance(report['checks'], dict) and set(report['checks']) == checks, 'incomplete independent checks'
        assert all(value is True for value in report['checks'].values()), 'independent check failed'
        _proof_files(report, out, filename)
    assert isinstance(history['pairChecks'], list) and history['pairChecks'], 'missing historical pair evidence'
    for pair in history['pairChecks']:
        old, new = pair['oldMapSha256'], pair['newMapSha256']
        assert old != new and {old, new} <= map_hashes and pair['forwardPassed'] is True and pair['reversePassed'] is True, 'invalid historical pair evidence'
    assert isinstance(data['unknownStatusValues'], list) and len(data['unknownStatusValues']) == 2 and set(data['unknownStatusValues']) == {'UNKNOWN', 'NEEDS_REVIEW'}, 'unknown policy missing'


def verify_v2(receipt, file):
    root = ROOT.resolve()
    assert receipt['status'] == 'PASS', 'receipt not passed'
    assert not subprocess.check_output(['git', 'status', '--porcelain'], cwd=root).strip(), 'dirty source'
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    assert re.fullmatch('[0-9a-f]{40}', commit) and receipt['gitCommit'] == commit, 'wrong receipt commit'
    names = subprocess.check_output(['git', 'ls-files', '-z'], cwd=root).decode('utf-8').split('\0')
    sources = source_names(names)
    assert {'package.json', 'tools/verify_final_closeout_receipt.py'} <= sources, 'missing tracked release source'
    _verify_hashes(root, receipt['sourceFiles'], sources)
    dist = root / 'dist'
    build_names = _inventory(root, dist)
    assert {'dist/electron/main.js', 'dist/electron/preload.cjs', 'dist/renderer/index.html'} <= build_names, 'missing build entry'
    _verify_hashes(root, receipt['buildFiles'], build_names)
    out = _inside(root, receipt['evidenceRoot'])
    assert out.is_relative_to(root / '.packaging/audits') or out.is_relative_to(root / 'docs/audits'), 'evidence must stay in an audit directory'
    assert not Path(file).resolve().is_relative_to(out), 'receipt cannot hash itself'
    _verify_hashes(root, receipt['evidenceFiles'], _inventory(root, out))
    protected = receipt['protectedInputs']
    assert isinstance(protected, list), 'missing protected inputs'
    seen_paths, map_hashes, databases = set(), set(), 0
    for entry in protected:
        path = Path(entry['path'])
        assert path.is_absolute() and path.is_file(), 'protected input must be an existing absolute path'
        path = path.resolve()
        assert path not in seen_paths and not path.is_relative_to(dist) and not path.is_relative_to(out), 'duplicate or generated protected input'
        seen_paths.add(path)
        assert re.fullmatch('[0-9a-f]{64}', entry['sha256']) and sha(path) == entry['sha256'], 'protected input changed'
        if entry['role'] == 'database':
            assert path.name == 'green-circle.db', 'invalid protected database'
            databases += 1
        else:
            assert entry['role'] == 'map' and path.suffix.lower() in ('.w3x', '.w3m'), 'invalid protected map'
            map_hashes.add(entry['sha256'])
    assert databases >= 1 and len(map_hashes) >= 2, 'need original database and two distinct maps'
    for name in EXIT_NAMES:
        assert (out / (name + '.exit')).read_text(encoding='utf-8-sig').strip() == '0', name + ' failed'
    typescript = _verify_typescript(out)
    python = _verify_python(out)
    assert (out / 'build.log').read_text(encoding='utf-8-sig').strip(), 'missing build log'
    public = (out / 'public-boundary.log').read_text(encoding='utf-8-sig')
    boundary = re.search(r'Public boundary: ([0-9]+) runtime files checked; private implementation markers absent\.', public)
    runtime_count = sum(Path(name).suffix in ('.js', '.cjs', '.html', '.css') for name in build_names)
    assert boundary and int(boundary[1]) == runtime_count and runtime_count > 0, 'public boundary output does not match build'
    _verify_ui(out, commit, receipt['buildFiles'])
    _verify_reviews(out, commit, map_hashes)
    return dict(status='PASS', schemaVersion=2, sourceFiles=len(receipt['sourceFiles']),
                buildFiles=len(build_names), evidenceFiles=len(receipt['evidenceFiles']),
                protectedInputs=len(protected), typescriptTests=typescript, pythonTests=python, commit=commit)


def verify(file):
    receipt = _json(Path(file))
    schema = receipt.get('schemaVersion', 1)
    assert type(schema) is int and schema in (1, 2), 'unsupported receipt schema'
    return verify_v2(receipt, file) if schema == 2 else verify_v1(receipt)
if __name__=='__main__':print(json.dumps(verify(sys.argv[1])))
