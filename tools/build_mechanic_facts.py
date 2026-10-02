"""Phase 3 sidecar: evidence-backed, conditional static native semantics only."""
from __future__ import annotations

import argparse
import json
import os
import re
import time
import uuid
from collections import Counter, defaultdict
from pathlib import Path

from coverage_ledger import atomic_json, file_hash, read_jsonl, safe_path, validate_run
from build_coverage_facts import evidence_bytes, hash_value, source_key
from jass_static_graph import build_static_graph, calls, NUMBER

VERSION = 'phase3-mechanics-1'
OPERATIONS = {
    'UnitDamageTarget':('damage',8,2,'damage'),
    'SetUnitState':('heal',3,2,'status'),
    'BlzSetUnitArmor':('armor_change',2,1,'status'),
    'BlzSetUnitAttackCooldown':('attack_speed_change',3,1,'status'),
    'SetUnitMoveSpeed':('movement_speed_change',2,1,'status'),
    'SetPlayerState':('resource_change',3,2,'economy'),
    'CreateUnit':('unit_spawn',5,1,'spawn'),
    'RemoveUnit':('unit_remove',1,None,'spawn'),
    'UnitAddAbility':('ability_add',2,1,'status'),
    'UnitRemoveAbility':('ability_remove',2,1,'status'),
    'UnitAddItemById':('item_grant',2,1,'item'),
    'UnitAddItem':('item_grant',2,1,'item'),
    'CreateItem':('item_grant',3,0,'item'),
    'RemoveItem':('item_remove',1,None,'item'),
    'GetRandomInt':('random_select',2,0,'random'),
    'GetRandomReal':('random_select',2,0,'random'),
}
PURE = {'GetPlayerState','GetUnitState','GetUnitTypeId','GetOwningPlayer','GetUnitAbilityLevel',
        'GetHeroLevel','GetUnitX','GetUnitY','GetTriggerUnit','GetSpellAbilityUnit',
        'GetSpellTargetUnit','GetSpellAbilityId','GetDyingUnit','GetAttacker','GetEnumUnit',
        'GetEnumPlayer','Player','I2R','R2I','BlzGetUnitArmor'}
SIGNATURES = {
    'UnitDamageTarget':['unit','unit','real','boolean','boolean','attacktype','damagetype','weapontype'],
    'SetUnitState':['unit','unitstate','real'],'BlzSetUnitArmor':['unit','real'],
    'BlzSetUnitAttackCooldown':['unit','real','integer'],'SetUnitMoveSpeed':['unit','real'],
    'SetPlayerState':['player','playerstate','integer'],'CreateUnit':['player','integer','real','real','real'],
    'RemoveUnit':['unit'],'UnitAddAbility':['unit','integer'],'UnitRemoveAbility':['unit','integer'],
    'UnitAddItemById':['unit','integer'],'UnitAddItem':['unit','item'],'CreateItem':['integer','real','real'],
    'RemoveItem':['item'],'GetRandomInt':['integer','integer'],'GetRandomReal':['real','real'],
}
RETURNS={'GetPlayerState':'integer','GetUnitState':'real','GetUnitTypeId':'integer','GetOwningPlayer':'player',
    'GetUnitAbilityLevel':'integer','GetHeroLevel':'integer','GetUnitX':'real','GetUnitY':'real','GetRandomInt':'integer','GetRandomReal':'real',
    'GetTriggerUnit':'unit','GetSpellAbilityUnit':'unit','GetSpellTargetUnit':'unit','GetDyingUnit':'unit','GetAttacker':'unit','GetEnumUnit':'unit',
    'GetSpellAbilityId':'integer','GetEnumPlayer':'player','Player':'player','I2R':'real','R2I':'integer','BlzGetUnitArmor':'real'}
GETTER_SIGNATURES={'GetPlayerState':['player','playerstate'],'GetUnitState':['unit','unitstate'],
    'GetUnitTypeId':['unit'],'GetOwningPlayer':['unit'],'GetUnitAbilityLevel':['unit','integer'],
    'GetHeroLevel':['unit'],'GetUnitX':['unit'],'GetUnitY':['unit'],'GetRandomInt':['integer','integer'],
    'GetRandomReal':['real','real'],'GetTriggerUnit':[],'GetSpellAbilityUnit':[],'GetSpellTargetUnit':[],
    'GetDyingUnit':[],'GetAttacker':[],'GetEnumUnit':[],'GetSpellAbilityId':[],'GetEnumPlayer':[],
    'Player':['integer'],'I2R':['integer'],'R2I':['real'],'BlzGetUnitArmor':['unit']}
CONDITION_TYPES = ['unit_type','owner_player','hero_tower_monster','level','ability_level','probability',
                   'hp_threshold','distance_range','status_presence','wave','difficulty','resource_threshold','boolean_branch','unknown_condition']


def rule_identity():
    return {'ruleIdentity':'mechanic-rule:'+hash_value([file_hash(Path(__file__)),file_hash(Path(__file__).with_name('jass_static_graph.py'))]),
            'ruleVersion':VERSION,'policy':'conditional_static_native_semantics_no_execution'}


def atomic_archive(path, document):
    """Ordinary compact JSON, streamed atomically; evidence is referenced unchanged."""
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    temporary=path.with_name(path.name+'.'+uuid.uuid4().hex+'.tmp')
    try:
        with temporary.open('w',encoding='utf-8',newline='\n') as stream:
            json.dump(document,stream,ensure_ascii=False,separators=(',',':'),allow_nan=False)
            stream.write('\n');stream.flush();os.fsync(stream.fileno())
        for retry in range(6):
            try:os.replace(temporary,path);break
            except PermissionError:
                if retry==5:raise
                time.sleep(0.02*(retry+1))
    finally:temporary.unlink(missing_ok=True)


def formula(values):
    """Small expression AST, with an explicit opaque fallback. No eval."""
    if len(values)>512: return {'kind':'unknown','tokens':values,'direction':'unknown','reason':'expression_budget'}
    cursor=0
    precedence={'or':1,'and':2,'==':3,'!=':3,'<':3,'>':3,'<=':3,'>=':3,'+':4,'-':4,'*':5,'/':5}
    # Lexer emits punctuation separately: recover multi-character comparison.
    merged=[];i=0
    while i<len(values):
        if i+1<len(values) and values[i] in {'<','>','=','!'} and values[i+1]=='=':
            merged.append(values[i]+'=');i+=2
        else:merged.append(values[i]);i+=1
    values=merged
    def expr(minimum=0,depth=0):
        nonlocal cursor
        if depth>32 or cursor>=len(values):raise ValueError('invalid_expression')
        token=values[cursor];cursor+=1
        if token in ('-','+','not'):left={'kind':'unary','operator':token,'operand':expr(6,depth+1)}
        elif token=='(':
            left=expr(0,depth+1)
            if cursor>=len(values) or values[cursor]!=')':raise ValueError('unbalanced_expression')
            cursor+=1
        elif NUMBER.fullmatch(token):
            left={'kind':'scalar','value':int(token[1:],16) if token.startswith('$') else float(token) if '.' in token else int(token)}
        elif token.startswith("'") and len(token)==6:left={'kind':'rawcode','value':token[1:-1]}
        elif token in ('true','false'):left={'kind':'boolean','value':token=='true'}
        elif re.fullmatch(r'[A-Za-z_@][A-Za-z_0-9:@]*',token):
            if cursor<len(values) and values[cursor]=='(':
                cursor+=1;args=[]
                while cursor<len(values) and values[cursor]!=')':
                    args.append(expr(0,depth+1))
                    if cursor<len(values) and values[cursor]==',':cursor+=1
                    else:break
                if cursor>=len(values) or values[cursor]!=')':raise ValueError('bad_call_expression')
                cursor+=1;left={'kind':'call','name':token,'arguments':args,'supported':token in PURE}
            elif cursor<len(values) and values[cursor]=='[':
                cursor+=1;index=expr(0,depth+1)
                if cursor>=len(values) or values[cursor]!=']':raise ValueError('bad_array')
                cursor+=1;left={'kind':'array','name':token,'index':index}
            else:left={'kind':'reference','name':token}
        else:raise ValueError('unsupported_expression')
        while cursor<len(values) and values[cursor] in precedence and precedence[values[cursor]]>=minimum:
            op=values[cursor];cursor+=1;right=expr(precedence[op]+1,depth+1)
            left={'kind':'binary','operator':op,'left':left,'right':right}
        return left
    try:
        result=expr()
        if cursor!=len(values):raise ValueError('unconsumed_expression')
        return {**result,'direction':'unknown'}
    except ValueError as exc:return {'kind':'unknown','tokens':values,'reason':str(exc),'direction':'unknown'}


def condition(values, branch, nesting):
    names=set(values);kind='boolean_branch'
    for native,label in [('GetUnitTypeId','unit_type'),('GetOwningPlayer','owner_player'),('GetHeroLevel','level'),
                         ('GetUnitAbilityLevel','ability_level'),('GetRandomInt','probability'),('GetRandomReal','probability'),
                         ('GetUnitState','hp_threshold'),('GetPlayerState','resource_threshold')]:
        if native in names:kind=label;break
    ast=formula(values)
    if kind=='hp_threshold' and 'UNIT_STATE_LIFE' not in names:kind='unknown_condition'
    if ast['kind']=='unknown' or any(c['name'] not in PURE and c['name'] not in {'GetRandomInt','GetRandomReal'} for c in calls(values)):kind='unknown_condition'
    return {'conditionType':kind,'expression':ast,'tokens':values,'branch':branch,'nesting':nesting,
            'coverageStatus':'unknown' if kind=='unknown_condition' else 'partial'}


def expression_type(ast, variables):
    kind=ast.get('kind')
    if kind=='scalar':return 'real' if isinstance(ast['value'],float) else 'integer'
    if kind=='rawcode':return 'integer'
    if kind=='boolean':return 'boolean'
    if kind in {'reference','array'}:
        name=ast['name']
        if name in variables:return variables[name]
        for prefix,type_ in [('PLAYER_STATE_RESOURCE_','playerstate'),('UNIT_STATE_','unitstate'),('ATTACK_TYPE_','attacktype'),('DAMAGE_TYPE_','damagetype'),('WEAPON_TYPE_','weapontype')]:
            if name.startswith(prefix):return type_
        return 'unknown'
    if kind=='call':
        expected=GETTER_SIGNATURES.get(ast['name']);args=ast.get('arguments',[])
        if expected is None or len(expected)!=len(args) or not all(expression_type(a,variables)==t or t=='real' and expression_type(a,variables)=='integer' for a,t in zip(args,expected)):return 'unknown'
        return RETURNS.get(ast['name'],'unknown')
    if kind=='unary':return expression_type(ast['operand'],variables) if ast['operator']!='not' else 'boolean'
    if kind=='binary':
        left,right=expression_type(ast['left'],variables),expression_type(ast['right'],variables)
        if 'unknown' in (left,right):return 'unknown'
        if ast['operator'] in {'or','and','==','!=','<','>','<=','>='}:return 'boolean'
        if left not in {'integer','real'} or right not in {'integer','real'}:return 'unknown'
        return 'real' if 'real' in (left,right) else 'integer'
    return 'unknown'


def interpret_graph(graph, snapshot_id, unknowns, evidence_catalogue, rule=None):
    rule=rule or rule_identity();mechanics=[];statuses=[];economy=[];items=[];global_rules=[];random_rules=[]
    operation_catalogue=[];condition_pool={}
    unknown_index=defaultdict(list)
    for u in unknowns:
        if u['factType']=='unknown_script_region' and 'functionId' in u['identity']:
            unknown_index[(u['identity']['sourceKey'],u['identity']['functionId'])].append(u)
    resolution=[];reconciliation=[];function_mechanics=defaultdict(list)
    global_by_id={g['factId']:g for g in graph['globals']}
    triggers_by_callback=defaultdict(list)
    for trigger in graph['triggerRelations']:
        for name in trigger['callbacks']:triggers_by_callback[name].append(trigger['relationId'])
    for f in graph['functions']:
        original=unknown_index.get((f['sourceMember'],f['functionName']),[])
        stack=[];unsupported_control=False;operation_ordinal=0
        global_ids=set(f['globalReads']+f['globalWrites'])
        variables={g['name']:g['type'] for g in graph['globals'] if g['factId'] in global_ids}
        variables.update({p['name']:p['type'] for p in [*f['parameters'],*f['localVariables']]})
        dependency_by_name={d['name']:d['factId'] for d in f['variableDependencies']}
        for s in f['statements']:
            values=s['tokens']; normalized=s['normalizedTokens']
            if not values:continue
            if values[0]=='if':
                predicate=values[1:-1] if values[-1]=='then' else values[1:]
                stack.append({'alternatives':[predicate],'branch':'if','expression':predicate,'nesting':len(stack)})
                if values[-1]!='then':unsupported_control=True
            elif values[0]=='elseif':
                if not stack:unsupported_control=True
                else:
                    predicate=values[1:-1] if values[-1]=='then' else values[1:]
                    prior=stack[-1]['alternatives']; combined=['not','(']+[x for n,p in enumerate(prior) for x in ((['or'] if n else [])+['(']+p+[')'])]+[')','and','(']+predicate+[')']
                    stack[-1].update(expression=combined,branch='elseif');stack[-1]['alternatives'].append(predicate)
            elif values[0]=='else':
                if not stack:unsupported_control=True
                else:stack[-1].update(expression=['not','(']+[x for n,p in enumerate(stack[-1]['alternatives']) for x in ((['or'] if n else [])+['(']+p+[')'])]+[')'],branch='else')
            elif values[0]=='endif':
                if stack:stack.pop()
                else:unsupported_control=True
            elif values[0] in {'loop','endloop','exitwhen','return'}:unsupported_control=True
            predicates=[condition(c['expression'],c['branch'],c['nesting']) for c in stack]
            condition_key='condition-set:'+hash_value(predicates)[:32]
            if predicates:condition_pool.setdefault(condition_key,predicates)
            sites=[c for c in s['calls'] if c['name'] not in PURE]
            if values[0]=='set' and '=' in values:
                sites.append({'name':'@variable_write','arguments':[values[1:values.index('=')],values[values.index('=')+1:]],'tokenIndex':-1,'balanced':True})
            if values[0] in {'if','elseif'} and not sites:
                sites=[{'name':'@conditional_branch','arguments':[values[1:-1]],'tokenIndex':-1,'balanced':True}]
            for call in sites:
                native=call['name'];args=call['arguments'];spec=OPERATIONS.get(native)
                kind,domain='unknown_operation',spec[3] if spec else 'unknown';value_index=None
                if spec and len(args)==spec[1] and call['balanced']:kind,_,value_index,domain=spec
                if native=='SetUnitState':
                    kind='unknown_operation';domain='status'
                    if len(args)==3 and args[1]==['UNIT_STATE_LIFE']:
                        life=formula(args[2]);read=life.get('left',{});delta=life.get('right',{})
                        expected_read=[{k:v for k,v in formula(a).items() if k!='direction'} for a in args[:2]]
                        if life.get('operator')=='+' and read.get('kind')=='call' and read.get('name')=='GetUnitState' and read.get('arguments')==expected_read and delta.get('kind')=='scalar' and delta['value']>0:kind='heal'
                if native=='@variable_write':kind='variable_write';domain='global'
                if native=='@conditional_branch':kind='conditional_branch';domain='condition'
                if kind=='resource_change' and args[1] not in [['PLAYER_STATE_RESOURCE_GOLD'],['PLAYER_STATE_RESOURCE_LUMBER']]:kind='unknown_operation'
                operation_id='operation:'+hash_value([f['functionId'],s['ordinal'],call['tokenIndex'],native])[:32]
                operation_catalogue.append({'operationId':operation_id,'operationType':kind,'native':native,
                    'functionId':f['functionId'],'sourceEvidenceIds':f['sourceEvidenceIds'],
                    'canonicalFactIds':[u['unknownFactId'] for u in original],
                    'sourceLocation':{'line':s['line'],'tokenIndex':call['tokenIndex']},
                    'conditionSetId':condition_key if predicates else None,'sequence':operation_ordinal,
                    'argumentSourceRef':'exact decoded evidence line; no copy of script bytes'})
                # Unsupported API sites, assignments and branch structure are
                # first-class operations linked to the graph and retained Raw
                # Evidence. They are not repeated as full player mechanics.
                if spec is None:
                    operation_ordinal+=1
                    continue
                value=args[value_index] if value_index is not None and value_index<len(args) else []
                expressions=[formula(a) for a in args]
                supported=kind!='unknown_operation' and all(e['kind']!='unknown' for e in expressions)
                expected=SIGNATURES.get(native,[])
                types_proven=bool(expected) and len(expected)==len(expressions) and all(
                    expression_type(e,variables)==t or t=='real' and expression_type(e,variables)=='integer' for e,t in zip(expressions,expected))
                evidence=f['sourceEvidenceIds'];backed=bool(evidence) and all(e in evidence_catalogue for e in evidence) and bool(original)
                conditions_ok=all(c['conditionType']!='unknown_condition' for c in predicates)
                # A static native effect is conditional on invocation. The complete
                # player mechanism remains partial: handle lifetime, entry path,
                # overwrite, scheduling, target eligibility and duration unproven.
                coverage='partial' if supported and backed else 'unknown'
                state='partial' if supported and backed and conditions_ok and types_proven and not f['dynamicRisks'] else 'unknown'
                target=['@random_selection'] if kind=='random_select' else args[1] if native=='UnitDamageTarget' and len(args)>1 else args[0] if args else []
                function_anchor=f['matchingFingerprint'] if f['identityStatus']=='structurally_unique' else f['functionId']
                semantic_scope={'function':function_anchor,'operationSlot':operation_ordinal,
                    'conditions':predicates,'target':target,'objectReferences':sorted(set(v[1:-1] for arg in args for v in arg if re.fullmatch(r"'[^']{4}'",v))),
                    'parameterScope':[[p['type'],p['name']] for p in f['parameters']],
                    'variantDimensions':{'level':'explicit_conditions','form':'rawcode_scope','weaponSlot':args[2] if native=='BlzSetUnitAttackCooldown' and len(args)>2 else None}}
                identity_scope={**semantic_scope,'conditions':[{k:v for k,v in c.items() if k!='coverageStatus'} for c in predicates]}
                mechanic_id='mechanic:'+hash_value(identity_scope)[:32]
                relevant_tokens=[v for arg in args for v in arg]+[v for c in predicates for v in c['tokens']]
                deps=sorted(set(dependency_by_name[v] for v in relevant_tokens if v in dependency_by_name))
                canonical_ids=[u['unknownFactId'] for u in original]
                fact={'mechanicId':mechanic_id,'snapshotId':snapshot_id,
                    'subjectId':'script:'+hash_value([f['sourceMember'],function_anchor])[:32],
                    'mechanicType':domain,'trigger':triggers_by_callback[f['functionName']],
                    'conditions':predicates,'target':target,'operations':[{'operationType':kind,'native':native,'arguments':args,'sequence':operation_ordinal}],
                    'executionOrder':'partial' if not unsupported_control else 'unknown',
                    'formula':formula(value) if value else None,'parameters':expressions,
                    'dependencyFactIds':sorted(set(deps+canonical_ids)), 'dependencyMechanicIds':[],
                    'sourceEvidenceIds':evidence,'lineage':{'canonicalFactIds':canonical_ids,'functionIds':[f['functionId']],
                        'ruleIdentity':rule['ruleIdentity'],'evidenceIds':evidence,'sourceLocation':{'line':s['line'],'tokenIndex':call['tokenIndex']}},
                    'coverageStatus':coverage,'confidence':'static_conditional' if supported else 'unknown',
                    'playerEffectState':state,'resolutionRefs':[], 'ruleIdentity':rule['ruleIdentity'],'ruleVersion':rule['ruleVersion'],
                    'applicability':{'invocationRequired':True,'runtimeReachability':'unknown','scope':semantic_scope,
                        'dynamicRisks':f['dynamicRisks'],'runtimeOverrides':'unknown','nativeEffectProven':supported and backed and conditions_ok and types_proven and not f['dynamicRisks'],
                        'argumentTypesProven':types_proven},
                    'identityStatus':f['identityStatus'],'comparisonAnchor':hash_value([f['sourceMember'],function_anchor,operation_ordinal]),
                    'structuralContext':f['structuralFingerprint'],'functionName':f['functionName'],'sourceMember':f['sourceMember']}
                mechanics.append(fact);function_mechanics[f['functionId']].append(fact);operation_ordinal+=1
                if domain=='status':
                    statuses.append({'statusId':'status:'+hash_value([mechanic_id,kind])[:32], 'source':evidence,'apply':mechanic_id if kind in {'ability_add','armor_change','movement_speed_change','attack_speed_change','heal'} else None,
                        'remove':mechanic_id if kind=='ability_remove' else None,'duration':{'state':'unknown'},'stack':'unknown','refresh':'unknown','override':'unknown','immunity':'unknown','dispel':'unknown',
                        'target':target,'sourceMechanic':mechanic_id,'effectState':'unknown_status_effect' if kind in {'ability_add','ability_remove','unknown_operation'} else 'conditional_native_assignment','coverageStatus':'partial'})
                if domain=='economy':
                    resource_behavior='resource_assignment';delta=None
                    if len(args)==3:
                        value_ast=formula(args[2])
                        read=value_ast.get('left',{})
                        expected_read=[{k:v for k,v in formula(a).items() if k!='direction'} for a in args[:2]]
                        if value_ast.get('kind')=='binary' and value_ast.get('operator') in {'+','-'} and read.get('kind')=='call' and read.get('name')=='GetPlayerState' and read.get('arguments')==expected_read:
                            delta=value_ast.get('right');resource_behavior='resource_delta'
                            if delta.get('kind')=='scalar' and delta.get('value',0)>0:resource_behavior='resource_gain' if value_ast['operator']=='+' else 'resource_loss'
                    economy.append({'ruleId':'economy:'+hash_value(mechanic_id)[:32],'sourceMechanic':mechanic_id,'trigger':fact['trigger'],'conditions':predicates,'formula':fact['formula'],'targetPlayer':target,'resourceType':args[1] if len(args)>1 else [],'behavior':resource_behavior,'delta':delta,'coverageStatus':coverage})
                if domain=='item':items.append({'itemId':'item:'+hash_value(args[1] if native=='UnitAddItemById' and len(args)>1 else args[0] if native=='CreateItem' and args else [f['functionId'],args[0] if args else []])[:32], 'identity':{'rawcode':args[1] if native=='UnitAddItemById' and len(args)>1 else args[0] if native=='CreateItem' and args else None,'handle':target},
                    'behavior':kind,'sourceMechanic':mechanic_id,'ownerRelation':target,'abilityRelation':'unknown','unlockRelation':'unknown','coverageStatus':coverage,'unexplainedBehavior':'unknown_object_behavior'})
                if domain in {'spawn','random'}:random_rules.append({'ruleId':'spawn-random:'+hash_value(mechanic_id)[:32],'sourceMechanic':mechanic_id,'relation':kind,'members':args[1] if kind=='unit_spawn' else [],
                    'algorithm':native,'bounds':args if kind=='random_select' else [],'weight':'unknown','probability':'unknown','order':'unknown','conditions':predicates,'selectionDependencies':deps,'coverageStatus':coverage})
                if deps and domain not in {'unknown','condition'}:
                    used_globals=[global_by_id[i] for i in deps if i in global_by_id]
                    if used_globals:global_rules.append({'ruleId':'global-rule:'+hash_value(mechanic_id)[:32],'sourceMechanic':mechanic_id,'scope':semantic_scope,'dependencies':[g['factId'] for g in used_globals],
                        'conditions':predicates,'sourceEvidenceIds':evidence,'effect':'conditional_dependency_relation','coverageStatus':'partial'})
        if stack:unsupported_control=True
        if unsupported_control:
            for m in function_mechanics[f['functionId']]:m['executionOrder']='unknown';m['playerEffectState']='unknown'
        for u in original:
            for m in function_mechanics[f['functionId']]:
                if m['coverageStatus']!='unknown':
                    rid='resolution:'+hash_value([u['unknownFactId'],m['mechanicId'],rule])[:32]
                    row={'resolutionId':rid,'oldUnknownId':u['unknownFactId'],'newMechanicId':m['mechanicId'],
                        'evidenceIds':evidence,'ruleIdentity':rule['ruleIdentity'],'ruleVersion':rule['ruleVersion'],
                        'coverageStatus':'partial','proof':{'kind':'same_evidence_exact_native_site','sourceShaScope':snapshot_id,
                            'canonicalFactId':u['unknownFactId'],'sourceLocation':m['lineage']['sourceLocation'],
                            'native':m['operations'][0]['native'],'limitations':['runtime entry unproven','whole function not resolved']}}
                    resolution.append(row);m['resolutionRefs'].append(rid)
    resolutions_by_unknown=defaultdict(list)
    for r in resolution:resolutions_by_unknown[r['oldUnknownId']].append(r)
    for u in unknowns:
        rows=resolutions_by_unknown[u['unknownFactId']]
        status='partial_mechanic' if rows else 'source_unavailable' if u['sourcePresence']!='present' else 'unsupported' if u['coverageStatus']=='unsupported' else 'identity_ambiguous' if u['identityStatus']=='candidate' else 'retained_unknown'
        reconciliation.append({'oldUnknownId':u['unknownFactId'],'disposition':status,'resolutionIds':[r['resolutionId'] for r in rows],
            'newMechanicIds':[r['newMechanicId'] for r in rows],'evidenceIds':u['sourceEvidenceIds'],'relatedGapIds':u['relatedGapIds'],
            'originalRetained':True,'originalContentHash':u['contentHash']})
    return {'mechanics':mechanics,'resolutions':resolution,'reconciliation':reconciliation,
            'operationCatalogue':operation_catalogue,'conditionPool':condition_pool,
            'domains':{'statuses':statuses,'economyRules':economy,'items':items,'globalRules':global_rules,'spawnRandomRules':random_rules}}


def _build_mechanic_facts(map_directory, force=False):
    directory=Path(map_directory).resolve();coverage=directory/'artifacts/coverage';facts=coverage/'facts'
    index=json.loads((facts/'manifest.json').read_text(encoding='utf-8'));unknown_path=safe_path(facts,index['graphFile'])
    if file_hash(unknown_path)!=index['sha256']:raise ValueError('phase3_unknown_integrity_failed')
    unknown=json.loads(unknown_path.read_text(encoding='utf-8'));run=safe_path(coverage/'runs',unknown['coverageRunId'])
    if not validate_run(directory,run)['valid']:raise ValueError('phase3_raw_evidence_integrity_failed')
    destination=coverage/'mechanics';identity=rule_identity()
    if (destination/'manifest.json').is_file():
        previous=json.loads((destination/'manifest.json').read_text(encoding='utf-8'))
        if not force and previous['ruleIdentity']==identity and previous['unknownGraphSha256']==index['sha256']:
            archive=safe_path(destination,previous['graphFile'])
            if file_hash(archive)!=previous['sha256']:raise ValueError('phase3_cache_integrity_failed')
            return json.loads(archive.read_text(encoding='utf-8'))
    started=time.perf_counter();records,errors=read_jsonl(run/'evidence.jsonl')
    if errors:raise ValueError('phase3_evidence_jsonl_corrupt')
    evidence={r['evidenceId']:r for r in records};inventory=json.loads((run/'source_inventory.json').read_text(encoding='utf-8'))['members'];sources=[]
    for member in inventory:
        if member['sourceKind']!='archive_member' or not (member.get('sourceName') or '').lower().endswith('.j'):continue
        record=next((evidence[i] for i in member.get('evidenceIds',[]) if evidence[i]['evidenceKind']=='decoded_bytes'),None)
        if not record:continue  # retained A2 unread source; explicit reconciliation below
        data=evidence_bytes(directory,record)
        try:text=data.decode('utf-8')
        except UnicodeDecodeError:text=data.decode('latin1')
        sources.append({'text':text,'sourceMember':source_key(member),'evidenceId':record['evidenceId']})
    graph=build_static_graph(sources);interpretation=interpret_graph(graph,unknown['snapshotId'],unknown['unknownFacts'],evidence,identity)
    # Syntax bodies and alpha-normalized token arrays are reconstructable from
    # verified A1 bytes. Persist the graph relationships, dependencies, literals,
    # fingerprints and an exact body reference, rather than duplicate the body.
    for function in graph['functions']:
        function['bodyEvidenceRef']={'evidenceIds':function['sourceEvidenceIds'],**function['location'],
            'normalizationRuleVersion':graph['ruleVersion']}
        function.pop('statements',None)
        function['identityBasis'].pop('structure',None)
        function['identityBasis']['structureProofRef']=function['bodyEvidenceRef']
    document={'schemaVersion':1,'snapshotId':unknown['snapshotId'],'sourceSha256':unknown['sourceSha256'],
        'sourceParserIdentity':unknown['parserIdentity'],'ruleIdentity':identity,'unknownGraphSha256':index['sha256'],
        'coverageRunId':unknown['coverageRunId'],'sourceEvidenceIds':sorted(evidence), 'staticGraph':graph,**interpretation,
        'coverageStatus':'partial','observationScope':'conditional_static_mechanics_not_runtime_simulation',
        'metrics':{'builderElapsedSeconds':time.perf_counter()-started,'unknownCountBefore':len(unknown['unknownFacts']),
            'unknownCountAfter':len(unknown['unknownFacts']),'gapCountBefore':len(unknown['coverageGaps']),
            'remainingGapCount':len(unknown['coverageGaps']),'mechanicCount':len(interpretation['mechanics']),
            'partialUnknownCount':sum(r['disposition']=='partial_mechanic' for r in interpretation['reconciliation']),
            'resolvedUnknownCount':0,'staticFunctionCount':len(graph['functions']),
            'operationCount':len(interpretation['operationCatalogue']),
            'unknownOperationCount':sum(o['operationType']=='unknown_operation' for o in interpretation['operationCatalogue'])}}
    archive='runs/'+hash_value(document)+'.json';atomic_archive(destination/archive,document)
    atomic_json(destination/'manifest.json',{'schemaVersion':1,'sourceSha256':document['sourceSha256'],'snapshotId':document['snapshotId'],
        'ruleIdentity':identity,'unknownGraphSha256':index['sha256'],'graphFile':archive,'sha256':file_hash(destination/archive)})
    if file_hash(unknown_path)!=index['sha256']:raise ValueError('phase3_modified_unknown_history')
    return document


def build_mechanic_facts(map_directory, force=False):
    """Every sidecar attempt is durable, including failed cache/integrity reads."""
    directory=Path(map_directory).resolve();destination=directory/'artifacts/coverage/mechanics'
    previous_pointer=destination/'processing.json'
    if previous_pointer.is_file():
        previous=json.loads(previous_pointer.read_text(encoding='utf-8'))
        if previous['status']=='started':
            previous.update(status='interrupted',reason='previous_attempt_without_terminal_outcome')
            previous_name=previous['attemptId'].split(':')[-1]
            if not re.fullmatch(r'[0-9a-f]{32}',previous_name):raise ValueError('unsafe_mechanic_attempt_id')
            atomic_json(destination/'attempts'/('run-'+previous_name+'.json'),previous)
    attempt_id='mechanic-attempt:'+uuid.uuid4().hex;attempt_file=destination/'attempts'/('run-'+attempt_id.split(':')[1]+'.json')
    result={'attemptId':attempt_id,'stage':'static_mechanic_builder','status':'started','ruleIdentity':rule_identity(),
        'observationScope':'static_structure_and_conditional_native_sites','outputCount':None}
    atomic_json(attempt_file,result);atomic_json(destination/'processing.json',result);started=time.perf_counter()
    try:
        document=_build_mechanic_facts(directory,force)
        result.update(status='success',outputCount=len(document['mechanics']),elapsedSeconds=time.perf_counter()-started,
            unknownCount=len(document['reconciliation']),sourceSha256=document['sourceSha256'])
        atomic_json(attempt_file,result);atomic_json(destination/'processing.json',result)
        return document
    except BaseException as exc:
        result.update(status='interrupted' if isinstance(exc,(KeyboardInterrupt,SystemExit)) else 'read_failed' if isinstance(exc,OSError) else 'parse_failed',
            reason=type(exc).__name__,diagnostic=str(exc),elapsedSeconds=time.perf_counter()-started)
        atomic_json(attempt_file,result);atomic_json(destination/'processing.json',result)
        raise


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('map_directory');parser.add_argument('--force',action='store_true')
    args=parser.parse_args();document=build_mechanic_facts(args.map_directory,args.force);print(json.dumps(document['metrics']))
