"""Read the desktop coverage storage format without expanding evidence on disk."""
from __future__ import annotations

import gzip
import hashlib
import io
import json
import re
from functools import lru_cache
from pathlib import Path

LIMIT = 512 * 1024 * 1024
DIGEST = re.compile(r"[a-f0-9]{64}\Z")


def _plain(path):
    if path.resolve() != path.absolute():
        raise ValueError("coverage_storage_path_escape")


@lru_cache(maxsize=24)
def _index(path, stamp):
    _plain(path)
    data = path.read_bytes()
    if len(data) > 16 * 1024 * 1024:
        raise ValueError("coverage_storage_index_bounds")
    index = json.loads(data)
    if (not isinstance(index, dict) or type(index.get('schemaVersion')) is not int or index['schemaVersion'] != 1
            or not isinstance(index.get('sourceSha256'), str) or not DIGEST.fullmatch(index['sourceSha256'])
            or not isinstance(index.get('files'), dict)):
        raise ValueError("coverage_storage_index_invalid")
    for name, row in index['files'].items():
        if (not name or '\\' in name or ':' in name or name.startswith('/')
                or any(p in {'', '.', '..'} for p in name.split('/'))
                or not isinstance(row, dict)
                or not isinstance(row.get('sha256'), str) or not DIGEST.fullmatch(row['sha256'])
                or row.get('storedPath') != '.store/' + row['sha256'] + '.gz'
                or not isinstance(row.get('compressedSha256'), str) or not DIGEST.fullmatch(row['compressedSha256'])
                or any(type(row.get(k)) is not int or not 0 <= row[k] <= LIMIT
                       for k in ('bytes', 'compressedBytes'))):
            raise ValueError("coverage_storage_entry_invalid")
    return index


def _locate(path):
    path = Path(path).absolute()
    root = next((p for p in path.parents if p.name == 'coverage' and p.parent.name == 'artifacts'), None)
    if root is None:
        return None
    marker = root / '.storage-index.json'
    try:
        stat = marker.stat()
    except FileNotFoundError:
        return None
    if stat.st_size > 16 * 1024 * 1024:
        raise ValueError('coverage_storage_index_bounds')
    index = _index(marker, (stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns))
    manifest = root.parent / 'manifest.json'
    _plain(manifest)
    if json.loads(manifest.read_bytes()).get('mapSha256') != index['sourceSha256']:
        raise ValueError('coverage_storage_source_mismatch')
    row = index['files'].get(path.relative_to(root).as_posix())
    if row is None:
        return None
    stored = root / row['storedPath']
    for target in (root, path.parent, stored):
        _plain(target)
    return stored, row


def open_binary(path):
    """Native files take precedence, as in the desktop reader; writes stay native."""
    path = Path(path)
    try:
        return path.open('rb')
    except FileNotFoundError:
        located = _locate(path)
        if located is None:
            raise
    stored, row = located
    if stored.stat().st_size != row['compressedBytes']:
        raise ValueError('coverage_storage_compressed_size')
    compressed = stored.read_bytes()
    if hashlib.sha256(compressed).hexdigest() != row['compressedSha256']:
        raise ValueError('coverage_storage_compressed_hash')
    with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
        decoded = stream.read(row['bytes'] + 1)
    if len(decoded) != row['bytes'] or hashlib.sha256(decoded).hexdigest() != row['sha256']:
        raise ValueError('coverage_storage_decoded_integrity')
    return io.BytesIO(decoded)


def read_bytes(path):
    with open_binary(path) as stream:
        return stream.read()


def read_text(path, encoding='utf-8'):
    return read_bytes(path).decode(encoding)


def is_file(path):
    return Path(path).is_file() or _locate(path) is not None
