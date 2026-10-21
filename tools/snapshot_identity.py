"""Content-addressed rule identity. No path/time/map-id in business identity."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IDENTITY_SCHEMA_VERSION = 1


def digest_files(paths, root=ROOT):
    items = {path.relative_to(root).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest() for path in sorted(paths) if path.is_file()}
    return hashlib.sha256(json.dumps(items, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def rule_identity(root=ROOT):
    if not (root / 'config/map-parser.json').is_file():
        return json.loads((root / 'tools/data/snapshot-rule-identity.json').read_text(encoding='utf-8'))
    config = json.loads((root / 'config/map-parser.json').read_text(encoding='utf-8'))
    return {
        'identitySchemaVersion': IDENTITY_SCHEMA_VERSION,
        'parserVersion': config['parserVersion'],
        'parserBuildSha256': digest_files((root / 'tools').glob('*.py'), root),
        'parserConfigVersion': str(config.get('profileSchemaVersion')),
        'configSha256': digest_files([root / 'config/map-parser.json'], root),
        'factSchemaVersion': '1',
        'factSchemaSha256': digest_files((root / 'src/shared/types').glob('*.ts'), root),
        'domainAdapterVersion': 'phase1-1',
        'adapterSha256': digest_files([*(root / 'src/modules/comparison/services').glob('*.ts'), *(root / 'src/modules/comparison/utils').glob('*.ts'), root / 'src/shared/source-field-context.ts', root / 'src/shared/capture-rule-coverage.ts'], root),
        'manualDecisionVersion': 'source-scoped-1',
        'decisionSetSha256': digest_files([root / 'tools/skill_source_decisions.py', root / 'tools/build_monster_repository.py', root / 'tools/random_integer_expression.py'], root),
        'defaultsSha256': digest_files((root / 'tools/data').rglob('*'), root),
    }


def snapshot_identity(source_sha256, root=ROOT):
    rules = rule_identity(root)
    return {'sourceSha256': source_sha256, **rules}


def matches_identity(actual, expected):
    return isinstance(actual, dict) and actual == expected and len(actual.get('sourceSha256', '')) == 64


if __name__ == '__main__':
    import sys
    Path(sys.argv[1]).write_text(json.dumps(rule_identity(), indent=2) + '\n', encoding='utf-8')
