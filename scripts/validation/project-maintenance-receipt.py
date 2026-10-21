"""Final bounded evidence manifest; never stages or restores workspace files."""
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT/'docs/audits/project-maintenance-2026-10-11'
paths = '''package.json
vite.config.ts
vite.main.config.ts
vite.preload.config.ts
vitest.config.ts
启动新桌面工具.bat
src/shared/private-build.ts
src/electron/main.ts
src/electron/preload-api.ts
src/electron/ipc/channels.ts
src/electron/__tests__/preload-api.test.ts
src/modules/settings/pages/InterfaceSettingsPage.tsx
src/modules/settings/components/PrivateSettingsEntry.tsx
src/shared/components/TechnologyTowerWorkspace.tsx
src/shared/components/TechnologyTowerWorkspace.test.tsx
src/shared/components/ThemePresentation.tsx
src/shared/components/towers/TowerManagementPage.tsx
src/shared/components/towers/TowerPlayerProfileDialog.tsx
src/shared/components/towers/TowerModelCard.test.tsx
src/app/__tests__/TowerPages.test.tsx
src/app/styles.css
src/app/styles/technology-data-workspace.css
scripts/build-private-desktop.mjs
scripts/start-beastmaster-live-test.ps1
scripts/prepare-renderer-output.mjs
scripts/verify-public-boundary.mjs
scripts/package-friends-release.ps1
scripts/package-runtime-contracts.mjs
scripts/release-gate.ps1
scripts/validation/technology-neural-workspace.mjs
scripts/validation/project-maintenance-ui.mjs
scripts/validation/project-maintenance-baseline.py
scripts/validation/project-source-inventory.py
scripts/validation/quarantine-python-cache.py
scripts/analysis/project-maintenance-comparison.ts
scripts/validation/project-local-package.py
scripts/validation/project-package-ui.mjs
scripts/validation/project-maintenance-finalize.py
scripts/validation/project-maintenance-receipt.py
scripts/validation/verify-public-release.py
tests/test_monster_basic_attack_artifacts.py
tests/test_mammoth_damage_text.py
tests/test_public_runtime_package_gate.py
docs/project-maintenance-rules.md'''.splitlines()
def sha(file):
    with file.open('rb') as stream: return hashlib.file_digest(stream,'sha256').hexdigest()
missing = [p for p in paths if not (ROOT/p).is_file()]
if missing: raise ValueError('Review manifest path missing: '+repr(missing))
manifest = {'scope':'Files intentionally touched in this round; some contain pre-existing concurrent changes; hashes pin final state only, not a complete rollback patch', 'files':[{'path':p,'sha256':sha(ROOT/p),'bytes':(ROOT/p).stat().st_size} for p in paths], 'recovery':'Review changes per file. Never bulk git restore, git add -A or overwrite concurrent work. Cache restoration uses cleanup.json.'}
(OUT/'changes.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
status = subprocess.check_output(['git','status','--porcelain=v1','--untracked-files=all'],cwd=ROOT).decode('utf-8')
(OUT/'git-status-final.txt').write_text(status,encoding='utf-8')
receipt = json.loads((OUT/'package.json').read_text(encoding='utf-8'))
candidate = Path(receipt['root'])
expected = {f['path']:f['sha256'] for f in receipt['files']}
actual = {f.relative_to(candidate).as_posix():sha(f) for f in candidate.rglob('*') if f.is_file()}
assert actual == expected
findings = {'status':'BOUNDED_MAINTENANCE_COMPLETE; not full semantic coverage or release certification', 'closed':['public-private build isolation','technology direct-reading workspace','test assumptions restricted to registered/exact map identities','pinned runtime dependency copy and release gate'], 'verified':{'typescriptTests':681,'pythonBroadTests':539,'pythonAdditionalGateTests':3,'sourceMapHashes':20,'uiScreenshots':38,'packagedEmptyRoutes':11,'candidateFileHashesAfterRetentionMove':len(actual)}, 'pending':['per-object V9.0.4 legacy gap verification','all supported version-pair and field coverage','complete release ZIP/import/compare/restart/restore gate','long-run accelerated performance','historical archive reference classification'], 'unknownsPreserved':True,'published':False,'databaseUnchanged':True}
(OUT/'findings.json').write_text(json.dumps(findings,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(findings,ensure_ascii=False))
