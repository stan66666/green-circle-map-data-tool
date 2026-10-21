import {declaredScriptCalls,type DeclaredScriptCall} from '@/modules/comparison/services/source-script-locator.js';
import {lexicalTokens} from '@/modules/comparison/services/unknown-identity-matcher.js';
import {readSourceInventory,isSourceInventoryContext,type SourceInventory} from '@/modules/comparison/services/source-change-reconciliation.js';
import type {CanonicalFactSnapshot} from '@/shared/types/data-coverage.js';

export interface FieldWitness {mapSha256:string;member:string;memberSha256:string;objectId:string;field:string;value:string;line:number;byteOffset?:number;valueByteOffset?:number;float32Bits?:string;rawField?:string;valueType?:number;dataPointer?:number;level?:number;binding?:string;bindingLines?:number[]}
export interface UnitPresenceWitness {objectId:string;mapSha256:string;present:boolean;witnesses:FieldWitness[];tables:Array<{member:string;columns:number;rows:number;headerLine:number;boundsLine:number;endLine:number}>;scope:'complete_four_unit_slk_tables';runtimeCertified:false}
export interface NativeCriticalConfiguration {unitId:string;abilityId:string;membership:FieldWitness;code:FieldWitness;levelCount:FieldWitness;names:FieldWitness[];name:string|null;fields:Array<{field:'chance'|'multiplier';caption:string;unit:string;values:Array<FieldWitness|null>}>;runtimeCertified:false}
/** Explicit native parameter facts; a missing level is never an inherited value. */
export function nativeCriticalConfigurations(index:SourceFieldIndex,unitId:string):NativeCriticalConfiguration[] {
 if(index.issue)return [];const membership=index.unitAbilityList?.(unitId);if(!membership)return [];const result:NativeCriticalConfiguration[]=[];
 for(const abilityId of membership.value.split(',').map(x=>x.trim()).filter(Boolean)){
  const code=index.nativeAbilityField?.(abilityId,'code'),levelCount=index.nativeAbilityField?.(abilityId,'levels');if(!code||!['AOcr','ACct','ANdb'].includes(code.value)||!levelCount||!/^\d+$/u.test(levelCount.value)||Number(levelCount.value)<1||Number(levelCount.value)>1024)continue;
  const count=Number(levelCount.value),names=index.texts(abilityId,'Tip'),labels=names.map(w=>nativeAbilitySourceLabel(w,count)),validNames=names.every(w=>w.mapSha256===membership.mapSha256&&w.objectId===abilityId&&['Units\\CampaignAbilityStrings.txt','war3map.w3a'].includes(w.member)&&(w.member!=='war3map.w3a'||w.valueType===3)),name=validNames&&labels.length&&labels.every(Boolean)&&new Set(labels).size===1?labels[0]!:null;
  const fields=([['chance','DataA','致命一击几率配置','%'],['multiplier','DataB','致命一击伤害倍数配置','倍']] as const).map(([field,prefix,caption,unit])=>({field,caption,unit,values:Array.from({length:count},(_,n)=>{
   const w=index.nativeAbilityField?.(abilityId,prefix+(n+1));if(!w||w.level!==n+1||w.objectId!==abilityId||w.mapSha256!==membership.mapSha256||!/^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/iu.test(w.value)||!Number.isFinite(Number(w.value))||Number(w.value)<0||field==='chance'&&Number(w.value)>100||w.member==='war3map.w3a'&&(![1,2].includes(w.valueType??-1)||w.dataPointer!==(field==='chance'?1:2)))return null;return w;
  })}));result.push({unitId,abilityId,membership,code,levelCount,names,name,fields,runtimeCertified:false});
 }return result;
}
/** Formatting only: a rank suffix is removable when its literal rank agrees
 * with this source coordinate. It never establishes unit/ability ownership. */
export function nativeAbilitySourceLabel(w:FieldWitness,levelCount:number):string|null {
 let text=w.value.replace(/\|c[0-9a-f]{8}|\|r/giu,'').replace(/\|n/gu,' ').trim();
 const rank=text.match(/\[\s*(?:(\d+)级|(?:等级|Level)\s*(\d+)|Max)\s*\]$/iu);
 if(rank){const explicit=rank[1]??rank[2],level=explicit?Number(explicit):levelCount;if(level!==w.level)return null;text=text.slice(0,rank.index).replace(/\s*-\s*$/u,'').trim();}
 return text&&text!=='_'&&text!=='-'&&!/^TRIGSTR_\d+$/u.test(text)?text:null;
}
interface Cell {value:string;line:number}
type Table=Map<string,Map<string,Cell>>;
function decode(b:Uint8Array):string {try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{return new TextDecoder('gb18030',{fatal:true}).decode(b);}}
function sourceSlk(text:string):{table:Table;duplicateIds:Set<string>} {
 const headers=new Map<number,string>(),rows=new Map<number,Map<string,Cell>>();let x=0,y=1;
 for(const [offset,line] of text.split(/\r?\n/u).entries()){
  if(!line.startsWith('C;'))continue;let value:string|undefined;
  // SYLK string cells may contain semicolons and escaped double quotes.
  const parts=line.match(/(?:[^;" ]+|"(?:[^"]|"")*"| )+/gu)??[];
  for(const part of parts.slice(1)){
   if(/^X\d+$/u.test(part))x=Number(part.slice(1));else if(/^Y\d+$/u.test(part))y=Number(part.slice(1));
   else if(part.startsWith('K')){const raw=part.slice(1);value=raw.startsWith('"')&&raw.endsWith('"')?raw.slice(1,-1).replace(/""/gu,'"'):raw;}
  }
  if(!x||value===undefined)continue;if(y===1)headers.set(x,value);else{const row=rows.get(y)??new Map<string,Cell>();row.set(headers.get(x)??String(x),{value,line:offset+1});rows.set(y,row);}
 }
 const table:Table=new Map(),duplicateIds=new Set<string>();for(const row of rows.values()){const id=row.values().next().value?.value;if(!id)continue;if(table.has(id))duplicateIds.add(id);table.set(id,row);}return {table,duplicateIds};
}
export function parseSourceSlk(text:string):Table {return sourceSlk(text).table;}
/** Absence needs a complete table, unlike a positive field lookup. Keep this
 * stricter reader separate so a damaged table cannot manufacture a deletion. */
function completeUnitSlk(text:string,idColumn:string):{ids:Map<string,Cell>;columns:number;rows:number;headerLine:number;boundsLine:number;endLine:number}|null {
 const lines=text.replace(/^\uFEFF/u,'').split(/\r?\n/u);while(lines.at(-1)==='')lines.pop();
 if(lines[0]!=='ID;PWXL;N;E'||lines.at(-1)!=='E')return null;
 let columns=0,rows=0,x=0,y=1,boundaryLine=0;const cells=new Map<string,Cell>();
 for(const [offset,line] of lines.entries()){
  if(offset===0||offset===lines.length-1)continue;
  if(line.startsWith('B;')){if(boundaryLine||cells.size)return null;const parts=line.split(';').slice(1);if(parts.some(p=>!/^[XYD]\d+$/u.test(p))||parts.filter(p=>p.startsWith('X')).length!==1||parts.filter(p=>p.startsWith('Y')).length!==1||parts.filter(p=>p.startsWith('D')).length>1)return null;columns=Number(parts.find(p=>p.startsWith('X'))!.slice(1));rows=Number(parts.find(p=>p.startsWith('Y'))!.slice(1));if(!Number.isSafeInteger(columns)||!Number.isSafeInteger(rows)||columns<1||columns>256||rows<1||rows>200000)return null;boundaryLine=offset+1;continue;}
  if(!line.startsWith('C;')){if(!/^(?:F|P|O);/u.test(line))return null;continue;}
  if(!boundaryLine)return null;const parts:string[]=[];let token='',quoted=false;
  for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){token+='""';i++;continue;}quoted=!quoted;}if(c===';'&&!quoted){parts.push(token);token='';}else token+=c;}parts.push(token);if(quoted)return null;
  if(parts.filter(p=>/^X/u.test(p)).length>1||parts.filter(p=>/^Y/u.test(p)).length>1)return null;
  let value:string|undefined;for(const part of parts.slice(1)){if(/^X\d+$/u.test(part))x=Number(part.slice(1));else if(/^Y\d+$/u.test(part))y=Number(part.slice(1));else if(part.startsWith('K')){if(value!==undefined)return null;const raw=part.slice(1);if(raw.startsWith('"')){if(!/^"(?:[^"]|"")*"$/u.test(raw))return null;value=raw.slice(1,-1).replace(/""/gu,'"');}else {if(!/^[-+]?\d+(?:\.\d+)?(?:[Ee][-+]?\d+)?$/u.test(raw))return null;value=raw;}}else return null;}
  if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||x<1||x>columns||y<1||y>rows||value===undefined)return null;
  const key=x+':'+y;if(cells.has(key))return null;cells.set(key,{value,line:offset+1});
 }
 if(!boundaryLine||cells.get('1:1')?.value!==idColumn)return null;
 const headers=new Set<string>();for(let col=1;col<=columns;col++){const value=cells.get(col+':1')?.value;if(!value||headers.has(value))return null;headers.add(value);}
 const ids=new Map<string,Cell>();for(let row=2;row<=rows;row++){const cell=cells.get('1:'+row);if(!cell||!/^[A-Za-z0-9]{4}$/u.test(cell.value)||ids.has(cell.value))return null;ids.set(cell.value,cell);}
 return {ids,columns,rows,headerLine:cells.get('1:1')!.line,boundsLine:boundaryLine,endLine:lines.length};
}
function argumentsOf(text:string,name:string):string[] {
 const start=text.indexOf(name+'(');if(start<0)return [];let depth=0,quoted=false,current='';const result:string[]=[];
 for(let i=start+name.length+1;i<text.length;i++){const c=text[i];if(c==='"'&&text[i-1]!=='\\')quoted=!quoted;
  if(!quoted){if(c==='(')depth++;if(c===')'){if(!depth){result.push(current.trim());return result;}depth--;}if(c===','&&!depth){result.push(current.trim());current='';continue;}}
  current+=c;
 }return [];
}
const rawcode=(v:string)=>/^\$[a-f\d]{8}$/iu.test(v)?Buffer.from(v.slice(1),'hex').toString('latin1'):/^'....'$/u.test(v)?v.slice(1,-1):null;
/** Reuse the parser's source rule: construction condition -> registered action
 * -> explicit native or one wrapper -> created hero object. No name/value search. */
function scriptFunctions(script:string):Array<{name:string;body:string;line:number}> {
 const result:Array<{name:string;body:string;line:number}>=[];let cursor=0,line=1;
 for(const m of script.matchAll(/^function\s+(\w+)\s+takes[^\n]*\n[\s\S]*?^endfunction/gmu)){
  for(;cursor<(m.index??0);cursor++)if(script.charCodeAt(cursor)===10)line++;
  result.push({name:m[1],body:m[0],line});
 }return result;
}
export interface DeclaredConstructionBinding {unitId:string|null;lines:number[];units:string[];directUnits:string[];unitLines:Record<string,number>;startupPath:DeclaredScriptCall[];scope:'declared_construction_not_runtime_binding'}
export function heroSourceBindings(script:string):Map<string,DeclaredConstructionBinding> {
 const parsed=scriptFunctions(script),functions=new Map(parsed.map(f=>[f.name,{body:f.body,start:f.line}]));
 const result=new Map<string,DeclaredConstructionBinding>();
 if(functions.size!==parsed.length||!/^function main takes nothing returns nothing/mu.test(functions.get('main')?.body??''))return result;
 const catalog=declaredScriptCalls(script);if(catalog.issues.length)return result;
 const paths=new Map<string,DeclaredScriptCall[]>([['main',[]]]),queue=['main'];
 while(queue.length){const from=queue.shift()!;for(const edge of catalog.edges.filter(e=>e.from===from))if(!paths.has(edge.target)){paths.set(edge.target,[...paths.get(from)!,edge]);queue.push(edge.target);}}
 const specs=new Map([['CreateNUnitsAtLoc',1],['CreateNUnitsAtLocFacingLocBJ',1],['CreateUnit',1],['CreateUnitAtLoc',1]]),ambiguous=new Set<string>();
 const roots=(f:{body:string;start:number}|undefined)=>f&&/^function \w+ takes nothing returns boolean/mu.test(f.body)?[...new Set([...f.body.matchAll(/GetUnitTypeId\s*\(\s*GetConstructedStructure\s*\(\s*\)\s*\)\s*==\s*(\$[a-f\d]{8}|'....')/giu)].map(m=>rawcode(m[1])).filter((id):id is string=>Boolean(id?.startsWith('h'))))]:[];
 for(const [initializer,f] of functions){
  const startupPath=paths.get(initializer);if(!startupPath?.length)continue;
  const events=new Set([...f.body.matchAll(/TriggerRegisterAnyUnitEventBJ\(\s*(\w+)\s*,\s*EVENT_PLAYER_UNIT_CONSTRUCT_FINISH\s*\)/gu)].map(m=>m[1]));
  const regs=new Map<string,{conditions:string[];actions:string[]}>();
  for(const m of f.body.matchAll(/TriggerAddCondition\(\s*(\w+)\s*,\s*Condition\(function\s+(\w+)\)\)/gu)){const r=regs.get(m[1])??{conditions:[],actions:[]};r.conditions.push(m[2]);regs.set(m[1],r);}
  for(const m of f.body.matchAll(/TriggerAddAction\(\s*(\w+)\s*,\s*function\s+(\w+)\s*\)/gu)){const r=regs.get(m[1])??{conditions:[],actions:[]};r.actions.push(m[2]);regs.set(m[1],r);}
  for(const [trigger,r] of regs){if(!events.has(trigger)||r.conditions.length!==1||r.actions.length!==1)continue;
   const condition=functions.get(r.conditions[0]),action=functions.get(r.actions[0]),ids=roots(condition);if(ids.length!==1||!action||!/^function \w+ takes nothing returns nothing/mu.test(action.body))continue;
   const created=new Map<string,{line:number;direct:boolean}>();
   for(const [offset,line] of action.body.split('\n').entries())for(const [name,index] of specs){const id=rawcode(argumentsOf(line,name)[index]??'');if(id?.startsWith('H')){const direct=['CreateUnit','CreateUnitAtLoc'].includes(name)&&!functions.has(name),old=created.get(id);created.set(id,{line:action.start+offset,direct:direct&&(!old||old.direct)});}}
   if(!created.size)continue;
   const root=ids[0],directUnits=[...created].filter(([,p])=>p.direct).map(([id])=>id),unitId=created.size===1&&directUnits.length===1?directUnits[0]:null;
   const value:DeclaredConstructionBinding={unitId,units:[...created.keys()],directUnits,unitLines:Object.fromEntries([...created].map(([id,p])=>[id,p.line])),lines:[condition!.start,...[...created.values()].map(p=>p.line),...startupPath.map(e=>e.line)],startupPath,scope:'declared_construction_not_runtime_binding'};
   if(result.has(root)){ambiguous.add(root);continue;}result.set(root,value);
  }
 }
 for(const root of ambiguous)result.delete(root);return result;
}

export interface DeclaredCaptureBinding {unitId:string;abilityId:string;captureAbilityId:string;lower:number;upper:number;hit:number;witnesses:FieldWitness[];scope:'declared_trigger_and_literal_branch_not_runtime';}
const captureDependencies=['UnitAddAbilityBJ','GetRandomInt','GetUnitTypeId','GetSpellTargetUnit','GetSpellAbilityId','TriggerAddAction','TriggerAddCondition','TriggerRegisterAnyUnitEventBJ','CreateTrigger','Condition','ExecuteFunc'];
function captureDependencyProblem(script:string,functions:ReturnType<typeof scriptFunctions>):string|undefined {
 const definitions=new Set([...functions.map(f=>f.name),...[...script.matchAll(/^\s*(?:constant\s+)?native\s+(\w+)\s+takes/gmu)].map(m=>m[1])]),shadowed=captureDependencies.filter(name=>definitions.has(name));
 if(/^\s*(?:constant\s+)?playerunitevent\s+EVENT_PLAYER_UNIT_SPELL_EFFECT\b/mu.test(script)||/^\s*set\s+EVENT_PLAYER_UNIT_SPELL_EFFECT\s*=/mu.test(script))shadowed.push('EVENT_PLAYER_UNIT_SPELL_EFFECT');
 return shadowed.length?'声明链依赖存在同名定义：'+shadowed.join('、')+'；替代实现缺少独立语义合同，不能按标准函数或事件名称认定关联。':undefined;
}
/** A coordinate in a declared action, never an exclusive spell gate or execution proof. */
function captureSourceBindings(script:string,bytes:Buffer,mapSha256:string,memberSha256:string):DeclaredCaptureBinding[] {
 const functions=scriptFunctions(script),byName=new Map(functions.map(f=>[f.name,f])),catalog=declaredScriptCalls(script);
 if(byName.size!==functions.length||catalog.issues.length||!/^function main takes nothing returns nothing/mu.test(byName.get('main')?.body??'')||captureDependencyProblem(script,functions))return [];
 const paths=new Map<string,DeclaredScriptCall[]>([['main',[]]]),queue=['main'];while(queue.length){const from=queue.shift()!;for(const edge of catalog.edges.filter(e=>e.from===from))if(!paths.has(edge.target)){paths.set(edge.target,[...paths.get(from)!,edge]);queue.push(edge.target);}}
 const offsets=[0];for(let i=0;i<bytes.length;i++)if(bytes[i]===10)offsets.push(i+1);const sourceLines=script.split('\n'),result:DeclaredCaptureBinding[]=[];
 const witness=(objectId:string,field:string,value:string,line:number):FieldWitness=>({mapSha256,member:'war3map.j',memberSha256,objectId,field,value,line,byteOffset:offsets[line-1]});
 for(const registration of functions){const startup=paths.get(registration.name);if(!startup?.length)continue;
  const lines=registration.body.split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('//'));if(lines.length!==6)continue;
  const created=lines[1].match(/^set (\w+)\s*=\s*CreateTrigger\(\)$/u),event=lines[2].match(/^call TriggerRegisterAnyUnitEventBJ\(\s*(\w+)\s*,\s*EVENT_PLAYER_UNIT_SPELL_EFFECT\s*\)$/u),condition=lines[3].match(/^call TriggerAddCondition\(\s*(\w+)\s*,\s*Condition\(function\s+(\w+)\)\s*\)$/u),action=lines[4].match(/^call TriggerAddAction\(\s*(\w+)\s*,\s*function\s+(\w+)\s*\)$/u);
  // Header + four registration statements + endfunction is six lines.
  if(!created||!event||!condition||!action||new Set([created[1],event[1],condition[1],action[1]]).size!==1)continue;
  const cf=byName.get(condition[2]),af=byName.get(action[2]);if(!cf||!af||!/^function \w+ takes nothing returns boolean/mu.test(cf.body)||!/^function \w+ takes nothing returns nothing/mu.test(af.body))continue;
  const conditionLines=cf.body.split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('//'));if(conditionLines.length!==3||!conditionLines[1].startsWith('return '))continue;
  const tokens=lexicalTokens(conditionLines[1]),refs=new Set<string>();for(let i=0;i+5<tokens.length;i++)if(tokens.slice(i,i+5).join(' ')==='GetSpellAbilityId ( ) = ='){const id=rawcode(tokens[i+5]);if(id)refs.add(id);}if(refs.size!==1)continue;const captureAbilityId=[...refs][0];
  const stack:Array<{line:number;value:string;otherwise:boolean}>=[],body=af.body.split('\n');let malformed=false;const branches:DeclaredCaptureBinding[]=[];
  for(let i=1;i<body.length-1;i++){const line=body[i].trim();if(!line||line.startsWith('//'))continue;if(/^elseif\b/u.test(line)){malformed=true;break;}if(line==='else'){if(!stack.length||stack.at(-1)!.otherwise){malformed=true;break;}stack.at(-1)!.otherwise=true;continue;}if(line==='endif'){if(!stack.length){malformed=true;break;}stack.pop();continue;}
   if(!/^if .+ then$/u.test(line))continue;const parents=stack.map(x=>({...x}));stack.push({line:af.line+i,value:line,otherwise:false});
   const branch=line.match(/^if GetRandomInt\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)\s*==\s*(-?\d+) and GetUnitTypeId\(GetSpellTargetUnit\(\)\)\s*==\s*(\$[a-f\d]{8}|'....') then$/iu),call=body[i+1]?.trim().match(/^call UnitAddAbilityBJ\(\s*(\$[a-f\d]{8}|'....')\s*,\s*GetSpellTargetUnit\(\)\s*\)$/iu);if(!branch||!call||!['else','endif'].includes(body[i+2]?.trim()))continue;
   const [lower,upper,hit]=branch.slice(1,4).map(Number),unitId=rawcode(branch[4]),abilityId=rawcode(call[1]);if(!unitId||!abilityId||[lower,upper,hit].some(n=>!Number.isInteger(n)||n< -2147483648||n>2147483647)||upper<lower||hit<lower||hit>upper)continue;
   const witnesses=[witness(unitId,'target_branch_condition',line,af.line+i),witness(abilityId,'literal_ability_call',body[i+1].trim(),af.line+i+1),...parents.map(x=>({...witness(unitId,'enclosing_branch_condition',x.value,x.line),...(x.otherwise?{binding:'declared_else_branch'}:{})})),witness(cf.name,'trigger_condition_body',cf.body,cf.line),witness(af.name,'action_function_body',af.body,af.line),witness(registration.name,'trigger_registration_body',registration.body,registration.line),...startup.map(e=>witness(e.from,'startup_call',sourceLines[e.line-1].trim(),e.line))];
   branches.push({unitId,abilityId,captureAbilityId,lower,upper,hit,witnesses,scope:'declared_trigger_and_literal_branch_not_runtime'});
  }if(!malformed&&!stack.length)result.push(...branches);
 }return result;
}
export interface SourceFieldIndex {unitPresence?(root:string):UnitPresenceWitness|null;unit(root:string,fieldId:string,hero:boolean):FieldWitness|null;captureBindingsForUnit?(unitId:string):DeclaredCaptureBinding[];captureBindingProblem?():string|undefined;captureBinding?(unitId:string,abilityId:string,captureAbilityId:string):DeclaredCaptureBinding|null;unitAbilityList?(unitId:string):FieldWitness|null;unitAbilityBinding?(unitId:string,abilityId:string):FieldWitness|null;nativeAbilityField?(abilityId:string,column:string):FieldWitness|null;unitAggregate?(root:string,fieldId:string):FieldWitness[]|null;ability(id:string,column:string):FieldWitness|null;texts(id:string,field:string):FieldWitness[];scriptRegions(lines:number[],names?:string[]):FieldWitness[];attackTypes(id:string):FieldWitness|null;issue?:string}
export async function readSourceFieldIndex(directory:string,mapSha256:string,canonical:CanonicalFactSnapshot,context?:SourceInventory):Promise<SourceFieldIndex> {
 const unavailable=(issue:string):SourceFieldIndex=>({unit:()=>null,ability:()=>null,texts:()=>[],scriptRegions:()=>[],attackTypes:()=>null,issue});
 if(canonical.unknownAvailability!=='available'||!canonical.unknownLayer)return unavailable(canonical.issues.join('; ')||'原始来源账本未就绪');
 try{
  const inventory=context??await readSourceInventory(directory,mapSha256,canonical);
  if(!isSourceInventoryContext(inventory,directory,mapSha256,canonical))return unavailable(inventory.issue??'source_field_context_identity_or_bytes_failed');
  const member=async(name:string):Promise<{data:Buffer;sha:string}|null>=>{
   const found=inventory.members.filter(m=>m.name===name);if(found.length!==1)return null;
   const m=found[0];if(m.issue||!m.bytes||!m.decodedHash)return null;return {data:m.bytes,sha:m.decodedHash};
  };
  const weapon=await member('Units\\UnitWeapons.slk'),balance=await member('Units\\UnitBalance.slk'),ability=await member('Units\\AbilityData.slk'),unitAbilities=await member('Units\\UnitAbilities.slk'),script=await member('war3map.j'),w3a=await member('war3map.w3a'),strings=await member('Units\\CampaignAbilityStrings.txt'),skin=await member('war3mapSkin.txt');
  const abilityTable=sourceSlk(ability?decode(ability.data):''),bindingTable=sourceSlk(unitAbilities?decode(unitAbilities.data):'');
  const tables={weapon:weapon?parseSourceSlk(decode(weapon.data)):new Map(),balance:balance?parseSourceSlk(decode(balance.data)):new Map(),ability:abilityTable.table};
  const heroes=script?heroSourceBindings(decode(script.data)):new Map();
  const abilityMods=new Map<string,FieldWitness>();
  const ambiguousAbilityLevels=new Set<string>(abilityTable.duplicateIds);
  const ambiguousAbilityOverrides=new Set<string>();
  if(w3a){let offset=0;const b=w3a.data;const i32=()=>{if(offset+4>b.length)throw new Error('source_w3a_truncated');const v=b.readInt32LE(offset);offset+=4;return v;};const code=()=>{if(offset+4>b.length)throw new Error('source_w3a_truncated');const v=b.subarray(offset,offset+4).toString('latin1');offset+=4;return v;};const version=i32();if(version<1||version>3)throw new Error('source_w3a_version');
   const aliases:Record<string,string>={aub1:'Ubertip',atp1:'Tip',anam:'Name',acdn:'Cool',aare:'Area',aran:'Rng',adur:'Dur',ahdu:'HeroDur',amcs:'Cost',alev:'levels',Ocr1:'DataA',Ocr2:'DataB'};
   for(let table=0;table<2;table++){const count=i32();if(count<0||count>100000)throw new Error('source_w3a_count');for(let j=0;j<count;j++){const base=code(),custom=code(),id=/^[\x20-\x7e]{4}$/u.test(custom)?custom:base;const mods=i32();if(mods<0||mods>100000)throw new Error('source_w3a_count');for(let k=0;k<mods;k++){const start=offset,field=code(),type=i32(),level=i32(),dataPointer=i32();let value:string,float32Bits:string|undefined,valueByteOffset:number|undefined;
     if(type===0)value=String(i32());else if(type===1||type===2){if(offset+4>b.length)throw new Error('source_w3a_truncated');const number=b.readFloatLE(offset);if(!Number.isFinite(number))throw new Error('source_w3a_non_finite_float');value=Object.is(number,-0)?'-0':String(number);valueByteOffset=offset;float32Bits='0x'+b.readUInt32LE(offset).toString(16).padStart(8,'0');offset+=4;}else if(type===3){const end=b.indexOf(0,offset);if(end<0)throw new Error('source_w3a_string');value=decode(b.subarray(offset,end));offset=end+1;}else throw new Error('source_w3a_type');code();const col=aliases[field];if(col){const column=col==='levels'?col:col+level;if(abilityMods.has(id+':'+column))ambiguousAbilityOverrides.add(id+':'+column);if(/^Ocr[12]$/u.test(field)&&(![1,2].includes(type)||dataPointer!==Number(field.at(-1))||level<1))ambiguousAbilityOverrides.add(id+':'+column);if(col==='levels'&&(type!==0||level!==0||abilityMods.has(id+':'+column)))ambiguousAbilityLevels.add(id);abilityMods.set(id+':'+column,{mapSha256,member:'war3map.w3a',memberSha256:w3a.sha,objectId:id,field:column,rawField:field,valueType:type,dataPointer,value,...(float32Bits?{float32Bits,valueByteOffset}:{}),line:0,byteOffset:start,...(col==='levels'?{}:{level})});}}}}
   if(offset!==b.length)throw new Error('source_w3a_trailing');
  }
  const witness=(table:Table,meta:{sha:string}|null,name:string,id:string,field:string):FieldWitness|null=>{const cell=table.get(id)?.get(field);return cell&&meta&&!['','_','-'].includes(cell.value)?{mapSha256,member:name,memberSha256:meta.sha,objectId:id,field,value:cell.value,line:cell.line}:null;};
  const textRecords=new Map<string,FieldWitness[]>();
  const ambiguousTextRecords=new Set<string>();
  if(strings){let id='';for(const [index,line] of decode(strings.data).split(/\r?\n/u).entries()){const section=line.match(/^\[([^\]]+)\]/u);if(section){id=section[1];continue;}const m=line.match(/^(Ubertip|Tip|Name)=(.*)$/u);if(!id||!m)continue;const values=m[2].split(','),key=id+':'+m[1];if(textRecords.has(key))ambiguousTextRecords.add(key);textRecords.set(key,values.map((value,level)=>({mapSha256,member:'Units\\CampaignAbilityStrings.txt',memberSha256:strings.sha,objectId:id,field:m[1],value,line:index+1,level:level+1})));}}
  const scriptText=script?decode(script.data):'';
  const armorLabels=new Map<string,FieldWitness|null>();
  if(skin){let section='';for(const [i,line] of decode(skin.data).split(/\r?\n/u).entries()){
   const header=line.trim().match(/^\[([^\]]+)\]$/u);if(header){section=header[1];continue;}if(section!=='CustomSkin')continue;
   const label=line.match(/^(ARMOR_[A-Z]+)=(.*)$/u);if(!label)continue;
   const value:FieldWitness={mapSha256,member:'war3mapSkin.txt',memberSha256:skin.sha,objectId:section,field:label[1],value:label[2],line:i+1};
   armorLabels.set(label[1],armorLabels.has(label[1])?null:value);
  }}
  const functions=scriptFunctions(scriptText);
  const captureProblem=captureDependencyProblem(scriptText,functions);
  let captures:DeclaredCaptureBinding[]|undefined;
  const aliases=new Map([...scriptText.matchAll(/^attacktype\s+(\w+)\s*=\s*ConvertAttackType\((\d+)\)/gmu)].map(m=>[m[1],'ConvertAttackType('+m[2]+')']));
  const readAbility=(id:string,column:string)=>{if(column==='levels'&&ambiguousAbilityLevels.has(id))return null;const w=abilityMods.get(id+':'+column)??witness(tables.ability,ability,'Units\\AbilityData.slk',id,column);if(w){const level=column.match(/(\d+)$/u)?.[1];if(level)w.level=Number(level);}return w;};
  const readUnitAbilityList=(root:string):FieldWitness|null=>{if(!unitAbilities||inventory.members.some(m=>m.name==='war3map.w3u')||bindingTable.duplicateIds.has(root))return null;const cell=bindingTable.table.get(root)?.get('abilList');if(!cell)return null;const ids=cell.value===''?[]:cell.value.split(',').map(value=>value.trim());if(ids.some(value=>!/^[\x20-\x7e]{4}$/u.test(value)||value==='____')||new Set(ids).size!==ids.length)return null;return {mapSha256,member:'Units\\UnitAbilities.slk',memberSha256:unitAbilities.sha,objectId:root,field:'abilList',value:cell.value,line:cell.line};};
  type PresenceTable={name:string;sha:string;column:string;table:NonNullable<ReturnType<typeof completeUnitSlk>>};
  let presenceTables:PresenceTable[]|null|undefined;
  const readUnitPresence=(root:string):UnitPresenceWitness|null=>{
   if(!/^[A-Za-z0-9]{4}$/u.test(root))return null;
   if(presenceTables===undefined){
    presenceTables=null;
    // An unread/unnamed archive entry might contain a unit override. Do not
    // prove absence when the member catalogue itself is incomplete.
    if(inventory.members.some(m=>m.issue||m.readStatus!=='read_ok'||!m.bytes||!m.decodedHash||m.name.startsWith('未命名成员 ')||m.name.toLowerCase()==='war3map.w3u'))return null;
    const candidates:PresenceTable[]=[];
    for(const [name,column] of [['Units\\UnitUI.slk','unitUIID'],['Units\\UnitBalance.slk','unitBalanceID'],['Units\\UnitWeapons.slk','unitWeapID'],['Units\\UnitAbilities.slk','unitAbilID']] as const){
     const members=inventory.members.filter(m=>m.name.toLowerCase()===name.toLowerCase());if(members.length!==1)return null;const m=members[0];
     const table=completeUnitSlk(decode(m.bytes!),column);if(!table)return null;candidates.push({name,sha:m.decodedHash!,column,table});
    }
    presenceTables=candidates;
   }
   if(!presenceTables)return null;const present=presenceTables[0].table.ids.has(root);if(presenceTables.some(t=>t.table.ids.has(root)!==present))return null;
   return {objectId:root,mapSha256,present,scope:'complete_four_unit_slk_tables',runtimeCertified:false,
    witnesses:presenceTables.map(t=>({mapSha256,member:t.name,memberSha256:t.sha,objectId:root,field:t.column,value:present?root:'未列出（完整单位表）',line:t.table.ids.get(root)?.line??t.table.boundsLine})),
    tables:presenceTables.map(t=>({member:t.name,columns:t.table.columns,rows:t.table.rows,headerLine:t.table.headerLine,boundsLine:t.table.boundsLine,endLine:t.table.endLine}))};
  };
  return {
   unitPresence:readUnitPresence,
   captureBindingProblem(){return captureProblem;},
   captureBindingsForUnit(unitId){captures??=script&&!captureProblem?captureSourceBindings(scriptText,script.data,mapSha256,script.sha):[];const values=captures.filter(c=>c.unitId===unitId);return values.filter(c=>values.filter(x=>x.abilityId===c.abilityId&&x.captureAbilityId===c.captureAbilityId).length===1);},
   captureBinding(unitId,abilityId,captureAbilityId){captures??=script&&!captureProblem?captureSourceBindings(scriptText,script.data,mapSha256,script.sha):[];const matches=captures.filter(c=>c.unitId===unitId&&c.abilityId===abilityId&&c.captureAbilityId===captureAbilityId);return matches.length===1?matches[0]:null;},
   unitAbilityList:readUnitAbilityList,
   nativeAbilityField(id,column){return abilityTable.duplicateIds.has(id)||ambiguousAbilityOverrides.has(id+':'+column)?null:readAbility(id,column);},
   unitAbilityBinding(root,id){
    if(inventory.members.some(m=>m.name==='war3map.w3u')||bindingTable.duplicateIds.has(root))return null;
    const w=witness(bindingTable.table,unitAbilities,'Units\\UnitAbilities.slk',root,'abilList');if(!w)return null;
    const ids=w.value.split(',').map(value=>value.trim());return ids.every(value=>/^[\x20-\x7e]{4}$/u.test(value)&&value!=='____')&&new Set(ids).size===ids.length&&ids.includes(id)?w:null;
   },
   unitAggregate(root,fieldId){
    if(inventory.members.some(m=>m.name==='war3map.w3u'))return null;
    if(fieldId==='unit.armor_type'){
     const type=witness(tables.balance,balance,'Units\\UnitBalance.slk',root,'defType');if(!type)return null;
     const label=armorLabels.get('ARMOR_'+type.value.toUpperCase());return label?[type,label]:null;
    }
    const slot=fieldId.match(/^unit\.weapon:([12]):damage$/u)?.[1];if(!slot)return null;
    const values=['dmgplus','dice','sides'].map(key=>witness(tables.weapon,weapon,'Units\\UnitWeapons.slk',root,key+slot));return values.every(v=>v)?values as FieldWitness[]:null;
   },
   attackTypes(id){
    if(!script)return null;const literal='$'+Buffer.from(id,'latin1').toString('hex').toUpperCase();
    const matches:FieldWitness[]=[];
    for(const f of functions){const lines=f.body.split('\n');for(let start=0;start<lines.length;start++){
      if(lines[start].trim()!=='if GetSpellAbilityId()=='+literal+' then'&&lines[start].trim()!=="if GetSpellAbilityId()=='"+id+"' then")continue;
      let depth=1,end=start+1;for(;end<lines.length;end++){if(/^if /u.test(lines[end].trim()))depth++;if(lines[end].trim()==='endif'&&!--depth)break;}
      if(depth)continue;const region=lines.slice(start,end+1),random=region.find(l=>/^set \w+=GetRandomInt\(1,\d+\)$/u.test(l.trim()))?.trim().match(/^set (\w+)=GetRandomInt\(1,(\d+)\)$/u);
      if(!random)continue;const count=Number(random[2]),cases:Array<{roll:number;type:string}>=[];let assigned:string|undefined;
      for(let i=0;i<region.length;i++){const branch=region[i].trim().match(new RegExp('^if '+random[1]+'==(\\d+) then$','u'));if(!branch)continue;const assignment=region[i+1]?.trim().match(/^set (\w+)=(ATTACK_TYPE_\w+)$/u);if(!assignment)continue;if(assigned&&assigned!==assignment[1])return null;assigned=assignment[1];cases.push({roll:Number(branch[1]),type:assignment[2]});}
      if(count<1||count>32||cases.length!==count||new Set(cases.map(c=>c.roll)).size!==count||cases.some(c=>c.roll<1||c.roll>count))continue;
      // The variable must be an attacktype and actually used by a damage call.
      if(!assigned||!new RegExp('^attacktype '+assigned+'[=\\s]','mu').test(scriptText)||!new RegExp('UnitDamage[^\\n]*[,()]'+assigned+'[,()]','u').test(f.body))continue;
      matches.push({mapSha256,member:'war3map.j',memberSha256:script.sha,objectId:id,field:'random_attack_types',value:JSON.stringify({min:1,max:count,cases}),line:f.line+start});
    }}return matches.length===1?matches[0]:null;
   },
   texts(id,field){const key=id+':'+field,values=textRecords.get(key)??[],tips=textRecords.get(id+':Tip');if(ambiguousTextRecords.has(key)||[...ambiguousAbilityOverrides].some(k=>k.startsWith(key)&&/^\d+$/u.test(k.slice(key.length))))return [];if(field==='Ubertip'&&values.length>1&&tips?.length!==values.length)return [];return values.map(v=>abilityMods.get(id+':'+field+v.level)??v);},
   scriptRegions(lines,names){if(!script)return [];return functions.filter(f=>names?names.includes(f.name):lines.some(line=>line>=f.line&&line<f.line+f.body.split('\n').length)).map(f=>({mapSha256,member:'war3map.j',memberSha256:script.sha,objectId:f.name,field:'function_body',value:f.body.replace(/\b\w+\b/gu,word=>aliases.get(word)??word),line:f.line}));},
   unit(root,fieldId,hero){if(inventory.members.some(m=>m.name==='war3map.w3u'))return null;const form=fieldId.match(/^unit\.form:([^:]+):/u)?.[1],slot=fieldId.match(/weapon:([12]):/u)?.[1]??'1',key=fieldId.split(':').at(-1)?.replace(/^unit\./u,'')??'';
    const binding=hero?heroes.get(root):null;if(hero&&(!binding||form&&!binding.directUnits.includes(form)||!form&&!binding.unitId))return null;const id=form??binding?.unitId??root;
    const columns:Record<string,string>={attack_interval:'cool'+slot,weapon_type:'weapTp'+slot,attack_type:'atkType'+slot,attack_range:'rangeN'+slot,life:'HP',armor:'def',movement:'spd',level:'level'};
    const col=columns[key];if(!col)return null;const isBalance=['life','armor','movement','level'].includes(key),table=isBalance?tables.balance:tables.weapon;
    const result=witness(table,isBalance?balance:weapon,isBalance?'Units\\UnitBalance.slk':'Units\\UnitWeapons.slk',id,col);
    if(result&&binding){result.binding='declared_construct:'+root+'→'+id;result.bindingLines=binding.lines;}return result;
   },
   ability:readAbility
  };
 }catch(error){return unavailable(error instanceof Error?error.message:String(error));}
}
