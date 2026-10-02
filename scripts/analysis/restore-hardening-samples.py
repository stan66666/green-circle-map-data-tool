"""SHA-verified selective restore from the existing Phase 2 CAS milestone."""
import gzip,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];WORK=ROOT/'.packaging/work/managed/coverage-hardening/data'
manifest=json.loads((ROOT/'.packaging/snapshots/data-coverage-phase2-validation-20261002/manifest.json').read_text(encoding='utf-8'))
entries={e['path']:e for e in manifest['files']}
def data(key):
    e=entries[key];blob=ROOT/'.packaging'/e['blobPath'];value=gzip.decompress(blob.read_bytes()) if e['compressed'] else blob.read_bytes()
    if hashlib.sha256(value).hexdigest()!=e['sha256']:raise ValueError('CAS integrity failed: '+key)
    return value
count=0
for name in ['v901','v902']:
    index=json.loads(data(name+'/artifacts/coverage/facts/manifest.json'))
    pointer=json.loads(data(name+'/artifacts/coverage/manifest.json'))
    runs={index['coverageRunId'],pointer['latestRunId'],pointer['coverageRunId']}
    for key in entries:
        if not key.startswith(name+'/'):continue
        relative=key[len(name)+1:]
        if not (relative.startswith('source/') or relative.startswith('artifacts/')):continue
        if relative.startswith('artifacts/coverage/runs/') and relative.split('/')[3] not in runs:continue
        if relative.startswith('artifacts/coverage/facts/runs/') and relative!='artifacts/coverage/facts/'+index['graphFile']:continue
        if relative.startswith('artifacts/coverage/comparisons/'):continue
        target=WORK/key;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data(key));count+=1
for key,name in [('candidate-report.json','baseline-report.json'),('real-ts-result.json','baseline-performance.json')]:
    (WORK/name).write_bytes(data(key))
(WORK/'restoration.json').write_text(json.dumps({'shaVerifiedFiles':count,'snapshot':manifest['snapshotId']},indent=2),encoding='utf-8')
print(json.dumps({'shaVerifiedFiles':count}))
