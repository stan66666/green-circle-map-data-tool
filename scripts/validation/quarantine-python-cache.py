"""Move an explicit, hash-pinned bytecode allowlist into recoverable quarantine."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path
import shutil
import stat

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--execute', action='store_true')
args = parser.parse_args()
batch = root / '.packaging/quarantine/2026-10-11-python-cache'
receipt = root / 'docs/audits/project-maintenance-2026-10-11/cleanup.json'
def digest(p):
    with p.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()
def confined(p):
    p.resolve().relative_to(root.resolve())
    for part in [p, *p.parents]:
        if part == root: break
        if part.exists() and (part.is_symlink() or getattr(part.lstat(), 'st_file_attributes', 0) & 0x400):
            raise ValueError('Links/reparse points are not eligible: '+str(part))
items = []
for base in ['tools', 'tests']:
    cache = root / base / '__pycache__'
    if not cache.exists(): continue
    for p in sorted(cache.glob('*.pyc')):
        if 'beastmaster' in p.name.lower(): continue
        source = cache.parent / (p.name.split('.')[0]+'.py')
        if not source.is_file(): continue
        confined(p)
        items.append({'source': p.relative_to(root).as_posix(), 'destination': (batch / p.relative_to(root)).relative_to(root).as_posix(), 'bytes': p.stat().st_size, 'sha256': digest(p), 'regenerableFrom': source.relative_to(root).as_posix(), 'reason': 'CPython bytecode; corresponding source retained; no application data or audit evidence'})
report = {'scope': 'Only individual non-private CPython bytecode files with retained source; no recursive deletion', 'mode': 'execute' if args.execute else 'preview', 'createdAtUtc': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'notBeforePurge': '2026-11-10', 'items': items, 'moved': [], 'bytes': sum(i['bytes'] for i in items)}
receipt.parent.mkdir(parents=True, exist_ok=True)
if receipt.exists() and args.execute:
    previous = json.loads(receipt.read_text(encoding='utf-8'))
    if previous.get('mode') == 'execute': raise ValueError('Existing executed receipt must not be overwritten')
receipt.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
if args.execute:
    for item in items:
        source, destination = root/item['source'], root/item['destination']
        confined(source); confined(destination)
        if destination.exists() or digest(source) != item['sha256']: raise ValueError('Changed source or occupied destination')
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source),str(destination))
        if source.exists() or digest(destination) != item['sha256']: raise ValueError('Move verification failed')
        report['moved'].append(item['source'])
        receipt.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'mode': report['mode'], 'items': len(items), 'moved': len(report['moved']), 'bytes': report['bytes']},ensure_ascii=False))
