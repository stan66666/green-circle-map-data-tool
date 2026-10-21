"""Read-only evidence that space cleanup did not alter formal maps/artifacts/database."""
import hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
recovery=json.loads((OUT/'recovery-baseline.json').read_text(encoding='utf-8'))
sources=json.loads((ROOT/'docs/audits/project-maintenance-2026-10-11/sources.json').read_text(encoding='utf-8'))
protected={r['path']:r['sha256'] for r in recovery['files'] if r['path'].startswith('app_data/')}
for name,expected in protected.items():assert sha(ROOT/name)==expected,'Formal data changed: '+name
expected_paths={name for name in protected if name.startswith('app_data/maps/')}
actual_paths={p.relative_to(ROOT).as_posix() for m in sources['maps'] for p in (ROOT/'app_data/maps'/m['mapId']/'artifacts').rglob('*') if p.is_file()}
assert actual_paths==expected_paths
for m in sources['maps']:
 for source in m['originals']:assert sha(ROOT/source['path'])==source['sha256']
receipt={'status':'PASS','formalArtifactFilesUnchanged':len(expected_paths),'originalMapsUnchanged':len(sources['maps']),'databaseSha256':sha(ROOT/'app_data/database/green-circle.db'),'formalWrites':0}
(OUT/'space/formal-preservation.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(receipt))
