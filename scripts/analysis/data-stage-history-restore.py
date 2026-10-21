"""Restore an explicitly chosen compacted historical snapshot into a fresh owned tree."""
import argparse,json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'tools'))
from packaging_history import HistoryStore
from storage_lifecycle import StorageLifecycle
parser=argparse.ArgumentParser();parser.add_argument('--id',required=True);args=parser.parse_args()
allowed={'compact-'+name+'-20261011' for name in ['comparison-data-repair-20261004','gate-reports','hotfix-20261004','final-closeout-20261004']}
assert args.id in allowed,'Restore only a reviewed exact history ID'
workspace=StorageLifecycle(ROOT).begin('Explicit restoration of compacted historical material')
store=HistoryStore(Path('\\\\?\\'+str(ROOT)));assert store.verify(args.id)['valid']
destination=Path(workspace['path'])/'restored'
result=store.restore(args.id,'.packaging/work/managed/'+workspace['workspaceId']+'/data/restored')
print(json.dumps({'workspace':workspace,'restore':result,'note':'Keep this explicitly requested restoration until review is finished. Never copy over formal or concurrent files.'},ensure_ascii=False))
