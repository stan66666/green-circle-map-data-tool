"""Rebuild registered maps into an isolated managed workspace, never their formal directories."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from storage_lifecycle import StorageLifecycle
from snapshot_identity import snapshot_identity

args=argparse.ArgumentParser();args.add_argument('--versions',nargs='*');args.add_argument('--workspace-id',default='ds11');args.add_argument('--report-prefix',default='');args.add_argument('--resume',action='store_true');options=args.parse_args();selected=options.versions
prefix=options.report_prefix
if prefix and not prefix.replace('-','').isalnum():raise ValueError('Invalid report prefix')
baseline=json.loads((OUT/'baseline.json').read_text(encoding='utf-8'))
sources=json.loads((ROOT/'docs/audits/project-maintenance-2026-10-11/sources.json').read_text(encoding='utf-8'))
source_by_id={m['mapId']:m for m in sources['maps']}
registry=json.loads((ROOT/'config/runtime-contracts/registry.json').read_text(encoding='utf-8'))
contracts={e['originalMapSha256']:e for e in registry['entries']}
if selected and not set(selected).issubset({m['version'] for m in baseline['maps']}):raise ValueError('Unknown registered version')
if options.resume:
    workspace=json.loads((OUT/f'{prefix}parse-workspace.json').read_text(encoding='utf-8'))
    assert workspace['workspaceId']==options.workspace_id
    assert Path(workspace['path']).resolve()==(ROOT/'.packaging/work/managed'/options.workspace_id/'data').resolve()
else:
    workspace=StorageLifecycle(ROOT).begin('data completeness isolated registered-map parse',workspace_id=options.workspace_id)
(OUT/f'{prefix}parse-workspace.json').write_text(json.dumps(workspace,ensure_ascii=False,indent=2),encoding='utf-8')
previous=json.loads((OUT/f'{prefix}isolated-parses.json').read_text(encoding='utf-8'))['maps'] if options.resume else []
rows=list(previous)
for m in baseline['maps']:
    if selected and m['version'] not in selected:continue
    original=next(p for p in source_by_id[m['id']]['originals'] if p['matchesRegistration'])
    source=ROOT/original['path']
    assert hashlib.sha256(source.read_bytes()).hexdigest()==m['file_hash']
    target=Path(workspace['path'])/m['version'].lower().replace('.','')
    old=next((row for row in previous if row['mapId']==m['id']),None)
    previous_manifest=target/'artifacts/manifest.json'
    if old and old['exitCode']==0 and previous_manifest.is_file() and json.loads(previous_manifest.read_text(encoding='utf-8')).get('snapshotIdentity')==snapshot_identity(m['file_hash']):
        print(json.dumps({'version':m['version'],'scope':'unchanged exact current identity','reusedVerifiedIsolatedParse':True}),flush=True)
        continue
    # Coverage blobs have long content-addressed names. Use Windows long-path
    # form at the Python boundary; keep the short normal path in receipts.
    parser_target='\\\\?\\'+str(target) if sys.platform=='win32' else str(target)
    arguments=[sys.executable,str(ROOT/'tools/parse_registered_map.py'),'--map-path',str(source),'--output-directory',parser_target,'--expected-sha256',m['file_hash'],'--map-id',m['id'],'--map-version',m['version'],'--force']
    contract=contracts.get(m['file_hash'])
    if contract:arguments+=['--runtime-recipe',str(ROOT/'config/runtime-contracts'/contract['archive']),'--runtime-recipe-sha256',contract['archiveSha256']]
    with (OUT/f"{prefix}parse-{m['version']}.log").open('w',encoding='utf-8') as log:
        result=subprocess.run(arguments,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**__import__('os').environ,'PYTHONIOENCODING':'utf-8'})
    manifest=target/'artifacts/manifest.json'
    row={'mapId':m['id'],'version':m['version'],'mapSha256':m['file_hash'],'target':str(target),'exitCode':result.returncode,'manifestExists':manifest.is_file(),'exactApprovedRecipeApplied':bool(contract)}
    if manifest.is_file():row['manifestStatus']=json.loads(manifest.read_text(encoding='utf-8'))['status']
    rows=[old_row for old_row in rows if old_row['mapId']!=m['id']]+[row]
    (OUT/f'{prefix}isolated-parses.json').write_text(json.dumps({'workspace':workspace,'maps':rows,'productionWrites':0},ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(row,ensure_ascii=False),flush=True)
    if result.returncode:raise SystemExit(result.returncode)
