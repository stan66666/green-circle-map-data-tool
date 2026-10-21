"""Read-only structural compatibility detection, never a file/version allowlist."""
from pathlib import Path
import hashlib,json,re,struct,sys
import pefile
SCHEMA=2
RULES=Path(__file__).resolve().parent/'beastmaster-runtime-structures.json'
if not RULES.exists(): RULES=Path(__file__).resolve().parents[1]/'config/beastmaster-runtime-structures.json'
def sha(data): return hashlib.sha256(data).hexdigest()
def version(pe):
 v=getattr(pe,'VS_FIXEDFILEINFO',[])
 if not v:return 'UNKNOWN'
 v=v[0];return '.'.join(map(str,[v.FileVersionMS>>16,v.FileVersionMS&65535,v.FileVersionLS>>16,v.FileVersionLS&65535]))
def mask_match(data,t):
 e,m=bytes.fromhex(t['bytes']),bytes.fromhex(t['mask'])
 return len(data)==len(e) and all((a&k)==(b&k) for a,b,k in zip(data,e,m))
def find_shape(pe,t):
 e,m=bytes.fromhex(t['bytes']),bytes.fromhex(t['mask']);a=max(re.finditer(b'\xff+',m),key=lambda x:x.end()-x.start());hits=[]
 for s in pe.sections:
  if not s.Characteristics&0x20000000:continue
  data=s.get_data();at=0
  while (at:=data.find(e[a.start():a.end()],at))>=0:
   start=at-a.start()
   if start>=0 and mask_match(data[start:start+len(e)],t):hits.append(s.VirtualAddress+start)
   at+=1
 if not hits:raise ValueError('FUNCTION_STRUCTURE_NOT_FOUND')
 return hits
def validate_shape(pe,rva,t,roles,callees,iat=None):
 data=pe.get_data(rva,len(bytes.fromhex(t['bytes'])));base=pe.OPTIONAL_HEADER.ImageBase
 if not mask_match(data,t):raise ValueError('COMPLETE_FUNCTION_STRUCTURE_OR_ABI_CHANGED')
 for pointer in t['pointers']:
  va=struct.unpack_from('<I',data,pointer['offset'])[0];actual=bytearray(pe.get_data(va-base,len(bytes.fromhex(pointer['fingerprint']))))
  for o in pointer['relocations']:actual[o:o+4]=b'\0'*4
  if bytes(actual).hex()!=pointer['fingerprint']:raise ValueError(f'REFERENCED_DATA_CHANGED at +{pointer["offset"]:x}')
 for call in t['calls']:
  site=rva+call['offset'];code=pe.get_data(site,5)
  if len(code)!=5 or code[0]!=0xe8:raise ValueError('CALL_INSTRUCTION_CHANGED')
  target=site+5+struct.unpack_from('<i',code,1)[0]
  if call.get('role'):
   if target!=roles[call['role']]:raise ValueError('CALL_GRAPH_CHANGED: '+call['role'])
  elif call.get('importOrdinal'):
   if pe.get_data(target,6)!=b'\xff\x25'+struct.pack('<I',base+iat):raise ValueError('RESOURCE_IMPORT_THUNK_CHANGED')
  else:
   c=call.get('calleeTemplate') or callees[call['callee']];validate_shape(pe,target,{**c,'calls':[]},{},{})
 return {'rva':rva,'bytes':data.hex(),'relocations':t['relocations']}
def verify(game_dir,game_dll_path=None,rules_path=None):
 directory=Path(game_dir);rules_file=Path(rules_path) if rules_path else RULES;rules=json.loads(rules_file.read_text('utf-8'))
 out={'schemaVersion':SCHEMA,'runtimeCompatibility':'FAIL','jassLoader':'FAIL','reasons':[],'gameDirectory':str(directory),'warcraftVersion':'UNKNOWN','warcraftExeSha256':'UNKNOWN','gameDllSha256':'UNKNOWN','stormDllSha256':'UNKNOWN','architecture':'UNKNOWN'}
 try:
  files={}
  for name,key in [('War3.exe','warcraftExeSha256'),('Game.dll','gameDllSha256'),('Storm.dll','stormDllSha256')]:
   file=Path(game_dll_path) if name=='Game.dll' and game_dll_path else directory/name
   if not file.is_file():raise ValueError('MISSING_INTERFACE_FILE: '+name)
   data=file.read_bytes();out[key]=sha(data);files[name]=pefile.PE(data=data)
  p,s,w=files['Game.dll'],files['Storm.dll'],files['War3.exe'];out['warcraftVersion']=version(p);out['warcraftExeVersion']=version(w);out['architecture']='x86' if p.FILE_HEADER.Machine==0x14c else 'x64' if p.FILE_HEADER.Machine==0x8664 else 'UNKNOWN'
  if any(v.FILE_HEADER.Machine!=0x14c for v in files.values()):raise ValueError('X86_ABI_REQUIRED: x64 bridge and calling conventions not verified')
  base=p.OPTIONAL_HEADER.ImageBase
  imports=[i for d in p.DIRECTORY_ENTRY_IMPORT if d.dll.lower()==b'storm.dll' for i in d.imports if i.ordinal==279 or i.name==b'SFileLoadFile']
  if len(imports)!=1:raise ValueError('RESOURCE_LOADER_IMPORT_NOT_UNIQUE')
  iat=imports[0].address-base;roles={};candidates={}
  for name,t in rules['game'].items():
   try:candidates[name]=find_shape(p,t)
   except ValueError as e:raise ValueError(name+': '+str(e)) from e
  # Repeated hash-table implementation shapes are disambiguated by the verified caller graph.
  for _ in range(len(candidates)):
   for name,t in rules['game'].items():
    for call in t['calls']:
     if not call.get('role'):continue
     targets={at+call['offset']+5+struct.unpack_from('<i',p.get_data(at+call['offset'],5),1)[0] for at in candidates[name]}
     candidates[call['role']]=[at for at in candidates[call['role']] if at in targets]
     candidates[name]=[at for at in candidates[name] if at+call['offset']+5+struct.unpack_from('<i',p.get_data(at+call['offset'],5),1)[0] in candidates[call['role']]]
  for name,signature in rules['nativeSignatures'].items():
   bound=[]
   for candidate in candidates[name]:
    pattern=b'\xb9'+struct.pack('<I',base+candidate)+b'\xe8'
    for section in p.sections:
     if not section.Characteristics&0x20000000:continue
     data=section.get_data();position=0
     while (position:=data.find(pattern,position))>=0:
      at=section.VirtualAddress+position-10;b=p.get_data(at,20);position+=1
      if len(b)==20 and b[0]==0x68 and b[5]==0xba and p.get_string_at_rva(struct.unpack_from('<I',b,6)[0]-base)==name.encode() and p.get_string_at_rva(struct.unpack_from('<I',b,1)[0]-base)==signature.encode() and at+20+struct.unpack_from('<i',b,16)[0] in candidates['registerNative']:
       bound.append(candidate)
   candidates[name]=bound
  for name,hits in candidates.items():
   if len(hits)!=1:raise ValueError(f'{name}: FUNCTION_AND_CALL_GRAPH_NOT_UNIQUE ({len(hits)} matches)')
   roles[name]=hits[0]
  signatures=[]
  for name,t in rules['game'].items():
   try:signatures.append({'module':0,'name':name,**validate_shape(p,roles[name],t,roles,rules['callees'],iat)})
   except ValueError as e:raise ValueError(name+': '+str(e)) from e
  exports={e.ordinal:e.address for e in s.DIRECTORY_ENTRY_EXPORT.symbols if not e.forwarder}
  for ordinal,t in rules['storm'].items():
   if int(ordinal) not in exports:raise ValueError('STORM_EXPORT_MISSING: '+ordinal)
   try:signatures.append({'module':1,'name':'StormOrdinal'+ordinal,**validate_shape(s,exports[int(ordinal)],t,{},{})})
   except ValueError as e:raise ValueError('Storm ordinal '+ordinal+': '+str(e)) from e
  for name,signature in rules['nativeSignatures'].items():
   ptr=struct.pack('<I',base+roles[name]);hits=[]
   for section in p.sections:
    if not section.Characteristics&0x20000000:continue
    data=section.get_data();position=0
    while (position:=data.find(b'\xb9'+ptr+b'\xe8',position))>=0:
     at=section.VirtualAddress+position-10;b=p.get_data(at,20);position+=1
     if len(b)!=20 or b[0]!=0x68 or b[5]!=0xba:continue
     if p.get_string_at_rva(struct.unpack_from('<I',b,6)[0]-base)!=name.encode():continue
     if p.get_string_at_rva(struct.unpack_from('<I',b,1)[0]-base)!=signature.encode():continue
     if at+20+struct.unpack_from('<i',b,16)[0]!=roles['registerNative']:continue
     hits.append(at)
   if len(hits)!=1:raise ValueError('NATIVE_NAME_SIGNATURE_REGISTRATION_CHANGED: '+name)
   signatures.append({'module':0,'name':'Registration'+name,'rva':hits[0],'bytes':p.get_data(hits[0],20).hex(),'relocations':[1,6,11]})
  out['boolReturnType']=rules['boolReturnType']
  f=rules['frameOffsets']
  out.update(runtimeCompatibility='PASS',jassLoader='PASS',imageBase=base,imageSize=p.OPTIONAL_HEADER.SizeOfImage,stormImageBase=s.OPTIONAL_HEADER.ImageBase,stormImageSize=s.OPTIONAL_HEADER.SizeOfImage,loadFileIatRva=iat,fileReaderReturnRva=roles['fileReader']+f['fileReaderReturn'],jassLoaderReturnRvas=[roles['jassLoader']+v for v in f['jassLoaderReturns']],mapLoaderReturnRvas=[roles[k]+v for k,v in f['mapLoaderReturns']],contextMode=f.get('mode','EBP'),stackReturnOffsets=f.get('stackReturnOffsets',[]),functions={k:roles[k] for k in ['jassLoader','registerNative','getTls','findNative',*rules['nativeSignatures']]},signatures=signatures,rulesSha256=sha(rules_file.read_bytes()))
 except (ValueError,OSError,KeyError,struct.error,pefile.PEFormatError) as e:out['reasons'].append(str(e))
 return out
if __name__=='__main__':print(json.dumps(verify(sys.argv[1] if len(sys.argv)>1 else 'C:/魔兽争霸3/Warcraft III Frozen Throne'),ensure_ascii=False))
