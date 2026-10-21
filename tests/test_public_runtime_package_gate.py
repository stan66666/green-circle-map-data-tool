import importlib.util
from pathlib import Path
import shutil
import tempfile
import unittest
import zipfile
import test_verify_friend_release_package as fixture

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('public_release_gate', ROOT/'scripts/validation/verify-public-release.py')
GATE = importlib.util.module_from_spec(spec)
spec.loader.exec_module(GATE)

class PublicRuntimePackageGateTests(unittest.TestCase):
    def package(self, root):
        package = fixture.FriendReleasePackageVerifierTests().build_package(root)
        shutil.copytree(ROOT/'config/runtime-contracts', package/'resources/runtime-contracts')
        return package

    def test_only_pinned_runtime_files_pass(self):
        with tempfile.TemporaryDirectory() as directory:
            result = GATE.validate_directory(self.package(Path(directory)))
            self.assertTrue(result['passed'], result['failures'])
            self.assertEqual(len(result['pinnedRuntimeDependencies']), 3)
            self.assertEqual(result['forbiddenMatches'], [])

    def test_changed_missing_and_extra_files_fail(self):
        for mutation in ['changed', 'missing', 'extra', 'database']:
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as directory:
                package = self.package(Path(directory))
                recipe = next((package/'resources/runtime-contracts').glob('*.gz'))
                if mutation == 'changed': recipe.write_bytes(b'changed')
                elif mutation == 'missing': recipe.unlink()
                elif mutation == 'extra': (recipe.parent/'unapproved.gz').write_bytes(b'extra')
                else: (package/'private.db').write_bytes(b'SQLite format 3\0')
                self.assertFalse(GATE.validate_directory(package)['passed'])

    def test_archive_preserves_crc_and_layout_checks(self):
        with tempfile.TemporaryDirectory() as directory:
            package = self.package(Path(directory))
            archive = Path(directory)/'candidate.zip'
            with zipfile.ZipFile(archive, 'w') as output:
                for file in package.rglob('*'):
                    if file.is_file(): output.write(file, str(Path(package.name)/file.relative_to(package)))
            self.assertTrue(GATE.validate_archive(archive)['passed'])
            with zipfile.ZipFile(archive, 'a') as output: output.writestr('../escape.txt', 'bad')
            self.assertFalse(GATE.validate_archive(archive)['passed'])
