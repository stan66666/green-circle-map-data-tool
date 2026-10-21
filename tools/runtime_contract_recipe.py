"""Own-map coordinate materializer. No tower templates, attribution or guessed values."""
import pathlib,json,hashlib,re
import analyze_w3x as analyzer
def digest(v):return hashlib.sha256(json.dumps(v,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()

def split_arguments(text):
 result=[];depth=0;quote=False;escape=False;start=0
 for i,c in enumerate(text):
  if quote:
   if escape:escape=False
   elif c=='\\':escape=True
   elif c=='"':quote=False
  elif c=='"':quote=True
  elif c=='(':depth+=1
  elif c==')':depth-=1
  elif c==',' and depth==0:result.append(text[start:i]);start=i+1
 result.append(text[start:]);return result

def neutral_nodes(start,end,fn,mode):
 stack=[];out=[]
 for ln in range(start+1,end):
  text=lines[ln-1].strip();n={'line':ln,'source':text,'controlContext':[dict(x)for x in stack]}
  if mode=='prepared':n['function']=fn
  else:n['evidence']={'mapSha256':data['originalMapSha256'],'member':'war3map.j','memberSha256':member_sha,'lineStart':ln,'lineEnd':ln}
  if text.startswith('if ')and text.endswith(' then'):n.update(kind='if',condition=text[3:-5]);stack.append({'ifLine':ln,'condition':text[3:-5],'branch':'then'})
  elif text.startswith('elseif ')and text.endswith(' then'):n.update(kind='elseif',condition=text[7:-5]);stack[-1].update(branch='elseif',condition=text[7:-5],branchLine=ln)
  elif text=='else':n['kind']='else';stack[-1].update(branch='else',branchLine=ln)
  elif text=='endif':n['kind']='endif';stack.pop()
  elif mode=='prepared'and text=='loop':n['kind']='loop';stack.append({'loopLine':ln,'branch':'loop'})
  elif mode=='prepared'and text=='endloop':n['kind']='endloop';stack.pop()
  elif mode=='prepared'and text.startswith('exitwhen '):n.update(kind='exitwhen',condition=text[9:])
  elif mode=='prepared'and text.startswith('local '):
   m=re.fullmatch(r'local (\w+)( array)? (\w+)(?:=(.*))?',text)
   if m:n.update(kind='local_declaration',variableType=m[1],array=bool(m[2]),target=m[3],expression=m[4])
   else:n['kind']='source_statement'
  elif text.startswith('set '):target,expr=text[4:].split('=',1);n.update(kind='assignment',target=target,expression=expr)
  elif text.startswith('call '):
   m=re.fullmatch(r'call (\w+)\((.*)\)',text)
   if m:n.update(kind='call',callee=m[1],arguments=split_arguments(m[2]))
   else:n['kind']='source_statement'
  elif text.startswith('return '):n.update(kind='return',expression=text[7:])
  else:n['kind']='source_statement'
  out.append(n)
 assert not stack
 return out

def materialize_runtime_recipe(recipe,raw_directory,map_sha256):
 global lines,member_sha,data
 if recipe.get('schemaVersion')!=1 or recipe.get('kind')!='approved_map_interpretation_recipe' or recipe.get('originalMapSha256')!=map_sha256:raise ValueError('runtime_recipe_cross_map')
 root=pathlib.Path(raw_directory).resolve();members={};tables={};programs={};nodes={}
 def member(evidence):
  name=evidence['member'];safe=name.replace('\\','__').replace('/','__')
  if pathlib.Path(safe).name!=safe:raise ValueError('unsafe_runtime_member')
  path=root/safe
  if name not in members:members[name]=(path,path.read_bytes())
  path,blob=members[name]
  if hashlib.sha256(blob).hexdigest()!=evidence['memberSha256']:raise ValueError('runtime_recipe_member_hash')
  return path,blob
 _,blob=member({'member':'war3map.j','memberSha256':recipe['sourceMemberSha256']});member_sha=recipe['sourceMemberSha256'];lines=blob.decode('utf-8').splitlines();data={'originalMapSha256':map_sha256}
 def condition(line):
  text=lines[line-1].strip()
  if text.startswith('if ')and text.endswith(' then'):return text[3:-5]
  if text.startswith('elseif ')and text.endswith(' then'):return text[7:-5]
  raise ValueError('runtime_recipe_invalid_condition')
 def resolve(v):
  if isinstance(v,list):return [resolve(x)for x in v]
  if not isinstance(v,dict):return v
  if '$mapSourceLine'in v:return lines[v['$mapSourceLine']-1].strip()
  if '$mapLineCondition'in v:return condition(v['$mapLineCondition'])
  if '$mapFieldValue'in v:
   selector=v['$mapFieldValue'];e=selector['evidence'];name=e['member'];path,blob=member(e)
   if name not in tables:
    if name.endswith('.slk'):tables[name]=analyzer.parse_slk(path)
    elif name.endswith('.txt'):
     sections={};section=None
     for row in blob.decode('utf-8-sig').splitlines():
      row=row.strip()
      if row.startswith('[')and row.endswith(']'):section=row[1:-1];sections.setdefault(section,{})
      elif section is not None and '='in row:
       field,text=row.split('=',1);sections[section][field]=text.strip()
     tables[name]=sections
    elif name=='war3map.w3a':tables[name]=analyzer.parse_w3u(blob)[1:]
    else:raise ValueError('runtime_recipe_unsupported_member')
   if name=='war3map.w3a':
    obj=tables[name][0 if e['table']=='original'else 1][e['objectOrdinal']];mod=obj.modifications[e['modificationOrdinal']]
    if (obj.new_id if obj.new_id.strip('\x00')else obj.base_id)!=e['objectId'] or mod.field!=e['field'] or mod.level!=e['level'] or mod.data_pointer!=e['dataPointer']:raise ValueError('runtime_recipe_binary_coordinate')
    result=mod.value
   else:result=tables[name][e.get('rowId',e.get('section',e.get('objectId'))) ][e['field']]
   if digest(result)!=selector['expectedValueSha256']:raise ValueError('runtime_recipe_value_mismatch:'+name+':'+e['field'])
   return result
  if '$mapSourceNode'in v:
   selector=v['$mapSourceNode'];key=selector['expectedNodeSha256']
   if key in nodes:return nodes[key]
   text=lines[selector['line']-1].strip();fields=resolve(selector['metadata']);fields['source']=text;kind=fields['kind']
   if kind in ['if','elseif']:fields['condition']=condition(selector['line'])
   elif kind=='exitwhen':fields['condition']=text[9:]
   elif kind=='call':
    m=re.fullmatch(r'call (\w+)\((.*)\)',text)
    if not m:raise ValueError('runtime_recipe_call_not_source')
    fields.update(callee=m[1],arguments=split_arguments(m[2]))
   elif kind=='assignment':fields['target'],fields['expression']=text[4:].split('=',1)
   elif kind=='return':fields['expression']=text[7:]
   elif kind=='local_declaration':
    m=re.fullmatch(r'local (\w+)( array)? (\w+)(?:=(.*))?',text)
    if not m:raise ValueError('runtime_recipe_local_not_source')
    fields.update(variableType=m[1],array=bool(m[2]),target=m[3],expression=m[4])
   result={k:fields[k]for k in selector['keys']}
   if digest(result)!=key:raise ValueError('runtime_recipe_node_mismatch:'+str(selector['line']))
   nodes[key]=result;return result
  if '$mapSourceProgram'in v:
   selector=v['$mapSourceProgram'];key=selector['expectedProgramSha256']
   if key in programs:return programs[key]
   fields=resolve(selector['metadata']);fields['nodes']=neutral_nodes(selector['start'],selector['end'],selector['function'],selector['mode']);result={k:fields[k]for k in selector['keys']}
   if digest(result)!=key:raise ValueError('runtime_recipe_program_mismatch:'+selector['function'])
   programs[key]=result;return result
  return {k:resolve(x)for k,x in v.items()}
 result={'base':resolve(recipe['base']),'supplement':resolve(recipe['supplement'])}
 result['materialization']={'originalMapSha256':map_sha256,'sourceMemberSha256':member_sha,'membersVerified':len(members),'programsVerified':len(programs),'sourceNodesVerified':len(nodes),'source':'own_imported_map_artifacts','noSourceWarehouseRequired':True}
 return result

if __name__=='__main__':
 import argparse
 parser=argparse.ArgumentParser();parser.add_argument('--recipe',required=True);parser.add_argument('--raw-directory',required=True);parser.add_argument('--map-sha256',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
 recipe=json.loads(pathlib.Path(args.recipe).read_bytes());result=materialize_runtime_recipe(recipe,args.raw_directory,args.map_sha256)
 pathlib.Path(args.output).write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf-8');print(json.dumps(result['materialization']))
