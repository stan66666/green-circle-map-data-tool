"""Read-only inventory/provenance audit; writes only dated audit evidence."""
from pathlib import Path
import collections
import hashlib
import json
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import build_pet_repository as pet_builder


def sha(path):
    return hashlib.file_digest(path.open('rb'), 'sha256').hexdigest()


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def run(output):
    output.mkdir(parents=True, exist_ok=True)
    dbpath = ROOT / 'app_data/database/green-circle.db'
    before = sha(dbpath)
    db = sqlite3.connect(dbpath.as_uri() + '?mode=ro', uri=True)
    db.row_factory = sqlite3.Row
    rows = [dict(r) for r in db.execute('SELECT * FROM maps')]
    result = {'databaseIntegrity': [r[0] for r in db.execute('PRAGMA integrity_check')],
              'foreignKeyViolations': [list(r) for r in db.execute('PRAGMA foreign_key_check')],
              'activeMaps': sum(not r['deleted_at'] for r in rows), 'archivedMaps': sum(bool(r['deleted_at']) for r in rows),
              'versions': [], 'databaseSha256Before': before}
    result['databaseTables'] = {}
    database_ids = {}
    for table in ['growth_towers', 'hero_towers']:
        result['databaseTables'][table] = {'columns': [r['name'] for r in db.execute(f'PRAGMA table_info({table})')],
                                          'count': db.execute(f'SELECT count(*) FROM {table}').fetchone()[0]}
        entries = [dict(r) for r in db.execute(f'SELECT map_id,internal_id,tags FROM {table} WHERE deleted_at IS NULL')]
        result['databaseTables'][table]['classifiedLegacyRows'] = sum('分类塔' in json.loads(e['tags']) for e in entries)
        counts = collections.Counter((e['map_id'], e['internal_id']) for e in entries)
        result['databaseTables'][table]['duplicateMapIds'] = [list(k) for k, count in counts.items() if count > 1]
        result['databaseTables'][table]['orphanMapRows'] = sum(e['map_id'] not in {r['id'] for r in rows} for e in entries)
        database_ids[table] = {r['id']: {e['internal_id'] for e in entries if e['map_id'] == r['id'] and '分类塔' not in json.loads(e['tags'])} for r in rows}
    db.close()
    for row in rows:
        directory = ROOT / 'app_data/maps' / row['id'] / 'artifacts'
        v = {'mapId': row['id'], 'version': row['version'], 'archived': bool(row['deleted_at']),
             'issues': [], 'towerFilesVerified': 0, 'manualSkills': [], 'categories': {}}
        sources = list((directory.parent / 'source').glob('*.w3x'))
        v['sourceHashMatches'] = len(sources) == 1 and sha(sources[0]) == row['file_hash']
        index = read(directory / 'tower_database/index.json')
        for category in ['hero_towers', 'growth_towers', 'classified_towers']:
            entries = index[category]
            ids = [e['tower_id'] for e in entries]
            if category in database_ids and set(ids) != database_ids[category][row['id']]:
                v['issues'].append(f'{category}: database/artifact ID set mismatch')
            if len(ids) != len(set(ids)): v['issues'].append(f'{category}: duplicate IDs')
            profile = collections.Counter()
            for e in entries:
                path = directory / 'tower_database' / e['path']
                if not path.is_file() or sha(path) != e['sha256']:
                    v['issues'].append(f'{category}/{e["tower_id"]}: missing/hash mismatch')
                    continue
                v['towerFilesVerified'] += 1
                module = read(path)
                for skill in module['skills']:
                    profile['skills'] += 1
                    actual = skill.get('actual_data') or {}
                    for field, value in actual.items():
                        if not value or '未找到' in str(value): profile['unknown_' + field] += 1
                    if skill.get('needs_manual_review'):
                        v['manualSkills'].append({'category': category, 'towerId': e['tower_id'],
                            'towerName': module['tower']['tower_name'], 'abilityId': skill.get('skill_id'),
                            'name': skill.get('name'), 'notes': skill.get('review_notes'),
                            'sources': skill.get('sources', []), 'artifact': str(path.relative_to(ROOT))})
            v['categories'][category] = {'count': len(entries), **profile}
        petpath = directory / 'pets/pet_repository.json'
        if not petpath.is_file():
            v['issues'].append('pet repository missing')
        else:
            pets = read(petpath)
            petsout = output / 'pet-rebuild' / row['id']
            pet_builder.build_pet_repository(directory, row['file_hash'], petsout)
            rebuilt = read(petsout / 'pet_repository.json')
            ids = [p['unitId'] for p in pets['pets']]
            missing = []
            for p in pets['pets']:
                for k in ['name', 'unitId', 'skillName', 'ordinaryTalentEffect']:
                    if not p.get(k) or '未找到' in p[k]: missing.append([p['unitId'], k])
                for k, value in p['body'].items():
                    if value is None or value == '' or '未找到' in str(value): missing.append([p['unitId'], 'body.' + k])
                if len(p['candyLevels']) != 4: missing.append([p['unitId'], 'candyLevels'])
            links = [a for p in pets['pets'] for a in p['towerAssociations']]
            v['pets'] = {'count': len(ids), 'duplicateIds': len(ids) - len(set(ids)), 'audit': pets['audit'],
                'mapHashMatches': pets['mapSha256'] == row['file_hash'], 'freshRebuildMatches': pets == rebuilt,
                'missingFields': missing, 'associationCount': len(links),
                'associationWithoutLine': sum(not a.get('sourceLine') and not a.get('source_line') for a in links),
                'associationWithoutTowerId': sum(not a.get('towerId') and not a.get('tower_id') for a in links),
                'petIds': ids, 'sourceFilesExist': all((directory / 'raw' / n).is_file() for n in pets['sourceFiles'])}
            if not v['pets']['freshRebuildMatches']: v['issues'].append('pet current builder differs from saved artifact')
        result['versions'].append(v)
        print(row['version'], 'verified', v['towerFilesVerified'], 'pets', v.get('pets', {}).get('freshRebuildMatches'), flush=True)
    result['databaseSha256After'] = sha(dbpath)
    result['databaseUnchanged'] = before == result['databaseSha256After']
    (output / 'extended_coverage.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf8')
    return result


if __name__ == '__main__':
    run(ROOT / 'docs/audits/project-data-2026-09-08')
