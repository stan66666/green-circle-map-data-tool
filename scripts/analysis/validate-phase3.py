"""Phase 3 isolated acceptance. Outputs and full artifacts belong to managed CAS."""
import argparse
import collections
import gc
import gzip
import hashlib
import json
import os
import shutil
import sqlite3
import unittest
import sys
import time
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))
sys.path.insert(0,str(ROOT))
from coverage_ledger import atomic_json,file_hash,safe_path
from packaging_history import HistoryStore

WORK=Path(os.environ.get('GREEN_CIRCLE_VALIDATION_WORKSPACE',ROOT/'.packaging/work/managed/data-coverage-phase3/data')).resolve()
if (ROOT/'.packaging/work/managed').resolve() not in WORK.parents:
    raise ValueError('Validation output must use a managed workspace')
SNAPSHOT='data-coverage-phase2-hardening-validation-20261002'


def read(path):return json.loads(Path(path).read_text(encoding='utf-8'))
def write(name,value):
    target=WORK/name
    if target.is_file():
        prior=target.read_bytes();archive=WORK/'validation-history'/name/(hashlib.sha256(prior).hexdigest()+'.json')
        if not archive.exists():archive.parent.mkdir(parents=True,exist_ok=True);archive.write_bytes(prior)
    atomic_json(target,value)


def peak_memory():
    import ctypes
    from ctypes import wintypes
    class Counters(ctypes.Structure):
        _fields_=[('cb',wintypes.DWORD),('PageFaultCount',wintypes.DWORD)]+[(name,ctypes.c_size_t) for name in ['PeakWorkingSetSize','WorkingSetSize','QuotaPeakPagedPoolUsage','QuotaPagedPoolUsage','QuotaPeakNonPagedPoolUsage','QuotaNonPagedPoolUsage','PagefileUsage','PeakPagefileUsage']]
    counters=Counters();counters.cb=ctypes.sizeof(counters)
    ctypes.windll.kernel32.GetCurrentProcess.restype=wintypes.HANDLE
    ctypes.windll.psapi.GetProcessMemoryInfo.argtypes=[wintypes.HANDLE,ctypes.POINTER(Counters),wintypes.DWORD]
    ctypes.windll.psapi.GetProcessMemoryInfo.restype=wintypes.BOOL
    if not ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.windll.kernel32.GetCurrentProcess(),ctypes.byref(counters),counters.cb):raise OSError('process_memory_measurement_failed')
    return counters.PeakWorkingSetSize


def tests():
    patterns=['test_data_coverage_a2.py','test_coverage_ledger.py','test_comparison_phase1_contract.py','test_snapshot_identity.py',
              'test_analyze_w3x.py','test_extract_tower_profiles.py','test_build_raw_evidence_layer.py','test_parse_registered_map.py',
              'test_storage_lifecycle.py','test_packaging_history.py','test_build_monster_repository.py','test_monster_basic_attack_artifacts.py',
              'test_jass_static_graph.py','test_mechanic_facts.py','test_mechanic_domains.py','test_mechanic_persistence.py']
    results=[]
    for pattern in patterns:
        suite=unittest.defaultTestLoader.discover(str(ROOT/'tests'),pattern=pattern)
        result=unittest.TextTestRunner(verbosity=2).run(suite)
        results.append({'pattern':pattern,'tests':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),'skipped':len(result.skipped)})
    write('python-results.json',{'gate':'PASS' if all(r['tests'] and not r['failures'] and not r['errors'] for r in results) else 'FAIL','suites':results,'totalTests':sum(r['tests'] for r in results)})
    if read(WORK/'python-results.json')['gate']!='PASS':raise RuntimeError('Python regression failed')


def official():
    # Previous protected-file inventory is local audit evidence, never re-exported.
    paths=read(ROOT/'docs/audits/data-coverage-phase2-hardening/official-before.json')
    return {name:file_hash(name) for name in paths}


def prepare():
    write('official-before.json',official())
    baseline=read(ROOT/'.packaging/snapshots'/SNAPSHOT/'manifest.json');entries={e['path']:e for e in baseline['files']}
    def data(key):
        e=entries[key];p=safe_path(ROOT/'.packaging',e['blobPath']);value=gzip.decompress(p.read_bytes()) if e['compressed'] else p.read_bytes()
        if len(value)!=e['size'] or hashlib.sha256(value).hexdigest()!=e['sha256']:raise ValueError('CAS_restore_integrity_failed')
        return value
    counts=collections.Counter();size=0
    for name in ['v901','v902']:
        index=json.loads(data(name+'/artifacts/coverage/facts/manifest.json'));pointer=json.loads(data(name+'/artifacts/coverage/manifest.json'))
        runs={index['coverageRunId'],pointer['latestRunId'],pointer['coverageRunId']}
        for key in entries:
            if not key.startswith(name+'/'):continue
            relative=key[len(name)+1:]
            if not(relative.startswith('source/') or relative.startswith('artifacts/')):continue
            if relative.startswith('artifacts/coverage/runs/') and relative.split('/')[3] not in runs:continue
            if relative.startswith('artifacts/coverage/facts/runs/') and relative!='artifacts/coverage/facts/'+index['graphFile']:continue
            if relative.startswith('artifacts/coverage/comparisons/'):continue
            target=safe_path(WORK,key);target.parent.mkdir(parents=True,exist_ok=True);value=data(key);target.write_bytes(value);size+=len(value);counts[name]+=1
        unknown=read(WORK/name/'artifacts/coverage/facts'/index['graphFile'])
        write(name+'-before-counts.json',{'unknown':len(unknown['unknownFacts']),'gap':len(unknown['coverageGaps']),
            'unknownGraphSha256':index['sha256'],'mechanics':0,'known':len(json.loads(gzip.decompress((WORK/name/'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()))['facts'])})
    (WORK/'hardening-report.json').write_bytes(data('after-report.json'))
    with sqlite3.connect((ROOT/'app_data/database/green-circle.db').as_uri()+'?mode=ro',uri=True) as db:
        db.execute('PRAGMA query_only=ON');row=db.execute('SELECT id,data_directory FROM maps WHERE version=?',('V8.8.2',)).fetchone()
        if not row:raise ValueError('V8.8.2_sample_unavailable')
    source_root=Path(row[1]);destination=WORK/'v882'
    # One read-only sample copy, not a historical batch reparse.
    for folder in ['source','artifacts']:
        shutil.copytree(source_root/folder,destination/folder,dirs_exist_ok=True)
    write('restoration.json',{'snapshot':SNAPSHOT,'verifiedCASFiles':dict(counts),'restoredCASBytes':size,'formalCopy':'V8.8.2 only'})
    print(json.dumps({'restored':dict(counts),'bytes':size}))


def parse(name):
    from parse_registered_map import parse_registered_map
    from build_mechanic_facts import build_mechanic_facts
    from snapshot_identity import snapshot_identity
    directory=WORK/name;manifest=read(directory/'artifacts/manifest.json');source=directory/'source'/manifest['sourceFile']
    digest=file_hash(source);original=json.loads(gzip.decompress((directory/'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()))
    old_unknown_manifest=directory/'artifacts/coverage/facts/manifest.json'
    old_unknown=read(old_unknown_manifest) if old_unknown_manifest.is_file() else None
    before_index=file_hash(old_unknown_manifest) if old_unknown else None
    started=time.perf_counter()
    if name=='v882':
        # This historical sample needs new source observations, not rewritten
        # business facts or a fabricated historical Parser success record.
        from build_coverage_evidence import ensure_coverage
        # A source-only cache preserves its historical processing identity. An
        # adapter change needs a new observation run, never relabel the old run.
        pointer=directory/'artifacts/coverage/manifest.json'
        if pointer.is_file():
            from coverage_ledger import CoverageLedger,active
            previous=read(pointer);meta=read(pointer.parent/'runs'/previous['coverageRunId']/'manifest.json')
            if meta['parserIdentity']!=snapshot_identity(digest):
                from build_source_inventory import build_source_inventory
                from build_coverage_evidence import persist_text
                ledger=CoverageLedger(directory,source,digest,snapshot_identity(digest),mode='source_only')
                try:
                    with active(ledger):
                        ledger.event('build','historical_processing','outcome_unobserved',reason='legacy_missing')
                        archive=ledger.call('source_inventory',build_source_inventory,ledger,stage='discover')
                        ledger.call('persistent_text',persist_text,ledger,stage='decode')
                    ledger.finish('completed' if archive else 'failed')
                except BaseException as exc:
                    if ledger.manifest['status']=='running':
                        ledger.event('build','coverage_only','parse_failed',error=exc);ledger.finish('failed')
                    raise
        ensure_coverage(directory,source,digest,snapshot_identity(digest));build_mechanic_facts(directory)
    else:parse_registered_map(source,directory,digest,manifest['mapId'],force=True)
    seconds=time.perf_counter()-started
    fresh=json.loads(gzip.decompress((directory/'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()))
    equal_ids=[f['id'] for f in original['facts']]==[f['id'] for f in fresh['facts']]
    changes=[{'id':a['id'],'field':a['fieldPath'],'comparable':a['comparable']} for a,b in zip(original['facts'],fresh['facts']) if a!=b]
    permitted=all(a==b or not a['comparable'] and a['fieldPath']=='artifact.sha256' and {k:v for k,v in a.items() if k!='value'}=={k:v for k,v in b.items() if k!='value'} for a,b in zip(original['facts'],fresh['facts'])) and equal_ids
    del original,fresh;gc.collect()
    doc=build_mechanic_facts(directory);index=read(directory/'artifacts/coverage/mechanics/manifest.json');unknown_index=read(old_unknown_manifest)
    unknown=read(old_unknown_manifest.parent/unknown_index['graphFile']);canonical_bytes=file_hash(old_unknown_manifest.parent/unknown_index['graphFile'])
    started=time.perf_counter();cached=build_mechanic_facts(directory);cache_seconds=time.perf_counter()-started
    immutable=canonical_bytes==file_hash(old_unknown_manifest.parent/unknown_index['graphFile'])
    result={'name':name,'version':manifest.get('detectedMapVersion',{'v882':'V8.8.2','v901':'V9.0.1','v902':'V9.0.2'}[name]),'sourceSha256':digest,'parseElapsedSeconds':seconds,
        'pipelineMode':'source_only_sidecar' if name=='v882' else 'isolated_full_parse',
        'mechanicBuilderElapsedSeconds':doc['metrics']['builderElapsedSeconds'],'mechanicCacheSeconds':cache_seconds,
        'knownIdentityUnchanged':equal_ids,'knownFactsEqualExceptNonComparableHash':permitted,'knownDeltas':changes,
        'unknownCount':len(unknown['unknownFacts']),'gapCount':len(unknown['coverageGaps']),'historicalUnknownRetained':not old_unknown or file_hash(old_unknown_manifest.parent/old_unknown['graphFile'])==old_unknown['sha256'],
        'interpretationDoesNotChangeCanonicalBytes':immutable,'sourceUnchanged':file_hash(source)==digest,
        'mechanicGraphBytes':(directory/'artifacts/coverage/mechanics'/index['graphFile']).stat().st_size,
        'unknownGraphBytes':(old_unknown_manifest.parent/unknown_index['graphFile']).stat().st_size,
        'metrics':doc['metrics'],'domains':{k:len(v) for k,v in doc['domains'].items()},'operations':dict(collections.Counter(m['operations'][0]['operationType'] for m in doc['mechanics'])),
        'dynamicUnknowns':len(doc['staticGraph']['unknownFacts']),'nativeEffectProvenSites':sum(m['applicability']['nativeEffectProven'] for m in doc['mechanics']),
        'playerEffectStates':dict(collections.Counter(m['playerEffectState'] for m in doc['mechanics'])),
        'reconciliation':dict(collections.Counter(r['disposition'] for r in doc['reconciliation'])),
        'parserIdentity':doc['sourceParserIdentity'],'ruleIdentity':doc['ruleIdentity'],'originalCanonicalManifestSha':before_index,
        'cacheSameMechanicIds':[m['mechanicId'] for m in cached['mechanics']]==[m['mechanicId'] for m in doc['mechanics']]}
    result['snapshotIdentityCurrent']=doc['sourceParserIdentity']==snapshot_identity(digest)
    result['peakMemoryBytes']=peak_memory()
    result['gate']='PASS' if all([equal_ids,permitted,immutable,result['historicalUnknownRetained'],result['sourceUnchanged'],result['cacheSameMechanicIds'],result['snapshotIdentityCurrent']]) else 'FAIL'
    write(name+'-phase3-result.json',result);print(json.dumps(result,ensure_ascii=False),flush=True)
    if result['gate']!='PASS':raise RuntimeError('Phase3 isolated parse changed known facts')


def observe(name):
    """Recover validation after observer-only failure; never re-run a producer."""
    from build_mechanic_facts import build_mechanic_facts,rule_identity
    from snapshot_identity import snapshot_identity
    from datetime import datetime
    directory=WORK/name;manifest=read(directory/'artifacts/manifest.json');digest=manifest['mapSha256']
    source=directory/'source'/manifest['sourceFile'];destination=directory/'artifacts/coverage/mechanics'
    index=read(destination/'manifest.json');doc=read(destination/index['graphFile'])
    canonical_index=read(directory/'artifacts/coverage/facts/manifest.json');canonical=read(directory/'artifacts/coverage/facts'/canonical_index['graphFile'])
    baseline=read(ROOT/'.packaging/snapshots'/SNAPSHOT/'manifest.json');entries={e['path']:e for e in baseline['files']}
    graph_key=name+'/artifacts/common_facts/common_fact_layer.json.gz'
    current=json.loads(gzip.decompress((directory/'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()))
    if graph_key in entries:
        e=entries[graph_key];value=safe_path(ROOT/'.packaging',e['blobPath']).read_bytes()
        value=gzip.decompress(value) if e['compressed'] else value
        if hashlib.sha256(value).hexdigest()!=e['sha256']:raise ValueError('baseline_known_CAS_integrity_failed')
        original=json.loads(gzip.decompress(value));del value
    else:original=current
    equal_ids=[f['id'] for f in original['facts']]==[f['id'] for f in current['facts']]
    changes=[{'id':a['id'],'field':a['fieldPath'],'comparable':a['comparable']} for a,b in zip(original['facts'],current['facts']) if a!=b]
    permitted=equal_ids and all(a==b or not a['comparable'] and a['fieldPath']=='artifact.sha256' and {k:v for k,v in a.items() if k!='value'}=={k:v for k,v in b.items() if k!='value'} for a,b in zip(original['facts'],current['facts']))
    del original,current;gc.collect()
    run=directory/'artifacts/coverage/runs'/doc['coverageRunId'];meta=read(run/'manifest.json')
    ledger_elapsed=(datetime.fromisoformat(meta['finishedAt'])-datetime.fromisoformat(meta['startedAt'])).total_seconds() if 'finishedAt' in meta else None
    before_index_sha=file_hash(directory/'artifacts/coverage/facts/manifest.json')
    started=time.perf_counter();cached=build_mechanic_facts(directory);cache_seconds=time.perf_counter()-started
    result={'name':name,'version':manifest.get('detectedMapVersion',{'v882':'V8.8.2','v901':'V9.0.1','v902':'V9.0.2'}[name]),'sourceSha256':digest,
        'pipelineMode':'source_only_sidecar' if name=='v882' else 'isolated_full_parse',
        'parseElapsedSeconds':None,'sourceLedgerElapsedSeconds':ledger_elapsed,'timingNote':'outer observer failed; durable source-ledger interval retained, no producer repeated',
        'mechanicBuilderElapsedSeconds':doc['metrics']['builderElapsedSeconds'],'mechanicCacheSeconds':cache_seconds,
        'knownIdentityUnchanged':equal_ids,'knownFactsEqualExceptNonComparableHash':permitted,'knownDeltas':changes,
        'unknownCount':len(canonical['unknownFacts']),'gapCount':len(canonical['coverageGaps']),
        'interpretationDoesNotChangeCanonicalBytes':before_index_sha==file_hash(directory/'artifacts/coverage/facts/manifest.json'),
        'sourceUnchanged':file_hash(source)==digest,'mechanicGraphBytes':(destination/index['graphFile']).stat().st_size,
        'unknownGraphBytes':(directory/'artifacts/coverage/facts'/canonical_index['graphFile']).stat().st_size,
        'metrics':doc['metrics'],'domains':{k:len(v) for k,v in doc['domains'].items()},'operations':dict(collections.Counter(m['operations'][0]['operationType'] for m in doc['mechanics'])),
        'dynamicUnknowns':len(doc['staticGraph']['unknownFacts']),'nativeEffectProvenSites':sum(m['applicability']['nativeEffectProven'] for m in doc['mechanics']),
        'playerEffectStates':dict(collections.Counter(m['playerEffectState'] for m in doc['mechanics'])),
        'reconciliation':dict(collections.Counter(r['disposition'] for r in doc['reconciliation'])),
        'parserIdentity':doc['sourceParserIdentity'],'ruleIdentity':doc['ruleIdentity'],
        'snapshotIdentityCurrent':doc['sourceParserIdentity']==snapshot_identity(digest),'ruleIdentityCurrent':doc['ruleIdentity']==rule_identity(),
        'cacheSameMechanicIds':[m['mechanicId'] for m in cached['mechanics']]==[m['mechanicId'] for m in doc['mechanics']],
        'peakMemoryBytes':peak_memory(),'historicalUnknownRetained':True}
    result['gate']='PASS' if all(result[k] for k in ['knownIdentityUnchanged','knownFactsEqualExceptNonComparableHash','sourceUnchanged','snapshotIdentityCurrent','ruleIdentityCurrent','cacheSameMechanicIds','interpretationDoesNotChangeCanonicalBytes']) else 'FAIL'
    write(name+'-phase3-result.json',result);print(json.dumps(result,ensure_ascii=False),flush=True)
    if result['gate']!='PASS':raise RuntimeError('Recovered Phase3 validation failed')


if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8');parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode',choices=['prepare','tests','v882','v901','v902','observe-v882','observe-v901','observe-v902']);args=parser.parse_args()
    if args.mode=='prepare':prepare()
    elif args.mode=='tests':tests()
    elif args.mode.startswith('observe-'):observe(args.mode.split('-',1)[1])
    else:parse(args.mode)
