"""Pin registered original archives and existing artifact/snapshot coverage."""
import hashlib
import json
from pathlib import Path
import sqlite3
root = Path(__file__).resolve().parents[2]
out = root/'docs/audits/project-maintenance-2026-10-11/sources.json'
def read(p): return json.loads(p.read_text(encoding='utf-8-sig'))
def sha(p):
    with p.open('rb') as stream: return hashlib.file_digest(stream,'sha256').hexdigest()
db = sqlite3.connect((root/'app_data/database/green-circle.db').as_uri()+'?mode=ro',uri=True)
db.row_factory = sqlite3.Row
try: maps = [dict(row) for row in db.execute('SELECT * FROM maps')]
finally: db.close()
rows = []
for m in maps:
    directory = root/'app_data/maps'/m['id']
    candidates = list((directory/'source').glob('*.w3x')) + list((directory/'source').glob('*.w3m'))
    original = [{'path':p.relative_to(root).as_posix(),'sha256':sha(p),'matchesRegistration':sha(p)==m['file_hash']} for p in candidates]
    manifest_path = directory/'artifacts/manifest.json'
    manifest = read(manifest_path) if manifest_path.exists() else {}
    pointer_path = directory/'fact-snapshots/reconstruction/active.json'
    pointer = read(pointer_path) if pointer_path.exists() else None
    raw = directory/'artifacts/raw'
    raw_names = [p.name for p in raw.glob('*') if p.is_file()]
    required = ['war3map.j','Units__AbilityData.slk','Units__UnitAbilities.slk','Units__UpgradeData.slk','Units__CampaignUnitStrings.txt']
    members = {}
    for name in ['tower_database/growth_towers','tower_database/hero_towers','player_profiles']:
        folder = directory/'artifacts'/name
        members[name] = len(list(folder.rglob('*.json'))) if folder.exists() else None
    rows.append({'mapId':m['id'],'version':m['version'],'dataRole':m['data_role'],'originals':original,'originalVerified':bool(original) and any(p['matchesRegistration'] for p in original),'artifactManifestStatus':manifest.get('status'),'manifestHashMatches':manifest.get('mapSha256')==m['file_hash'],'parserVersion':manifest.get('parserVersion'),'snapshotIdentity':manifest.get('snapshotIdentity'),'requiredExtractedInputsMissing':[n for n in required if n not in raw_names],'rawFileCount':len(raw_names),'projectionCounts':members,'activeReconstructionPointer':pointer,'boundary':'Original hash and artifact presence only; object/field semantics and native gameplay coverage are not certified'})
result = {'scope':'20 registered maps; original archive hashes, extracted prerequisites and existing projections; independent from legacy damage-gap audit','maps':rows,'originalVerifiedCount':sum(r['originalVerified'] for r in rows),'manifestHashMatchesCount':sum(r['manifestHashMatches'] for r in rows),'missingInputMaps':sum(bool(r['requiredExtractedInputsMissing']) for r in rows)}
out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in result.items() if k!='maps'},ensure_ascii=False))
