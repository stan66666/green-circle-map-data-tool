"""Restore exact published parser-53 historical test members into owned TEMP.

No live database is read or copied. The retained workspace belongs to the final
test runner and must be retired with StorageLifecycle.finish after that run.
"""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import sys
import zipfile

ROOT = Path(os.environ.get('GREEN_CIRCLE_TEST_WORKSPACE_ROOT', Path(__file__).resolve().parents[2])).resolve()
sys.path.insert(0, str(ROOT / 'tools'))
from storage_lifecycle import TaskWorkspace, _filesystem_path, _assert_plain_tree


def digest(path):
    with Path(_filesystem_path(path)).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


COMMON_FACT_MAP_IDS = {'5af54bd3-b387-4ed6-982d-5cc1d3e5d355', '7961faf2-4336-4922-8a3f-540e8a8e1e68'}


def core_member(name, map_id):
    # The original twenty-version content contract rebuilds raw unit catalogs.
    # Do not restore unrelated raw or coverage trees for those checks.
    raw_catalog = (name.startswith('raw/') and (
        name in {f'raw/Units__{part}.slk' for part in (
            'AbilityData', 'UnitUI', 'UnitBalance', 'UnitWeapons', 'UnitAbilities')}
        or name.endswith('.w3a')
        or (Path(name).name.startswith('Units__') and name.endswith(('UnitStrings.txt', 'AbilityStrings.txt')))
    ))
    return (name in {'manifest.json', 'version_info.json', 'monsters/monster_repository.json', 'raw/war3map.j'}
            or name.startswith(('player_profiles/', 'pets/', 'tower_database/', 'announcements/'))
            or (map_id in COMMON_FACT_MAP_IDS and name.startswith('common_facts/'))
            or raw_catalog)


def restore_coverage(source, row, prepared, destination):
    """Reproduce the two exact published compact ledgers, without a full unzip."""
    physical = row['physicalFiles']
    index = dict(schemaVersion=1, sourceSha256=prepared['sourceSha256'], files={})
    restored = {}
    for name, expected in prepared['virtualFiles'].items():
        if not name.startswith('coverage/'):
            continue
        assert not expected['historical'], 'A historical member requires a separate registered archive proof'
        # The compact reader resolves virtual parent directories with native
        # realpath. Reproduce only their layout, never empty evidence files.
        Path(_filesystem_path(destination / name)).parent.mkdir(parents=True, exist_ok=True)
        relative = name[len('coverage/'):]
        compressed = relative != 'manifest.json'
        stored = f"coverage/.store/{expected['sha256']}.gz" if compressed else name
        target = Path(_filesystem_path(destination / stored))
        target.parent.mkdir(parents=True, exist_ok=True)
        raw_hash, size = hashlib.sha256(), 0
        duplicate = target.exists()
        with source.open(f"{row['mapId']}/artifacts/{name}") as stream:
            if duplicate:
                for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                    raw_hash.update(chunk)
                    size += len(chunk)
            else:
                with target.open('xb') as output:
                    encoded = gzip.GzipFile(filename='', mode='wb', compresslevel=6, fileobj=output, mtime=0) if compressed else output
                    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                        raw_hash.update(chunk)
                        size += len(chunk)
                        encoded.write(chunk)
                    if compressed:
                        encoded.close()
        assert size == expected['bytes'] and raw_hash.hexdigest() == expected['sha256'], name
        final = physical[stored]
        assert target.stat().st_size == final['bytes'] and digest(target) == final['sha256'], stored
        restored[stored] = final['sha256']
        if compressed:
            index['files'][relative] = dict(storedPath=f".store/{expected['sha256']}.gz", sha256=expected['sha256'], bytes=size,
                                            compressedSha256=final['sha256'], compressedBytes=final['bytes'])
    marker = Path(_filesystem_path(destination / 'coverage/.storage-index.json'))
    with marker.open('x', encoding='utf-8') as stream:
        stream.write(json.dumps(index, separators=(',', ':')))
    expected = physical['coverage/.storage-index.json']
    assert marker.stat().st_size == expected['bytes'] and digest(marker) == expected['sha256']
    restored['coverage/.storage-index.json'] = expected['sha256']
    return restored


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace-id')
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    report_file = args.report.resolve()
    assert report_file.is_relative_to(ROOT / 'docs/audits') or report_file.is_relative_to(ROOT / '.packaging/audits')
    assert not report_file.exists(), 'Do not overwrite an earlier restoration receipt'
    audit = ROOT / 'docs/audits/data-stage-2026-10-11'
    archive_receipt = json.loads((audit / 'space/staged-archive.json').read_text(encoding='utf-8-sig'))
    publication = json.loads((audit / 'compressed-publication.json').read_text(encoding='utf-8-sig'))
    compact = json.loads((audit / 'compressed-prepared.json').read_text(encoding='utf-8-sig'))
    compact_maps = {row['mapId']: row for row in compact['maps']}
    identities = json.loads((ROOT / '.packaging/audits/empty-five-20261017/retired-map-identities.json').read_text(encoding='utf-8-sig'))
    archive = Path(archive_receipt['archive'])
    assert archive.resolve().is_relative_to(ROOT / '.packaging/rollback')
    assert archive.stat().st_size == archive_receipt['archiveBytes'] and digest(archive) == archive_receipt['archiveSha256']
    published = {row['mapId']: row for row in publication['maps']}
    rows = [row for row in identities['maps'] if row['id'] in published]
    assert len(rows) == len(published) == 20, 'Exact registered published twenty-map range required'
    task = TaskWorkspace(ROOT, 'Exact parser53 published historical core test inputs and frozen rule sources', args.workspace_id)
    out = task.path
    maps = out / 'maps'
    capsule = out / 'runtime53'
    files = {}
    origins = []
    try:
        with zipfile.ZipFile(archive) as source:
            assert len(source.infolist()) == archive_receipt['fileCount']
            for row in rows:
                map_id = row['id']
                physical = published[map_id]['physicalFiles']
                for name, expected in physical.items():
                    if not core_member(name, map_id):
                        continue
                    member = f'{map_id}/artifacts/{name}'
                    assert member in archive_receipt['files'], 'Required published core member missing from exact staged archive'
                    content = source.read(member)
                    assert len(content) == expected['bytes'] and hashlib.sha256(content).hexdigest() == expected['sha256'], member
                    destination = maps / map_id / 'artifacts' / name
                    target = Path(_filesystem_path(destination))
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(content)
                    files[destination.relative_to(out).as_posix()] = expected['sha256']
                if map_id in COMMON_FACT_MAP_IDS:
                    restored = restore_coverage(source, published[map_id], compact_maps[map_id], maps / map_id / 'artifacts')
                    files.update({f'maps/{map_id}/artifacts/{name}': value for name, value in restored.items()})
                manifest = json.loads(Path(_filesystem_path(maps / map_id / 'artifacts/manifest.json')).read_text(encoding='utf-8-sig'))
                assert manifest['parserVersion'] == '53' and manifest['mapId'] == map_id and manifest['mapSha256'] == row['file_hash']
                assert manifest['snapshotIdentity']['sourceSha256'] == row['file_hash']
                origin = next(origin for origin in identities['origins'] if origin['mapId'] == map_id)
                original = Path(origin['external'])
                assert original.is_file() and digest(original) == row['file_hash']
                destination = maps / map_id / 'source' / Path(row['repository_file_path']).name
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(original.read_bytes())
                files[destination.relative_to(out).as_posix()] = row['file_hash']
                origins.append(dict(mapId=map_id, version=row['version'], external=str(original), sourceSha256=row['file_hash'], manifestSha256=physical['manifest.json']['sha256']))
            rule_names = [name for name in archive_receipt['files'] if name.startswith('rule-sources/')]
            assert len(rule_names) == 99
            for name in rule_names:
                expected = archive_receipt['files'][name]
                content = source.read(name)
                assert len(content) == expected['bytes'] and hashlib.sha256(content).hexdigest() == expected['sha256'], name
                destination = capsule / name[len('rule-sources/'):]
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(content)
                files[destination.relative_to(out).as_posix()] = expected['sha256']
        # A recorded historical read helper is required by the archived runtime
        # imports; current versions import newer symbols absent in the99 rules.
        reader = json.loads((audit / 'reader-maintenance.json').read_text(encoding='utf-8-sig'))
        name = 'src/modules/maps/services/source-field-witness.ts'
        expected = reader['fieldContextReview']['beforeFiles'][name]
        recovery = ROOT / '.packaging/rollback/data-stage-2026-10-11/reader-performance-before.zip'
        with zipfile.ZipFile(recovery) as archive_source:
            content = archive_source.read(expected['recoveryMember'])
        assert len(content) == expected['bytes'] and hashlib.sha256(content).hexdigest() == expected['sha256']
        destination = out / 'host53' / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(content)
        files[destination.relative_to(out).as_posix()] = expected['sha256']
        host_receipt = dict(scope='Exact recorded historical read helper, separate from the99 immutable rule inputs', archive=str(recovery),
                            archiveSha256=digest(recovery), files={name: expected})
        (out / 'host53/sources.json').write_text(json.dumps(host_receipt, indent=2) + '\n', encoding='utf-8')
        database_path = out / 'history53.db'
        database = sqlite3.connect(database_path)
        try:
            database.execute('PRAGMA foreign_keys=ON')
            for name in ['map_series', 'maps']:
                database.execute(next(row['sql'] for row in identities['schema'] if row['name'] == name))
            for series in identities['map_series']:
                if any(row['series_id'] == series['id'] for row in rows):
                    database.execute('INSERT INTO map_series (' + ','.join(series) + ') VALUES (' + ','.join('?' for _ in series) + ')', list(series.values()))
            for row in rows:
                original = next(origin['external'] for origin in identities['origins'] if origin['mapId'] == row['id'])
                destination = maps / row['id'] / 'source' / Path(row['repository_file_path']).name
                record = {**row, 'file_path': original, 'repository_file_path': str(destination), 'data_directory': str(maps / row['id'])}
                database.execute('INSERT INTO maps (' + ','.join(record) + ') VALUES (' + ','.join('?' for _ in record) + ')', list(record.values()))
            database.commit()
        finally:
            database.close()
        os.chmod(database_path, stat.S_IREAD)
        _assert_plain_tree(out)
        report = dict(schemaVersion=1, status='READY_EXACT_53_INPUTS_NOT_TEST_PASS', workspaceId=task.workspace_id,
                      workspacePath=str(out), databasePath=str(database_path), databaseSha256=digest(database_path),
                      mapsDirectory=str(maps), runtime53=str(capsule), archive=str(archive), archiveSha256=archive_receipt['archiveSha256'],
                      publicationReceiptSha256=digest(audit / 'compressed-publication.json'), maps=origins, files=files,
                      scope='Published parser53 historical members, with complete compact coverage/commonfacts for the V8.7.9 to V8.8.1 entry contract only; no current-parser certification',
                      cleanup='After all consumers stop, call StorageLifecycle(ROOT).finish(workspaceId, succeeded=True); do not delete other workspaces')
        descriptor = out / 'inputs.json'
        descriptor.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        report_file.parent.mkdir(parents=True, exist_ok=True)
        report_file.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(json.dumps({key: report[key] for key in ['status', 'workspaceId', 'workspacePath', 'databasePath', 'mapsDirectory', 'runtime53']}, ensure_ascii=False), flush=True)
    except BaseException:
        task.finish(succeeded=False)
        raise


if __name__ == '__main__':
    main()
