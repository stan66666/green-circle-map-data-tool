import os
import hashlib
import json
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import historical_artifact_inputs as inputs


class HistoricalArtifactInputBoundaries(unittest.TestCase):
    def test_missing_explicit_inputs_fail_without_live_fallback(self):
        with patch.dict(os.environ, {}, clear=True):
            for reader in (inputs.historical_database_path, inputs.historical_maps_directory,
                           inputs.historical_rule_config):
                with self.assertRaises(ValueError):
                    reader()
            with self.assertRaisesRegex(ValueError, 'GREEN_CIRCLE_TEST_DATABASE'):
                inputs.historical_original('missing-map')

    def test_live_database_and_maps_are_rejected_before_opening(self):
        # The guard resolves even nonexistent paths before checking their kind.
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'app_data/database').mkdir(parents=True)
            (root / 'app_data/maps').mkdir()
            database = root / 'app_data/database/green-circle.db'
            database.write_bytes(b'not a SQLite database; it must never be opened')
            with patch.object(inputs, 'ROOT', root), patch.dict(os.environ, {
                'GREEN_CIRCLE_TEST_DATABASE': str(database),
                'GREEN_CIRCLE_TEST_MAPS': str(root / 'app_data/maps'),
            }):
                with self.assertRaises(ValueError):
                    inputs.historical_connection()
                with self.assertRaises(ValueError):
                    inputs.historical_maps_directory()

    def test_empty_historical_registration_is_not_a_passing_loop(self):
        with tempfile.TemporaryDirectory() as folder:
            database = Path(folder) / 'history.db'
            with closing(sqlite3.connect(database)) as db:
                db.execute('CREATE TABLE maps (id TEXT)')
                db.commit()
            with patch.dict(os.environ, {'GREEN_CIRCLE_TEST_DATABASE': str(database)}):
                with self.assertRaisesRegex(ValueError, 'empty'):
                    inputs.registered_maps()

    def test_historical_database_connection_is_read_only(self):
        with tempfile.TemporaryDirectory() as folder:
            database = Path(folder) / 'history.db'
            with closing(sqlite3.connect(database)) as db:
                db.execute('CREATE TABLE maps (id TEXT)')
                db.execute("INSERT INTO maps VALUES ('one')")
                db.commit()
            before = database.read_bytes()
            with patch.dict(os.environ, {'GREEN_CIRCLE_TEST_DATABASE': str(database)}):
                db = inputs.historical_connection()
                try:
                    self.assertEqual(db.execute('SELECT id FROM maps').fetchone()[0], 'one')
                    with self.assertRaises(sqlite3.OperationalError):
                        db.execute('DELETE FROM maps')
                finally:
                    db.close()
            self.assertEqual(database.read_bytes(), before)

    def test_linked_artifact_member_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / 'outside.json'
            source.write_text('{}', encoding='utf-8')
            artifacts = root / 'artifacts'
            artifacts.mkdir()
            os.link(source, artifacts / 'manifest.json')
            with self.assertRaisesRegex(ValueError, 'Linked'):
                inputs._plain_tree(artifacts)

    def test_registered_original_requires_matching_source_and_artifact_identity(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / 'original.w3x'
            source.write_bytes(b'explicit original map fixture')
            digest = hashlib.sha256(source.read_bytes()).hexdigest()
            database = root / 'history.db'
            with closing(sqlite3.connect(database)) as db:
                db.execute('CREATE TABLE maps (id TEXT, file_hash TEXT, file_path TEXT)')
                db.execute('INSERT INTO maps VALUES (?, ?, ?)', ('one', digest, str(source)))
                db.commit()
            artifacts = root / 'maps/one/artifacts'
            artifacts.mkdir(parents=True)
            manifest = artifacts / 'manifest.json'
            manifest.write_text(json.dumps({'mapId': 'one', 'mapSha256': digest}), encoding='utf-8')
            with patch.dict(os.environ, {
                'GREEN_CIRCLE_TEST_DATABASE': str(database),
                'GREEN_CIRCLE_TEST_MAPS': str(root / 'maps'),
            }):
                self.assertEqual(inputs.historical_original('one'), source.resolve())
                with self.assertRaisesRegex(ValueError, 'registration missing'):
                    inputs.historical_original('absent')
                manifest.write_text(json.dumps({'mapId': 'one', 'mapSha256': '0' * 64}), encoding='utf-8')
                with self.assertRaisesRegex(ValueError, 'artifact identity mismatch'):
                    inputs.historical_original('one')
                manifest.write_text(json.dumps({'mapId': 'one', 'mapSha256': digest}), encoding='utf-8')
                source.write_bytes(b'different map; same filename')
                with self.assertRaisesRegex(ValueError, 'original source identity mismatch'):
                    inputs.historical_original('one')


if __name__ == '__main__':
    unittest.main()
