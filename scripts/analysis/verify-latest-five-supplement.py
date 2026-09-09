"""Verify the bounded September supplement against real map artifacts (read-only)."""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import reparse_history as history
import audit_project_data_completeness as coverage


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def verify(map_root, output, baseline_root=None):
    maps = history.inventory(5)
    versions = []
    for row in maps:
        root = map_root / row['id'] / 'artifacts'
        manifest = read(root / 'manifest.json')
        assert manifest['parserVersion'] == '44'
        assert manifest['mapSha256'] == row['file_hash']
        database = root / 'tower_database'
        index = read(database / 'index.json')
        for category in ('hero_towers', 'growth_towers', 'classified_towers'):
            assert len({x['tower_id'] for x in index[category]}) == len(index[category])
            for entry in index[category]:
                assert history.parser.file_sha256(database / entry['path']) == entry['sha256']
        alchemist = read(database / 'hero_towers/h05X.json')
        costs = {s['skill_id']: s['actual_data']['resource_cost'] for s in alchemist['skills'] if s['skill_id'] in {'A0N8', 'A0N9', 'A0NA', 'A0NC'}}
        assert len(costs) == 4 and all('关闭：0点魔法' in value for value in costs.values())
        profiles = read(root / 'player_profiles/player_profiles.json')
        hero = next(t for t in profiles['hero_towers'] if t['tower_id'] == 'h05X')
        assert sum(any(r['key'] == 'button-state-cost' for r in s.get('detail_rows', [])) for s in hero['skills']) == 4
        classified_details = {}
        for unit_id in ('h00N', 'h03T'):
            document = read(database / f'classified_towers/{unit_id}.json')
            details = [d for s in document['skills'] for d in s.get('detail_rows', [])]
            assert any('伤害来源对照' in d['label'] for d in details)
            assert any(s['needs_manual_review'] for s in document['skills'])
            if unit_id == 'h03T':
                assert any('整数商' in d['value'] for d in details)
            classified_details[unit_id] = details
        pets = read(root / 'pets/pet_repository.json')
        assert pets['mapSha256'] == row['file_hash']
        assert len(pets['pets']) == len({p['unitId'] for p in pets['pets']}) == 14
        branches = [b for p in pets['pets'] for b in p.get('skillBranches', [])]
        assert {b['abilityId'] for b in branches} == {'A0RF', 'A0RL', 'A0RM', 'A0RN', 'A0SA', 'A0U6'}
        source_cache = {}
        for branch in branches:
            assert len(branch['candyLevels']) == 4
            assert '未找到' not in branch['ordinaryTalentEffect']
            assert all('未找到' not in level['effect'] for level in branch['candyLevels'])
            assert any(e.get('sourceLine') for e in branch['sourceEvidence'])
            for evidence in branch['sourceEvidence']:
                source = root / evidence['sourceFile']
                assert source.is_file()
                if evidence.get('sourceLine'):
                    if source not in source_cache:
                        source_cache[source] = source.read_text(encoding='utf-8').splitlines()
                    assert source_cache[source][evidence['sourceLine'] - 1] == evidence['text']
        by_id = {b['abilityId']: b for b in branches}
        assert by_id['A0RM']['candyAbilityLevels'] == by_id['A0U6']['candyAbilityLevels'] == [1, 1, 1, 1]
        assert by_id['A0SA']['candyAbilityLevels'] == [2, 3, 4, 5]
        old_root = (baseline_root / row['id'] if baseline_root else Path(row['data_directory'])) / 'artifacts'
        raw_unchanged = all(history.parser.file_sha256(p) == history.parser.file_sha256(old_root / 'raw' / p.name) for p in (root / 'raw').iterdir() if p.is_file())
        assert raw_unchanged
        monster_unchanged = read(root / 'monsters/monster_repository.json') == read(old_root / 'monsters/monster_repository.json')
        assert monster_unchanged
        versions.append({'version': row['version'], 'mapId': row['id'], 'fileModifiedAt': row['file_modified_at'], 'counts': {k: len(index[k]) for k in ('hero_towers', 'growth_towers', 'classified_towers')}, 'pets': pets['audit'], 'costs': costs, 'classifiedDetails': classified_details, 'rawUnchanged': raw_unchanged, 'monsterUnchanged': monster_unchanged})
    old_snapshot = read(ROOT / '.packaging/latest-five-untouched-before.json')
    for map_id, expected in old_snapshot.items():
        folder = ROOT / 'app_data/maps' / map_id
        actual = {str(p.relative_to(folder)): history.parser.file_sha256(p) for p in folder.rglob('*') if p.is_file()}
        assert actual == expected, f'Older version changed: {map_id}'
    output.mkdir(parents=True, exist_ok=True)
    report = {'generatedAt': datetime.now(timezone.utc).isoformat(), 'scope': 'latest-five-by-file-date', 'status': 'PASS', 'olderMapsUnchanged': len(old_snapshot), 'versions': versions}
    (output / 'supplement-verification.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'status': 'PASS', 'versions': [r['version'] for r in versions], 'olderMapsUnchanged': len(old_snapshot)}, ensure_ascii=False))


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--maps-root', type=Path, required=True)
    args.add_argument('--output', type=Path, required=True)
    args.add_argument('--baseline-root', type=Path)
    options = args.parse_args()
    verify(options.maps_root.resolve(), options.output.resolve(), options.baseline_root.resolve() if options.baseline_root else None)
