"""Release receipt rejection cases run only against an isolated fake checkout.

No real Git operations, database writes, build or release processes are used.
"""
import base64
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('final_closeout_verifier', ROOT / 'tools/verify_final_closeout_receipt.py')
verifier = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(verifier)
COMMIT = 'a' * 40
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=')


class FinalCloseoutReceiptTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='gc-receipt-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'checkout'
        self.root.mkdir()
        self.out = self.root / '.packaging/audits/receipt-evidence'
        self.out.mkdir(parents=True)
        self.receipt_path = self.root / 'receipt.json'
        self.tracked = ['package.json', 'src/main.ts', 'tools/verify_final_closeout_receipt.py', 'docs/retained.md']
        for name in self.tracked:
            self.write(self.root / name, b'synthetic fixture source\n')
        for name in ['dist/electron/main.js', 'dist/electron/preload.cjs', 'dist/renderer/index.html']:
            self.write(self.root / name, b'synthetic fixture build\n')
        self.build_files = self.inventory(self.root / 'dist')
        self.write_json('typescript-tests.json', dict(success=True, numTotalTests=564, numPassedTests=564,
                         numPendingTests=0, numFailedTests=0, testResults=[dict(status='passed', assertionResults=[dict(status='passed') for _ in range(564)])]))
        self.write(self.out / 'python-tests-final.log', b'Ran 531 tests in 1.0s\n\nOK\n')
        self.write(self.out / 'build.log', b'synthetic fixture build completed\n')
        self.write(self.out / 'public-boundary.log', b'Public boundary: 3 runtime files checked; private implementation markers absent. Runtime IPC/UI verification is a separate gate.\n')
        for name in verifier.EXIT_NAMES:
            self.write(self.out / (name + '.exit'), b'0\n')
        self.write_json('ui/observations.json', dict(syntheticTestFixture=True, observed=True))
        common = dict(passed=True, proofFiles=['ui/observations.json'])
        self.ui = dict(status='PASS', gitCommit=COMMIT, buildFiles=self.build_files, errors=[],
                       capturedThemes=['minimal', 'technology', 'anime'], screenshots=[], steps={
                           'emptyImport': dict(common, beforeMapCount=0, afterMapCount=2),
                           'parsedDetails': dict(common, readyMaps=2, detailViews=2),
                           'compareForwardReverse': dict(common, forwardComparisons=1, reverseComparisons=1),
                           'restartReuse': dict(common, restarted=True, parserJobs=0, comparisonJobs=0),
                           'delete': dict(common, recordsRemaining=0, managedFilesRemaining=0, comparisonsRemaining=0,
                                          originalFilesUnchanged=True, otherMapsUnchanged=True),
                           'backupRestore': dict(common, restarted=True, backupMatches=True)})
        for theme in self.ui['capturedThemes']:
            name = 'ui/' + theme + '.png'
            self.write(self.out / name, PNG)
            self.ui['screenshots'].append(dict(theme=theme, path=name, missingImages=[], pageOverflow=False,
                                               workspaceOverflow=False, dialogOverflow=False))
        self.write_json('ui-business.json', self.ui)
        protected_root = Path(self.temp.name) / 'original-inputs'
        self.protected = []
        for role, name, content in [('database', 'green-circle.db', b'preserve current user database'),
                                     ('map', 'A.w3x', b'original map A'), ('map', 'B.w3x', b'original map B')]:
            path = protected_root / name
            self.write(path, content)
            self.protected.append(dict(role=role, path=str(path), sha256=verifier.sha(path)))
        self.history = dict(status='PASS', gitCommit=COMMIT, errors=[], scope='Explicit two-map test scope; other history recorded',
                            checks={key: True for key in verifier.HISTORY_CHECKS}, proofFiles=['ui/observations.json'],
                            pairChecks=[dict(oldMapSha256=self.protected[1]['sha256'], newMapSha256=self.protected[2]['sha256'],
                                             forwardPassed=True, reversePassed=True)])
        self.data = dict(status='PASS', gitCommit=COMMIT, errors=[], scope='Bounded known defects and retained unknowns',
                         checks={key: True for key in verifier.DATA_CHECKS}, proofFiles=['ui/observations.json'],
                         unknownStatusValues=['UNKNOWN', 'NEEDS_REVIEW'], reviewCount=11)
        self.write_json('history-validation.json', self.history)
        self.write_json('data-gap-validation.json', self.data)
        self.receipt = dict(schemaVersion=2, status='PASS', gitCommit=COMMIT,
                            sourceFiles={name: verifier.sha(self.root / name) for name in verifier.source_names(self.tracked)},
                            buildFiles=self.build_files, evidenceRoot=self.out.relative_to(self.root).as_posix(),
                            evidenceFiles=self.inventory(self.out), protectedInputs=self.protected)
        self.dirty = False
        self.root_patch = mock.patch.object(verifier, 'ROOT', self.root)
        self.git_patch = mock.patch.object(verifier.subprocess, 'check_output', side_effect=self.git)
        self.root_patch.start()
        self.git_patch.start()
        self.addCleanup(self.root_patch.stop)
        self.addCleanup(self.git_patch.stop)

    @staticmethod
    def write(path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def write_json(self, name, data):
        self.write(self.out / name, (json.dumps(data) + '\n').encode('utf-8'))

    def inventory(self, directory):
        return {path.relative_to(self.root).as_posix(): verifier.sha(path)
                for path in directory.rglob('*') if path.is_file()}

    def git(self, args, **kwargs):
        self.assertEqual(Path(kwargs['cwd']), self.root)
        if args == ['git', 'status', '--porcelain']:
            return b' M src/main.ts' if self.dirty else b''
        if args == ['git', 'rev-parse', 'HEAD']:
            return COMMIT + '\n'
        if args == ['git', 'ls-files', '-z']:
            return ('\0'.join(self.tracked) + '\0').encode('utf-8')
        raise AssertionError('unexpected real command')

    def verify(self, rehash_evidence=False):
        if rehash_evidence:
            self.receipt['evidenceFiles'] = self.inventory(self.out)
        self.receipt_path.write_text(json.dumps(self.receipt), encoding='utf-8')
        return verifier.verify(self.receipt_path)

    def rejected(self, rehash_evidence=False):
        with self.assertRaises((AssertionError, KeyError, ValueError, FileNotFoundError)):
            self.verify(rehash_evidence)

    def test_valid_current_schema_preserves_unknowns_without_checkout_database(self):
        result = self.verify()
        self.assertEqual(result['status'], 'PASS')
        self.assertEqual(result['typescriptTests'], 564)
        self.assertEqual(result['pythonTests'], 531)
        self.assertFalse((self.root / 'app_data/database/green-circle.db').exists())
        self.assertEqual(self.data['reviewCount'], 11)

    def test_dirty_source_rejected(self):
        self.dirty = True
        self.rejected()

    def test_wrong_commit_rejected(self):
        self.receipt['gitCommit'] = 'b' * 40
        self.rejected()

    def test_partial_source_inventory_rejected(self):
        del self.receipt['sourceFiles']['src/main.ts']
        self.rejected()

    def test_changed_source_rejected(self):
        self.write(self.root / 'src/main.ts', b'changed source')
        self.rejected()

    def test_source_path_outside_checkout_rejected(self):
        self.receipt['sourceFiles']['../outside.py'] = '0' * 64
        self.rejected()

    def test_partial_or_changed_build_rejected(self):
        del self.receipt['buildFiles']['dist/electron/main.js']
        self.rejected()

    def test_unlisted_build_file_rejected(self):
        self.write(self.root / 'dist/electron/extra.js', b'unlisted runtime')
        self.rejected()

    def test_evidence_tamper_rejected(self):
        self.write(self.out / 'ui/observations.json', b'{"tampered":true}')
        self.rejected()

    def test_unlisted_evidence_rejected(self):
        self.write(self.out / 'unlisted.txt', b'unlisted evidence')
        self.rejected()

    def test_protected_database_change_rejected(self):
        self.write(Path(self.protected[0]['path']), b'changed user data')
        self.rejected()

    def test_protected_original_map_change_rejected(self):
        self.write(Path(self.protected[1]['path']), b'changed original map')
        self.rejected()

    def test_two_distinct_original_maps_required(self):
        self.receipt['protectedInputs'].pop()
        self.rejected()

    def test_relative_protected_path_rejected(self):
        self.receipt['protectedInputs'][0]['path'] = 'app_data/database/green-circle.db'
        self.rejected()

    def test_typescript_pending_rejected_even_when_json_hash_is_current(self):
        ts = json.loads((self.out / 'typescript-tests.json').read_text())
        ts['numPendingTests'] = 1
        self.write_json('typescript-tests.json', ts)
        self.rejected(True)

    def test_typescript_partial_assertion_results_rejected(self):
        ts = json.loads((self.out / 'typescript-tests.json').read_text())
        ts['testResults'][0]['assertionResults'].pop()
        self.write_json('typescript-tests.json', ts)
        self.rejected(True)

    def test_python_skipped_or_failed_rejected_even_with_ok_elsewhere(self):
        for log in ['Ran 531 tests in 1s\nOK (skipped=1)\n', 'test_x ... skipped "missing map"\nRan 531 tests in 1s\nOK\n',
                    'ERROR: test_x\nRan 531 tests in 1s\nOK\n', 'Ran 531 tests in 1s\nOK\nFAILED\n']:
            with self.subTest(log=log):
                self.write(self.out / 'python-tests-final.log', log.encode('utf-8'))
                self.rejected(True)

    def test_nonzero_execution_exit_rejected(self):
        self.write(self.out / 'build.exit', b'1\n')
        self.rejected(True)

    def test_evidence_root_outside_checkout_rejected(self):
        self.receipt['evidenceRoot'] = '../original-inputs'
        self.rejected()

    def test_public_boundary_count_must_match_whole_build(self):
        self.write(self.out / 'public-boundary.log', b'Public boundary: 2 runtime files checked; private implementation markers absent.\n')
        self.rejected(True)

    def test_missing_ui_step_rejected(self):
        self.ui['steps'].pop('delete')
        self.write_json('ui-business.json', self.ui)
        self.rejected(True)

    def test_ui_pass_label_cannot_replace_actual_metrics(self):
        self.ui['steps']['delete']['recordsRemaining'] = 1
        self.write_json('ui-business.json', self.ui)
        self.rejected(True)

    def test_ui_different_build_rejected(self):
        self.ui['buildFiles'] = {'dist/electron/main.js': '0' * 64}
        self.write_json('ui-business.json', self.ui)
        self.rejected(True)

    def test_ui_different_commit_rejected(self):
        self.ui['gitCommit'] = 'b' * 40
        self.write_json('ui-business.json', self.ui)
        self.rejected(True)

    def test_ui_missing_theme_rejected(self):
        self.ui['capturedThemes'].remove('anime')
        self.write_json('ui-business.json', self.ui)
        self.rejected(True)

    def test_ui_missing_theme_or_invalid_screenshot_rejected(self):
        self.write(self.out / 'ui/anime.png', b'not an image')
        self.rejected(True)

    def test_ui_observation_cannot_reference_itself(self):
        self.ui['steps']['delete']['proofFiles'] = ['ui-business.json']
        self.write_json('ui-business.json', self.ui)
        self.rejected(True)

    def test_ui_missing_observation_file_rejected(self):
        self.ui['steps']['backupRestore']['proofFiles'] = ['ui/missing.json']
        self.write_json('ui-business.json', self.ui)
        self.rejected(True)

    def test_history_missing_fixed_check_rejected(self):
        self.history['checks'].pop('historicalBoundaryRecorded')
        self.write_json('history-validation.json', self.history)
        self.rejected(True)

    def test_history_wrong_input_identity_rejected(self):
        self.history['pairChecks'][0]['newMapSha256'] = '0' * 64
        self.write_json('history-validation.json', self.history)
        self.rejected(True)

    def test_data_pass_without_unknown_retention_rejected(self):
        self.data['checks']['unknownRetained'] = False
        self.write_json('data-gap-validation.json', self.data)
        self.rejected(True)

    def test_unknown_status_values_cannot_be_dropped(self):
        self.data['unknownStatusValues'] = []
        self.write_json('data-gap-validation.json', self.data)
        self.rejected(True)

    def test_unknown_schema_rejected(self):
        self.receipt['schemaVersion'] = 3
        self.rejected()

    def test_schema_one_still_uses_original_protection(self):
        receipt = dict(status='PASS', sourceFiles=self.receipt['sourceFiles'], frozenUnexpectedChanges=[],
                       reviewCount=0, frozenFiles={}, formalDatabaseSha256=self.protected[0]['sha256'],
                       buildFiles={}, evidenceFiles={}, evidenceRoot=self.receipt['evidenceRoot'])
        self.write(self.root / 'app_data/database/green-circle.db', Path(self.protected[0]['path']).read_bytes())
        self.receipt = receipt
        # The legacy constant differs from this fixture database, so V1 must fail
        # before it could adopt V2's flexible protected-input policy.
        self.rejected()


if __name__ == '__main__':
    unittest.main()
