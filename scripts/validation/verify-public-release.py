"""Existing share gate plus exact, source-pinned runtime contract dependencies."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('legacy_share_gate', ROOT/'tools/verify_friend_release_package.py')
legacy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)

def sha(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def pinned_members():
    source = ROOT/'config/runtime-contracts'
    registry = json.loads((source/'registry.json').read_text(encoding='utf-8-sig'))
    if registry.get('schemaVersion') != 1 or not isinstance(registry.get('entries'), list):
        raise ValueError('Invalid trusted runtime registry')
    members = {'registry.json': sha(source/'registry.json')}
    for entry in registry['entries']:
        identity = entry['originalMapSha256']
        if len(identity) != 64 or any(c not in '0123456789abcdef' for c in identity):
            raise ValueError('Invalid original map identity')
        for name, digest, suffix in [(entry['archive'], entry['archiveSha256'], 'recipe.json.gz'),
                                     (entry['approval']['file'], entry['approval']['sha256'], 'approval.json')]:
            if name != identity+'.'+suffix or sha(source/name) != digest:
                raise ValueError('Trusted runtime dependency differs from registry')
            members[name] = digest
    return {'resources/runtime-contracts/'+name: digest for name, digest in members.items()}

def validate_directory(root):
    root = Path(root).resolve()
    result = legacy.validate_directory(root)
    pins = pinned_members()
    verified = []
    for name, expected in pins.items():
        file = root/name
        if not file.is_file() or file.is_symlink() or sha(file) != expected:
            result['failures'].append('Pinned runtime dependency missing or changed: '+name)
            continue
        verified.append(name)
        # Exempt only the exact path and exact bytes, never the whole directory or suffix.
        allowed_failures = {'不在运行文件 allowlist：'+name, '内部档案禁入：'+name}
        result['failures'] = [f for f in result['failures'] if f not in allowed_failures]
        result['forbiddenMatches'] = [f for f in result['forbiddenMatches'] if f != name]
    result['passed'] = not result['failures']
    result['pinnedRuntimeDependencies'] = verified
    result['negativeAssertions'] = {name: 'NO' if not result['forbiddenMatches'] else 'UNVERIFIED' for name in legacy.ASSERTIONS}
    return result

def validate_archive(path):
    with zipfile.ZipFile(path) as archive:
        top, failures = legacy.safe_archive_members(archive)
        bad = archive.testzip()
        if bad: failures.append('压缩包 CRC 校验失败：'+bad)
        if failures or not top: return {'passed': False, 'failures': failures}
        with tempfile.TemporaryDirectory(prefix='green-circle-public-gate-') as directory:
            archive.extractall(directory)
            result = validate_directory(Path(directory)/top)
        result.update(archive=str(path), archiveEntryCount=len(archive.infolist()), crc='PASS')
        return result

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--root', type=Path)
    source.add_argument('--archive', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    result = validate_directory(args.root) if args.root else validate_archive(args.archive)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k != 'files'}, ensure_ascii=False))
    raise SystemExit(0 if result['passed'] else 1)
