import json
import tempfile
import unittest
from pathlib import Path
from tools.snapshot_identity import snapshot_identity, matches_identity


class SnapshotIdentityContracts(unittest.TestCase):
    def test_every_rule_dependency_invalidates_reuse_without_map_change(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dependencies = ['tools/parser.py', 'tools/skill_source_decisions.py', 'tools/build_monster_repository.py', 'tools/data/defaults.json', 'src/shared/types/facts.ts', 'src/modules/comparison/services/adapter.ts', 'src/modules/comparison/utils/formula.ts']
            for name in dependencies:
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text('{}', encoding='utf-8')
            (root / 'config').mkdir()
            config = root / 'config/map-parser.json'
            config.write_text(json.dumps({'parserVersion': '52', 'profileSchemaVersion': 4}))
            original = snapshot_identity('a' * 64, root)
            self.assertTrue(matches_identity(original, original))
            self.assertFalse(matches_identity({}, original))
            self.assertFalse(matches_identity({**original, 'sourceSha256': 'b' * 64}, original))
            for name in dependencies:
                target = root / name
                target.write_text('{"changed": true}')
                self.assertFalse(matches_identity(original, snapshot_identity('a' * 64, root)), name)
                target.write_text('{}')
            config.write_text(json.dumps({'parserVersion': '52', 'profileSchemaVersion': 5}))
            self.assertFalse(matches_identity(original, snapshot_identity('a' * 64, root)))


if __name__ == '__main__':
    unittest.main()
