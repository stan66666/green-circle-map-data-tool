import {sourceObjectFamily,sameSourceFieldValue} from '@/shared/source-field-context.js';
import {locateScriptChanges,type ScriptLocatorResult} from './source-script-locator.js';
import {createHash} from 'node:crypto';
import {readFile,realpath} from '@/modules/maps/services/coverage-storage.js';
import path from 'node:path';
import {resolveStoredMapEvidence} from '@/modules/maps/services/canonical-coverage-service.js';
import {parseSourceSlk,heroSourceBindings,type FieldWitness} from '@/modules/maps/services/source-field-witness.js';
import type {CanonicalFactSnapshot} from '@/shared/types/data-coverage.js';
import type {CommonFactLayerDocument} from '@/shared/types/common-fact-layer.js';
import type {ActualMapEvidenceDocument} from '../types/map-artifact.js';
import type {MapComparisonReport} from '../types/comparison.js';

export interface SourceMember {key:string;name:string;decodedHash:string|null;storedHash:string|null;readStatus:string;bytes:Buffer|null;issue?:string}
export interface SourceInventory {mapSha256:string;members:SourceMember[];issue?:string}
export interface SourceFieldDifference {id:string;member:string;objectId:string;objectName:string;field:string;oldValue:string|null;newValue:string|null;assessment:'confirmed_change'|'needs_review'|'technical_equivalent'|'technical_change';reason:string;baseline:FieldWitness|null;current:FieldWitness|null;alreadyDisplayed:boolean;explicitPresenceChange?:boolean;effectiveOldValueUnknown?:boolean;effectiveNewValueUnknown?:boolean}
export interface SourceMemberDisposition {key:string;member:string;status:'unchanged'|'field_changes'|'unresolved'|'resource_change';oldHash:string|null;newHash:string|null;reason:string;fieldCount:number}
export interface SourceChangeReconciliation {baselineSha256:string;currentSha256:string;inventoryVerified:boolean;fieldCoverageComplete:boolean;gameplayCoverageComplete:false;scriptLocators?:ScriptLocatorResult;members:SourceMemberDisposition[];fields:SourceFieldDifference[];issues:string[];summary:{membersCompared:number;unchangedMembers:number;changedMembers:number;unresolvedMembers:number;fieldDifferences:number;confirmedFields:number;pendingFields:number;alreadyDisplayed:number;additionalConfirmed:number;technicalEquivalent:number;technicalRecords:number;unknownEffectiveValues:number}}
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const decode=(bytes:Buffer)=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return new TextDecoder('gb18030',{fatal:true}).decode(bytes);}};
/** Compare the existing original-member ledger. No parser output or new knowledge
 * can substitute for bytes from each independently pinned original archive. */
// Attestation is local to the exact canonical object and one comparison read.
// It is not a path/SHA cache and cannot authorize a caller-supplied inventory.
const verifiedInventories=new WeakMap<SourceInventory,{directory:string;canonical:CanonicalFactSnapshot}>();
export function isSourceInventoryContext(inventory:SourceInventory,directory:string,mapSha:string,canonical:CanonicalFactSnapshot):boolean{
 const proof=verifiedInventories.get(inventory);
 return Boolean(proof&&proof.directory===path.resolve(directory)&&proof.canonical===canonical&&inventory.mapSha256===mapSha&&!inventory.issue
  &&new Set(inventory.members.map(m=>m.key)).size===inventory.members.length
  &&inventory.members.every(m=>m.issue||m.bytes&&sha(m.bytes)===m.decodedHash));
}
export async function readSourceInventory(directory:string,mapSha256:string,canonical:CanonicalFactSnapshot):Promise<SourceInventory>{
 const fail=(issue:string):SourceInventory=>({mapSha256,members:[],issue});
 if(canonical.unknownAvailability!=='available'||!canonical.unknownLayer)return fail(canonical.issues.join('; ')||'缺少原始来源清单');
 try{
  const coverage=await realpath(path.join(directory,'artifacts/coverage/runs'));
  const run=await realpath(path.join(coverage,canonical.unknownLayer.coverageRunId));
  if(!run.startsWith(coverage+path.sep))throw new Error('source_inventory_path_escape');
  const meta=JSON.parse(await readFile(path.join(run,'manifest.json'),'utf8'));
  if(meta.sourceSha256!==mapSha256||meta.ledgerIntegrity!=='valid'||JSON.stringify(meta.parserIdentity)!==JSON.stringify(canonical.unknownLayer.parserIdentity))throw new Error('source_inventory_identity');
  const checked=async(name:string)=>{const bytes=await readFile(path.join(run,name));if(sha(bytes)!==meta.files?.find((f:{path:string})=>f.path===name)?.sha256)throw new Error('source_inventory_hash:'+name);return bytes;};
  const inventory=JSON.parse((await checked('source_inventory.json')).toString('utf8'));
  if(inventory.snapshotId!=='map:'+mapSha256)throw new Error('source_inventory_cross_map');
  const records=new Map<string,any>((await checked('evidence.jsonl')).toString('utf8').trim().split(/\r?\n/u).filter(Boolean).map(line=>{const r=JSON.parse(line);return [r.evidenceId,r];}));
  const files=new Map<string,Buffer>(),resolved=new Map<string,string>();
  const bytesOf=async(r:any)=>{
   if(!r||r.snapshotId!=='map:'+mapSha256||r.parserIdentity?.sourceSha256!==mapSha256)throw new Error('source_inventory_evidence_identity');
   const ref=r.rawBytesRef;let file=resolved.get(ref.path);if(!file){file=await resolveStoredMapEvidence(directory,ref.path,mapSha256);resolved.set(ref.path,file);}
   let bytes=files.get(file);if(!bytes){bytes=await readFile(file);files.set(file,bytes);}
   if(!Number.isSafeInteger(ref.start)||!Number.isSafeInteger(ref.end)||ref.start<0||ref.end<ref.start||ref.end>bytes.length)throw new Error('source_inventory_range');
   const slice=bytes.subarray(ref.start,ref.end);if(sha(slice)!==r.rawHash)throw new Error('source_inventory_evidence_hash');return slice;
  };
  const root=inventory.members.find((m:any)=>m.sourceKind==='map_root');
  const rootRecord=(root?.evidenceIds??[]).map((id:string)=>records.get(id)).find((r:any)=>r?.evidenceKind==='stored_bytes');
  if(rootRecord?.rawHash!==mapSha256)throw new Error('source_inventory_original_missing');await bytesOf(rootRecord);
  const members:SourceMember[]=[];
  for(const m of inventory.members.filter((m:any)=>m.sourceKind==='archive_member')){
   const loc=m.archiveLocator;
   if(!loc||![loc.nameHashA,loc.nameHashB,loc.locale,loc.platform].every(Number.isSafeInteger))throw new Error('source_inventory_member_identity');
   const key=[loc.nameHashA,loc.nameHashB,loc.locale,loc.platform].join(':');
   const member:SourceMember={key,name:m.sourceName??`未命名成员 ${key}`,decodedHash:m.hash?.decoded??null,storedHash:m.hash?.stored??null,readStatus:m.readStatus,bytes:null};
   try{
    const proofs=(m.evidenceIds??[]).map((id:string)=>records.get(id));
    const stored=proofs.find((r:any)=>r?.evidenceKind==='stored_bytes'),decoded=proofs.find((r:any)=>r?.evidenceKind==='decoded_bytes');
    if(!stored||stored.rawHash!==member.storedHash||stored.source?.memberId!==m.memberId)throw new Error('source_inventory_stored_proof');await bytesOf(stored);
    if(!decoded||decoded.rawHash!==member.decodedHash||decoded.source?.memberId!==m.memberId)throw new Error('source_inventory_decoded_proof');
    member.bytes=await bytesOf(decoded);
   }catch(error){member.issue=error instanceof Error?error.message:String(error);}
   members.push(member);
  }
  const context={mapSha256,members};for(const m of members)Object.freeze(m);Object.freeze(members);Object.freeze(context);verifiedInventories.set(context,{directory:path.resolve(directory),canonical});return context;
 }catch(error){return fail(error instanceof Error?error.message:String(error));}
}
interface SourceCell {objectId:string;field:string;value:string;line:number}
/** Strict row identity: no guessed defaults and no comma-splitting level identity. */
export function parseSourceCells(name:string,bytes:Buffer):SourceCell[]|null{
 const cells:SourceCell[]=[];
 if(name==='war3map.w3i'){
  let offset=0;const take=(n:number)=>{if(offset+n>bytes.length)throw new Error('w3i_truncated');const start=offset;offset+=n;return start;};
  const integer=(field:string,unsigned=false)=>{const start=take(4);cells.push({objectId:'map_info',field,value:String(unsigned?bytes.readUInt32LE(start):bytes.readInt32LE(start)),line:start});};
  integer('formatVersion');if(cells[0].value!=='25')return null;integer('saveCount');integer('editorVersion');
  const string=(field:string)=>{const start=offset,end=bytes.indexOf(0,offset);if(end<0)throw new Error('w3i_string');offset=end+1;cells.push({objectId:'map_info',field,value:decode(bytes.subarray(start,end)),line:start});};
  for(const field of ['mapName','author','description','recommendedPlayers'])string(field);
  for(let i=0;i<8;i++){const start=take(4),value=bytes.readFloatLE(start);if(!Number.isFinite(value))throw new Error('w3i_float');cells.push({objectId:'map_info',field:'cameraBound'+i,value:String(value),line:start});}
  for(let i=0;i<4;i++)integer('cameraComplement'+i);
  integer('playableWidth');integer('playableHeight');integer('mapFlags',true);const tile=take(1);cells.push({objectId:'map_info',field:'tileset',value:bytes.subarray(tile,tile+1).toString('latin1'),line:tile});
  integer('loadingBackground');for(const field of ['loadingModel','loadingText','loadingTitle','loadingSubtitle'])string(field);
  cells.push({objectId:'map_info',field:'uninterpretedTail',value:sha(bytes.subarray(offset)),line:offset});return cells;
 }
 const text=decode(bytes);
 if(/\.slk$/iu.test(name)){
  // A repeated row identity cannot be resolved by Map's last-write-wins behavior.
  const headers=text.match(/^C;[^\r\n]*Y1[^\r\n]*$/gmu);if(!headers?.length)return null;
  let x=0,y=1;const positions=new Map<string,string>(),rowIds=new Map<number,string>();
  for(const line of text.split(/\r?\n/u)){
   if(!line.startsWith('C;'))continue;let value:string|undefined;
   const parts=line.match(/(?:[^;" ]+|"(?:[^"]|"")*"| )+/gu)??[];
   for(const part of parts.slice(1)){
    if(/^X\d+$/u.test(part))x=Number(part.slice(1));else if(/^Y\d+$/u.test(part))y=Number(part.slice(1));
    else if(part.startsWith('K')){const raw=part.slice(1);value=raw.startsWith('"')&&raw.endsWith('"')?raw.slice(1,-1).replace(/""/gu,'"'):raw;}
   }
   if(value===undefined)continue;const key=x+':'+y;if(positions.has(key)&&positions.get(key)!==value)return null;positions.set(key,value);
   if(y>1&&x===1)rowIds.set(y,value);
  }
  if(new Set(rowIds.values()).size!==rowIds.size)return null;
  const table=parseSourceSlk(text);
  for(const [objectId,row] of table)for(const [field,cell] of row)cells.push({objectId,field,value:cell.value,line:cell.line});
  return cells;
 }
 if(/\.txt$/iu.test(name)){
  let objectId='';const seen=new Set<string>();
  for(const [offset,line] of text.split(/\r?\n/u).entries()){
   const trimmed=line.trim();if(!trimmed||trimmed.startsWith('//')||trimmed.startsWith(';'))continue;
   const section=trimmed.match(/^\[([^\]]+)\]$/u);if(section){objectId=section[1];continue;}
   const cell=line.match(/^([^=\s]+)=(.*)$/u);if(!cell||!objectId)return null;
   const key=objectId+'\0'+cell[1];if(seen.has(key))return null;seen.add(key);
   cells.push({objectId,field:cell[1],value:cell[2],line:offset+1});
  }return cells;
 }
 return null;
}
const cellKey=(c:Pick<SourceCell,'objectId'|'field'>)=>c.objectId+'\0'+c.field;
// Native suffixes identify skill levels and attack slots. A displayed Cool1
// cannot cover Cool2; text columns such as Tip retain their whole-field identity.
const coordinate=(w:FieldWitness)=>w.mapSha256+'\0'+w.member.replace(/\\/gu,'/').toLowerCase()+'\0'+w.memberSha256+'\0'+w.objectId+'\0'+w.field+'\0'+w.line;
function displayCovers(a:FieldWitness|null,b:FieldWitness|null,proofs:FieldWitness[]):boolean{
 if(!a||!b)return false;const old=proofs.filter(w=>coordinate(w)===coordinate(a)),now=proofs.filter(w=>coordinate(w)===coordinate(b));
 if(old.some(w=>w.value===a.value)&&now.some(w=>w.value===b.value))return true;
 // A text property is one source column. Every changed comma segment must be
 // represented bilaterally before an aggregate tooltip can cover that column.
 if(!/[.]txt$/iu.test(a.member)||!['Tip','Ubertip','Name'].includes(a.field))return false;
 const x=a.value.split(','),y=b.value.split(',');if(x.length!==y.length)return false;
 return x.every((v,i)=>v===y[i]||old.some(w=>w.level===i+1&&w.value===v)&&now.some(w=>w.level===i+1&&w.value===y[i]));
}
export function reconcileSourceChanges(baseline:SourceInventory,current:SourceInventory,displayed:FieldWitness[]=[],layers:Array<CommonFactLayerDocument|null>=[],ownership:Array<{baseline:ActualMapEvidenceDocument;current:ActualMapEvidenceDocument}>=[]):SourceChangeReconciliation{
 const report:SourceChangeReconciliation={baselineSha256:baseline.mapSha256,currentSha256:current.mapSha256,inventoryVerified:!baseline.issue&&!current.issue,fieldCoverageComplete:false,gameplayCoverageComplete:false,members:[],fields:[],issues:[baseline.issue,current.issue].filter((s):s is string=>Boolean(s)),summary:{membersCompared:0,unchangedMembers:0,changedMembers:0,unresolvedMembers:0,fieldDifferences:0,confirmedFields:0,pendingFields:0,alreadyDisplayed:0,additionalConfirmed:0,technicalEquivalent:0,technicalRecords:0,unknownEffectiveValues:0}};
 const indexed=(inventory:SourceInventory)=>{const map=new Map<string,SourceMember>();for(const member of inventory.members){if(map.has(member.key)){report.issues.push('重复原始成员身份：'+member.key);report.inventoryVerified=false;}else map.set(member.key,member);}return map;};
 const a=indexed(baseline),b=indexed(current);
 const scripts=(inventory:SourceInventory)=>inventory.members.filter(m=>m.name==='war3map.j');
 const oldScripts=scripts(baseline),newScripts=scripts(current),oldScript=oldScripts[0],newScript=newScripts[0];
 if(report.inventoryVerified&&oldScripts.length===1&&newScripts.length===1&&oldScript.bytes&&newScript.bytes&&!oldScript.issue&&!newScript.issue)
  report.scriptLocators=locateScriptChanges(decode(oldScript.bytes),decode(newScript.bytes));
 const names=(inventory:SourceInventory,layer:CommonFactLayerDocument|null|undefined)=>{
  const result=new Map<string,Set<string>>();const add=(family:string,id:string,name:string)=>{const key=family+':'+id,set=result.get(key)??new Set<string>();set.add(name);result.set(key,set);};
  for(const m of inventory.members.filter(m=>m.bytes&&!m.issue&&/Strings[.]txt$/iu.test(m.name))){const family=sourceObjectFamily(m.name);if(!family)continue;
   const rows=new Map<string,SourceCell[]>();for(const c of parseSourceCells(m.name,m.bytes!)??[]){const cells=rows.get(c.objectId)??[];cells.push(c);rows.set(c.objectId,cells);}
   for(const [id,cells] of rows){const tip=cells.find(c=>c.field==='Tip')?.value,name=cells.find(c=>c.field==='Name')?.value,display=(family==='ability'?tip??name:name??tip)?.replace(/\|c[0-9a-f]{8}|\|r/giu,'').replace(/\|n/gu,' ').trim();if(display)add(family,id,display);}
  }
  for(const e of layer?.entities??[]){const family=['unit','ability','upgrade','item'].find(k=>e.id.startsWith(k+':'));if(family&&e.status==='confirmed'&&e.nativeId&&e.name&&!result.has(family+':'+e.nativeId)&&!e.roles.includes('neutral_source_configuration'))add(family,e.nativeId,e.name);}
  result.set('map:map_info',new Set(['地图信息']));return result;
 };
 const oldNames=names(baseline,layers[0]),newNames=names(current,layers[1]);
 const ownershipIndex=(inventory:SourceInventory,evidence:ActualMapEvidenceDocument)=>{
  const result=new Map<string,Map<string,string>>(),unitCells=inventory.members.filter(m=>m.bytes&&!m.issue&&/UnitStrings[.]txt$/iu.test(m.name)).flatMap(m=>parseSourceCells(m.name,m.bytes!)??[]);
  const upgrades=new Map(unitCells.filter(c=>c.field==='Upgrade').map(c=>[c.objectId,c.value.split(',').filter(x=>/^[\x20-\x7e]{4}$/u.test(x))]));
  const script=inventory.members.find(m=>m.name==='war3map.j'&&m.bytes&&!m.issue),bindings=script?heroSourceBindings(decode(script.bytes!)):new Map();
  const add=(family:'unit'|'ability',id:string,ownerId:string,name:string)=>{const key=family+':'+id,set=result.get(key)??new Map<string,string>();set.set(ownerId,name);result.set(key,set);};
  for(const tower of [...evidence.hero_towers,...evidence.growth_towers]){
   const queue=[tower.tower_key,...bindings.get(tower.tower_key)?.directUnits??[]],visited=new Set<string>();
   while(queue.length){const id=queue.shift()!;if(visited.has(id))continue;visited.add(id);add('unit',id,tower.tower_key,tower.tower_name);queue.push(...upgrades.get(id)??[]);}
   for(const skill of tower.skills){if(/^[\x20-\x7e]{4}$/u.test(skill.skill_key))add('ability',skill.skill_key,tower.tower_key,tower.tower_name);for(const source of skill.sources??[])if(/^[\x20-\x7e]{4}$/u.test(source.ability_id))add('ability',source.ability_id,tower.tower_key,tower.tower_name);for(const lineage of Object.values(skill.field_lineage??{}))add('ability',lineage.abilityId,tower.tower_key,tower.tower_name);}
  }return result;
 };
 const ownerPairs=ownership.map(pair=>({old:ownershipIndex(baseline,pair.baseline),now:ownershipIndex(current,pair.current)}));
 for(const key of [...new Set([...a.keys(),...b.keys()])].sort()){
  const old=a.get(key),now=b.get(key),member=now?.name??old!.name;
  const disposition:SourceMemberDisposition={key,member,status:'unresolved',oldHash:old?.decodedHash??null,newHash:now?.decodedHash??null,reason:'',fieldCount:0};report.members.push(disposition);
  if(!old||!now){disposition.reason=`${!old?'旧版':'新版'}未取得该成员的独立读取证据，不能据解析缺失宣称新增或删除`;continue;}
  if(old.issue||now.issue||!old.bytes||!now.bytes){disposition.reason=[old.issue&&'旧版：'+old.issue,now.issue&&'新版：'+now.issue].filter(Boolean).join('；')||'缺少双方原始成员读取证明';report.inventoryVerified=false;continue;}
  if(old.decodedHash===now.decodedHash){disposition.status='unchanged';disposition.reason='双方归档身份及原始解码成员字节相同；来源名称修订不计为地图变化';continue;}
  if(old.name!==now.name){disposition.reason='已变成员的跨版本名称不能独立确认，保留来源缺口';continue;}
  if(baseline.mapSha256===current.mapSha256){disposition.reason='同一原图 SHA 出现冲突成员';report.inventoryVerified=false;continue;}
  if(/[.]blp$/iu.test(member)){disposition.status='resource_change';disposition.reason='地图图片资源内容发生变化；不把资源变化当作塔伤害或机制变化';continue;}
  let ac:SourceCell[]|null,bc:SourceCell[]|null;
  try{ac=parseSourceCells(member,old.bytes);bc=parseSourceCells(member,now.bytes);}catch{ac=null;bc=null;}
  if(!ac||!bc){disposition.reason='原始成员内容已变，但尚无完整字段或脚本语义配对；不能当作无变化或确定玩法变化';continue;}
  const ai=new Map(ac.map(c=>[cellKey(c),c])),bi=new Map(bc.map(c=>[cellKey(c),c]));
  disposition.status='field_changes';disposition.reason='逐原始对象与字段核对；确认字段值，不推断最终游戏效果';
  for(const id of [...new Set([...ai.keys(),...bi.keys()])].sort()){
   const x=ai.get(id),y=bi.get(id);if(x&&y&&x.value===y.value)continue;
   const c=y??x!,witness=(cell:SourceCell|undefined,side:SourceInventory,source:SourceMember):FieldWitness|null=>cell?{mapSha256:side.mapSha256,member,memberSha256:source.decodedHash!,objectId:cell.objectId,field:cell.field,value:cell.value,line:member==='war3map.w3i'?0:cell.line,...(member==='war3map.w3i'?{byteOffset:cell.line}:{})}:null;
   const aw=witness(x,baseline,old),bw=witness(y,current,now),nameKey=sourceObjectFamily(member)+':'+c.objectId,oldLabels=oldNames.get(nameKey),newLabels=newNames.get(nameKey);
   const oldObject=ac.find(cell=>cell.objectId===c.objectId),newObject=bc.find(cell=>cell.objectId===c.objectId);
   const header=(m:SourceMember)=>/\.slk$/iu.test(member)&&decode(m.bytes!).split(/\r?\n/u).slice(0,decode(m.bytes!).split(/\r?\n/u).findIndex(line=>/;Y2(?:;|$)/u.test(line))).some(line=>line.includes('K\"'+c.field+'\"'));
   const explicitPresenceChange=Boolean((!x||!y)&&oldObject&&newObject&&header(old)&&header(now));
   const empty=(!x||!y)&&!explicitPresenceChange||c.field==='uninterpretedTail';
   const sameSet=Boolean(x&&y&&['splashTargs1','splashTargs2','targs1','targs2'].includes(c.field)&&JSON.stringify([...new Set(x.value.split(','))].sort())===JSON.stringify([...new Set(y.value.split(','))].sort()));
   const sameNumber=Boolean(aw&&bw&&sameSourceFieldValue(aw,bw));
   const pairedOwners=ownerPairs.flatMap(pair=>{const oldNames=pair.old.get(nameKey),newNames=pair.now.get(nameKey);return oldNames?.size===1&&newNames?.size===1&&[...oldNames.keys()][0]===[...newNames.keys()][0]&&[...oldNames.values()][0]===[...newNames.values()][0]?[...newNames.values()]:[];});
   const labels=newLabels?.size===1?newLabels:!newLabels&&oldLabels?.size===1?oldLabels:null;
   const playerName=labels?[...labels][0].replace(/,([^,]+)(?:,\1)*$/u,''):c.objectId;
   const owner=[...new Set(pairedOwners)];
   const technicalRecord=member==='war3map.w3i'&&['saveCount','editorVersion'].includes(c.field);
   const row:SourceFieldDifference={...(explicitPresenceChange?{explicitPresenceChange:true,effectiveOldValueUnknown:!x,effectiveNewValueUnknown:!y}:{}),id:'source-field:'+sha(Buffer.from(key+'\0'+id)),member,objectId:c.objectId,objectName:owner.length===1&&playerName!==owner[0]?owner[0]+' · '+playerName:playerName,field:c.field,oldValue:x?.value??(explicitPresenceChange?'未显式配置':null),newValue:y?.value??(explicitPresenceChange?'未显式配置':null),assessment:empty?'needs_review':technicalRecord?'technical_change':sameSet||sameNumber?'technical_equivalent':'confirmed_change',reason:technicalRecord?'编辑器保存记录变化，不计为玩法变化':c.field==='uninterpretedTail'?'地图信息剩余区段字节变化，当前字段解码未覆盖该区段；保留缺口，不解释为玩法变化':explicitPresenceChange?'双方同一对象及字段列均已读取；原图显式配置有变。未配置侧的默认或继承值仍 UNKNOWN，不把它当作0或实际效果新增':sameNumber?'同一数值字段的原始十进制值相同，仅字面格式不同；保留双方原文，不计为玩法变化':sameSet?'目标集合相同，仅顺序改变；不计为玩法变化':empty?'单侧字段没有独立原始记录；默认值/继承关系尚未证明，不认定玩法新增、删除或变化':/\.txt$/iu.test(member)?'原始说明或配置文本变化；不代表机制效果变化':'同一原始对象字段值变化；不据此推断实际游戏效果',baseline:aw,current:bw,alreadyDisplayed:displayCovers(aw,bw,displayed)};
   report.fields.push(row);disposition.fieldCount++;
  }
  if(!disposition.fieldCount){disposition.reason='原始字节变化但字段值相同；格式或未解析内容需核对';disposition.status='unresolved';}
 }
 report.summary={membersCompared:report.members.length,unchangedMembers:report.members.filter(m=>m.status==='unchanged').length,changedMembers:report.members.filter(m=>m.oldHash!==m.newHash&&m.oldHash&&m.newHash).length,unresolvedMembers:report.members.filter(m=>m.status==='unresolved').length,fieldDifferences:report.fields.length,confirmedFields:report.fields.filter(f=>f.assessment==='confirmed_change').length,pendingFields:report.fields.filter(f=>f.assessment==='needs_review').length,alreadyDisplayed:report.fields.filter(f=>f.alreadyDisplayed).length,additionalConfirmed:report.fields.filter(f=>!f.alreadyDisplayed&&f.assessment==='confirmed_change').length,technicalEquivalent:report.fields.filter(f=>f.assessment==='technical_equivalent').length,technicalRecords:report.fields.filter(f=>f.assessment==='technical_change').length,unknownEffectiveValues:report.fields.filter(f=>f.effectiveOldValueUnknown||f.effectiveNewValueUnknown).length};
 report.fieldCoverageComplete=report.inventoryVerified&&report.summary.unresolvedMembers===0&&report.summary.pendingFields===0;
 return report;
}
export async function buildSourceChangeReconciliation(oldDirectory:string,newDirectory:string,oldSha:string,newSha:string,oldCanonical:CanonicalFactSnapshot,newCanonical:CanonicalFactSnapshot,towers:Pick<MapComparisonReport,'towers'|'classifiedTowers'>&Partial<Pick<MapComparisonReport,'monsters'>>,evidence?:{baseline:ActualMapEvidenceDocument;current:ActualMapEvidenceDocument},contexts?:{baseline:SourceInventory;current:SourceInventory}){
 const [a,b]=contexts?[contexts.baseline,contexts.current]:await Promise.all([readSourceInventory(oldDirectory,oldSha,oldCanonical),readSourceInventory(newDirectory,newSha,newCanonical)]);
 if(contexts&&(!isSourceInventoryContext(a,oldDirectory,oldSha,oldCanonical)||!isSourceInventoryContext(b,newDirectory,newSha,newCanonical)))return reconcileSourceChanges({mapSha256:oldSha,members:[],issue:a.issue??'来源读取上下文未通过身份与字节核验'},{mapSha256:newSha,members:[],issue:b.issue??'来源读取上下文未通过身份与字节核验'});
 const witnesses=[...towers.towers,...towers.classifiedTowers,...(towers.monsters??[])].flatMap(t=>t.changes.flatMap(c=>c.sourceProof?[...c.sourceProof.baseline,...c.sourceProof.current]:[]));
 return reconcileSourceChanges(a,b,witnesses,[oldCanonical.knownLayer,newCanonical.knownLayer],evidence?[evidence]:[]);
}
