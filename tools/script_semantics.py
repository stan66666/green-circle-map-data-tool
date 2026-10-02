"""Bounded static operand proofs, never JASS execution or runtime certification.

One scope/write index per source. No alpha-renaming without unique bindings.
Raw facts and their identity/knowledge/lineage are left intact.
"""
import re
from decimal import Decimal

TOKEN = re.compile(r'''\s*(\$[0-9A-Fa-f]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|"(?:\\.|[^"\\])*"|'[^']*'|[A-Za-z_]\w*|==|!=|<=|>=|[()+\-*/,<>])''')
RAW_OPERAND = re.compile(r'^raw(?:[A-Z_]\w*)$')
PURE = {'I2R','R2I','GetTriggerUnit','GetSpellTargetUnit','GetAttacker','GetEnumUnit',
        'GetFilterUnit','GetUnitLoc','GetUnitX','GetUnitY','GetUnitUserData','GetUnitState',
        'GetUnitStateSwap','GetHeroStr','GetHeroAgi','GetHeroInt','GetOwningPlayer',
        'GetPlayerId','GetRandomReal','GetRandomInt','GetSpellAbilityId'}
ENUMS = {f'{prefix}_{name}' for prefix,names in {
    'ATTACK_TYPE':'NORMAL MELEE PIERCE SIEGE MAGIC CHAOS HERO',
    'DAMAGE_TYPE':'UNKNOWN NORMAL ENHANCED FIRE COLD LIGHTNING POISON DISEASE DIVINE MAGIC SONIC ACID FORCE DEATH MIND PLANT DEFENSIVE DEMOLITION SLOW_POISON SPIRIT_LINK SHADOWSTRIKE UNIVERSAL',
    'UNIT_STATE':'LIFE MAX_LIFE MANA MAX_MANA',
    'PLAYER_STATE':'RESOURCE_GOLD RESOURCE_LUMBER RESOURCE_HERO_TOKENS RESOURCE_FOOD_CAP RESOURCE_FOOD_USED FOOD_CAP_CEILING',
}.items() for name in names.split()}
NATIVE_TYPES = {
    'I2R':(['integer'],'real'),'R2I':(['real'],'integer'),
    **{n:([],'unit') for n in ['GetTriggerUnit','GetSpellTargetUnit','GetAttacker','GetEnumUnit','GetFilterUnit']},
    'GetUnitLoc':(['unit'],'location'),'GetUnitX':(['unit'],'real'),'GetUnitY':(['unit'],'real'),
    'GetUnitUserData':(['unit'],'integer'),'GetUnitState':(['unit','unitstate'],'real'),
    'GetUnitStateSwap':(['unitstate','unit'],'real'),
    **{n:(['unit','boolean'],'integer') for n in ['GetHeroStr','GetHeroAgi','GetHeroInt']},
    'GetOwningPlayer':(['unit'],'player'),'GetPlayerId':(['player'],'integer'),
    'GetRandomReal':(['real','real'],'real'),'GetRandomInt':(['integer','integer'],'integer'),
    'GetSpellAbilityId':([],'integer'),
}


def expression_type(node):
    if node[0]=='number':return node[1]
    if node[0]=='literal':
        if node[1] in {'true','false'}:return 'boolean'
        if node[1]=='null':return 'null'
        for prefix,kind in [('ATTACK_TYPE_','attacktype'),('DAMAGE_TYPE_','damagetype'),('UNIT_STATE_','unitstate'),('PLAYER_STATE_','playerstate')]:
            if node[1].startswith(prefix):return kind
        if node[1].startswith('"'):return 'string'
    if node[0]=='call':return NATIVE_TYPES[node[1]][1]
    if node[0]=='unary':
        kind=expression_type(node[2])
        return 'boolean' if node[1]=='not' and kind=='boolean' else kind if node[1]!='not' and kind in {'integer','real'} else None
    if node[0]=='binary':
        kinds=[expression_type(node[2]),expression_type(node[3])]
        if None in kinds or kinds[0]!=kinds[1]:return None
        if node[1] in {'and','or'}:return 'boolean' if kinds[0]=='boolean' else None
        if node[1] in {'==','!='}:return 'boolean'
        if node[1] in {'<','>','<=','>='}:return 'boolean' if kinds[0] in {'integer','real'} else None
        if kinds[0] in {'integer','real'}:return kinds[0]
    return None


class Unproved(ValueError):
    pass


def strip_comment(text):
    quote=None;escaped=False
    for i,c in enumerate(text):
        if escaped:escaped=False;continue
        if quote and c=='\\':escaped=True;continue
        if c in {'"', "'"}:
            if quote==c:quote=None
            elif quote is None:quote=c
        if quote is None and text[i:i+2]=='//':return text[:i].strip()
    return text.strip()


def tokens(text):
    result=[]; pos=0
    while pos < len(text):
        if not text[pos:].strip(): break
        match=TOKEN.match(text,pos)
        if not match: raise Unproved('unsupported_expression_syntax')
        result.append(match.group(1));pos=match.end()
    return result


class ScriptIndex:
    def __init__(self, text):
        self.lines=text.splitlines();self.scopes={};self.globals={};self.uses={};self.cache={};self.line_scopes={};self.line_symbols={}
        self.dynamic_dispatch=False;scope=None;depth=0;in_globals=False
        for number, original in enumerate(self.lines,1):
            # Keep literal contents intact. // inside a string is not a comment.
            line=strip_comment(original)
            if original.strip().startswith('//'):continue
            if line=='globals':in_globals=True;continue
            if line=='endglobals':in_globals=False;continue
            match=re.match(r'function\s+(\w+)\s+takes\s+(.*?)\s+returns\s+',line)
            if match:
                scope=match[1];depth=0
                self.scopes[scope]={'start':number,'end':number,'locals':{},'writes':{},'unsafe':False}
                if match[2]!='nothing':
                    for parameter in match[2].split(','):
                        self.scopes[scope]['locals'][parameter.strip().split()[-1]]='parameter'
                continue
            if line=='endfunction':
                if scope:self.scopes[scope]['end']=number
                scope=None;continue
            if re.search(r'\b(?:ExecuteFunc|TriggerExecute|ForGroup|ForForce|TimerStart)\s*\(',line):self.dynamic_dispatch=True
            declaration=re.match(r'(?:constant\s+)?(?:local\s+)?\w+\s+(array\s+)?(\w+)(?:\s*=\s*(.*))?$',line)
            if declaration and (in_globals or line.startswith('local ')):
                name=declaration[2];entry={'array':bool(declaration[1]),'writes':[],
                                          'type':line.removeprefix('constant ').removeprefix('local ').split()[0]}
                if declaration[3]:entry['writes'].append((number,declaration[3],depth,scope))
                if in_globals:self.globals[name]=entry
                elif scope:self.scopes[scope]['locals'][name]=entry
            assignment=re.match(r'set\s+(\w+)(\[.*?\])?\s*=\s*(.*)',line)
            if assignment:
                name=assignment[1]
                local=self.scopes[scope]['locals'].get(name) if scope else None
                if isinstance(local,dict):target=local
                else:target=self.globals.setdefault(name,{'array':False,'writes':[]})
                target['array'] |= bool(assignment[2])
                target['writes'].append((number,assignment[3],depth,scope))
            if scope:
                self.scopes[scope]['end']=number
                self.line_scopes[number]=scope
                # Index identifiers only in executable lines, not declarations.
                for name in set(re.findall(r'\b[A-Za-z_]\w*\b',line)):
                    self.uses.setdefault(name,set()).add(scope)
                    self.line_symbols.setdefault((scope,name),[]).append(number)
                if re.search(r'\bfunction\s+\w+',line):self.scopes[scope]['unsafe']=True
                for function in re.findall(r'\b([A-Za-z_]\w*)\s*\(',line):
                    if function not in PURE and function not in {'UnitDamageTarget','UnitDamagePoint','UnitDamagePointLoc','DoNothing'}:
                        self.scopes[scope]['unsafe']=True
            if re.match(r'(?:if\b|loop\b)',line):depth+=1
            elif re.match(r'(?:endif\b|endloop\b)',line):depth=max(0,depth-1)

    def symbol(self, name, scope, at, seen):
        local=self.scopes.get(scope,{}).get('locals',{}).get(name)
        if local is None and name not in self.globals and (name in {'true','false','null'} or name in ENUMS):return ['literal',name]
        key=(scope,name)
        if key in seen:raise Unproved('cyclic_alias')
        entry=local if local is not None else self.globals.get(name)
        if not isinstance(entry,dict):raise Unproved('unbound_or_parameter')
        if entry['array']:raise Unproved('array_binding')
        if len(entry['writes'])!=1:raise Unproved('multiple_or_missing_writes')
        line,expr,depth,writer=entry['writes'][0]
        if depth:raise Unproved('conditional_or_loop_write')
        if re.search(r'\bGetRandom(?:Real|Int)\s*\(',expr):raise Unproved('dynamic_alias_assignment')
        if self.dynamic_dispatch:raise Unproved('dynamic_dispatch_present')
        if local is None and writer is not None:raise Unproved('mutable_global_alias')
        if local is None and re.search(r'\w+\s*\(',expr):raise Unproved('dynamic_global_initializer')
        if self.scopes.get(scope,{}).get('unsafe'):raise Unproved('unknown_call_or_callback')
        if local is not None and line>=at:raise Unproved('write_not_before_use')
        node=self.expression(expr,scope,line,seen|{key})
        kind=expression_type(node)
        # No implicit numeric coercion or runtime handle casts are guessed.
        if kind!=entry.get('type'):raise Unproved('binding_type_or_coercion_unproven')
        return node

    def expression(self, expr, scope, at, seen=frozenset()):
        ts=tokens(expr);pos=0
        precedence={'or':1,'and':2,'==':3,'!=':3,'<':3,'>':3,'<=':3,'>=':3,'+':4,'-':4,'*':5,'/':5}
        def parse(level=0):
            nonlocal pos
            if pos>=len(ts):raise Unproved('incomplete_expression')
            t=ts[pos];pos+=1
            if t in {'-','+','not'}:node=['unary',t,parse(6)]
            elif t=='(':
                node=parse()
                if pos>=len(ts) or ts[pos]!=')':raise Unproved('unclosed_expression')
                pos+=1
            elif re.match(r'^(?:\d|\.)',t):
                kind='real' if '.' in t or 'e' in t.lower() else 'integer'
                number=Decimal(t).normalize()
                if kind=='integer' and (re.match(r'^0\d',t) or number>2147483647):raise Unproved('integer_literal_range_or_radix_unproven')
                if kind=='real' and (len(number.as_tuple().digits)>7 or number and not -30<=number.adjusted()<=30):raise Unproved('real_literal_precision_unproven')
                node=['number',kind,str(number)]
            elif t.startswith('$'):
                number=int(t[1:],16)
                if number>2147483647:raise Unproved('integer_literal_range_or_radix_unproven')
                node=['number','integer',str(number)]
            elif t.startswith("'"):
                if len(t)!=6 or not t[1:-1].isascii():raise Unproved('rawcode_literal_unproven')
                node=['number','integer',str(int.from_bytes(t[1:-1].encode('ascii'),'big'))]
            elif t.startswith('"'):node=['literal',t]
            elif re.fullmatch(r'[A-Za-z_]\w*',t):
                if pos<len(ts) and ts[pos]=='(':
                    if t not in PURE or t in self.scopes:raise Unproved('unsupported_or_shadowed_call')
                    pos+=1;args=[]
                    if pos<len(ts) and ts[pos]!=')':
                        while True:
                            args.append(parse())
                            if pos<len(ts) and ts[pos]==',':pos+=1;continue
                            break
                    if pos>=len(ts) or ts[pos]!=')':raise Unproved('unclosed_call')
                    pos+=1
                    signature=NATIVE_TYPES[t][0]
                    if len(args)!=len(signature) or any(expression_type(arg)!=expected for arg,expected in zip(args,signature)):
                        raise Unproved('native_argument_type_or_coercion_unproven')
                    node=['call',t,args]
                else:node=self.symbol(t,scope,at,seen)
            else:raise Unproved('unsupported_operand')
            while pos<len(ts) and precedence.get(ts[pos],-1)>=level:
                operator=ts[pos];pos+=1
                node=['binary',operator,node,parse(precedence[operator]+1)]
            return node
        node=parse()
        if pos!=len(ts):raise Unproved('trailing_expression')
        return node

    def prove(self, expr, scope=None, line=None):
        key=(expr,scope,line)
        if key in self.cache:return self.cache[key]
        try:
            # Evidence coordinates are hints. Verify the expression occurs there.
            candidates=[]
            if scope in self.scopes:
                region=self.scopes[scope]
                if isinstance(line,int) and self.line_scopes.get(line)==scope:
                    expression_tokens=tokens(expr)
                    source_tokens=tokens(strip_comment(self.lines[line-1]))
                    candidates=[scope] if any(source_tokens[i:i+len(expression_tokens)]==expression_tokens for i in range(len(source_tokens))) else []
                else:raise Unproved('use_location_not_proven')
            else:
                names=re.findall(r'\b[A-Za-z_]\w*\b',expr)
                candidates=sorted(set.intersection(*(self.uses.get(n,set()) for n in names))) if names else []
            if not candidates:raise Unproved('source_binding_not_located')
            proofs=[]
            for candidate in candidates:
                region=self.scopes[candidate]
                at=line if isinstance(line,int) and region['start']<=line<=region['end'] else region['end']
                if at==region['end'] and any(isinstance(v,dict) and v['writes'] for v in region['locals'].values()):
                    raise Unproved('use_location_not_proven')
                node=self.expression(expr,candidate,at)
                if expression_type(node) is None:raise Unproved('expression_type_or_coercion_unproven')
                proofs.append(node)
            if any(p!=proofs[0] for p in proofs):raise Unproved('scope_ambiguous')
            result={'state':'proven','canonical':proofs[0],'rule':'unique_static_binding_v1','scope':candidates}
        except (Unproved,RecursionError,ArithmeticError) as exc:
            result={'state':'unknown','reason':str(exc) or type(exc).__name__}
        self.cache[key]=result
        return result


def operand_proofs(value, index, path='$', context=None):
    out={};context=context or {}
    if isinstance(value,list):
        for i,child in enumerate(value):out.update(operand_proofs(child,index,f'{path}[{i}]',context))
    elif isinstance(value,dict):
        context={**context,**{k:value[k] for k in ('sourceFile','sourceFunction','sourceLine') if k in value}}
        for key,child in value.items():
            here=f'{path}.{key}'
            if RAW_OPERAND.fullmatch(key) and isinstance(child,str):
                source=context.get('sourceFile')
                if source and str(source).replace('\\','/').split('/')[-1].lower()!='war3map.j':
                    out[here]={'state':'unknown','reason':'raw_operand_requires_other_source_interpreter'}
                else:
                    out[here]=index.prove(child,context.get('sourceFunction'),context.get('sourceLine')) if index else {'state':'unknown','reason':'verified_source_unavailable'}
            else:out.update(operand_proofs(child,index,here,context))
    return out


def attach_semantic_proofs(document):
    try:
        from coverage_ledger import CURRENT,sha
    except ModuleNotFoundError as exc:
        if exc.name != 'coverage_ledger':
            raise
        from tools.coverage_ledger import CURRENT,sha
    ledger=CURRENT.get();index=None;evidence=None
    if ledger:
        from build_coverage_facts import evidence_bytes
        member=next((m for m in ledger.members if (m.get('sourceName') or '').replace('\\','/').lower()=='war3map.j'),None)
        if member:
            evidence=next((ledger.evidence[e] for e in member['evidenceIds'] if ledger.evidence[e]['evidenceKind']=='decoded_bytes'),None)
        if evidence:
            data=evidence_bytes(ledger.map_directory,evidence)
            if sha(data)!=evidence['rawHash']:raise ValueError('script_proof_source_hash_mismatch')
            try:text=data.decode('utf-8')
            except UnicodeDecodeError:text=data.decode('latin1')
            index=ScriptIndex(text)
    for fact in document['facts']:
        if not fact['comparable'] or fact['comparisonClass']=='technical':continue
        value=fact.get('values',fact.get('value'))
        proofs=operand_proofs(value,index)
        if RAW_OPERAND.fullmatch(fact['fieldPath'].split('.')[-1]) and isinstance(value,str):
            proofs['$']=index.prove(value) if index else {'state':'unknown','reason':'verified_source_unavailable'}
        if fact['fieldPath'].split('.')[-1] in {'attack_type','damage_type'} and isinstance(value,str):
            alias=re.match(r'^([A-Za-z_]\w*)\s*[;；]',value)
            if alias:proofs['$']=index.prove(alias[1]) if index else {'state':'unknown','reason':'verified_source_unavailable'}
        if proofs:
            fact['semanticProof']={'ruleVersion':'unique-static-binding-1','operands':proofs,
                                   'sourceSha256':document['mapSha256'],
                                   'evidenceId':evidence['evidenceId'] if evidence else None,
                                   'scriptHash':evidence['rawHash'] if evidence else None}
