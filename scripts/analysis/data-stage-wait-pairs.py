"""Wait for every original map's current isolated identity, then run the actual pair service."""
import json
from pathlib import Path
import subprocess
import sys
import time
import os
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from snapshot_identity import snapshot_identity
names=['isolated-parses.json','refresh-isolated-parses.json','final879-isolated-parses.json','final881-isolated-parses.json','final882-isolated-parses.json','prior-isolated-parses.json','latest-isolated-parses.json']
expected=json.loads((OUT/'baseline.json').read_text(encoding='utf-8'))['maps']
last=None;deadline=time.monotonic()+45*60
while time.monotonic()<deadline:
    rows={}
    try:
        for name in names:
            p=OUT/name
            if p.exists():
                for row in json.loads(p.read_text(encoding='utf-8'))['maps']:
                    if row['exitCode']==0:rows[row['mapId']]=row
        ready=[]
        for original in expected:
            row=rows.get(original['id'])
            if row and json.loads((Path(row['target'])/'artifacts/manifest.json').read_text(encoding='utf-8')).get('snapshotIdentity')==snapshot_identity(original['file_hash']):ready.append(original['version'])
    except (json.JSONDecodeError,FileNotFoundError):time.sleep(5);continue
    if ready!=last:print(json.dumps({'currentIsolatedMaps':len(ready),'of':len(expected),'versions':ready}),flush=True);last=ready
    if len(ready)==len(expected):break
    time.sleep(15)
else:raise SystemExit('Current isolated map set incomplete; no formal writes')
subprocess.run([sys.executable,'-X','utf8',str(ROOT/'scripts/analysis/data-stage-artifact-diff.py')],cwd=ROOT,check=True)
result=subprocess.run([str(ROOT/'node_modules/.bin/tsx.cmd'),str(ROOT/'scripts/analysis/data-stage-isolated-comparison.ts'),'--full'],cwd=ROOT,env={**os.environ,'TSX_TSCONFIG_PATH':'tsconfig.electron.json'})
raise SystemExit(result.returncode)
