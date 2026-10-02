"""Isolated A1 validation only; never writes official DB/maps."""
import argparse
import gc
import gzip
import json
import shutil
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from parse_registered_map import parse_registered_map, _parse_registered_map_business
from coverage_ledger import file_hash, validate_run, coverage_available


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace', type=Path, required=True, help='Existing managed workspace payload directory')
    parser.add_argument('--candidate', type=Path, required=True, help='Explicit isolated V9.0.2 source map')
    args = parser.parse_args()
    workspace = args.workspace.resolve(strict=True)
    managed = (ROOT / '.packaging/work/managed').resolve()
    if managed not in workspace.parents or workspace.name != 'data':
        parser.error('--workspace must be an existing managed workspace payload directory')
    marker = workspace.parent / '.lifecycle.json'
    if not marker.is_file() or json.loads(marker.read_text(encoding='utf-8')).get('state') != 'running':
        parser.error('--workspace must belong to a running Storage Lifecycle workspace')
    connection = sqlite3.connect("file:" + str(ROOT / "app_data/database/green-circle.db") + "?mode=ro", uri=True)
    rows = connection.execute("SELECT version,repository_file_path,file_path FROM maps WHERE version IN ('V8.8.2','V9.0.1')").fetchall()
    connection.close()
    sources = {version: Path(repository or source) for version, repository, source in rows}
    sources["V9.0.2"] = args.candidate.resolve(strict=True)
    results = []
    for version in ['V8.8.2','V9.0.1','V9.0.2']:
        source=sources[version]
        digest=file_hash(source)
        name={'V8.8.2':'known-normal','V9.0.1':'v901','V9.0.2':'v902'}[version]
        output=workspace/name
        output.mkdir(exist_ok=True)
        (output/'source').mkdir(exist_ok=True)
        local=output/'source'/source.name
        if not local.exists():shutil.copyfile(source,local)
        baseline=workspace/(name+'-without-ledger')
        started=time.perf_counter()
        _parse_registered_map_business(local,baseline,digest,'a1-'+name,force=True)
        baseline_seconds=time.perf_counter()-started
        gc.collect()
        started=time.perf_counter()
        result=parse_registered_map(local,output,digest,'a1-'+name,force=True)
        seconds=time.perf_counter()-started
        gc.collect()
        def graph(directory):
            with gzip.open(directory/'artifacts/common_facts/common_fact_layer.json.gz','rt',encoding='utf-8') as stream:
                return json.load(stream)
        old=graph(baseline);new=graph(output)
        facts_equal=old['facts']==new['facts']
        ids_equal=[f['id'] for f in old['facts']]==[f['id'] for f in new['facts']]
        del old,new;gc.collect()
        pointer=json.loads((output/'artifacts/coverage/manifest.json').read_text(encoding='utf-8'))
        run=output/'artifacts/coverage/runs'/pointer['coverageRunId']
        validation=validate_run(output,run)
        inventory=json.loads((run/'source_inventory.json').read_text(encoding='utf-8'))['members']
        records=[json.loads(line) for line in (run/'processing_results.jsonl').read_text(encoding='utf-8').splitlines()]
        from collections import Counter
        root=output/'artifacts/coverage'
        storage=sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
        business_before=file_hash(output/'artifacts/common_facts/common_fact_layer.json.gz')
        started=time.perf_counter();cached=parse_registered_map(local,output,digest,'a1-'+name)
        cache_seconds=time.perf_counter()-started
        cached_business_equal=business_before==file_hash(output/'artifacts/common_facts/common_fact_layer.json.gz')
        entry={'version':version,'source':str(source),'sha256':digest,'directory':str(output.relative_to(ROOT)),
               'baselineSeconds':baseline_seconds,'a1Seconds':seconds,'incrementSeconds':seconds-baseline_seconds,
               'coverageBytes':storage,'validation':validation,'membersByKind':dict(Counter(m['sourceKind'] for m in inventory)),
               'readsByStatus':dict(Counter(m['readStatus'] for m in inventory)),
               'processingByStatus':dict(Counter(r['status'] for r in records)),
               'factsEqual':facts_equal,'factIdsEqual':ids_equal,'cacheHit':cached['cache_hit'],
               'cacheBusinessUnchanged':cached_business_equal,'cacheSeconds':cache_seconds,
               'sourceUnchanged':digest==file_hash(source),'coverageAvailable':coverage_available(output,digest)}
        results.append(entry)
        (workspace/'real-map-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps(entry,ensure_ascii=False),flush=True)
        if not all([facts_equal,ids_equal,validation['valid'],cached['cache_hit'],cached_business_equal,entry['sourceUnchanged']]):
            raise RuntimeError('A1 real map acceptance failed')
    print('A1 real-map validation complete',flush=True)


if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
