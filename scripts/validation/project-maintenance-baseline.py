"""Read-only inventory. Outputs are confined to the requested audit directory."""
import argparse
import collections
import datetime
import gzip
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
out = args.output.resolve()
out.relative_to(root)
out.mkdir(parents=True, exist_ok=True)
def save(name, value):
    (out / name).write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')
def sha(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()
files, errors, links = [], [], []
sizes, counts = collections.Counter(), collections.Counter()
scan_root = Path('\\\\?\\' + str(root)) if os.name == 'nt' else root
for base, folders, names in os.walk(scan_root, followlinks=False, onerror=lambda e: errors.append(str(e))):
    folder = Path(base)
    for name in list(folders):
        target = folder / name
        if target.is_symlink() or (os.name == 'nt' and target.is_junction()):
            links.append(target.relative_to(scan_root).as_posix())
            folders.remove(name)
        elif target.name in {'.git', '.agents', '.codex', 'private-tests', 'native', 'beastmaster-skill-lock'} or 'beastmaster' in target.name.lower():
            # Protected private material is excluded from content/size analysis.
            links.append({'excludedProtectedPath': target.relative_to(scan_root).as_posix()})
            folders.remove(name)
    for name in names:
        file = folder / name
        rel = file.relative_to(scan_root).as_posix()
        if 'beastmaster' in rel.lower():
            continue
        try:
            info = file.lstat()
            if file.is_symlink() or getattr(info, 'st_file_attributes', 0) & 0x400:
                links.append(rel)
                continue
            record = {'path': rel, 'bytes': info.st_size, 'mtimeNs': info.st_mtime_ns}
            if rel.startswith(('src/', 'config/', 'scripts/', 'tools/')) or rel.endswith(('.db', '.w3x', '.w3m')) or '/' not in rel:
                record['sha256'] = sha(file)
            files.append(record)
            key = rel.split('/')[0]
            sizes[key] += info.st_size
            counts[key] += 1
        except OSError as e:
            errors.append({'path': rel, 'error': str(e)})
with gzip.open(out / 'files.json.gz', 'wt', encoding='utf-8') as stream:
    json.dump(files, stream, ensure_ascii=False)
save('inventory.json', {'timeUtc': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'scope': 'Inventory excludes protected private material and git internals; not a deletion allowlist', 'fileCount': len(files), 'bytes': sum(sizes.values()), 'majorDirectories': [{'path': p, 'bytes': n, 'files': counts[p]} for p,n in sizes.most_common()], 'largestFiles': sorted(files, key=lambda f:f['bytes'], reverse=True)[:30], 'errors': errors, 'excludedOrLinks': links})
status = subprocess.check_output(['git','status','--porcelain=v1','--untracked-files=all'], cwd=root).decode('utf-8')
(out/'git-status.txt').write_text(status, encoding='utf-8')
db_path = root/'app_data/database/green-circle.db'
db = sqlite3.connect(db_path.as_uri()+'?mode=ro', uri=True)
db.row_factory = sqlite3.Row
try:
    tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
    maps = [dict(r) for r in db.execute('SELECT * FROM maps')]
    save('database.json', {'sha256': sha(db_path), 'quickCheck': [r[0] for r in db.execute('PRAGMA quick_check')], 'tables': {t:db.execute('SELECT count(*) FROM "'+t.replace('"','""')+'"').fetchone()[0] for t in tables}, 'maps': maps})
finally:
    db.close()
source = [f for f in files if f['path'].startswith('src/') and f['path'].endswith(('.ts','.tsx','.css'))]
save('source-size.json', sorted(source,key=lambda f:f['bytes'],reverse=True)[:40])
print(json.dumps({'files': len(files), 'bytes': sum(sizes.values()), 'errors': len(errors), 'maps': len(maps)}, ensure_ascii=False))
