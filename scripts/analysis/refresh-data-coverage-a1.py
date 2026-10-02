"""Refresh only the three isolated A1 snapshots after an identity-changing repair."""
import argparse
import gc
import gzip
import json
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from parse_registered_map import parse_registered_map
from coverage_ledger import file_hash, validate_run, coverage_available


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("name",choices=['known-normal','v901','v902'])
    args=parser.parse_args()
    workspace=ROOT/'.packaging/work/managed/data-coverage-a1-20261002/data'
    directory=workspace/args.name
    initial=json.loads((workspace/'real-map-results-initial.json').read_text(encoding='utf-8'))
    record=next(r for r in initial if Path(r['directory']).name==args.name)
    source=next((directory/'source').glob('*.w3x'))
    started=time.perf_counter()
    parse_registered_map(source,directory,record['sha256'],'a1-'+args.name,force=True)
    record['a1Seconds']=time.perf_counter()-started
    record['incrementSeconds']=record['a1Seconds']-record['baselineSeconds']
    def graph(d):
        with gzip.open(d/'artifacts/common_facts/common_fact_layer.json.gz','rt',encoding='utf-8') as stream:return json.load(stream)
    old=graph(workspace/(args.name+'-without-ledger'));new=graph(directory)
    aa={f['id']:f for f in old['facts']};bb={f['id']:f for f in new['facts']}
    record['factIdsEqual']=aa.keys()==bb.keys()
    differences=[{'factId':i,'fieldPath':aa[i]['fieldPath'],'comparable':aa[i]['comparable']} for i in aa.keys()&bb.keys() if aa[i]!=bb[i]]
    record['factsEqual']=not differences
    record['technicalHashDifferences']=differences
    record['domainFactsEqual']=all(row['fieldPath']=='artifact.sha256' and row['comparable'] is False for row in differences)
    record['normalizedArtifactsEqual']=[a['comparableSha256'] for a in old['sourceArtifacts']]==[a['comparableSha256'] for a in new['sourceArtifacts']]
    del old,new,aa,bb;gc.collect()
    pointer=json.loads((directory/'artifacts/coverage/manifest.json').read_text(encoding='utf-8'))
    run=directory/'artifacts/coverage/runs'/pointer['coverageRunId']
    record['validation']=validate_run(directory,run)
    record['coverageBytes']=sum(p.stat().st_size for p in run.rglob('*') if p.is_file())
    record['totalCoverageBytes']=sum(p.stat().st_size for p in (directory/'artifacts/coverage').rglob('*') if p.is_file())
    records=[json.loads(line) for line in (run/'processing_results.jsonl').read_text(encoding='utf-8').splitlines()]
    record['processingByStatus']=dict(Counter(r['status'] for r in records))
    before=file_hash(directory/'artifacts/common_facts/common_fact_layer.json.gz')
    started=time.perf_counter();cached=parse_registered_map(source,directory,record['sha256'],'a1-'+args.name)
    record.update(cacheHit=cached['cache_hit'],cacheSeconds=time.perf_counter()-started,
                  cacheBusinessUnchanged=before==file_hash(directory/'artifacts/common_facts/common_fact_layer.json.gz'),
                  coverageAvailable=coverage_available(directory,record['sha256']),sourceUnchanged=record['sha256']==file_hash(record['source']))
    record['passed']=all(record[key] for key in ['factIdsEqual','domainFactsEqual','normalizedArtifactsEqual','cacheHit','cacheBusinessUnchanged','coverageAvailable','sourceUnchanged']) and record['validation']['valid']
    (workspace/(args.name+'-final-results.json')).write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(record,ensure_ascii=False),flush=True)
    if not record['passed']:raise SystemExit(1)


if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
