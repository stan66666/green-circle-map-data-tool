import json
import unittest

from historical_artifact_inputs import historical_artifacts, registered_maps
from tools.verified_tower_damage_text import UNRESOLVED_SKILLS, resolve_verified_tower_damage


class VerifiedTowerDamageTextTests(unittest.TestCase):
    def test_legacy_global_markers_cannot_certify_any_complete_formula(self):
        maps = registered_maps()
        for map_row in maps:
            source = (historical_artifacts(map_row['id']) / 'raw' / 'war3map.j').read_text(
                encoding='utf-8', errors='replace'
            )
            resolved = resolve_verified_tower_damage(source)
            self.assertEqual({}, resolved, map_row['version'])

    def test_read_only_legacy_artifacts_retain_original_formula_evidence(self):
        maps = registered_maps()
        for map_row in maps:
            found = set()
            tower_root = historical_artifacts(map_row['id']) / 'tower_database'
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
