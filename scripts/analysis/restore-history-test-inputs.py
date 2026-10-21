"""Explicit, selective restoration of historical integration inputs into disposable TEMP.

Requires an explicit test command; inputs are retired after that command, never copied into the live library.
"""
from pathlib import Path
import argparse,gzip,hashlib,json,sqlite3,sys,os,subprocess
ROOT=Path(os.environ.get('GREEN_CIRCLE_TEST_WORKSPACE_ROOT',Path(__file__).resolve().parents[2])).resolve();sys.path.insert(0,str(ROOT/'tools'))
from storage_lifecycle import TaskWorkspace,_assert_plain_tree,_filesystem_path
p=argparse.ArgumentParser();p.add_argument('--snapshot',required=True);p.add_argument('--map-id',action='append',required=True);p.add_argument('--map-root-prefix',help='Exact map-root prefix inside the snapshot; use . only for direct root map-id entries, excluding nested backup copies');p.add_argument('--report',type=Path,help='Permanent bounded audit receipt outside the restored TEMP');p.add_argument('--run-cwd',type=Path,default=ROOT,help='Explicit checkout running the test command; historical inputs remain in their owner workspace');p.add_argument('--retire-after-run',action='store_true',help='Retire only this owned restoration after capturing the real command exit, including a failed test; the test exit remains nonzero');p.add_argument('--run',nargs=argparse.REMAINDER,required=True);a=p.parse_args();assert a.run,'Supply the exact historical test command, for example node node_modules/vitest/vitest.mjs run <test>'
if a.report:
 report_path=a.report.resolve();assert report_path.is_relative_to(ROOT/'.packaging/audits') or report_path.is_relative_to(ROOT/'docs/audits'),'Report must stay in a bounded project audit directory'
 assert not report_path.exists(),'Do not overwrite a prior historical receipt'
assert not a.retire_after_run or a.report,'Retirement of failed-test inputs requires a permanent audit receipt'
assert a.snapshot.replace('-','').replace('_','').isalnum()
manifest_path=ROOT/'.packaging/snapshots'/a.snapshot/'manifest.json'
manifest=json.loads(manifest_path.read_text(encoding='utf-8-sig'))
identities=json.loads((ROOT/'.packaging/audits/empty-five-20261017/retired-map-identities.json').read_text(encoding='utf-8'))
rows=[r for r in identities['maps'] if r['id'] in a.map_id];assert len(rows)==len(set(a.map_id)),'Every chosen map must have retained historical identity'
chosen={}
prefix=None
if a.map_root_prefix is not None:
 prefix_path=Path(a.map_root_prefix)
 assert not prefix_path.is_absolute() and '..' not in prefix_path.parts,'Historical prefix must stay inside its exact snapshot'
 prefix=prefix_path.parts
for entry in manifest['files']:
 parts=Path(entry['path']).parts
 assert not Path(entry['path']).is_absolute() and '..' not in parts,'Invalid historical snapshot member path'
 if prefix is not None:
  if parts[:len(prefix)]!=prefix:continue
  parts=parts[len(prefix):]
  if not parts or parts[0] not in a.map_id:continue
 for row in rows:
  if row['id'] not in parts:continue
  rel=Path(*parts[parts.index(row['id'])+1:])
  if not rel.parts or rel.is_absolute() or '..' in rel.parts:continue
  key=(row['id'],rel.as_posix())
  if key in chosen:assert chosen[key]['sha256']==entry['sha256'],'Snapshot has ambiguous divergent copies; choose an exact historical snapshot'
  chosen[key]=entry
for row in rows:assert (row['id'],'artifacts/manifest.json') in chosen,'Chosen snapshot does not contain the requested map artifacts'
command_exit=0
with TaskWorkspace(ROOT,'Explicit selected historical integration test: '+a.snapshot) as task:
 out=task.path;maps=out/'maps';maps.mkdir()
 for (map_id,rel),entry in chosen.items():
  blob=ROOT/'.packaging'/entry['blobPath'];assert blob.resolve().is_relative_to(ROOT/'.packaging/objects/sha256')
  with (gzip.open(blob,'rb') if entry['compressed'] else blob.open('rb')) as stream:content=stream.read()
  assert len(content)==entry['size'] and hashlib.sha256(content).hexdigest()==entry['sha256']
  dest=maps/map_id/rel;assert dest.resolve().is_relative_to(maps.resolve());target=Path(_filesystem_path(dest));target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(content)
 db=sqlite3.connect(out/'history.db');db.execute('PRAGMA foreign_keys=ON')
 try:
  for table in ['map_series','maps']:db.execute(next(x['sql'] for x in identities['schema'] if x['name']==table))
  for series in identities['map_series']:
   if any(r['series_id']==series['id'] for r in rows):db.execute('INSERT INTO map_series ('+','.join(series)+') VALUES ('+','.join('?' for _ in series)+')',list(series.values()))
  for row in rows:
   origin=next(x for x in identities['origins'] if x['mapId']==row['id']);source=Path(origin['external']);assert source.is_file()
   content=source.read_bytes();assert hashlib.sha256(content).hexdigest()==row['file_hash']
   dest=maps/row['id']/'source'/Path(row['repository_file_path']).name;dest.parent.mkdir(exist_ok=True);dest.write_bytes(content)
   copy={**row,'repository_file_path':str(dest),'file_path':str(source),'data_directory':str(maps/row['id'])}
   db.execute('INSERT INTO maps ('+','.join(copy)+') VALUES ('+','.join('?' for _ in copy)+')',list(copy.values()))
  db.commit()
 finally:db.close()
 _assert_plain_tree(out);env={**os.environ,'GREEN_CIRCLE_TEST_DATABASE':str(out/'history.db'),'GREEN_CIRCLE_TEST_MAPS':str(maps)}
 inputs=[]
 for row in rows:
  artifact_manifest=maps/row['id']/'artifacts/manifest.json';m=json.loads(artifact_manifest.read_text(encoding='utf-8-sig'))
  assert m['mapId']==row['id'] and m['mapSha256']==row['file_hash'],'Restored artifact does not match registered original identity'
  inputs.append({'mapId':row['id'],'version':row['version'],'sourceSha256':row['file_hash'],'parserVersion':m['parserVersion'],'manifestSha256':hashlib.sha256(artifact_manifest.read_bytes()).hexdigest(),'snapshotIdentity':m.get('snapshotIdentity')})
 print(json.dumps({'workspaceId':task.workspace_id,'path':str(out),'maps':len(rows),'files':len(chosen),'event':'exact_registered_inputs_restored'}),flush=True)
 completed=subprocess.run(a.run,cwd=a.run_cwd.resolve(),env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0));command_exit=completed.returncode
 report={'status':'PASS' if command_exit==0 else 'FAIL','workspaceId':task.workspace_id,'workspacePath':str(out),'snapshot':a.snapshot,'mapRootPrefix':a.map_root_prefix,'snapshotManifestSha256':hashlib.sha256(manifest_path.read_bytes()).hexdigest(),'maps':len(rows),'files':len(chosen),'inputs':inputs,'command':a.run,'exitCode':command_exit,'retiredAfterRun':a.retire_after_run or command_exit==0,'scope':'Only the explicit command and selected archived inputs; not a new historical certification.'}
 if a.report:report_path.parent.mkdir(parents=True,exist_ok=True);report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
 print(json.dumps(report,ensure_ascii=False),flush=True)
 if not a.retire_after_run:completed.check_returncode()
# A controlled negative test can finish the restoration/observation task and
# retire its own TEMP, while still returning the actual failed-test exit code.
sys.exit(command_exit)
