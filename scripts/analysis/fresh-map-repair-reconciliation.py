"""Read-only repair observer. Full ledgers stay in the supplied managed workspace.

Requires before/root-cause evidence and completed forward/reverse validation.
No Parser calls, database writes, Gold changes, or version-specific rules.
"""
import argparse
import collections
import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))
from coverage_ledger import atomic_json,file_hash,read_jsonl,safe_path,validate_run


def read(path):return json.loads(path.read_text(encoding='utf-8'))


def differences(a,b,path='$'):
    if type(a)!=type(b):return [{'path':path,'old':a,'new':b}]
    if isinstance(a,dict):
        return [r for key in sorted(set(a)|set(b)) for r in differences(a.get(key),b.get(key),path+'.'+key)]
    if isinstance(a,list):
        if len(a)!=len(b):return [{'path':path+'.length','old':len(a),'new':len(b)}]
        return [r for i,(x,y) in enumerate(zip(a,b)) for r in differences(x,y,path+f'[{i}]')]
    return [] if a==b else [{'path':path,'old':a,'new':b}]


def audit(work):
    managed=(ROOT/'.packaging/work/managed').resolve()
    if managed not in work.parents:raise ValueError('managed_workspace_required')
    report=read(work/'forward-report.json');old_proofs=read(work/'root-cause-ledger.json')
    documents={};inventories={};source_audits={};mechanics={};unknowns={};common={}
    for name in ['v902','v903']:
        directory=work/name;pointer=read(directory/'artifacts/coverage/manifest.json')
        run=directory/'artifacts/coverage/runs'/pointer['coverageRunId']
        latest=directory/'artifacts/coverage/runs'/pointer['latestRunId']
        members=read(run/'source_inventory.json')['members'];inventories[name]={m['memberId']:m for m in members}
        rows,errors=read_jsonl(run/'processing_results.jsonl')
        evidence,ev_errors=read_jsonl(run/'evidence.jsonl')
        empty=[m for m in members if m['readStatus']=='read_ok_empty']
        evidence_index={r['evidenceId']:r for r in evidence}
        for member in empty:
            block=member['blockMetadata'];assert block['file_size']==block['compressed_size']==0
            raw=next(evidence_index[e] for e in member['evidenceIds'] if evidence_index[e]['evidenceKind']=='decoded_bytes')
            assert raw['rawHash']==hashlib.sha256(b'').hexdigest() and raw['rawBytesRef']['start']==raw['rawBytesRef']['end']
        source_audits[name]={'sourceSha256':pointer['sourceSha256'],'sourceRunId':pointer['coverageRunId'],
          'latestRunId':pointer['latestRunId'],'sourceValidation':validate_run(directory,run),'latestValidation':validate_run(directory,latest),
          'inventoryCount':len(members),'archiveMembers':sum(m['sourceKind']=='archive_member' for m in members),
          'readStates':dict(collections.Counter(m['readStatus'] for m in members)),
          'sourceFailures':sum(m['readStatus']=='read_failed' for m in members),
          'processingStates':dict(collections.Counter(r['status'] for r in rows)),
          'unobservedScopes':[{'processor':r['processorId'],'reason':r['reasonCode'],'scope':r['observationScope']} for r in rows if r['status']=='outcome_unobserved'],
          'processingFailures':[r for r in rows if r['status'] in {'parse_failed','read_failed','interrupted'}],
          'evidenceCounts':dict(collections.Counter(e['evidenceKind'] for e in evidence)),
          'journalErrors':errors+ev_errors,'emptyMemberCount':len(empty),
          'rawBytesPersistent':all(not re.search(r'(^|/)(?:temp|scratch|working)/',r['rawBytesRef']['path'].lower()) for r in evidence)}
        doc=json.loads(gzip.decompress((directory/'artifacts/common_facts/common_fact_layer.json.gz').read_bytes()));common[name]={f['id']:f for f in doc['facts']}
        for folder,target in [('mechanics',mechanics),('facts',unknowns)]:
            base=directory/'artifacts/coverage'/folder;manifest=read(base/'manifest.json');path=safe_path(base,manifest['graphFile'])
            assert file_hash(path)==manifest['sha256'];target[name]=read(path)
    changes={c['factId']:c for c in report['commonFactComparison']['changes']}
    provenance={c['factId']:c for c in report['commonFactComparison']['provenanceChanges']}
    projections={c['factId']:c for c in report['commonFactComparison']['projections']}
    reconciled=[]
    for old in old_proofs:
        identity=old['factId'];now=changes.get(identity) or provenance.get(identity) or projections.get(identity)
        if not now:raise ValueError('old_event_without_disposition:'+identity)
        classification='provenance_only' if identity in provenance else 'unknown' if now['assessment']!='confirmed_change' else 'confirmed_change'
        reconciled.append({'oldEventId':identity,'oldReason':old['comparisonRule'],'newClassification':classification,
          'fieldPath':old['field'],'oldAssessment':old['systemAssessment'],'newAssessment':now['assessment'],
          'changedPaths':old['differences'],'rawValuesPreserved':all(common[n][identity].get('value',common[n][identity].get('values'))==old['canonicalFacts'][n].get('value',old['canonicalFacts'][n].get('values')) for n in common),
          'identityAndLineagePreserved':all({k:v for k,v in common[n][identity].items() if k!='semanticProof'}==old['canonicalFacts'][n] for n in common),
          'proofs':{n:common[n][identity].get('semanticProof') for n in common}})
    atomic_json(work/'false-positive-reconciliation.json',reconciled)
    before=read(work/'before/ledger-audit.json');source_reconciliation=[]
    for old in before['v903']['failedMembers']:
        now=inventories['v903'][old['memberId']]
        # Member IDs belong to their source snapshot. Cross-source pairing uses
        # a unique hash/name/locale locator, never the other snapshot's ID.
        locator=now['archiveLocator']
        candidates=[m for m in inventories['v902'].values() if m['sourceKind']=='archive_member'
          and m.get('sourceName')==now.get('sourceName')
          and all(m['archiveLocator'].get(k)==locator.get(k) for k in ['nameHashA','nameHashB','locale','platform'])]
        if len(candidates)!=1:raise ValueError('source_member_candidate_not_unique')
        paired=candidates[0]
        source_reconciliation.append({'memberId':old['memberId'],'sourceName':old.get('sourceName'),'archiveLocator':now['archiveLocator'],
          'oldState':old['readStatus'],'newState':now['readStatus'],'baselineState':paired['readStatus'],'baselineMemberId':paired['memberId'],
          'blockMetadata':now['blockMetadata'],'reason':now['reasonCode'],'sourcePresent':now['sourcePresent'],
          'parseApplicability':now['parseApplicability'],'evidenceIds':now['evidenceIds'],'decodedHash':now['hash']['decoded']})
    atomic_json(work/'source-failure-reconciliation.json',source_reconciliation)
    old_by_id={m['mechanicId']:m for m in mechanics['v902']['mechanics']};new_by_id={m['mechanicId']:m for m in mechanics['v903']['mechanics']}
    function_indexes={n:{(f['sourceMember'],f['functionName']):f for f in d['staticGraph']['functions']} for n,d in mechanics.items()}
    name_candidates=collections.defaultdict(list)
    for m in new_by_id.values():name_candidates[(m['sourceMember'],m['functionName'])].append(m)
    regression_rows=[];change_rows=[]
    for event in report['mechanicComparison']['events']:
        old=old_by_id.get(event['oldMechanicId']);new=new_by_id.get(event['newMechanicId'])
        if event['type']=='coverage_regression':
            key=(old['sourceMember'],old['functionName'])
            left=function_indexes['v902'].get(key);right=function_indexes['v903'].get(key)
            candidates=name_candidates.get(key,[])
            globals_changed=left and right and any(left[k]!=right[k] for k in ['globalReads','globalWrites'])
            category='source_unavailable' if not right else 'binding_rename_candidate_unproven' if globals_changed else 'static_relationship_change' if left['matchingFingerprint']!=right['matchingFingerprint'] else 'candidate_ambiguous' if len(candidates)!=1 else 'actual_interpreter_coverage_loss_candidate'
            regression_rows.append({'eventId':event['eventId'],'category':category,'functionName':old['functionName'],
              'oldMechanicId':old['mechanicId'],'sameNameCandidateIds':[c['mechanicId'] for c in candidates],
              'oldAnchor':old['comparisonAnchor'],'candidateAnchors':[c['comparisonAnchor'] for c in candidates],
              'oldGlobalReads':left['globalReads'] if left else [],'newGlobalReads':right['globalReads'] if right else [],
              'oldGlobalWrites':left['globalWrites'] if left else [],'newGlobalWrites':right['globalWrites'] if right else [],
              'sourceEvidenceIds':event['sourceEvidenceIds'],'disposition':'retained_coverage_regression',
              'proofState':'unproven','reason':'Same function name is a candidate, not identity proof. Changed global/relationship dependencies cannot be alpha-renamed without a unique binding proof.'})
        elif event['type']=='mechanic_change':
            diffs=[r for k in event['changedFields'] for r in differences(old[k],new[k],k)]
            # Reference/symbol changes alone do not prove a semantic relationship.
            symbolic=all(isinstance(r['old'],str) and isinstance(r['new'],str) and
              (re.fullmatch(r'[A-Za-z_]\w*',r['old']) and re.fullmatch(r'[A-Za-z_]\w*',r['new'])
               or ':' in r['old'] and ':' in r['new']) for r in diffs)
            category='C_identity_or_binding_ambiguous' if symbolic else 'A_confirmed_static_structural_change'
            change_rows.append({'eventId':event['eventId'],'category':category,'oldMechanicId':old['mechanicId'],'newMechanicId':new['mechanicId'],
              'functionName':old['functionName'],'changedFields':event['changedFields'],'rawFieldDifferences':diffs,
              'playerEffectStates':{'old':old['playerEffectState'],'new':new['playerEffectState']},
              'sourceEvidenceIds':event['sourceEvidenceIds'],'gameplayEffectConfirmed':event['gameplayEffectConfirmed'],
              'disposition':'retained_partial_or_unknown_static_event','equivalenceProven':False})
    atomic_json(work/'mechanic-regression-reconciliation.json',regression_rows)
    atomic_json(work/'mechanic-change-reconciliation.json',change_rows)
    coverage=report['dataCoverageComparison']
    unknown_index={name:{f['unknownFactId']:f for f in doc['unknownFacts']} for name,doc in unknowns.items()}
    unknown_rows=[]
    for event in coverage['events']:
        if event['type']!='unknown_mechanic_change':continue
        old=unknown_index['v902'].get(event['baselineFactId']);new=unknown_index['v903'].get(event['currentFactId'])
        if not old or not new:raise ValueError('unknown_event_without_bilateral_fact')
        category='semantic_content_changed' if old['semanticHash']!=new['semanticHash'] else 'raw_content_changed_equivalence_unproven' if old['contentHash']!=new['contentHash'] else 'coordinate_only_equivalence_unproven'
        unknown_rows.append({'eventId':event['eventId'],'oldFactId':event['baselineFactId'],'newFactId':event['currentFactId'],
          'category':category,'reason':event['reason'],'sourceEvidenceIds':event['sourceEvidenceIds'],
          'oldLocation':old['location'],'newLocation':new['location'],'disposition':'retained_unknown_not_gameplay'})
    atomic_json(work/'unknown-change-reconciliation.json',unknown_rows)
    unknown_audit={'summary':coverage['summary'],
      'changeCategories':dict(collections.Counter(r['category'] for r in unknown_rows)),
      'duplicateEventIds':len(coverage['events'])-len({e['eventId'] for e in coverage['events']}),
      'identityAudit':coverage['identityAudit'],'gameplayCertified':sum(e['gameplayEffectConfirmed'] for e in coverage['events']),
      'policy':'Existing source coordinate/alpha identity tests and bidirectional dispositions are retained; no global-binding equivalence without proof, no suppression.'}
    atomic_json(work/'unknown-event-audit.json',unknown_audit)
    summary={'oldGameplayReconciled':len(reconciled),'dispositions':dict(collections.Counter(r['newClassification'] for r in reconciled)),
      'allRawValuesAndCanonicalMetadataRetained':all(r['rawValuesPreserved'] and r['identityAndLineagePreserved'] for r in reconciled),
      'oldSourceFailuresReconciled':len(source_reconciliation),'newSourceStates':dict(collections.Counter(r['newState'] for r in source_reconciliation)),
      'sourceAudits':source_audits,'mechanicRegressionCount':len(regression_rows),
      'mechanicRegressionCategories':dict(collections.Counter(r['category'] for r in regression_rows)),
      'mechanicChangeCount':len(change_rows),'mechanicChangeCategories':dict(collections.Counter(r['category'] for r in change_rows)),
      'unknownDuplicateEventIds':unknown_audit['duplicateEventIds'],'unknownGameplayCertified':unknown_audit['gameplayCertified'],
      'unknownChangeCategories':unknown_audit['changeCategories']}
    atomic_json(work/'repair-audit-summary.json',summary)
    print(json.dumps({k:v for k,v in summary.items() if k!='sourceAudits'},ensure_ascii=True))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--workspace',type=Path,required=True)
    audit(parser.parse_args().workspace.resolve())
