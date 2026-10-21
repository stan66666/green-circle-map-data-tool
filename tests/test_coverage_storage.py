import copy
import gzip
import hashlib
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import coverage_storage as storage
from coverage_ledger import CoverageLedger, active, coverage_available, validate_run, recover_interrupted
from build_source_inventory import build_source_inventory
from build_coverage_facts import build_coverage_facts, evidence_bytes
from build_mechanic_facts import build_mechanic_facts, _build_mechanic_facts
from test_coverage_ledger import mpq_fixture


class CompressedCoverageTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name) / 'map'
        source = Path(temporary.name) / 'sample.w3x'
        mpq_fixture(source, script_bytes=b'function F takes unit u returns nothing\ncall BlzSetUnitArmor(u,10)\nendfunction')
        ledger = CoverageLedger(self.directory, source)
        with active(ledger):
            build_source_inventory(ledger)
        ledger.finish()
        self.run = ledger.run
        self.sha = ledger.manifest['sourceSha256']
        self.facts = build_coverage_facts(self.directory)
        self.facts = build_coverage_facts(self.directory, force=True)
        self.mechanics = build_mechanic_facts(self.directory)
        self.root = self.directory / 'artifacts/coverage'
        (self.directory / 'artifacts/manifest.json').write_text(json.dumps({'mapSha256': self.sha}))
        files = [p for p in self.root.rglob('*') if p.is_file() and p != self.root / 'manifest.json']
        (self.root / '.store').mkdir()
        self.index = {'schemaVersion': 1, 'sourceSha256': self.sha, 'files': {}}
        for path in files:
            data = path.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            compressed = gzip.compress(data, mtime=0)
            stored = '.store/' + digest + '.gz'
            (self.root / stored).write_bytes(compressed)
            self.index['files'][path.relative_to(self.root).as_posix()] = {
                'storedPath': stored, 'sha256': digest, 'bytes': len(data),
                'compressedSha256': hashlib.sha256(compressed).hexdigest(), 'compressedBytes': len(compressed)}
        self.save_index()
        for path in files:
            path.unlink()

    def save_index(self):
        storage._index.cache_clear()
        (self.root / '.storage-index.json').write_text(json.dumps(self.index))

    def test_ledger_facts_mechanics_equal_without_expansion(self):
        before = {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        self.assertTrue(coverage_available(self.directory, self.sha))
        self.assertTrue(validate_run(self.directory, self.run)['valid'])
        recover_interrupted(self.directory)
        self.assertEqual(build_coverage_facts(self.directory), self.facts)
        self.assertEqual(_build_mechanic_facts(self.directory), self.mechanics)
        self.assertEqual(before, {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()})

    def test_rebuild_facts_and_mechanics_from_virtual_sources(self):
        # Rebuilding is tested only in this tiny owned fixture, never formal maps.
        rebuilt = build_coverage_facts(self.directory, force=True)
        for key in ('unknownFacts', 'coverageGaps', 'snapshotId', 'sourceSha256'):
            self.assertEqual(rebuilt[key], self.facts[key])
        mechanics = build_mechanic_facts(self.directory, force=True)
        for key in ('staticGraph', 'mechanics', 'reconciliation', 'resolutions'):
            self.assertEqual(mechanics[key], self.mechanics[key])

    def test_reject_source_mismatch_and_unsafe_index(self):
        path = self.run / 'evidence.jsonl'
        self.index['sourceSha256'] = '0' * 64
        self.save_index()
        with self.assertRaisesRegex(ValueError, 'source_mismatch'):
            storage.read_bytes(path)
        self.index['sourceSha256'] = self.sha
        self.index['files']['../escape'] = copy.deepcopy(next(iter(self.index['files'].values())))
        self.save_index()
        with self.assertRaisesRegex(ValueError, 'entry_invalid'):
            storage.read_bytes(path)

    def test_reject_compressed_corruption_and_decoded_hash(self):
        path = self.run / 'evidence.jsonl'
        row = self.index['files'][path.relative_to(self.root).as_posix()]
        stored = self.root / row['storedPath']
        data = stored.read_bytes()
        stored.write_bytes(bytes([data[0] ^ 1]) + data[1:])
        with self.assertRaisesRegex(ValueError, 'compressed_hash'):
            storage.read_bytes(path)
        stored.write_bytes(data)
        row['bytes'] -= 1
        self.save_index()
        with self.assertRaisesRegex(ValueError, 'decoded_integrity'):
            storage.read_bytes(path)

    def test_evidence_range_bounds_and_hash(self):
        rows = [json.loads(line) for line in storage.read_bytes(self.run / 'evidence.jsonl').splitlines()]
        row = next(r for r in rows if '/blobs/' in r['rawBytesRef']['path'])
        self.assertEqual(hashlib.sha256(evidence_bytes(self.directory, row)).hexdigest(), row['rawHash'])
        bad = copy.deepcopy(row)
        bad['rawBytesRef']['start'] = -1
        with self.assertRaisesRegex(ValueError, 'out_of_bounds'):
            evidence_bytes(self.directory, bad)

    def test_original_filename_requires_full_source_hash(self):
        original = self.directory / 'source' / (self.sha + '.w3x')
        renamed = original.with_name('user-map.w3x')
        original.rename(renamed)
        self.assertTrue(coverage_available(self.directory, self.sha))
        renamed.write_bytes(b'wrong map')
        self.assertFalse(coverage_available(self.directory, self.sha))


if __name__ == '__main__':
    unittest.main()
