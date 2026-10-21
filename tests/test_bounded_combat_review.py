import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

from exact_map_test_inputs import ENVIRONMENT, _reject_user_map_path, exact_raw

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from bounded_combat_review import load_bounded_combat_review
from build_player_tower_modules import _tower_database_module
from mammoth_damage_text import resolve_mammoth_damage

IDENTITY='79e24fd893c8a745b986924be355a05407eb9d57ad1404082787a23bbd66cdbf'
RAW=exact_raw('V9.0.4', (
    'war3map.j', 'Units__UnitAbilities.slk', 'Units__AbilityData.slk',
    'Units__CampaignUnitStrings.txt', 'Units__CampaignAbilityStrings.txt',
))

class BoundedCombatReviewTests(unittest.TestCase):
    def test_explicit_input_is_required_and_user_library_is_rejected(self):
        with patch.dict(os.environ, {ENVIRONMENT: ''}):
            with self.assertRaisesRegex(AssertionError, 'Set GREEN_CIRCLE_EXACT_TEST_INPUTS'):
                exact_raw('V9.0.4', ('war3map.j',))
        with self.assertRaisesRegex(AssertionError, 'must not read app_data/maps'):
            _reject_user_map_path(ROOT/'app_data/maps/any-id/artifacts/raw')

    def test_alias_resolving_to_user_library_is_rejected(self):
        alias = ROOT/'.packaging/exact-input-alias-case'
        formal = ROOT/'app_data/maps'
        original_resolve = Path.resolve

        def resolve(value, strict=False):
            if value == alias:
                return formal/'any-id/artifacts/raw'
            if value == formal:
                return formal
            return original_resolve(value, strict=strict)

        with patch.object(Path, 'resolve', resolve):
            with self.assertRaisesRegex(AssertionError, 'aliases app_data/maps'):
                _reject_user_map_path(alias)

    def test_different_original_or_member_bytes_cannot_supply_exact_input(self):
        manifest = json.loads(Path(os.environ[ENVIRONMENT]).read_text(encoding='utf-8-sig'))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            changed = root/'inputs.json'
            changed.write_text(json.dumps({'versions': {'V8.7.9': manifest['versions']['V9.0.4']}}), encoding='utf-8')
            with patch.dict(os.environ, {ENVIRONMENT: str(changed)}):
                with self.assertRaisesRegex(AssertionError, 'identity mismatch for V8.7.9'):
                    exact_raw('V8.7.9', ('war3map.j',))
            (root/'war3map.j').write_bytes(b'changed source')
            changed.write_text(json.dumps({'versions': {'V9.0.4': {
                'originalPath': manifest['versions']['V9.0.4']['originalPath'],
                'rawDirectory': str(root),
            }}}), encoding='utf-8')
            with patch.dict(os.environ, {ENVIRONMENT: str(changed)}):
                with self.assertRaisesRegex(AssertionError, 'Original member bytes mismatch'):
                    exact_raw('V9.0.4', ('war3map.j',))

    def test_exact_source_restores_local_formulas_without_false_note_changes(self):
        rules=load_bounded_combat_review(RAW,IDENTITY)
        self.assertEqual(set(rules),{'A0M8','A0MA','A0KQ','A06W'})
        self.assertEqual(rules['A0MA']['_formula_coverage']['model']['factor'],240)
        self.assertEqual(rules['A0M8']['_formula_coverage']['model']['factor'],150)
        self.assertIn('× 240 ×',rules['A0MA']['_reviewed_fields']['damage'])
        self.assertTrue(rules['A0KQ']['_formula_coverage']['remainingUnknowns'])
        self.assertIn('原生含义尚未核实',rules['A0KQ']['_reviewed_fields']['damage'])
        self.assertIn('缓存更新之前',rules['A06W']['_reviewed_fields']['damage'])
        previous=(exact_raw('V9.0.3', ('war3map.j',))/'war3map.j').read_text(encoding='utf-8')
        previous_values=resolve_mammoth_damage(previous)
        self.assertEqual(rules['A0M8']['_reviewed_fields']['damage'],previous_values['A0M8']['text'])
        self.assertEqual(rules['A0MA']['_reviewed_fields']['damage'],previous_values['A0MA']['text'])

    def test_original_identity_and_every_raw_dependency_are_required(self):
        self.assertEqual(load_bounded_combat_review(RAW,'0'*64),{})
        registry=json.loads((ROOT/'tools/data/bounded-combat-reviews.json').read_text(encoding='utf-8'))
        dependencies=registry['maps'][IDENTITY]['dependencies']
        for changed in dependencies:
            with self.subTest(member=changed),tempfile.TemporaryDirectory() as directory:
                copied=Path(directory)
                for name in dependencies:shutil.copy2(RAW/name,copied/name)
                with (copied/changed).open('ab') as stream:stream.write(b'\nchanged')
                self.assertEqual(load_bounded_combat_review(copied,IDENTITY),{})

    def test_registry_cannot_override_a_different_tower_or_map_scope(self):
        coverage=load_bounded_combat_review(RAW,IDENTITY)['A0KQ']['_formula_coverage']
        for tower, identity, expected_unknown in [('n00W',IDENTITY,False),('different',IDENTITY,True),('n00W','0'*64,True)]:
            with self.subTest(tower=tower,map=identity):
                profile={'tower_id':tower,'skills':[{'skill_key':'A0KQ','name':'test','descriptions':[]}]}
                evidence={'skills':[{'skill_key':'A0KQ','fields':{'damage':'reviewed local argument'},'formula_coverage':coverage}]}
                result=_tower_database_module(identity,'growth',profile,evidence)['skills'][0]
                self.assertEqual('无法确认' in result['actual_data']['damage'],expected_unknown)
                if not expected_unknown:
                    self.assertTrue(result['needs_manual_review'])
                    self.assertTrue(any('原生命中' in note for note in result['review_notes']))
