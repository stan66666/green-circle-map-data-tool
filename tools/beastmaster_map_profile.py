"""Bounded map evidence for Beastmaster, reusing the project's MPQ/SLK/name parser."""
import json,re,sys,hashlib
from pathlib import Path
from analyze_w3x import MpqArchive,decode_text,parse_slk,parse_wts,resolve_trigstr
class TextSource:
 def __init__(self,data):self.text=decode_text(data)
 def read_text(self,**kwargs):return self.text

def read_evidence(path):
 path=Path(path);before=hashlib.sha256(path.read_bytes()).hexdigest();a=MpqArchive(path)
 def read(name):
  try:return a.read_file(name)
  except (KeyError,FileNotFoundError):return b''
 script=read('war3map.j') or read('scripts\\war3map.j')
 if not script:raise ValueError('MAP_SCRIPT_MISSING')
 wts=parse_wts(read('war3map.wts'));names={};origins={}
 for group in ['Unit','Ability']:
  entries={}
  for suffix in ['Campaign','Human','Orc','NightElf','Undead','Neutral']:
   member=f'Units\\{suffix}{group}Strings.txt';data=read(member)
   for raw,body in re.findall(r'^\[([^\]]+)\]\s*\r?\n(.*?)(?=^\[|\Z)',decode_text(data),re.M|re.S):
    m=re.search(r'^Name=(.*)$',body,re.M)
    if m:
     value=resolve_trigstr(m[1].strip(),wts);value=re.sub(r'\|c[0-9a-fA-F]{8}|\|r','',value)
     entries[raw]=value;origins[raw]=member
  names[group.lower()]=entries
 units=parse_slk(TextSource(read('Units\\UnitAbilities.slk')))
 abilities=parse_slk(TextSource(read('Units\\AbilityData.slk')))
 beast=[raw for raw,name in names['unit'].items() if name in ['兽王塔','毁灭兽王']]
 capture=[raw for raw,name in names['ability'].items() if '驯化野兽' in name or '捕获野兽' in name]
 alchemy=[raw for raw,name in names['ability'].items() if name.lstrip('-').strip()=='点金术']
 aux=[raw for raw,name in names['ability'].items() if name in ['增加攻击力的物品','能提高攻击速度的物品']]
 # Keep only the names and relationships needed by this feature, not a full-map analysis.
 if len(beast)!=2:raise ValueError('BEASTMASTER_UNIT_NAMES_NOT_RESOLVED')
 capture=[raw for raw in capture if all(raw in units.get(u,{}).get('abilList','').split(',') for u in beast)]
 if len(capture)!=1:raise ValueError('CAPTURE_ABILITY_UNIT_RELATION_NOT_UNIQUE')
 if len(alchemy)!=1 or abilities.get(alchemy[0],{}).get('code')!='ANtm':raise ValueError('ALCHEMY_OBJECT_NAME_AND_TYPE_NOT_UNIQUE')
 if len(aux)<2:raise ValueError('AUXILIARY_ATTACK_AND_SPEED_ABILITIES_NOT_RESOLVED')
 if hashlib.sha256(path.read_bytes()).hexdigest()!=before:raise ValueError('MAP_CHANGED_DURING_ANALYSIS')
 info=read('war3map.w3i');label=resolve_trigstr(info[12:].split(b'\0',1)[0].decode('utf-8','replace'),wts)
 return script,{'mapSha256':before,'scriptSha256':hashlib.sha256(script).hexdigest(),'mapName':label,'mapPath':str(path),
  'beastmasterIds':beast,'captureAbilityId':capture[0],'alchemySkillId':alchemy[0],'auxiliaryAbilityIds':aux,
  'auxiliaryAbilityNames':{raw:names['ability'][raw] for raw in aux},
  'evidence':{raw:origins[raw] for raw in beast+[capture[0],alchemy[0]]+aux}}
if __name__=='__main__':
 source,evidence=read_evidence(sys.argv[1]);folder=Path(sys.argv[2]);folder.mkdir(parents=True,exist_ok=True)
 (folder/'source.bin').write_bytes(source);(folder/'evidence.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n','utf-8');print(json.dumps(evidence,ensure_ascii=False))
