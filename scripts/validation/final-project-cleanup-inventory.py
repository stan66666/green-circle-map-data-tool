"""Read-only whole-project inventory, including Windows extended-length paths."""
import collections
import gzip
import json
import os
import sys
from pathlib import Path
from datetime import datetime, timezone

root = Path.cwd().resolve()
scan_root = Path('\\\\?\\' + str(root)) if os.name == 'nt' else root
out = root / '.packaging/cleanup-final-20261004'
out.mkdir(parents=True, exist_ok=True)
stage = sys.argv[1] if len(sys.argv) > 1 else 'before'
assert stage in {'before', 'after'}
files = []
sizes = collections.Counter()
counts = collections.Counter()
links = []
errors = []
directories = []
for base, folders, names in os.walk(scan_root, followlinks=False, onerror=lambda e: errors.append(str(e))):
    folder = Path(base)
    directories.append(folder.relative_to(scan_root).as_posix())
    for name in list(folders):
        target = folder / name
        if target.is_symlink() or (os.name == 'nt' and target.is_junction()):
            links.append(target.relative_to(scan_root).as_posix())
            folders.remove(name)
    for name in names:
        file = folder / name
        try:
            info = file.stat()
            rel = file.relative_to(scan_root).as_posix()
            files.append({'path': rel, 'bytes': info.st_size, 'mtime': info.st_mtime})
            ancestor = file.parent
            while True:
                key = ancestor.relative_to(scan_root).as_posix()
                sizes[key] += info.st_size
                counts[key] += 1
                if ancestor == scan_root:
                    break
                ancestor = ancestor.parent
        except OSError as error:
            errors.append({'path': file.relative_to(scan_root).as_posix(), 'error': str(error)})
ranking = [{'path': key, 'bytes': value, 'files': counts[key]} for key, value in sizes.most_common() if key != '.']
report = {'root': str(root), 'scannedAt': datetime.now(timezone.utc).isoformat(), 'totalBytes': sizes['.'], 'totalFiles': len(files), 'totalDirectories': len(directories), 'top30Directories': ranking[:30], 'top50Files': sorted(files, key=lambda item: item['bytes'], reverse=True)[:50], 'majorDirectories': [item for item in ranking if '/' not in item['path']], 'linksNotTraversed': links, 'errors': errors}
for name, value in [(f'inventory-{stage}.json', report), (f'directory-sizes-{stage}.json', ranking)]:
    (out / name).write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')
with gzip.open(out / f'files-{stage}.json.gz', 'wt', encoding='utf-8') as stream:
    json.dump(files, stream, ensure_ascii=False)
print(json.dumps({'bytes': report['totalBytes'], 'files': report['totalFiles'], 'scanErrors': len(errors), 'major': report['majorDirectories'], 'topDirectories': ranking[:15]}, ensure_ascii=True))
