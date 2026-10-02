"""Bounded JASS source structure. Never executes code or certifies runtime order."""
from __future__ import annotations

import re
from bisect import bisect_right
from collections import Counter, defaultdict
from build_coverage_facts import hash_value, tokens, normalized_function

VERSION = 'phase3-static-1'
ID = re.compile(r'^[A-Za-z_][A-Za-z0-9_]*$')
NUMBER = re.compile(r'^(?:\d+(?:\.\d+)?|\$[0-9a-fA-F]+)$')
CALLBACKS = {'TriggerAddAction': -1, 'TriggerAddCondition': -1, 'TimerStart': -1,
             'ForGroup': -1, 'ForForce': -1, 'EnumItemsInRect': -1,
             'GroupEnumUnitsInRange': -1, 'GroupEnumUnitsInRect': -1,
             'Condition': 0, 'Filter': 0}
# Recognition means native relationship only, not interpreted player effect.
NATIVES = set(CALLBACKS) | {'CreateTrigger', 'CreateTimer', 'DestroyTrigger', 'DestroyTimer',
    'TriggerRegisterTimerEvent','TriggerRegisterUnitEvent','TriggerRegisterPlayerUnitEvent','TriggerRegisterPlayerEvent',
    'TriggerRegisterEnterRegion','TriggerRegisterLeaveRegion','TriggerRegisterDeathEvent','TriggerRegisterVariableEvent',
    'TriggerRegisterUnitInRange','TriggerRegisterGameEvent','TriggerRegisterUnitStateEvent',
    'ExecuteFunc', 'CreateUnit', 'RemoveUnit', 'UnitAddAbility', 'UnitRemoveAbility',
    'SetUnitAbilityLevel', 'UnitDamageTarget', 'SetUnitState', 'SetUnitMoveSpeed',
    'SetPlayerState', 'GetPlayerState', 'GetUnitState', 'GetUnitTypeId', 'GetOwningPlayer',
    'GetUnitAbilityLevel', 'GetHeroLevel', 'GetUnitX', 'GetUnitY', 'GetRandomInt', 'GetRandomReal',
    'UnitAddItemById', 'CreateItem', 'RemoveItem', 'UnitAddItem', 'GetItemTypeId', 'GetTriggerUnit',
    'GetSpellAbilityUnit', 'GetSpellTargetUnit', 'GetSpellAbilityId', 'GetDyingUnit',
    'GetAttacker', 'GetEnumUnit', 'GetEnumPlayer', 'Player', 'GetLocalPlayer', 'I2R', 'R2I',
    'BlzSetUnitArmor', 'BlzGetUnitArmor', 'BlzSetUnitAttackCooldown', 'BlzSetUnitBaseDamage',
    'BlzSetUnitRealField', 'BlzSetUnitIntegerField', 'UnitRemoveBuffs', 'UnitRemoveBuffsEx',
    'LoadInteger', 'SaveInteger', 'LoadReal', 'SaveReal', 'LoadUnitHandle', 'SaveUnitHandle',
    'StringHash', 'GetHandleId', 'FourCC'}


def split_args(values):
    result, current, depth = [], [], 0
    for value in values:
        if value == ',' and depth == 0:
            result.append(current); current = []; continue
        current.append(value)
        depth += (value in ('(', '[')) - (value in (')', ']'))
    if current: result.append(current)
    return result


def calls(values):
    """All balanced invocation sites, including nested expression calls."""
    result = []
    for i in range(len(values)-1):
        if not ID.fullmatch(values[i]) or values[i+1] != '(':
            continue
        depth = 1; j = i+2
        while j < len(values) and depth:
            depth += (values[j] == '(') - (values[j] == ')'); j += 1
        result.append({'name': values[i], 'arguments': split_args(values[i+2:j-1]) if not depth else [],
                       'tokens': values[i:j], 'tokenIndex': i, 'balanced': depth == 0})
    return result


def lines(ts):
    result = []; current = []
    for t in ts:
        if t[0] == '\n':
            if current: result.append(current); current = []
        else: current.append(t)
    if current: result.append(current)
    return result


def structural(values, mapping=None):
    mapping = mapping or {}
    return [mapping.get(v, '#number' if NUMBER.fullmatch(v) else v) for v in values]


def build_static_graph(sources):
    functions, unknowns, globals_by_source, native_names = [], [], {}, set(NATIVES)
    for source in sources:
        ts = tokens(source['text']); scope = source['sourceMember']; evidence = source['evidenceId']
        line_breaks=[m.start() for m in re.finditer('\n',source['text'])]
        globals_, active_globals, intervals = {}, False, []
        for line in lines(ts):
            v = [t[0] for t in line]
            if v[0] == 'globals': active_globals = True; continue
            if v[0] == 'endglobals': active_globals = False; continue
            if v[0] == 'native' and len(v)>1: native_names.add(v[1])
            if active_globals:
                offset = 1 if v[0] == 'constant' else 0
                array = len(v)>offset+1 and v[offset+1] == 'array'
                n = offset+2 if array else offset+1
                if n<len(v) and ID.fullmatch(v[n]):
                    globals_[v[n]] = {'factId':'script-global:'+hash_value([scope,v[n]])[:32],
                        'name':v[n], 'type':v[offset], 'constant':bool(offset), 'array':array,
                        'initializer':v[n+2:] if len(v)>n+1 and v[n+1]=='=' else [],
                        'sourceEvidenceIds':[evidence]}
        globals_by_source[scope] = globals_
        seen = Counter(); i = 0
        while i<len(ts):
            if ts[i][0]!='function' or i+2>=len(ts) or ts[i+2][0]!='takes': i+=1; continue
            end=next((j for j in range(i+3,len(ts)) if ts[j][0]=='endfunction'),None)
            if end is None:
                unknowns.append({'unknownId':'static-unknown:'+hash_value([scope,'truncated',ts[i][1]])[:32],
                    'kind':'unsupported_structure','sourceMember':scope,'location':{'characterStart':ts[i][1]},
                    'sourceEvidenceIds':[evidence],'reason':'unterminated_function'}); break
            ft=ts[i:end+1]; vals=[t[0] for t in ft]; name=vals[1]; seen[name]+=1
            node_id='function:'+hash_value([scope,name,seen[name]])[:32]
            header=next(iter(lines(ft)),[]); hv=[t[0] for t in header]
            parameters=[]; locals_=[]; malformed=False
            try:
                groups=split_args(hv[hv.index('takes')+1:hv.index('returns')])
                if groups!=[['nothing']]:
                    for g in groups:
                        if len(g)!=2: malformed=True; continue
                        parameters.append({'type':g[0],'name':g[1],'scope':node_id})
                return_type=hv[hv.index('returns')+1]
            except (ValueError,IndexError): return_type='unknown'; malformed=True
            for line in lines(ft)[1:-1]:
                v=[t[0] for t in line]
                if v and v[0]=='local':
                    n=3 if len(v)>2 and v[2]=='array' else 2
                    if n>=len(v): malformed=True; continue
                    locals_.append({'type':v[1],'name':v[n],'array':n==3,'scope':node_id})
            mapping={p['name']:'@parameter:'+str(n) for n,p in enumerate(parameters)}
            mapping.update({p['name']:'@local:'+str(n) for n,p in enumerate(locals_)})
            _, alpha=normalized_function(vals)
            statements=[]; dependencies=[]; local_names=set(mapping); risks=[]
            if not alpha or malformed: risks.append('unsupported_or_shadowed_declaration')
            for ordinal,line in enumerate(lines(ft)[1:-1]):
                v=[t[0] for t in line]; line_no=bisect_right(line_breaks,line[0][1])+1
                if v[0] not in {'call','set','local','if','elseif','else','endif','loop','endloop','exitwhen','return'}:
                    risks.append('unsupported_statement')
                    unknowns.append({'unknownId':'static-unknown:'+hash_value([node_id,ordinal,'statement'])[:32],
                        'kind':'unsupported_structure','sourceMember':scope,'location':{'functionId':node_id,'line':line_no},
                        'sourceEvidenceIds':[evidence],'reason':'unsupported_statement'})
                invocation=calls(v)
                write=v[1] if len(v)>1 and v[0]=='set' else v[2] if len(v)>2 and v[0]=='local' else None
                for n,t in enumerate(v):
                    if t not in local_names and t not in globals_: continue
                    dep={'name':t,'scope':node_id if t in local_names else scope,
                         'access':'write' if t==write and n in (1,2) else 'read',
                         'array':n+1<len(v) and v[n+1]=='[', 'line':line_no,
                         'factId':'script-variable:'+hash_value([node_id,t])[:32] if t in local_names else globals_[t]['factId']}
                    dependencies.append(dep)
                for call in invocation:
                    if call['name']=='ExecuteFunc': risks.append('ExecuteFunc_string_dispatch')
                    if call['name'].startswith(('Load','Save')): risks.append('dynamic_lookup')
                    if call['name']=='FourCC' and not (len(call['arguments'])==1 and len(call['arguments'][0])==1 and call['arguments'][0][0].startswith('"')): risks.append('dynamic_rawcode')
                statements.append({'ordinal':ordinal,'line':line_no,'tokens':v,'normalizedTokens':[mapping.get(t,t) for t in v], 'calls':invocation})
            rawcodes=sorted(set(v[1:-1] for v in vals if re.fullmatch(r"'[^']{4}'",v)))
            functions.append({'functionId':node_id,'sourceMember':scope,'functionName':name,
                'parameters':parameters,'returnType':return_type,'localVariables':locals_,
                'staticCalls':[], 'variableDependencies':dependencies,
                'globalReads':sorted(set(d['factId'] for d in dependencies if d['scope']==scope and d['access']=='read')),
                'globalWrites':sorted(set(d['factId'] for d in dependencies if d['scope']==scope and d['access']=='write')),
                'stringLiterals':sorted(set(v for v in vals if v.startswith('"'))),
                'objectReferences':rawcodes,'ownerCandidates':rawcodes,
                'sourceEvidenceIds':[evidence], 'location':{'characterStart':ft[0][1],'characterEnd':ft[-1][2]},
                'statements':statements,'dynamicRisks':sorted(set(risks)), 'coverageStatus':'partial' if risks else 'confirmed',
                'identityStatus':'candidate','identityBasis':{'sourceMember':scope,'structure':[],'relationships':[]},
                'executionOrder':'unknown'})
            intervals.append((ft[0][1],ft[-1][2])); i=end+1
    names=defaultdict(list)
    for f in functions: names[(f['sourceMember'],f['functionName'])].append(f)
    edges, triggers=[],[]
    for f in functions:
        scope=f['sourceMember']; evidence=f['sourceEvidenceIds']; canonical_calls={}
        for s in f['statements']:
            for call in s['calls']:
                name=call['name']; found=names.get((scope,name),[])
                target=found[0]['functionId'] if len(found)==1 else None
                native=name in native_names and not found
                kind='direct' if target else 'native' if native else 'unknown_call_target'
                if name=='ExecuteFunc' or not call['balanced']: kind='unknown_call_target';target=None
                edge={'edgeId':'call:'+hash_value([f['functionId'],s['ordinal'],call['tokenIndex']])[:32],
                    'callerId':f['functionId'],'targetId':target,'targetName':name,'kind':kind,
                    'sourceEvidenceIds':evidence,'line':s['line'],'arguments':call['arguments']}
                edges.append(edge); f['staticCalls'].append(edge['edgeId'])
                canonical_calls[name]='@function-call' if found else name
                if kind=='unknown_call_target':
                    f['coverageStatus']='partial'
                    unknowns.append({'unknownId':'static-unknown:'+hash_value(edge)[:32], 'kind':kind,
                        'sourceMember':scope,'location':{'functionId':f['functionId'],'line':s['line']},
                        'sourceEvidenceIds':evidence,'reason':'unresolved_or_dynamic_target','edgeId':edge['edgeId']})
                refs=[]
                for arg in call['arguments']:
                    refs.extend(arg[n+1] for n in range(len(arg)-1) if arg[n]=='function')
                for ref in refs:
                    candidates=names.get((scope,ref),[]); resolved=len(candidates)==1
                    callback={'edgeId':'callback:'+hash_value([edge['edgeId'],ref])[:32],
                        'callerId':f['functionId'],'targetId':candidates[0]['functionId'] if resolved else None,
                        'targetName':ref,'kind':'callback' if resolved and name in CALLBACKS else 'unknown_call_target',
                        'registration':name,'sourceEvidenceIds':evidence,'line':s['line'],'arguments':[]}
                    edges.append(callback)
                    if callback['kind']=='unknown_call_target':
                        f['coverageStatus']='partial'
                        unknowns.append({'unknownId':'static-unknown:'+hash_value(callback)[:32],'kind':'unknown_call_target',
                            'sourceMember':scope,'location':{'line':s['line']},'sourceEvidenceIds':evidence,'reason':'unsupported_callback_registration'})
                registration=name.startswith('TriggerRegister') or name in {'TriggerAddAction','TriggerAddCondition','TimerStart'}
                if registration:
                    args=call['arguments']; receiver=args[0] if args else []
                    triggers.append({'relationId':'trigger:'+hash_value(edge)[:32],'functionId':f['functionId'],
                        'registration':name,'receiver':receiver, 'callbacks':refs, 'arguments':args,
                        'eventKinds':sorted(set(v.lower() for arg in args for v in arg if v.startswith('EVENT_'))),
                        'sourceEvidenceIds':evidence,'executionOrder':'unknown','coverageStatus':'partial',
                        'applicability':{'scope':'same syntactic receiver; handle alias/lifetime unproven','receiverTokens':receiver}})
                    if name in {'TimerStart','TriggerAddAction','TriggerAddCondition'} and not refs:
                        f['dynamicRisks']=sorted(set(f['dynamicRisks']+['indirect_callback']))
                        unknowns.append({'unknownId':'static-unknown:'+hash_value([edge,'indirect'])[:32],
                            'kind':'unknown_call_target','sourceMember':scope,'location':{'line':s['line']},
                            'sourceEvidenceIds':evidence,'reason':'indirect_callback'})
        shape=[]
        for s in f['statements']:
            shape.extend(structural(s['normalizedTokens'],canonical_calls))
        f['identityBasis']['structure']=shape
        f['structuralFingerprint']=hash_value([[(p['type']) for p in f['parameters']],f['returnType'],shape])
    by_id={f['functionId']:f for f in functions}
    edges_by_caller=defaultdict(list)
    for edge in edges:edges_by_caller[edge['callerId']].append(edge)
    for f in functions:
        relationships=sorted((e['kind'],by_id[e['targetId']]['structuralFingerprint'] if e['targetId'] in by_id else e['targetName']) for e in edges_by_caller[f['functionId']])
        f['identityBasis']['relationships']=[list(r) for r in relationships]
        f['matchingFingerprint']=hash_value([f['sourceMember'],f['structuralFingerprint'],relationships])
        if f['dynamicRisks']: f['coverageStatus']='partial'
    counts=Counter(f['matchingFingerprint'] for f in functions)
    for f in functions: f['identityStatus']='structurally_unique' if counts[f['matchingFingerprint']]==1 and not f['dynamicRisks'] else 'ambiguous'
    for unknown in unknowns:
        unknown.update(unknownFactId=unknown['unknownId'],canonicalClass='unknown_observation',knowledgeState='unknown',
            valueState='observed_bytes',sourcePresence='present',coverageStatus='unknown')
    trigger_nodes={}
    for relation in triggers:
        key=hash_value([relation['functionId'],relation['receiver']])
        node=trigger_nodes.setdefault(key,{'triggerId':'trigger-node:'+key[:32],
            'receiver':relation['receiver'],'declaringFunctionId':relation['functionId'],
            'registrations':[],'conditionCallbacks':[],'actionCallbacks':[],'timerCallbacks':[],
            'eventCategories':[],'sourceEvidenceIds':[],'executionOrder':'unknown','coverageStatus':'partial',
            'bindingProof':'same receiver expression in same function; no alias/lifetime claim'})
        node['registrations'].append(relation['relationId'])
        callback_field={'TriggerAddAction':'actionCallbacks','TriggerAddCondition':'conditionCallbacks','TimerStart':'timerCallbacks'}.get(relation['registration'])
        if callback_field:node[callback_field].extend(relation['callbacks'])
        words=' '.join([relation['registration'],*relation['eventKinds']]).lower()
        node['eventCategories']=sorted(set(node['eventCategories']+[w for w in ['timer','unit','player','region','death','spell','attack','damage','periodic'] if w in words]))
        node['sourceEvidenceIds']=sorted(set(node['sourceEvidenceIds']+relation['sourceEvidenceIds']))
    return {'schemaVersion':1,'ruleVersion':VERSION,'functions':functions,'callEdges':edges,'triggerRelations':triggers,'triggerNodes':list(trigger_nodes.values()),
            'globals':[g for scope in globals_by_source.values() for g in scope.values()], 'unknownFacts':unknowns,
            'coverageStatus':'partial' if unknowns or any(f['coverageStatus']=='partial' for f in functions) else 'confirmed',
            'observationScope':'static_structure_not_runtime_execution','runtimeExecutionOrder':'unknown'}
