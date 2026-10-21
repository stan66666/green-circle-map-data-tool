"""Explicit archived integration inputs; never fall back to the live library.

The restoration runner verifies archived members against their original receipt.
These checks bind each requested artifact to the restored registration and source.
An archived rule config describes that fixture's epoch, not current compatibility.
"""
import hashlib
import json
import os
from contextlib import closing
from pathlib import Path
import sqlite3
import stat

ROOT = Path(__file__).resolve().parents[1]


def _plain_tree(root):
    for current, directories, files in os.walk(root, followlinks=False):
        for name in [*directories, *files]:
            member = Path(current) / name
            info = member.lstat()
            if info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT or info.st_nlink > 1:
                raise ValueError(f'Linked historical artifact is forbidden: {member}')
            if not member.resolve(strict=True).is_relative_to(root):
                raise ValueError(f'Historical artifact escapes its fixture: {member}')


def _external_path(variable, live_relative, *, directory=False):
    supplied = os.environ.get(variable)
    if not supplied:
        raise ValueError(f'{variable} must explicitly identify restored historical test inputs')
    path = Path(supplied).resolve(strict=True)
    live = (ROOT / live_relative).resolve()
    if path == live or path.is_relative_to(live) or live.is_relative_to(path):
        raise ValueError('Historical tests must not access the live library, including aliases')
    if directory != path.is_dir():
        raise ValueError(f'Invalid historical input kind: {path}')
    return path


def historical_database_path():
    return _external_path('GREEN_CIRCLE_TEST_DATABASE', 'app_data/database/green-circle.db')


def historical_maps_directory():
    return _external_path('GREEN_CIRCLE_TEST_MAPS', 'app_data/maps', directory=True)


def historical_connection():
    return sqlite3.connect(historical_database_path().as_uri() + '?mode=ro', uri=True)


def registered_maps():
    with closing(historical_connection()) as database:
        database.row_factory = sqlite3.Row
        rows = [dict(row) for row in database.execute('SELECT * FROM maps ORDER BY id')]
    if not rows:
        raise ValueError('Historical input database is empty; an empty loop is not validation')
    return rows


def _historical_input(map_id):
    rows = [row for row in registered_maps() if row['id'] == map_id]
    if len(rows) != 1:
        raise ValueError(f'Historical map registration missing: {map_id}')
    row = rows[0]
    root = historical_maps_directory()
    directory = (root / map_id).resolve(strict=True)
    if not directory.is_relative_to(root) or directory == root:
        raise ValueError('Historical map path escapes its input directory')
    artifacts = directory / 'artifacts'
    if artifacts.resolve(strict=True) != artifacts or artifacts.is_symlink():
        raise ValueError('Linked artifact roots are forbidden')
    _plain_tree(artifacts)
    manifest = json.loads((artifacts / 'manifest.json').read_text(encoding='utf-8-sig'))
    if manifest['mapId'] != map_id or manifest['mapSha256'] != row['file_hash']:
        raise ValueError(f'Historical artifact identity mismatch: {map_id}')
    source = Path(row['file_path']).resolve(strict=True)
    if source.is_relative_to((ROOT / 'app_data').resolve()):
        raise ValueError('Historical originals must not come from the live application data')
    if hashlib.sha256(source.read_bytes()).hexdigest() != row['file_hash']:
        raise ValueError(f'Historical original source identity mismatch: {map_id}')
    return artifacts, source


def historical_artifacts(map_id):
    return _historical_input(map_id)[0]


def historical_original(map_id):
    """Read the exact registered original after checking its archived artifacts."""
    return _historical_input(map_id)[1]


def historical_rule_config():
    root = _external_path('GREEN_CIRCLE_HISTORICAL_RULE_ROOT', 'app_data', directory=True)
    config = json.loads((root / 'config/map-parser.json').read_text(encoding='utf-8-sig'))
    if not isinstance(config.get('parserVersion'), str):
        raise ValueError('Missing archived parser version')
    return config
