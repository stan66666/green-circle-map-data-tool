from contextlib import closing
import json
from pathlib import Path
import sqlite3
import unittest

from tools.verified_tower_damage_text import UNRESOLVED_SKILLS, resolve_verified_tower_damage


ROOT = Path(__file__).resolve().parents[1]


class VerifiedTowerDamageTextTests(unittest.TestCase):
    def test_legacy_global_markers_cannot_certify_any_complete_formula(self):
        with closing(sqlite3.connect(f"file:{(ROOT / 'app_data/database/green-circle.db').as_posix()}?mode=ro", uri=True)) as database:
            database.row_factory = sqlite3.Row
            maps = list(database.execute('SELECT version, data_directory FROM maps'))
        for map_row in maps:
            source = (Path(map_row['data_directory']) / 'artifacts' / 'raw' / 'war3map.j').read_text(
                encoding='utf-8', errors='replace'
            )
            resolved = resolve_verified_tower_damage(source)
            self.assertEqual({}, resolved, map_row['version'])

    def test_read_only_legacy_artifacts_retain_original_formula_evidence(self):
        with closing(sqlite3.connect(f"file:{(ROOT / 'app_data/database/green-circle.db').as_posix()}?mode=ro", uri=True)) as database:
            database.row_factory = sqlite3.Row
            maps = list(database.execute('SELECT version, data_directory FROM maps'))
        for map_row in maps:
            found = set()
            tower_root = Path(map_row['data_directory']) / 'artifacts' / 'tower_database'
            for tower_file in tower_root.glob('*_towers/*.json'):
                tower = json.loads(tower_file.read_text(encoding='utf-8'))
                for skill in tower.get('skills', []):
                    for ability in skill.get('abilities', []):
                        ability_id = ability.get('ability_id')
                        if ability_id not in UNRESOLVED_SKILLS:
                            continue
                        damage = ability.get('actual_data', {}).get('damage', '')
                        self.assertTrue(damage and damage != '未找到', f"{map_row['version']} {ability_id}")
                        self.assertNotIn('待核对', damage, f"{map_row['version']} {ability_id}")
                        found.add(ability_id)
            self.assertEqual(UNRESOLVED_SKILLS, found, map_row['version'])


if __name__ == '__main__':
    unittest.main()
