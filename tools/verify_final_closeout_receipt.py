"""Verify final release receipt against current clean source and built output."""
import hashlib,json,re,subprocess,sys
from pathlib import Path
if not __debug__: raise RuntimeError('Receipt verification requires assertions enabled')
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def source_names(names):
    return {n for n in names if n and (n.startswith(('src/','config/','tools/','scripts/','tests/')) or n in ('package.json','package-lock.json','index.html','.gitignore') or n.startswith(('tsconfig','vite','vitest')))}
def verify(file):
    r=json.loads(Path(file).read_text(encoding='utf-8-sig')); assert r['status']=='PASS'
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
if __name__=='__main__':print(json.dumps(verify(sys.argv[1])))
