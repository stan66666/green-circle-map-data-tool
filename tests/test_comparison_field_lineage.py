import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from build_player_tower_modules import _tower_database_module


class ComparisonFieldLineageTests(unittest.TestCase):
    def module(self, values, cooldown='1秒'):
        return _tower_database_module('a' * 64, 'hero',
            {'tower_id': 'h001', 'skills': [{'skill_key': 'A001', 'name': '测试技能'}]},
            {'skills': [{'skill_key': 'A001', 'fields': {
                'cooldown': cooldown, **{f'ability:A001:value.{k}': v for k,v in values.items()}}}]})

    def test_placeholder_cooldown_is_retained_without_crash_or_invented_binding(self):
        row = self.module({'Cool1': '-'})['skills'][0]
        self.assertNotIn('field_lineage', row)
        self.assertEqual(row['abilities'][0]['raw_values']['Cool1'], '-')

    def test_uniform_levels_are_complete_bound_aggregate_but_mixed_levels_are_not(self):
        row = self.module({'Cool1': '1.0', 'Cool2': '1.0'})['skills'][0]
        self.assertEqual(row['field_lineage']['cooldown']['engineFields'], ['Cool1', 'Cool2'])
        self.assertNotIn('field_lineage', self.module({'Cool1': '1.0', 'Cool2': '5.0'})['skills'][0])
