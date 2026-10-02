import json
import struct
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
import analyze_w3x as mpq
from test_coverage_ledger import mpq_fixture,encrypt_table
from coverage_ledger import CoverageLedger,active,validate_run,read_jsonl
from build_source_inventory import build_source_inventory
from build_coverage_facts import build_coverage_facts


class EmptyMemberTests(unittest.TestCase):
    def setUp(self):
        self.temp=TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name);self.source=self.root/'fixture.w3x'
        mpq_fixture(self.source,script_bytes=b'')
        self.patch_block(flags=mpq.MPQ_FILE_EXISTS|mpq.MPQ_FILE_COMPRESS)
    def patch_block(self,**values):
        archive=mpq.MpqArchive(self.source);block=archive.block_table[0]
        for k,v in values.items():setattr(block,k,v)
        data=bytearray(self.source.read_bytes());at=archive.base_offset+archive.block_table_pos
        data[at:at+16]=encrypt_table(struct.pack('<IIII',block.offset,block.compressed_size,block.file_size,block.flags),mpq.mpq_hash('(block table)',3))
        self.source.write_bytes(data)
    def inventory(self):
        ledger=CoverageLedger(self.root/'map',self.source)
        with active(ledger):build_source_inventory(ledger)
        ledger.finish();return ledger
    def member(self,ledger):return next(m for m in ledger.members if m['sourceKind']=='archive_member')
    def test_legal_empty(self):
        self.assertEqual(mpq.MpqArchive(self.source).read_file('war3map.j'),b'')
        ledger=self.inventory();row=self.member(ledger)
        self.assertEqual(row['readStatus'],'read_ok_empty');self.assertTrue(row['sourcePresent']);self.assertEqual(row['parseApplicability'],'empty')
        self.assertTrue(validate_run(ledger.map_directory,ledger.run)['valid'])
    def test_repeat_read_and_attempt_history(self):
        ledger=self.inventory()
        with active(ledger):
            for _ in range(3):ledger.call('extract_member',mpq.MpqArchive(self.source).read_file,'war3map.j',stage='read')
        ledger.finish();rows,_=read_jsonl(ledger.run/'processing_results.jsonl')
        results=[r for r in rows if r['processorId']=='extract_member' and r['status']=='success']
        self.assertEqual(len(results),3);self.assertTrue(all(r['outputCount']==0 for r in results))
        self.assertEqual(len([m for m in ledger.members if m['sourceKind']=='archive_member']),1)
    def test_nonempty_without_storage(self):
        self.patch_block(file_size=1);self.assertEqual(self.member(self.inventory())['readStatus'],'read_failed')
    def test_out_of_bounds(self):
        self.patch_block(offset=999999);self.assertEqual(self.member(self.inventory())['readStatus'],'read_failed')
    def test_missing_exists_flag(self):
        self.patch_block(flags=mpq.MPQ_FILE_COMPRESS);self.assertEqual(self.member(self.inventory())['readStatus'],'read_failed')
    def test_invalid_hash_block_index(self):
        archive=mpq.MpqArchive(self.source);rows=[]
        for entry in archive.hash_table:
            if entry.block_index==0:entry.block_index=55
            rows.append(struct.pack('<IIHHI',entry.name_a,entry.name_b,entry.locale,entry.platform,entry.block_index))
        data=bytearray(self.source.read_bytes());at=archive.hash_table_pos
        data[at:at+128]=encrypt_table(b''.join(rows),mpq.mpq_hash('(hash table)',3));self.source.write_bytes(data)
        self.assertEqual(self.member(self.inventory())['readStatus'],'read_failed')
        with self.assertRaises(ValueError):mpq.MpqArchive(self.source).read_file('war3map.j')
    def test_normal_member(self):
        mpq_fixture(self.source,script_bytes=b'function Text takes nothing returns nothing\nendfunction')
        self.assertEqual(self.member(self.inventory())['readStatus'],'read_ok')
    def test_absent_member(self):self.assertIsNone(mpq.MpqArchive(self.source).read_file('absent.dat'))
    def test_empty_no_failure_signal(self):
        ledger=self.inventory();doc=build_coverage_facts(ledger.map_directory)
        self.assertFalse(any(f['factType']=='unsupported_structure' for f in doc['unknownFacts']))
        self.assertFalse(any(g['category']=='unread' for g in doc['coverageGaps']))
    def test_real_failure_signal(self):
        self.patch_block(file_size=1);ledger=self.inventory();doc=build_coverage_facts(ledger.map_directory)
        self.assertTrue(any(g['category']=='unread' for g in doc['coverageGaps']))
    def test_empty_unknown_encrypted_name(self):
        mpq_fixture(self.source,unknown=True,encrypted=True,script_bytes=b'')
        self.assertEqual(self.member(self.inventory())['readStatus'],'read_ok_empty')
    def test_truncated_archive(self):
        self.source.write_bytes(self.source.read_bytes()[:-1])
        with self.assertRaises(ValueError):mpq.MpqArchive(self.source)
    def test_empty_with_header_offset(self):
        self.patch_block(offset=0);self.assertEqual(self.member(self.inventory())['readStatus'],'read_failed')
    def test_truncated_decoded_blob(self):
        mpq_fixture(self.source,script_bytes=b'abc');archive=mpq.MpqArchive(self.source)
        with self.assertRaises(ValueError):archive._decode_file_blob('war3map.j',archive.block_table[0],b'')

if __name__=='__main__':unittest.main()
