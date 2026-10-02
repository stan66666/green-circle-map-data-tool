"""Verify completed stable regression against exact clean committed sources.

The receipt replaces repeated historical research, never package smoke gates.
Large private evidence and formal data paths remain outside the source tree.
"""
import hashlib
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from snapshot_identity import rule_identity

def verify(receipt):
    assert receipt['status'] == 'PASS'
    assert receipt['python']['failures'] == receipt['python']['errors'] == receipt['python']['skipped'] == 0
    assert receipt['python']['total'] >= 531
    assert receipt['typescript']['failures'] == receipt['typescript']['pending'] == 0
    assert receipt['typescript']['total'] >= 548
    assert receipt['build'] == 'PASS'
    assert receipt['protectedUnchanged'] == 44
    assert receipt['ruleIdentity'] == rule_identity()
    assert receipt['knownGood'] == 726 and receipt['candidateGold'] == [54, 9, 2, 26]
    assert receipt['freshConfirmedGameplay'] == 0 and receipt['historicalReviews'] == 21
    assert receipt['legalEmptyMembers'] == 36 and receipt['sourceFailures'] == 0
    for key in ('worker', 'cache', 'reverse', 'snapshot', 'backupRestore'):
        assert receipt[key] == 'PASS', key
    tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode('utf-8').split('\0')
    required = {name for name in tracked if name and (
        name.startswith(('src/', 'config/', 'tools/', 'scripts/', 'tests/'))
        or name in ('package.json', 'package-lock.json', 'index.html')
        or name.startswith(('tsconfig', 'vite', 'vitest')))
        and name != 'scripts/analysis/review-latest-five-ui.mjs'}
    assert set(receipt['sourceFiles']) == required, 'incomplete source hash inventory'
    for name, expected in receipt['sourceFiles'].items():
        target = (ROOT / name).resolve()
        assert target.is_relative_to(ROOT) and target.is_file(), name
        assert hashlib.sha256(target.read_bytes()).hexdigest() == expected, name
    current = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    assert receipt['gitCommit'] == current
    assert not subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True).strip()
    return {'status': 'PASS', 'commit': current, 'sourceFilesVerified': len(receipt['sourceFiles'])}

if __name__ == '__main__':
    receipt = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig'))
    print(json.dumps(verify(receipt)))
