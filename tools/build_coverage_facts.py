"""Canonical unknown observations from A1 evidence, without gameplay inference."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import struct
from collections import defaultdict
from pathlib import Path
import coverage_storage as storage

from coverage_ledger import atomic_json, file_hash, read_jsonl, safe_path, validate_run, stamp, evidence_path

BUILDER_VERSION = 'a2-1'
TOKEN = re.compile(r'//[^\r\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\])*"|\x27[^\x27\r\n]*\x27|[A-Za-z_][A-Za-z0-9_]*|\$[0-9A-Fa-f]+|\d+(?:\.\d+)?|\S')
IDENTIFIER = re.compile(r'^[A-Za-z_][A-Za-z0-9_]*$')
BINDINGS = {'TriggerAddAction', 'TriggerAddCondition', 'ExecuteFunc', 'UnitAddAbility',
            'SetUnitAbilityLevel', 'CreateUnit', 'CreateNUnitsAtLoc'}


def hash_value(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'),allow_nan=False).encode()).hexdigest()


def uninterpreted_projection(value):
    if isinstance(value,float) and not math.isfinite(value):
        return {'uninterpretedFloat':repr(value)}
    if isinstance(value,dict):return {k:uninterpreted_projection(v) for k,v in value.items()}
    if isinstance(value,list):return [uninterpreted_projection(v) for v in value]
    return value


def builder_identity():
    return {'version':BUILDER_VERSION,'buildSha256':file_hash(Path(__file__)),
            'policy':'static_observation_and_explicit_resolution_v1'}


def tokens(text):
    result=[];previous=0
    for match in TOKEN.finditer(text):
        if match.group().startswith(('//','/*')):
            continue
        gap=text[previous:match.start()]
        if result and ('\n' in gap or '\r' in gap):
            # JASS statement line boundaries are significant. Only repeated
            # blank/comment lines are collapsed, never a statement separator.
            result.append(('\n',previous,match.start()))
        result.append((match.group(),match.start(),match.end()));previous=match.end()
    return result


def normalized_function(values):
    """A bounded local/argument alpha-renaming proof; never normalize literals/calls.

    Strings, globals, call names, types, operators and numbers remain exact.
    Reflection, duplicate/shadowed locals and malformed declarations fail closed.
    """
    names = []
    valid = bool(values and values[0] == 'function' and 'takes' in values and 'returns' in values)
    if not valid:
        return values, False
    start, end = values.index('takes') + 1, values.index('returns')
    parameters = values[start:end]
    if parameters != ['nothing']:
        for group in ' '.join(parameters).split(','):
            pair = group.split()
            if len(pair) != 2 or not all(IDENTIFIER.fullmatch(x) for x in pair):
                valid = False
                break
            names.append(pair[1])
    for i, value in enumerate(values):
        if value == 'local':
            j = i + 2
            if j < len(values) and values[j] == 'array':
                j += 1
            if j >= len(values) or not IDENTIFIER.fullmatch(values[j]):
                valid = False
            else:
                names.append(values[j])
    calls = {values[i] for i in range(len(values)-1) if values[i+1] == '('}
    if len(set(names)) != len(names) or calls.intersection(names) or 'ExecuteFunc' in values:
        valid = False
    if any(any(re.search(r'\b'+re.escape(name)+r'\b', v) for name in names)
           for v in values if v.startswith(('"', "'"))):
        valid = False
    if not valid:
        return values, False
    mapping = {name: f'@local:{i}' for i, name in enumerate(names)}
    return [mapping.get(value, value) for value in values], True


def source_key(member):
    locator = member['archiveLocator']
    if member['sourceKind'] == 'archive_member':
        return 'mpq:' + ':'.join(str(locator[k]) for k in ['nameHashA', 'nameHashB', 'locale', 'platform'])
    if member['sourceKind'] == 'map_root':
        return 'map:root'
    # Byte offsets are location, not identity. Layout regions require candidate matching.
    return 'storage:unclassified'


def evidence_bytes(directory, record):
    ref = record['rawBytesRef']
    path = evidence_path(directory, ref['path'], record.get('snapshotId'))
    with storage.open_binary(path) as stream:
        size = stream.seek(0, 2)
        if not 0 <= ref['start'] <= ref['end'] <= size:
            raise ValueError('byte_reference_out_of_bounds')
        stream.seek(ref['start'])
        value = stream.read(ref['end'] - ref['start'])
    if hashlib.sha256(value).hexdigest() != record['rawHash']:
        raise ValueError('evidence_hash_mismatch')
    return value


class UnknownBuilder:
    def __init__(self, snapshot_id, source_sha, parser_identity, previous=None):
        self.snapshot_id, self.source_sha, self.parser_identity = snapshot_id, source_sha, parser_identity
        self.facts, self.gaps, self.technical_regions = {}, {}, []
        self.previous = {row['unknownFactId']: row for row in (previous or {}).get('unknownFacts', [])}
        self.previous_gaps = {row['gapId']: row for row in (previous or {}).get('coverageGaps', [])}

    def add(self, identity, kind, evidence_ids, location, content, category='unexplained',
            status='unknown', reason='No certified gameplay interpretation', tokens_value=None,
            alpha_hash=None, alpha_proof=False, stable=True, shape=None):
        fact_id = 'unknown:' + hash_value([kind, identity])[:32]
        gap_id = 'gap:' + hash_value([fact_id, category])[:32]
        old = self.previous.get(fact_id, {})
        first = old.get('firstSeenSnapshot', self.snapshot_id)
        content=uninterpreted_projection(content)
        values = uninterpreted_projection(tokens_value) if tokens_value is not None else content
        row = {'unknownFactId': fact_id, 'snapshotId': self.snapshot_id, 'identity': identity,
               'identityStatus': 'stable' if stable else 'candidate', 'factType': kind,
               'canonicalClass': 'unknown_observation', 'knowledgeState': 'unknown',
               'valueState': 'observed_bytes' if evidence_ids else 'unobserved', 'sourcePresence': 'present' if evidence_ids else 'unknown',
               'sourceEvidenceIds': sorted(set(evidence_ids)), 'location': location,
               'reason': reason, 'coverageStatus': status, 'firstSeenSnapshot': first,
               'relatedGapIds': [gap_id], 'candidateRelation': {'status': 'unresolved', 'candidates': []},
               'contentHash': hash_value(content), 'semanticHash': hash_value(values),
               'structureHash': hash_value(shape if shape is not None else [kind, identity.get('sourceKey')]),
               'alphaEquivalentHash': alpha_hash, 'alphaProof': alpha_proof,
               'assertions': {'sourceExists': 'confirmed' if evidence_ids else 'unknown', 'gameplayEffect': 'unknown'},
               'observedValue': content if isinstance(content, dict) else None}
        # An identity with multiple storage regions retains all locations/evidence. It
        # never claims one arbitrary byte offset is a persistent mechanism identity.
        if fact_id in self.facts:
            prior=self.facts[fact_id]
            row['identityStatus']='candidate'
            row['sourceEvidenceIds']=sorted(set(row['sourceEvidenceIds']+prior['sourceEvidenceIds']))
            row['location']={'regions':[prior['location'],location]}
            row['contentHash']=hash_value([prior['contentHash'],row['contentHash']])
            row['semanticHash']=hash_value([prior['semanticHash'],row['semanticHash']])
        self.facts[fact_id] = row
        prior_gap = self.previous_gaps.get(gap_id, {})
        self.gaps[gap_id] = {'gapId': gap_id, 'category': category, 'description': reason,
                            'evidenceIds': row['sourceEvidenceIds'], 'affectedScope': fact_id,
                            'firstSeenSnapshot': prior_gap.get('firstSeenSnapshot', first),
                            'baselineSnapshot': old.get('snapshotId'), 'status': 'open',
                            'resolutionHistory': list(prior_gap.get('resolutionHistory', []))}
        return row

    def script(self, key, text, evidence_id):
        ts = tokens(text)
        intervals=[]
        i=0
        while i<len(ts):
            if ts[i][0]!='function' or i+2>=len(ts) or ts[i+2][0]!='takes':
                i+=1;continue
            end=next((j for j in range(i+3,len(ts)) if ts[j][0]=='endfunction'),None)
            if end is None:
                break
            name=ts[i+1][0];start_pos,end_pos=ts[i][1],ts[end][2]
            vals=[t[0] for t in ts[i:end+1]]
            normalized,proven=normalized_function(vals)
            shape=['@function' if n==1 else '#literal' if v[:1] in {'"', "'"} or v[:1].isdigit() or v.startswith('$') else v for n,v in enumerate(normalized)]
            location={'characterStart':start_pos,'characterEnd':end_pos,'functionId':name,
                      'startLine':text.count('\n',0,start_pos)+1,'endLine':text.count('\n',0,end_pos)+1}
            self.add({'sourceKey':key,'functionId':name},'unknown_script_region',[evidence_id],location,
                     text[start_pos:end_pos],tokens_value=vals,alpha_hash=hash_value(normalized),
                     alpha_proof=proven,shape=shape)
            grouped=defaultdict(list)
            for n,v in enumerate(vals):
                if v not in BINDINGS and not v.startswith('TriggerRegister'):
                    continue
                if n+1>=len(vals) or vals[n+1]!='(':
                    continue
                depth=0;last=n+1
                for j in range(n+1,len(vals)):
                    depth+=1 if vals[j]=='(' else -1 if vals[j]==')' else 0
                    last=j
                    if depth==0:break
                expression=vals[n:last+1]
                refs=[expression[j+1] for j in range(len(expression)-1) if expression[j]=='function']
                rawcodes=[x for x in expression if re.fullmatch(r"'[^']{4}'",x)]
                normalized_expression=normalized[n:last+1]
                anchor=refs or rawcodes or [next((x for x in normalized_expression[2:] if IDENTIFIER.fullmatch(x) or x.startswith('@local:')), '@expression')]
                grouped[(v,tuple(anchor))].append(expression)
            for (call,anchor),expressions in grouped.items():
                self.add({'sourceKey':key,'functionId':name,'nativeCall':call,'targets':list(anchor)},
                         'unknown_binding',[evidence_id],location,{'expressions':expressions},category='unbound',
                         reason='Static call discovered; runtime trigger/target/effect is not certified',
                         alpha_hash=hash_value([normalized,call,list(anchor)]),alpha_proof=proven,shape=[key,call])
            intervals.append((start_pos,end_pos));i=end+1
        residual=[];cursor=0
        for start,end in intervals:
            residual.append(text[cursor:start]);cursor=end
        residual.append(text[cursor:])
        remainder=''.join(residual)
        residual_tokens=[t[0] for t in tokens(remainder)]
        if residual_tokens:
            self.add({'sourceKey':key,'region':'outside_functions'},'unknown_script_region',[evidence_id],
                     {'region':'outside_functions'},remainder,tokens_value=residual_tokens,
                     reason='Globals, declarations or unsupported script regions; no execution semantics')
        elif remainder:
            self.technical_regions.append({'sourceKey':key,'sourceEvidenceId':evidence_id,
                                           'contentHash':hash_value(remainder),'interpretation':'lexical_comments_or_whitespace'})


def resolve_unknown(document, fact_id, known_fact_ids, evidence_ids, known_facts, reason):
    """Explicit certified association only. Keep the original unknown observation.

    Callers must supply canonical known facts and actual source evidence, rather
    than invent an effect from a function name or a rawcode occurrence.
    """
    row=next(f for f in document['unknownFacts'] if f['unknownFactId']==fact_id)
    known={f['id']:f for f in known_facts}
    if not known_fact_ids or any(i not in known or known[i]['status']!='confirmed' for i in known_fact_ids):
        raise ValueError('resolution_requires_confirmed_canonical_facts')
    if not evidence_ids or not set(evidence_ids).issubset(row['sourceEvidenceIds']) or not reason.strip():
        raise ValueError('resolution_requires_original_evidence_and_reason')
    transition={'type':'knowledge_gain','snapshotId':document['snapshotId'],
                'sourceSha256':document['sourceSha256'],'knownFactIds':known_fact_ids,
                'evidenceIds':evidence_ids,'reason':reason,'recordedAt':stamp()}
    row.update(coverageStatus='confirmed',knowledgeState='known',resolution=transition)
    for gap in document['coverageGaps']:
        if gap['gapId'] in row['relatedGapIds']:
            gap['status']='resolved';gap['resolutionHistory'].append(transition)
    return transition


def record_resolution(map_directory, fact_id, known_fact_ids, evidence_ids, reason):
    """Append an explicit knowledge resolution without altering any known fact."""
    import gzip
    directory=Path(map_directory).resolve();destination=directory/'artifacts/coverage/facts'
    manifest=json.loads(storage.read_text((destination/'manifest.json')))
    old=safe_path(destination,manifest['graphFile'])
    if file_hash(old)!=manifest['sha256']:raise ValueError('unknown_graph_integrity_failed')
    document=json.loads(storage.read_text(old))
    common=directory/'artifacts/common_facts';known_manifest=json.loads(storage.read_text((common/'manifest.json')))
    known_path=safe_path(common,known_manifest['graphFile'])
    if file_hash(known_path)!=known_manifest['archiveSha256']:raise ValueError('known_graph_integrity_failed')
    known=json.loads(gzip.decompress(known_path.read_bytes()))
    if known['mapSha256']!=document['sourceSha256']:raise ValueError('resolution_snapshot_mismatch')
    transition=resolve_unknown(document,fact_id,known_fact_ids,evidence_ids,known['facts'],reason)
    document['generatedAt']=stamp()
    graph_file='runs/'+document['coverageRunId']+'-'+hash_value(document)[:16]+'.json'
    atomic_json(destination/graph_file,document)
    atomic_json(destination/'manifest.json',{**manifest,'graphFile':graph_file,'sha256':file_hash(destination/graph_file)})
    return transition


def build_coverage_facts(map_directory, *, baseline=None, force=False):
    directory=Path(map_directory).resolve();coverage=directory/'artifacts/coverage'
    pointer=json.loads(storage.read_text((coverage/'manifest.json')))
    latest=safe_path(coverage/'runs',pointer['latestRunId'])
    latest_meta=json.loads(storage.read_text((latest/'manifest.json')))
    run_id=pointer['latestRunId'] if latest_meta['mode'] in {'parse','source_only'} and latest_meta['status']!='completed' else pointer.get('coverageRunId',pointer['latestRunId'])
    run=safe_path(coverage/'runs',run_id);metadata=json.loads(storage.read_text(run/'manifest.json'))
    integrity=validate_run(directory,run)
    if not integrity['valid']:
        raise ValueError('A2_requires_valid_A1_evidence: '+str(integrity['issues']))
    destination=coverage/'facts';manifest_path=destination/'manifest.json'
    previous=baseline
    if storage.is_file(manifest_path):
        existing=json.loads(storage.read_text(manifest_path))
        old_path=safe_path(destination,existing['graphFile'])
        if file_hash(old_path)!=existing['sha256']:
            raise ValueError('canonical_unknown_archive_hash_mismatch')
        previous=previous or json.loads(storage.read_text(old_path))
        if not force and existing['coverageRunId']==run_id and existing.get('builderIdentity')==builder_identity():
            return previous
    rows,_=read_jsonl(run/'evidence.jsonl');evidence={r['evidenceId']:r for r in rows}
    inventory=json.loads(storage.read_text((run/'source_inventory.json')))['members']
    results,_=read_jsonl(run/'processing_results.jsonl')
    builder=UnknownBuilder(metadata['snapshotId'],metadata['sourceSha256'],metadata['parserIdentity'],previous)
    for member in inventory:
        if member['sourceKind'] not in {'archive_member','unclassified_region','map_root'}:
            continue
        if member['sourceKind']=='map_root' and member['discoveryStatus']!='unavailable' and member['readStatus']=='read_ok':
            continue
        key=source_key(member);ids=member.get('evidenceIds',[])
        decoded=next((evidence[i] for i in ids if evidence[i]['evidenceKind']=='decoded_bytes'),None)
        location={'memberId':member['memberId'],'archiveLocator':member['archiveLocator']}
        if member['readStatus']=='read_ok_empty' and decoded:
            builder.add({'sourceKey':key},'opaque_source_member',ids,location,member.get('hash',{}),
                        reason='Existing empty member; no behavior assertion or read failure',
                        tokens_value={'decoded':decoded['rawHash']})
            continue
        if member['sourceKind']=='archive_member' and member['readStatus']=='read_ok' and decoded:
            name=(member.get('sourceName') or '').replace('\\','/').lower()
            data=evidence_bytes(directory,decoded)
            if name.endswith('.j'):
                try:text=data.decode('utf-8')
                except UnicodeDecodeError:text=data.decode('latin1')
                builder.script(key,text,decoded['evidenceId'])
                continue
            # Reuse the existing bounded structural object reader. This does not
            # interpret buffs/items/economy or replace any business extraction.
            if name.endswith(('.w3a','.w3u','.w3t','.w3b')):
                try:
                    if len(data)<12 or len(data)>32*1024*1024 or not 0<=struct.unpack_from('<i',data,4)[0]<=100000:
                        raise ValueError('object_structure_resource_or_length_guard')
                    import analyze_w3x
                    version,original,custom=analyze_w3x.parse_w3u(data)
                    if version not in {1,2,3}:
                        raise ValueError('unsupported_object_format_version')
                    for obj in original+custom:
                        native=obj.new_id if obj.new_id.strip('\0') else obj.base_id
                        builder.add({'sourceKey':key,'objectId':native},'unknown_object_behavior',[decoded['evidenceId']],
                                    {**location,'objectId':native},
                                    {'baseId':obj.base_id,'objectId':native,'modifications':[vars(m) for m in obj.modifications]},
                                    reason='Object fields observed; no certified runtime behavior binding')
                    builder.add({'sourceKey':key,'region':'object_member_envelope'},'opaque_source_member',ids,location,
                                member.get('hash',{}),tokens_value={'decoded':decoded['rawHash']},
                                reason='Original object member retained; structural projection does not prove complete format coverage')
                    continue
                except (ValueError,struct.error,UnicodeError) as exc:
                    builder.add({'sourceKey':key},'unsupported_structure',ids,location,member.get('hash',{}),
                                'unsupported','unsupported',str(exc))
                    continue
        status=member['readStatus']
        category='unread' if status in {'read_failed','not_attempted'} else 'unsupported' if status=='unsupported' else 'unexplained'
        kind='unsupported_structure' if status=='unsupported' else 'opaque_source_member'
        builder.add({'sourceKey':key},kind,ids,location,member.get('hash',{}),category,
                    'unsupported' if status=='unsupported' else 'unknown',
                    member.get('reasonCode') or ('Unclassified archive storage; no gameplay assertion' if member['sourceKind']=='unclassified_region' else 'Member retained without a certified interpretation'),
                    tokens_value={'decoded':decoded['rawHash']} if decoded else None,
                    stable=member['sourceKind']!='unclassified_region')
    # Internal failure is a coverage observation, not deletion of a known fact.
    grouped=defaultdict(list)
    member_keys={m['memberId']:source_key(m) for m in inventory if m['sourceKind'] in {'archive_member','map_root','unclassified_region'}}
    for result in results:
        if result['status'] in {'parse_failed','read_failed','outcome_unobserved'}:
            scopes=sorted({member_keys.get(evidence[i]['source']['memberId'],'processing_input') for i in result['inputEvidenceIds']})
            grouped[(result['processorId'],tuple(scopes))].append(result)
    for (processor,scopes),items in grouped.items():
        ids=sorted({i for r in items for i in r['inputEvidenceIds']})
        statuses=sorted({r['status'] for r in items})
        builder.add({'sourceKey':'processing','processorId':processor,'inputScopes':list(scopes)},'unsupported_structure',ids,
                    {'processorId':processor}, {'statuses':statuses,'reasonCodes':sorted({r['reasonCode'] for r in items})},
                    'unread' if 'read_failed' in statuses else 'unexplained',
                    reason='Observed processing outcome; does not certify internal parser coverage')
    document={'schemaVersion':1,'builderVersion':BUILDER_VERSION,'builderIdentity':builder_identity(),'canonicalExtension':'unknown_observations',
              'snapshotId':metadata['snapshotId'],'sourceSha256':metadata['sourceSha256'],
              'parserIdentity':metadata['parserIdentity'],'coverageRunId':run_id,
              'sourceStatus':'available' if metadata['status']=='completed' else 'partial',
              'unknownFacts':sorted(builder.facts.values(),key=lambda r:r['unknownFactId']),
              'coverageGaps':sorted(builder.gaps.values(),key=lambda r:r['gapId']),
              'technicalSourceRegions':builder.technical_regions,
              'evidenceIds':sorted(evidence),'observationScope':'static_source_observations_not_gameplay',
              'generatedAt':stamp()}
    graph_file='runs/'+run_id+'-'+hash_value(document)[:16]+'.json'
    atomic_json(destination/graph_file,document)
    atomic_json(manifest_path,{'schemaVersion':1,'builderVersion':BUILDER_VERSION,'builderIdentity':builder_identity(),'coverageRunId':run_id,
                             'sourceSha256':metadata['sourceSha256'],'graphFile':graph_file,
                             'sha256':file_hash(destination/graph_file),'unknownFactCount':len(document['unknownFacts']),
                             'gapCount':len(document['coverageGaps'])})
    return document


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('map_directory');parser.add_argument('--force',action='store_true')
    args=parser.parse_args();doc=build_coverage_facts(args.map_directory,force=args.force)
    print(json.dumps({'unknownFacts':len(doc['unknownFacts']),'coverageGaps':len(doc['coverageGaps'])}))


if __name__=='__main__':main()
