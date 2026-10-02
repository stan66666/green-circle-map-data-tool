import json
import hashlib
import sys
import unittest
import struct
import types
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from coverage_ledger import CoverageLedger, active, diagnostic, observed, validate_run, safe_path, recover_interrupted
import analyze_w3x as analyzer
from build_source_inventory import build_source_inventory
from build_coverage_evidence import persist_text


def encrypt_table(data, key):
    seed = 0xEEEEEEEE
    output = bytearray()
    for (plain,) in struct.iter_unpack('<I', data):
        seed = analyzer.u32(seed + analyzer.CRYPT_TABLE[0x400 + (key & 0xFF)])
        output.extend(struct.pack('<I', plain ^ analyzer.u32(key + seed)))
        key = analyzer.u32(((~key << 21) + 0x11111111) | (key >> 11))
        seed = analyzer.u32(plain + seed + (seed << 5) + 3)
    return bytes(output)


def mpq_fixture(path, *, unknown=False, encrypted=False, oversized=False, listfile=False, script_bytes=None):
    members = [('war3map.j' if not unknown else 'future-mechanic.dat', b'// raw\x00\r\n' if script_bytes is None else script_bytes)]
    if listfile:
        members.append(('(listfile)', b'future-mechanic.dat\r\nwar3map.j'))
    table_size = 8
    hashes = [(0,0,0,0,0xFFFFFFFF)] * table_size
    blocks, payload = [], bytearray()
    start = 32 + table_size * 16 + len(members) * 16
    for i,(name,data) in enumerate(members):
        slot = analyzer.mpq_hash(name,0) & (table_size - 1)
        while hashes[slot][-1] != 0xFFFFFFFF:
            slot = (slot+1) & (table_size-1)
        hashes[slot] = (analyzer.mpq_hash(name,1),analyzer.mpq_hash(name,2),0,0,i)
        flags = analyzer.MPQ_FILE_EXISTS | analyzer.MPQ_FILE_SINGLE_UNIT | (analyzer.MPQ_FILE_ENCRYPTED if encrypted else 0)
        blocks.append((start+len(payload),len(data),300*1024*1024 if oversized else len(data),flags))
        payload.extend(data)
    header = struct.pack('<4sIIHHIIII',b'MPQ\x1a',32,start+len(payload),0,3,32,32+table_size*16,table_size,len(blocks))
    ht = b''.join(struct.pack('<IIHHI',*r) for r in hashes)
    bt = b''.join(struct.pack('<IIII',*r) for r in blocks)
    path.write_bytes(header+encrypt_table(ht,analyzer.mpq_hash('(hash table)',3))+encrypt_table(bt,analyzer.mpq_hash('(block table)',3))+payload)


class CoverageLedgerTests(unittest.TestCase):
    def setUp(self):
        self.temporary = TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / "input.w3x"
        self.source.write_bytes(b"raw\x00\r\n\xff")
        self.ledger = CoverageLedger(self.root / "map", self.source)

    def test_bytes_roundtrip_and_legal_empty(self):
        with active(self.ledger):
            self.assertEqual(observed("empty", lambda: []), [])
        self.assertTrue(self.ledger.finish()["valid"])
        row = next(r for r in self.ledger.evidence.values() if r["evidenceKind"] == "stored_bytes")
        ref = row["rawBytesRef"]
        self.assertEqual((self.ledger.map_directory / ref["path"]).read_bytes(), self.source.read_bytes())
        rows = [json.loads(v) for v in (self.ledger.run / "processing_results.jsonl").read_text().splitlines()]
        self.assertTrue(any(r["processorId"] == "empty" and r["status"] == "success" and r["outputCount"] == 0 for r in rows))

    def test_failure_is_not_empty(self):
        with active(self.ledger), self.assertRaises(ValueError):
            observed("broken", lambda: (_ for _ in ()).throw(ValueError("bad format")))
        self.ledger.finish("failed")
        self.assertIn('"parse_failed"', (self.ledger.run / "processing_results.jsonl").read_text())

    def test_path_traversal_bounds_and_disk_failure(self):
        with self.assertRaises(ValueError):
            safe_path(self.root, "../outside")
        with self.assertRaises(ValueError):
            self.ledger.add_reference(self.ledger.members[0], self.ledger.source, 0, 999, "stored_bytes")
        with patch("coverage_ledger.os.fsync", side_effect=OSError("disk full")), self.assertRaises(OSError):
            self.ledger.event("read", "disk", "success")

    def test_interruption_and_truncated_tail(self):
        attempt = self.ledger.event("parse", "stopped", "started")
        with (self.ledger.run / "processing_results.jsonl").open("ab") as stream:
            stream.write(b'{"truncated":')
        recover_interrupted(self.ledger.map_directory)
        recovery = json.loads((self.ledger.run / "recovery.json").read_text())
        self.assertTrue(any(r["attemptId"] == attempt and r["status"] == "interrupted" for r in recovery["results"]))
        self.assertTrue(recovery["journalErrors"])
        self.assertFalse(validate_run(self.ledger.map_directory, self.ledger.run)["valid"])

    def inventory(self, **options):
        source = self.root / 'fixture.w3x'
        mpq_fixture(source, **options)
        ledger = CoverageLedger(self.root / ('map-'+str(len(list(self.root.iterdir())))), source)
        with active(ledger):
            build_source_inventory(ledger)
            persist_text(ledger)
        ledger.finish()
        return ledger

    def test_normal_and_no_listfile(self):
        for has_listfile in (True,False):
            ledger = self.inventory(listfile=has_listfile)
            members = [m for m in ledger.members if m['sourceKind']=='archive_member']
            self.assertTrue(members)
            self.assertTrue(all(m['readStatus']=='read_ok' for m in members))
            self.assertTrue(any(m['sourceKind']=='unclassified_region' for m in ledger.members))

    def test_unknown_encrypted_and_unattempted_member(self):
        ledger = self.inventory(unknown=True,encrypted=True)
        member = next(m for m in ledger.members if m['sourceKind']=='archive_member')
        self.assertIsNone(member['sourceName'])
        self.assertEqual(member['readStatus'],'unsupported')
        self.assertTrue(member['evidenceIds'])
        ledger = self.inventory(unknown=True)
        self.assertIn('"not_attempted"',(ledger.run/'processing_results.jsonl').read_text())

    def test_oversized_and_failed_read(self):
        ledger = self.inventory(oversized=True)
        self.assertTrue(any(m['readStatus']=='unsupported' for m in ledger.members))
        source=self.root/'failed.w3x';mpq_fixture(source)
        ledger=CoverageLedger(self.root/'failed-map',source)
        with active(ledger), patch.object(analyzer.MpqArchive,'_decode_file_blob',side_effect=ValueError('broken member')):
            build_source_inventory(ledger,analyzer=analyzer)
        ledger.finish()
        self.assertTrue(any(m['readStatus']=='read_failed' for m in ledger.members))

    def test_damaged_map_root_survives(self):
        with active(self.ledger):
            self.assertIsNone(build_source_inventory(self.ledger))
        self.ledger.finish('failed')
        self.assertEqual(self.ledger.members[0]['discoveryStatus'],'unavailable')
        self.assertTrue(self.ledger.evidence)

    def test_confirmed_swallowed_parser_failures(self):
        import extract_tower_profiles
        import import_map_version
        raw = self.root/'raw'; raw.mkdir(); (raw/'war3map.w3a').write_bytes(b'broken')
        slk = raw/'table.slk'; slk.write_text('broken')
        broken = types.SimpleNamespace(parse_slk=lambda p: (_ for _ in ()).throw(ValueError('bad slk')),
                                      parse_w3u=lambda b: (_ for _ in ()).throw(ValueError('bad w3a')))
        with active(self.ledger):
            self.assertEqual(extract_tower_profiles.parse_slk_if_exists(broken,slk),{})
            self.assertEqual(extract_tower_profiles.parse_w3a_ability_mods(broken,raw),{})
            self.assertEqual(import_map_version.parse_w3a_ability_mods(broken,raw),{})
        self.ledger.finish()
        rows=[json.loads(line) for line in (self.ledger.run/'processing_results.jsonl').read_text().splitlines()]
        self.assertGreaterEqual(sum(r['status']=='parse_failed' for r in rows),3)
        self.assertTrue(all(r['diagnosticIds'] for r in rows if r['status']=='parse_failed'))

    def test_legacy_cache_only_and_retry(self):
        from build_coverage_evidence import ensure_coverage
        from coverage_ledger import file_hash
        source=self.root/'legacy.w3x';mpq_fixture(source)
        map_dir=self.root/'legacy-map';business=map_dir/'artifacts/player_profiles/profile.json'
        business.parent.mkdir(parents=True);business.write_bytes(b'original business data')
        self.assertTrue(ensure_coverage(map_dir,source,file_hash(source)))
        self.assertFalse(ensure_coverage(map_dir,source,file_hash(source)))
        self.assertEqual(business.read_bytes(),b'original business data')
        pointer=json.loads((map_dir/'artifacts/coverage/manifest.json').read_text())
        run=map_dir/'artifacts/coverage/runs'/pointer['coverageRunId']
        self.assertIn('legacy_missing',(run/'processing_results.jsonl').read_text())

    def test_publish_failure_rollback_preserves_ledger(self):
        import parse_registered_map as parser
        artifact=self.ledger.map_directory/'artifacts'
        (artifact/'old.txt').write_bytes(b'old')
        staged=self.root/'staged';staged.mkdir();(staged/'new.txt').write_bytes(b'new')
        original=parser._atomic_copy_file
        count=0
        def fail_once(source,target):
            nonlocal count
            count+=1
            if count==1:raise OSError('injected publication failure')
            return original(source,target)
        with patch.object(parser,'_atomic_copy_file',side_effect=fail_once),self.assertRaises(OSError):
            parser._publish_artifact(staged,artifact)
        self.assertEqual((artifact/'old.txt').read_bytes(),b'old')
        self.assertTrue((self.ledger.run/'evidence.jsonl').exists())
        parser._publish_artifact(staged,artifact)
        self.assertTrue((self.ledger.run/'evidence.jsonl').exists())
        self.assertEqual((artifact/'new.txt').read_bytes(),b'new')

    def test_storage_cleanup_cannot_delete_map_ledger(self):
        from storage_lifecycle import StorageLifecycle
        self.ledger.finish()
        manager=StorageLifecycle(self.root)
        manager.cleanup()
        self.assertTrue((self.ledger.run/'manifest.json').is_file())

    def test_named_member_requires_exact_input_bytes(self):
        member=self.ledger.member('archive_member','war3map.j',{'hashIndex':1,'locale':1})
        evidence=self.ledger.bytes_evidence(member,b'alternate locale')
        self.ledger.named_evidence['war3map.j']=evidence['evidenceId']
        actual=self.root/'war3map.j';actual.write_bytes(b'actual parser input')
        input_id=self.ledger.path_input(actual)
        self.assertNotEqual(input_id,evidence['evidenceId'])
        self.assertEqual(self.ledger.evidence[input_id]['rawHash'],hashlib.sha256(actual.read_bytes()).hexdigest())
        self.ledger.finish()

    def test_retry_preserves_interrupted_run_and_uses_new_identity(self):
        attempt = self.ledger.event('parse', 'interrupted_parser', 'started')
        original = (self.ledger.run / 'processing_results.jsonl').read_bytes()
        recover_interrupted(self.ledger.map_directory)
        retry = CoverageLedger(self.ledger.map_directory, self.source)
        with active(retry):
            observed('retried_parser', lambda: [])
        retry.finish()
        self.assertNotEqual(self.ledger.run_id, retry.run_id)
        self.assertEqual((self.ledger.run / 'processing_results.jsonl').read_bytes(), original)
        recovery = json.loads((self.ledger.run / 'recovery.json').read_text())
        self.assertTrue(any(row['attemptId'] == attempt and row['status'] == 'interrupted' for row in recovery['results']))
        self.assertTrue(validate_run(self.ledger.map_directory, self.ledger.run)['valid'])
        self.assertTrue(validate_run(retry.map_directory, retry.run)['valid'])

    def test_outer_success_never_overwrites_swallowed_inner_failure(self):
        def pipeline():
            diagnostic('inner_parser', 'parse_failed', self.source, ValueError('inner failure'))
            return []
        with active(self.ledger):
            observed('outer_pipeline', pipeline)
        self.ledger.finish()
        rows = [json.loads(line) for line in (self.ledger.run / 'processing_results.jsonl').read_text().splitlines()]
        self.assertTrue(any(row['processorId'] == 'outer_pipeline' and row['status'] == 'success' for row in rows))
        self.assertTrue(any(row['processorId'] == 'inner_parser' and row['status'] == 'parse_failed' for row in rows))

    def test_missing_source_is_a_recorded_failed_receipt(self):
        directory = self.root / 'missing-source-map'
        with self.assertRaises(FileNotFoundError):
            CoverageLedger(directory, self.root / 'missing.w3x')
        pointer = json.loads((directory / 'artifacts/coverage/manifest.json').read_text())
        run = directory / 'artifacts/coverage/runs' / pointer['latestRunId']
        inventory = json.loads((run / 'source_inventory.json').read_text())
        self.assertEqual(inventory['members'][0]['sourceKind'], 'map_root')
        self.assertEqual(inventory['members'][0]['readStatus'], 'read_failed')
        self.assertIn('read_failed', (run / 'processing_results.jsonl').read_text())
        self.assertTrue(validate_run(directory, run)['valid'])


if __name__ == "__main__":
    unittest.main()
