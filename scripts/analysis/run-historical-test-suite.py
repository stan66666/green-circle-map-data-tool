"""Run a real TS suite with separate exact parser52 and parser53 historical inputs.

The parser52 TEMP is retired after the command's real exit. The explicitly supplied
parser53 workspace remains owned by its final runner until all consumers finish.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT = 'v901-semantic-history-52'
SNAPSHOT_SHA256 = '12df0ec450947234b7475c90a0e9ab7d7c2a4cb2be72387aa90710d1cfe4332d'


def sha(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--parser53-inputs', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--run', nargs=argparse.REMAINDER, required=True)
    args = parser.parse_args()
    assert args.run, 'Supply the real test command'
    owner = Path(os.environ.get('GREEN_CIRCLE_TEST_WORKSPACE_ROOT', ROOT)).resolve()
    snapshot = owner / '.packaging/snapshots' / SNAPSHOT / 'manifest.json'
    assert sha(snapshot) == SNAPSHOT_SHA256, 'Historical parser52 snapshot changed'
    members = json.loads(snapshot.read_text(encoding='utf-8-sig'))['files']
    map_ids = sorted({Path(row['path']).parts[0] for row in members
                      if len(Path(row['path']).parts) == 3
                      and Path(row['path']).parts[1:] == ('artifacts', 'manifest.json')})
    assert len(map_ids) == 18, 'Exact eighteen canonical historical parser52 maps required'
    descriptor_path = args.parser53_inputs.resolve()
    descriptor = json.loads(descriptor_path.read_text(encoding='utf-8'))
    workspace = Path(descriptor['workspacePath']).resolve()
    assert workspace == owner / '.packaging/work/managed' / workspace.parent.name / 'data'
    marker = json.loads((workspace.parent / '.lifecycle.json').read_text(encoding='utf-8'))
    assert marker['schemaVersion'] == 1 and marker['kind'] == 'TEMP' and marker['workspaceId'] == workspace.parent.name
    assert marker['state'] in {'running', 'ready', 'failed', 'succeeded'}
    assert descriptor_path == workspace / 'inputs.json'
    assert len(descriptor['maps']) == 20
    assert sha(descriptor['databasePath']) == descriptor['databaseSha256']
    report = (owner / args.report).resolve()
    assert report.is_relative_to(owner / '.packaging/audits') or report.is_relative_to(owner / 'docs/audits')
    proof = report.with_name(report.stem + '-parser53.json')
    assert not report.exists() and not proof.exists(), 'Do not overwrite earlier test evidence'
    proof.parent.mkdir(parents=True, exist_ok=True)
    proof.write_text(json.dumps({
        'scope': 'Separate explicit historical epochs; frozen parser53 entry replay plus current-parser rejection, not current-parser full-map certification',
        'parser52Snapshot': SNAPSHOT, 'parser52SnapshotSha256': SNAPSHOT_SHA256,
        'parser52MapIds': map_ids, 'parser53Descriptor': str(descriptor_path),
        'parser53DescriptorSha256': sha(descriptor_path), 'command': args.run,
        'inputOwnerRoot': str(owner), 'testCheckoutRoot': str(ROOT),
        'parser53Lifetime': 'Retained until the owner finishes all consumers',
    }, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    command = [sys.executable, str(ROOT / 'scripts/analysis/restore-history-test-inputs.py'),
               '--snapshot', SNAPSHOT, '--map-root-prefix', '.', '--report', str(report), '--run-cwd', str(ROOT), '--retire-after-run']
    for map_id in map_ids:
        command.extend(['--map-id', map_id])
    command.extend(['--run', *args.run])
    result = subprocess.run(command, cwd=ROOT,
                            env={**os.environ, 'GREEN_CIRCLE_TEST_PARSER53_INPUTS': str(descriptor_path),
                                 'GREEN_CIRCLE_TEST_WORKSPACE_ROOT': str(owner)},
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    return result.returncode


if __name__ == '__main__':
    sys.exit(main())
