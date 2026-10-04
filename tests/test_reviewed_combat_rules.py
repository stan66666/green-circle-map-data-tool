import pathlib
import json
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from reviewed_combat_rules import reviewed_combat_rules


class ReviewedCombatRulesTests(unittest.TestCase):
    def test_review_registry_is_bounded_and_arbitrary_aliases_receive_no_invented_fields(self):
        profiles = json.loads((ROOT / 'tools/data/reviewed-combat-rules.json').read_text(encoding='utf-8'))
        self.assertEqual({p['version'] for p in profiles.values()}, {'V9.0.1', 'V9.0.2'})
        for digest, profile in profiles.items():
            self.assertRegex(digest, r'^[a-f0-9]{64}$')
            self.assertEqual(profile['source'], 'war3map.j')
            self.assertIn('各25%', profile['abilities']['A06W']['fields']['attack_type'])
            self.assertTrue(all(row['sourceLines'] for row in profile['abilities'].values()))
            self.assertTrue(all(n > 0 for row in profile['abilities'].values() for n in row['sourceLines']))
        self.assertEqual(reviewed_combat_rules('a9 bl msplash'), {})
