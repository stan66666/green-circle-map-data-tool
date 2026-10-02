import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from coverage_ledger import CoverageLedger,active,file_hash
from build_source_inventory import build_source_inventory
from build_coverage_facts import build_coverage_facts
from build_mechanic_facts import build_mechanic_facts
from test_coverage_ledger import mpq_fixture


class MechanicPersistenceTests(unittest.TestCase):
    def setUp(self):
        self.temp=TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.root=Path(self.temp.name)
        source=self.root/'sample.w3x';mpq_fixture(source,script_bytes=b'function F takes unit u returns nothing\ncall BlzSetUnitArmor(u,10)\nendfunction')
        self.directory=self.root/'map';ledger=CoverageLedger(self.directory,source)
        with active(ledger):build_source_inventory(ledger)
        ledger.finish();build_coverage_facts(self.directory)
        self.destination=self.directory/'artifacts/coverage/mechanics'

    def test_original_evidence_unknown_and_gap_immutable_and_cache_reusable(self):
        original={p:file_hash(p) for p in (self.directory/'artifacts/coverage').rglob('*') if p.is_file()}
        first=build_mechanic_facts(self.directory);second=build_mechanic_facts(self.directory)
        self.assertEqual(first,second)
        self.assertTrue(all(file_hash(p)==sha for p,sha in original.items()))
        self.assertEqual(len(list((self.destination/'attempts').glob('*.json'))),2)
        self.assertEqual(len(first['reconciliation']),first['metrics']['unknownCountBefore'])

    def test_failure_not_empty_and_old_archive_preserved(self):
        build_mechanic_facts(self.directory);manifest=json.loads((self.destination/'manifest.json').read_text());archive=self.destination/manifest['graphFile']
        with patch('build_mechanic_facts._build_mechanic_facts',side_effect=ValueError('injected internal exception')):
            with self.assertRaises(ValueError):build_mechanic_facts(self.directory)
        outcome=json.loads((self.destination/'processing.json').read_text())
        self.assertEqual(outcome['status'],'parse_failed');self.assertIsNone(outcome['outputCount'])
        self.assertEqual(file_hash(archive),manifest['sha256'])
        build_mechanic_facts(self.directory)
        self.assertEqual(len(list((self.destination/'attempts').glob('*.json'))),3)

    def test_interruption_records_and_retry_new_id(self):
        with patch('build_mechanic_facts._build_mechanic_facts',side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):build_mechanic_facts(self.directory)
        interrupted=json.loads((self.destination/'processing.json').read_text());self.assertEqual(interrupted['status'],'interrupted')
        build_mechanic_facts(self.directory);success=json.loads((self.destination/'processing.json').read_text())
        self.assertNotEqual(interrupted['attemptId'],success['attemptId'])
        self.assertTrue(any(json.loads(p.read_text())['status']=='interrupted' for p in (self.destination/'attempts').glob('*.json')))

    def test_corrupt_cached_graph_and_bad_unknown_manifest_fail_closed(self):
        build_mechanic_facts(self.directory);m=json.loads((self.destination/'manifest.json').read_text())
        (self.destination/m['graphFile']).write_text('{')
        with self.assertRaises(ValueError):build_mechanic_facts(self.directory)
        self.assertEqual(json.loads((self.destination/'processing.json').read_text())['status'],'parse_failed')
        (self.directory/'artifacts/coverage/facts/manifest.json').write_text('{')
        with self.assertRaises(ValueError):build_mechanic_facts(self.directory)

    def test_disk_write_failure_cannot_report_success(self):
        with patch('build_mechanic_facts.atomic_json',side_effect=OSError('disk full')):
            with self.assertRaises(OSError):build_mechanic_facts(self.directory)
        self.assertFalse((self.destination/'manifest.json').exists())


if __name__=='__main__':unittest.main()
