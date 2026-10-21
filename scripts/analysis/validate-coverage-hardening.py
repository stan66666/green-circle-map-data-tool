"""Bounded Phase 2 acceptance on restored A1 copies; no official writes."""
import collections
import gc
import gzip
import hashlib
import json
import sys
import time
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))
from parse_registered_map import parse_registered_map
from build_coverage_facts import build_coverage_facts
from coverage_ledger import file_hash,validate_run
import coverage_storage as storage

WORK=ROOT/'.packaging/work/managed/coverage-hardening/data'

def graph(directory):
    with gzip.open(directory/'artifacts/common_facts/common_fact_layer.json.gz','rt',encoding='utf-8') as stream:return json.load(stream)

def read_unknown_baseline(directory):
    """Read the prior graph through storage without invoking the rebuild."""
    root=directory/'artifacts/coverage/facts'
    pointer=json.loads(storage.read_text(root/'manifest.json'))
    name=pointer['graphFile']
    if not isinstance(name,str) or not name or Path(name).is_absolute() or any(c in name for c in '\\:') or any(part in {'','.','..'} for part in name.split('/')):
        raise ValueError('unsafe_unknown_graph_member')
    prior_path=root/name
    data=storage.read_bytes(prior_path)
    if hashlib.sha256(data).hexdigest()!=pointer['sha256']:
        raise ValueError('prior_unknown_graph_hash_mismatch')
    return pointer,prior_path,json.loads(data)

def main(name):
    directory=WORK/name
    manifest=json.loads((directory/'artifacts/manifest.json').read_text(encoding='utf-8'))
    source=directory/'source'/manifest['sourceFile'];digest=file_hash(source)
    prior_pointer,prior_path,prior_unknown=read_unknown_baseline(directory)
    old=graph(directory)
    started=time.perf_counter()
    parse_registered_map(source,directory,digest,manifest['mapId'],force=True)
    full_seconds=time.perf_counter()-started
    new=graph(directory)
    # Only the already non-comparable serialization hashes may reorder.
    deltas=[{'id':a['id'],'fieldPath':a['fieldPath'],'comparable':a['comparable']}
            for a,b in zip(old['facts'],new['facts']) if a!=b]
    business_equal=len(old['facts'])==len(new['facts']) and all(
        a==b or (not a['comparable'] and a['fieldPath']=='artifact.sha256' and {k:v for k,v in a.items() if k!='value'}=={k:v for k,v in b.items() if k!='value'})
        for a,b in zip(old['facts'],new['facts']))
    identities_equal=[f['id'] for f in old['facts']]==[f['id'] for f in new['facts']]
    relations_equal=old['relations']==new['relations'];entities_equal=old['entities']==new['entities']
    del old,new;gc.collect()
    pointer=json.loads(storage.read_text(directory/'artifacts/coverage/manifest.json'))
    run=directory/'artifacts/coverage/runs'/pointer['coverageRunId'];validation=validate_run(directory,run)
    started=time.perf_counter();document=build_coverage_facts(directory,force=True);a2_seconds=time.perf_counter()-started
    started=time.perf_counter();build_coverage_facts(directory);a2_cache_seconds=time.perf_counter()-started
    index=directory/'artifacts/coverage/facts/manifest.json';unknown_before=file_hash(index)
    business_before=file_hash(directory/'artifacts/common_facts/common_fact_layer.json.gz')
    started=time.perf_counter();cache=parse_registered_map(source,directory,digest,manifest['mapId']);cache_seconds=time.perf_counter()-started
    facts_root=index.parent
    sizes={'latestGraphBytes':(facts_root/json.loads(index.read_text(encoding='utf-8'))['graphFile']).stat().st_size,
           'retainedUnknownBytes':sum(p.stat().st_size for p in facts_root.rglob('*') if p.is_file())}
    result={'name':name,'version':manifest['detectedMapVersion'],'sourceSha256':digest,
            'fullPipelineSeconds':full_seconds,'a2RebuildSeconds':a2_seconds,'a2CacheSeconds':a2_cache_seconds,'businessCacheSeconds':cache_seconds,
            'businessFactsEqualExceptNonComparableHash':business_equal,'factIdsEqual':identities_equal,
            'relationsEqual':relations_equal,'entitiesEqual':entities_equal,'nonComparableDeltas':deltas,
            'cacheHit':cache['cache_hit'],'cacheKnownBytesUnchanged':business_before==file_hash(directory/'artifacts/common_facts/common_fact_layer.json.gz'),
            'cacheUnknownManifestUnchanged':unknown_before==file_hash(index),'sourceUnchanged':digest==file_hash(source),
            'a1Validation':validation,'unknownFacts':len(document['unknownFacts']),'gaps':len(document['coverageGaps']),
            'evidenceIds':len(document['evidenceIds']),'factTypes':dict(collections.Counter(f['factType'] for f in document['unknownFacts'])),
            'gapCategories':dict(collections.Counter(g['category'] for g in document['coverageGaps'])),
            'candidateIdentities':sum(f['identityStatus']=='candidate' for f in document['unknownFacts']),
            'parserIdentity':document['parserIdentity'],'storage':sizes}
    result['baselineUnknownGraph']={'graphFile':prior_pointer['graphFile'],'sha256':prior_pointer['sha256']}
    result['unknownFactIdsEqual']=sorted(f['unknownFactId'] for f in prior_unknown['unknownFacts'])==sorted(f['unknownFactId'] for f in document['unknownFacts'])
    result['coverageGapIdsEqual']=sorted(g['gapId'] for g in prior_unknown['coverageGaps'])==sorted(g['gapId'] for g in document['coverageGaps'])
    result['historicalGraphRetained']=storage.is_file(prior_path) and file_hash(prior_path)==prior_pointer['sha256']
    result['pass']=all([result['unknownFactIdsEqual'],result['coverageGapIdsEqual'],result['historicalGraphRetained'],business_equal,identities_equal,relations_equal,entities_equal,result['cacheHit'],result['cacheKnownBytesUnchanged'],result['cacheUnknownManifestUnchanged'],result['sourceUnchanged'],validation['valid']])
    (WORK/(name+'-hardening-result.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(result,ensure_ascii=False),flush=True)
    if not result['pass']:raise RuntimeError('Real map Phase 2 acceptance failed')

if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8');main(sys.argv[1])
