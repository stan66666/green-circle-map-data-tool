import struct
import sys
import unittest
import json
import sqlite3
import hashlib
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from verified_tower_damage_text import resolve_verified_tower_damage
from build_monster_repository import capture_eligibility, build_pet_basic_attack_audit
from build_common_fact_layer import GraphBuilder, load_tower_modules, load_monsters, load_pets
from skill_source_decisions import apply_source_decisions, THUNDER_CLAP_SCRIPT_FINGERPRINT
from import_map_version import read_map_info
from analyze_w3x import read_c_string
from historical_artifact_inputs import historical_artifacts, historical_connection


class Phase1Contracts(unittest.TestCase):
    def test_unit_form_raw_leaves_have_separate_canonical_lineage(self):
        builder = GraphBuilder('a' * 64)
        builder.add_entity('unit:hID1', kind='unit', native_id='hID1', name='test')
        builder.add_entity('artifact:test', kind='source_artifact', native_id='tower_database/growth/hID1.json', name='test')
        for field in ['unit.weapon_type', 'unit.form:hID5:weapon_type']:
            builder.add_fact(subject_kind='entity', subject_id='unit:hID1', field_path=f'tower.actual.{field}', value='msplash')
            builder.add_fact(subject_kind='entity', subject_id='artifact:test', field_path=f'artifact.raw/tower/actual_fields/{field}', value='msplash')
        facts = {fact['fieldPath']: fact for fact in builder.document()['facts']}
        events = []
        for field in ['unit.weapon_type', 'unit.form:hID5:weapon_type']:
            canonical = facts[f'tower.actual.{field}']
            raw = facts[f'artifact.raw/tower/actual_fields/{field}']
            self.assertEqual(raw['lineage']['semanticEventId'], canonical['lineage']['semanticEventId'])
            self.assertEqual(raw['lineage']['role'], 'raw')
            events.append(canonical['lineage']['semanticEventId'])
        self.assertNotEqual(*events)

    def test_flat_empty_observations_remain_distinct_from_missing(self):
        builder = GraphBuilder('a' * 64)
        builder.add_entity('unit:test', kind='unit', native_id='test', name='test')
        for name, value in [('object', {}), ('array', []), ('text', ''), ('null', None), ('zero', 0)]:
            builder.add_flat_facts(subject_kind='entity', subject_id='unit:test', prefix=name, value=value)
        facts = {fact['fieldPath']: fact for fact in builder.document()['facts']}
        self.assertEqual(set(facts), {'object', 'array', 'text', 'null', 'zero'})
        self.assertEqual(facts['object']['value'], {})
        self.assertEqual(facts['zero']['value'], 0)
        self.assertNotEqual(facts['null']['knowledgeState'], facts['object']['knowledgeState'])

    def test_sparse_global_markers_never_certify_a_complete_formula(self):
        self.assertEqual(resolve_verified_tower_damage('$6E303634 GetHeroStatBJ(bj_HEROSTAT_AGI *120) I2R(Jv*50)'), {})

    def test_rawcode_does_not_override_current_attack_chain(self):
        forms = [{'slot': 1, 'interval': '1', 'targets': 'ground', 'enabledState': '原始状态已启用'}]
        result = build_pet_basic_attack_audit({}, forms, {}, [], [], 'even')
        self.assertEqual(result['status'], 'attacks')
        self.assertFalse(result['manualConfirmed'])

    def test_missing_level_is_unknown_not_capture_true_or_false(self):
        self.assertIsNone(capture_eligibility('even', {})['eligible'])

    def test_canonical_names_do_not_depend_on_loader_order(self):
        def build(names):
            builder = GraphBuilder('a' * 64)
            for name in names:
                builder.add_entity('ability:A0A9', kind='ability', native_id='A0A9', name=name)
            return builder.document()
        self.assertEqual(build(['天赋：无视粉碎', '粉碎（分裂）']), build(['粉碎（分裂）', '天赋：无视粉碎']))

    def test_w3i_header_precedes_title(self):
        class Analyzer:
            read_c_string = staticmethod(read_c_string)
            parse_wts = staticmethod(lambda data: {})
        class Archive:
            def read_file(self, name):
                return (struct.pack('<III', 25, 1, 6061) + '绿色循环圈 V9.0.2\0作者\0描述\0建议\0'.encode()) if name == 'war3map.w3i' else None
        result = read_map_info(Analyzer(), Archive(), Path('map.w3x'))
        self.assertEqual(result['detected_version'], '9.0.2')
        self.assertEqual(result['map_author'], '作者')

    def test_matching_script_is_not_permission_to_extend_manual_scope(self):
        record = {'skill_id': 'A06W', 'actual_data': {'resource_cost': '7点魔法'},
                  'comparison_fields': {'script.fingerprint': THUNDER_CLAP_SCRIPT_FINGERPRINT},
                  'abilities': [], 'review_notes': [], 'unresolved_fields': []}
        apply_source_decisions(record, 'n00W', 'b' * 64, lambda *args: {}, 'V99.0.0')
        self.assertEqual(record['actual_data']['resource_cost'], '7点魔法')
        self.assertFalse(record['manual_decision_overlay']['applied'])

    def test_actual_canonical_graph_is_independent_of_domain_loader_order(self):
        root = Path(__file__).resolve().parents[1]
        with closing(historical_connection()) as db:
            row = db.execute('SELECT file_hash, id FROM maps WHERE version = ?', ('V9.0.1',)).fetchone()
        self.assertIsNotNone(row, 'The exact V9.0.1 historical registration is required')
        artifact_root = historical_artifacts(row[1])
        digests = []
        for loaders in [(load_tower_modules, load_monsters, load_pets), (load_pets, load_monsters, load_tower_modules)]:
            builder = GraphBuilder(row[0])
            for loader in loaders:
                loader(builder, artifact_root, row[0])
            serialized = json.dumps(builder.document(), sort_keys=True, ensure_ascii=False).encode()
            digests.append(hashlib.sha256(serialized).hexdigest())
        self.assertEqual(*digests)


if __name__ == '__main__':
    unittest.main()
