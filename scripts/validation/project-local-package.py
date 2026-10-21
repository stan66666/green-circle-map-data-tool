"""Local audit candidate only. Does not publish or alter an existing package."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import argparse
root = Path(__file__).resolve().parents[2]
arguments = argparse.ArgumentParser()
arguments.add_argument('--parser-root', type=Path, default=root/'.packaging/runtime-integration-candidate/resources/parser')
arguments.add_argument('--receipt', type=Path, default=root/'docs/audits/project-maintenance-2026-10-11/package.json')
args = arguments.parse_args()
receipt_path = args.receipt.resolve()
if not receipt_path.is_relative_to((root/'docs/audits').resolve()):raise ValueError('Receipt must stay in project audits')
if receipt_path.exists():raise FileExistsError('Existing audit receipt must not be overwritten')
sys.path.insert(0, str(root/'tools'))
from storage_lifecycle import StorageLifecycle
manager = StorageLifecycle(root)
workspace = manager.begin('project-maintenance: local public package verification')
target = Path(workspace['path'])/'candidate'
target.mkdir()
def sha(p):
    with p.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
parser_root = args.parser_root.resolve()
if not parser_root.is_relative_to((root/'.packaging').resolve()):raise ValueError('Parser must be inside project packaging workspace')
info = json.loads((parser_root/'build-info.json').read_text(encoding='utf-8-sig'))
if sha(parser_root/'green-circle-parser.exe') != info['executableSha256']:raise ValueError('Parser executable changed')
for name, expected in info['sourceFiles'].items():
    if sha(root/'tools'/name) != expected:raise ValueError('Parser source differs: '+name)
runtime = root/'node_modules/electron/dist'
for file in runtime.iterdir():
    if file.is_file(): shutil.copy2(file, target/file.name)
shutil.copytree(runtime/'locales',target/'locales')
(target/'electron.exe').rename(target/'绿色循环圈审查候选.exe')
app = target/'resources/app'
(app/'dist/electron').mkdir(parents=True)
for file in (root/'dist/electron').iterdir():
    if file.suffix in {'.js','.cjs'}:shutil.copy2(file,app/'dist/electron'/file.name)
shutil.copytree(root/'dist/renderer',app/'dist/renderer')
shutil.copytree(parser_root,target/'resources/parser')
subprocess.run(['node',str(root/'scripts/package-runtime-contracts.mjs'),str(target/'resources/runtime-contracts')],check=True,cwd=root)
metadata=json.loads((root/'package.json').read_text(encoding='utf-8'))
(app/'package.json').write_text(json.dumps({'name':metadata['name'],'version':metadata['version'],'private':True,'type':'module','main':'dist/electron/main.js'}),encoding='utf-8')
files = [{'path':f.relative_to(target).as_posix(),'bytes':f.stat().st_size,'sha256':sha(f)} for f in target.rglob('*') if f.is_file()]
for f in files:
    if 'beastmaster' in f['path'].lower() or f['path'].endswith(('.db','.w3x','.w3m','.map')):raise ValueError('Forbidden package member')
receipt={'scope':'LOCAL_PUBLIC_CANDIDATE; not a release approval; parser copied only after executable/source parity','workspace':workspace,'root':str(target),'files':files,'fileCount':len(files),'bytes':sum(f['bytes'] for f in files),'published':False}
receipt_path.write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in receipt.items() if k!='files'},ensure_ascii=False))
