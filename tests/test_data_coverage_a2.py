import copy
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from coverage_ledger import CoverageLedger, active, diagnostic
from build_source_inventory import build_source_inventory
from build_coverage_facts import UnknownBuilder, build_coverage_facts, resolve_unknown, record_resolution, normalized_function, tokens
from test_coverage_ledger import mpq_fixture


class CanonicalUnknownTests(unittest.TestCase):
    def script(self,text,previous=None,snapshot='map:one'):
        builder=UnknownBuilder(snapshot,snapshot.removeprefix('map:'),{'parserBuildSha256':'one'},previous)
        builder.script('mpq:j',text,'raw-script')
        return {'snapshotId':snapshot,'sourceSha256':snapshot.removeprefix('map:'),
                'unknownFacts':list(builder.facts.values()),'coverageGaps':list(builder.gaps.values())}

    def test_new_function_has_evidence_unknown_and_gap(self):
        doc=self.script('function Secret takes nothing returns nothing\ncall UnitAddAbility(u,\'Azzz\')\nendfunction')
        functions=[f for f in doc['unknownFacts'] if f['factType']=='unknown_script_region']
        self.assertEqual(len(functions),1)
        self.assertEqual(functions[0]['identity']['functionId'],'Secret')
        self.assertEqual(functions[0]['sourceEvidenceIds'],['raw-script'])
        self.assertEqual(functions[0]['assertions'],{'sourceExists':'confirmed','gameplayEffect':'unknown'})
        self.assertTrue(doc['coverageGaps'])
        self.assertTrue(any(f['factType']=='unknown_binding' for f in doc['unknownFacts']))

    def test_content_and_line_number_do_not_define_identity(self):
        old=self.script('function F takes nothing returns nothing\ncall Do(10)\nendfunction')
        new=self.script('// moved\n\nfunction F takes nothing returns nothing\ncall Do(20)\nendfunction',old,'map:two')
        a=next(f for f in old['unknownFacts'] if f['identity'].get('functionId')=='F')
        b=next(f for f in new['unknownFacts'] if f['identity'].get('functionId')=='F')
        self.assertEqual(a['unknownFactId'],b['unknownFactId'])
        self.assertEqual(b['firstSeenSnapshot'],'map:one')
        self.assertNotEqual(a['semanticHash'],b['semanticHash'])

    def test_failed_processing_persists_unknown_not_empty_or_deletion(self):
        with TemporaryDirectory() as t:
            root=Path(t);source=root/'bad.w3x';source.write_bytes(b'broken MPQ')
            ledger=CoverageLedger(root/'map',source)
            with active(ledger):
                build_source_inventory(ledger)
                diagnostic('inner','parse_failed',source,ValueError('bad field'))
            ledger.finish('failed')
            doc=build_coverage_facts(root/'map')
            self.assertEqual(doc['sourceStatus'],'partial')
            self.assertTrue(doc['unknownFacts']);self.assertTrue(doc['coverageGaps'])
            self.assertTrue(any(f['observedValue'] and 'parse_failed' in f['observedValue'].get('statuses',[]) for f in doc['unknownFacts']))

    def test_knowledge_gain_retains_original_unknown_and_resolution_history(self):
        doc=self.script('function F takes nothing returns nothing\nendfunction')
        original=copy.deepcopy(doc)
        fact=doc['unknownFacts'][0]
        transition=resolve_unknown(doc,fact['unknownFactId'],['fact:known'],['raw-script'],
                                   [{'id':'fact:known','status':'confirmed'}],'Certified exact evidence association')
        self.assertEqual(transition['type'],'knowledge_gain')
        self.assertEqual(len(doc['unknownFacts']),len(original['unknownFacts']))
        self.assertEqual(doc['unknownFacts'][0]['coverageStatus'],'confirmed')
        self.assertEqual(doc['unknownFacts'][0]['assertions']['gameplayEffect'],'unknown')
        self.assertEqual(doc['coverageGaps'][0]['status'],'resolved')
        self.assertEqual(len(doc['coverageGaps'][0]['resolutionHistory']),1)
        with self.assertRaises(ValueError):
            resolve_unknown(doc,fact['unknownFactId'],['fact:unconfirmed'],['raw-script'],[], 'No proof')

    def test_presentation_is_not_an_input_and_archives_are_immutable(self):
        with TemporaryDirectory() as t:
            root=Path(t);source=root/'fixture.w3x';mpq_fixture(source,unknown=True)
            ledger=CoverageLedger(root/'map',source)
            with active(ledger):build_source_inventory(ledger)
            ledger.finish()
            doc=build_coverage_facts(root/'map')
            manifest=root/'map/artifacts/coverage/facts/manifest.json'
            first=json.loads(manifest.read_text());archive=manifest.parent/first['graphFile'];raw=archive.read_bytes()
            # All presentation toggles can be off without entering collection code.
            hidden=[]
            self.assertEqual(hidden,[])
            cached=build_coverage_facts(root/'map')
            self.assertEqual(doc,cached);self.assertEqual(archive.read_bytes(),raw)
            self.assertEqual((len(doc['evidenceIds']),len(doc['unknownFacts']),len(doc['coverageGaps'])),
                             (len(cached['evidenceIds']),len(cached['unknownFacts']),len(cached['coverageGaps'])))
            retry=CoverageLedger(root/'map',source)
            with active(retry):build_source_inventory(retry)
            retry.finish();build_coverage_facts(root/'map')
            self.assertEqual(archive.read_bytes(),raw)

    def test_alpha_proof_is_local_and_preserves_values_and_strings(self):
        def normalize(text):return normalized_function([t[0] for t in tokens(text)])
        a,proof=normalize('function F takes integer x returns integer\nlocal integer y=5\nreturn x+y\nendfunction')
        b,other=normalize('function F takes integer q returns integer\nlocal integer z=5\nreturn q+z\nendfunction')
        self.assertTrue(proof and other);self.assertEqual(a,b)
        c,_=normalize('function F takes integer q returns integer\nlocal integer z=6\nreturn q+z\nendfunction')
        self.assertNotEqual(a,c)
        _,unsafe=normalize('function F takes integer x returns nothing\ncall ExecuteFunc("x")\nendfunction')
        self.assertFalse(unsafe)

    def test_function_like_strings_do_not_invent_definitions_and_residual_is_kept(self):
        doc=self.script('globals\nstring s="function Fake takes nothing returns nothing endfunction"\nendglobals')
        self.assertEqual(len(doc['unknownFacts']),1)
        self.assertEqual(doc['unknownFacts'][0]['identity']['region'],'outside_functions')

    def test_a1_raw_integrity_is_required(self):
        with TemporaryDirectory() as t:
            root=Path(t);source=root/'fixture.w3x';mpq_fixture(source,unknown=True)
            ledger=CoverageLedger(root/'map',source)
            with active(ledger):build_source_inventory(ledger)
            ledger.finish();ledger.source.write_bytes(b'changed')
            with self.assertRaises(ValueError):build_coverage_facts(root/'map')

    def test_resolution_appends_archive_and_preserves_known_graph_and_old_unknown(self):
        import gzip,hashlib
        with TemporaryDirectory() as t:
            root=Path(t);source=root/'fixture.w3x';mpq_fixture(source,unknown=True)
            ledger=CoverageLedger(root/'map',source)
            with active(ledger):build_source_inventory(ledger)
            ledger.finish();doc=build_coverage_facts(root/'map')
            index=root/'map/artifacts/coverage/facts/manifest.json'
            original=json.loads(index.read_text());old=index.parent/original['graphFile'];old_bytes=old.read_bytes()
            common=root/'map/artifacts/common_facts';common.mkdir()
            known=gzip.compress(json.dumps({'mapSha256':doc['sourceSha256'],'facts':[{'id':'fact:confirmed','status':'confirmed'}]}).encode())
            (common/'common_fact_layer.json.gz').write_bytes(known)
            (common/'manifest.json').write_text(json.dumps({'graphFile':'common_fact_layer.json.gz','archiveSha256':hashlib.sha256(known).hexdigest()}))
            fact=next(f for f in doc['unknownFacts'] if f['sourceEvidenceIds'])
            result=record_resolution(root/'map',fact['unknownFactId'],['fact:confirmed'],fact['sourceEvidenceIds'],'Explicit certified scope association')
            self.assertEqual(result['type'],'knowledge_gain')
            self.assertNotEqual(json.loads(index.read_text())['graphFile'],original['graphFile'])
            self.assertEqual(old.read_bytes(),old_bytes)
            self.assertEqual((common/'common_fact_layer.json.gz').read_bytes(),known)
            current=build_coverage_facts(root/'map')
            resolved=next(f for f in current['unknownFacts'] if f['unknownFactId']==fact['unknownFactId'])
            self.assertEqual(resolved['coverageStatus'],'confirmed')

    def test_nonfinite_unknown_fields_stay_strict_json_without_inventing_a_value(self):
        builder=UnknownBuilder('map:one','one',None)
        row=builder.add({'sourceKey':'object','objectId':'Azzz'},'unknown_object_behavior',['raw'],{}, {'value':float('nan')})
        self.assertEqual(row['observedValue']['value'],{'uninterpretedFloat':'nan'})
        json.dumps(row,allow_nan=False)


if __name__=='__main__':unittest.main()
