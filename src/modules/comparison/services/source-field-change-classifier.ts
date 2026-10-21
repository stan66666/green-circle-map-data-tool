import {sameSourceFieldValue,exactSourceDecimalEqual,isNumericSourceField} from '@/shared/source-field-context.js';
import {nativeAbilitySourceLabel,nativeCriticalConfigurations,type FieldWitness,type SourceFieldIndex} from '@/modules/maps/services/source-field-witness.js';
import {sourceTowerUnit} from './tower-comparison-service.js';
import type {PlayerFieldChange,ClassifiedTowerFieldChange,TowerComparisonSummary,TowerComparisonStatus,SourceValidationSummary,MonsterComparisonReport,MonsterFieldChange} from '../types/comparison.js';
import {monsterSourceFieldIdentity,monsterOrdinaryUnitSource,nativeAbilityListCandidate,monsterCaptureSourceCandidates,monsterCaptureUnitSource,nativeCaptureConditionCandidate} from './monster-comparison-service.js';
type Change=PlayerFieldChange|ClassifiedTowerFieldChange;
const numeric=(s:string)=>/^[-+]?\d+(?:\.\d+)?(?:\s*秒)?$/u.test(s.trim())?Number(s.replace(/秒/gu,'').trim()):null;
const sourceInteger=(s:string)=>/^[-+]?\d+(?:\.0+)?$/u.test(s.trim())&&Number.isSafeInteger(Number(s))?Number(s):null;
const sourceNumber=(s:string)=>/^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/iu.test(s.trim())&&Number.isFinite(Number(s))?Number(s):null;
const sameSourceNumber=(a:FieldWitness,b:FieldWitness)=>sourceNumber(a.value)!==null&&sourceNumber(b.value)!==null&&exactSourceDecimalEqual(a.value,b.value)&&(!a.float32Bits||!b.float32Bits||a.float32Bits===b.float32Bits);
const exactNumberText=(w:FieldWitness)=>Object.is(Number(w.value),-0)?'-0':String(Number(w.value));
const plain=(s:string)=>s.replace(/\|c[0-9a-f]{8}|\|r/giu,'').replace(/\|n/gu,' ').trim();
const enumLabels:Record<string,string>={missile:'单体攻击',normal:'近战攻击',msplash:'范围攻击',splash:'范围攻击',artillery:'范围攻击',magic:'魔法',pierce:'穿刺',chaos:'混乱',siege:'攻城',hero:'英雄'};
const corresponds=(display:string,w:FieldWitness)=>isNumericSourceField(w.member,w.field)
 ? exactSourceDecimalEqual(/^cool[12]$/u.test(w.field)?display.replace(/\s*秒$/u,'').trim():display,w.value)
 : display===w.value||display===(w.field.startsWith('atkType')&&w.value==='normal'?'普通':enumLabels[w.value]);
const sameCoordinates=(a:FieldWitness,b:FieldWitness)=>a.objectId===b.objectId&&a.field===b.field&&a.level===b.level;
/** Confirm a paired source field, not a missing extraction or engine-effect inference. */
export function classifySourceFieldChange(change:Change,old:SourceFieldIndex,current:SourceFieldIndex,hero:boolean):{changes:Change[];correction?:string;baseline?:FieldWitness[];current?:FieldWitness[]}{
 const pending=(reason:string):{changes:Change[]}=>{const {sourceProof:_staleProof,...candidate}=change;return {changes:[{...candidate,kind:'uncertain' as const,assessment:'needs_review' as const,direction:'unknown' as const,note:reason}]};};
 const identity=change.identity;if(!identity)return pending('缺少两侧稳定对象及字段身份，不能证明新增或删除。');const field=identity.fieldId;
 if(old.issue||current.issue)return pending([old.issue&&'旧版来源证据：'+old.issue,current.issue&&'新版来源证据：'+current.issue].filter(Boolean).join('；'));
 if(field==='__status__'){
  if('skillId' in identity&&identity.skillId||'scope' in change&&change.scope!=='塔')return pending('单位表中的对象存在性不能证明技能新增或删除。');
  const unit=identity.entityId.replace(/^id:/u,''),a=old.unitPresence?.(unit),b=current.unitPresence?.(unit);
  if(!a||!b||a.objectId!==unit||b.objectId!==unit||a.mapSha256===b.mapSha256)return pending('缺少双方不同原图及四份完整单位表的一致对象存在性证据；不能把解析投影缺失当作新增或删除。');
  if(a.present===b.present)return pending('双方完整单位表中的对象存在性相同；仅一侧解析投影缺失不能证明对象配置新增或删除。');
  const kind=a.present?'removed':'added';if(change.kind!=='uncertain'&&change.kind!==kind)return pending('解析候选的增删方向与双方完整单位表不一致，需核对对象身份。');
  return {changes:[{...change,kind,assessment:'confirmed_change',direction:'neutral',field:'单位对象配置',oldValue:a.present?'存在':'未列出',newValue:b.present?'存在':'未列出',note:'仅确认双方完整原图单位表中的对象配置增删；实际可建造、出场、技能执行及战斗效果仍需独立证明。',sourceProof:{scope:'raw_attribute',baseline:a.witnesses,current:b.witnesses,runtimeEffect:'unknown',configuredUnitPresence:{objectId:unit,baseline:a,current:b,scope:'unit_object_configuration_only',runtimeCertified:false}}}]};
 }
 const critical=field.match(/^native\.critical:([\x20-\x7e]{4}):(chance|multiplier)$/u);
 if(critical){
  const a=nativeCriticalConfigurations(old,identity.entityId).find(c=>c.abilityId===critical[1]),b=nativeCriticalConfigurations(current,identity.entityId).find(c=>c.abilityId===critical[1]),af=a?.fields.find(f=>f.field===critical[2]),bf=b?.fields.find(f=>f.field===critical[2]);
  if(!a||!b||!af||!bf||a.code.value!==b.code.value||a.levelCount.value!==b.levelCount.value||!a.name||!b.name||af.values.some(w=>!w)||bf.values.some(w=>!w))return pending('致命一击配置缺少双侧显式归属、原生类型、等级或逐级参数/名称；缺失等级不继承、不补默认值。');
  const av=af.values as FieldWitness[],bv=bf.values as FieldWitness[];if(av.every((w,i)=>sameSourceNumber(w,bv[i])))return {changes:[],baseline:av,current:bv,correction:'双方完整原生致命一击配置相同，投影不构成来源变化。'};
  if(a.membership.mapSha256===b.membership.mapSha256)return pending('同一原图出现冲突原生配置，不能认定版本变化。');const text=(ws:FieldWitness[])=>ws.map((w,i)=>`${i+1}级 ${exactNumberText(w)}${af.unit}`).join('；');
  return {changes:[{...change,kind:'modified',assessment:'confirmed_change',field:`原始技能「${b.name}」${bf.caption}`,oldValue:text(av),newValue:text(bv),direction:'neutral',note:'仅确认原生致命一击参数配置；原生触发、脚本追加伤害、等级状态及最终结算仍需独立证明。',sourceProof:{scope:'raw_attribute',baseline:[a.code,...av],current:[b.code,...bv],runtimeEffect:'unknown',configuredAbility:{abilityId:a.abilityId,baselineMembership:a.membership,currentMembership:b.membership,baselineLevelCount:a.levelCount,currentLevelCount:b.levelCount,baselineNames:a.names,currentNames:b.names,scope:'explicit_unit_abilList',runtimeCertified:false}}}]};
 }
 const confirmed=(baseline:FieldWitness[],now:FieldWitness[],scope:'raw_attribute'|'map_text'|'mechanic_formula'|'script_declaration',value?:{oldValue:string;newValue:string})=>baseline.some(a=>now.some(b=>a.mapSha256===b.mapSha256))?pending('同一原图哈希出现冲突字段值，需复核解析证据；不能计为地图版本变化。'):({changes:[{...change,...value,kind:'modified' as const,assessment:'confirmed_change' as const,direction:scope==='map_text'?'neutral' as const:change.direction,sourceProof:{scope,baseline,current:now,runtimeEffect:'unknown' as const},runtimeEffectState:'unknown' as const,note:scope==='map_text'?'已确认原图说明文本变化；不据此认定机制或伤害变化。':null}]});
 if('skillId' in identity&&identity.skillId&&(field==='description'||field==='name')){
  const column=field==='description'?'Ubertip':'Tip',a=old.texts(identity.skillId,column),b=current.texts(identity.skillId,column);
  if(!a.length||!b.length)return pending(`${!a.length?'旧版':'新版'}缺少同一技能、同一等级的原始说明证据；不比较聚合长短文本。`);
  if(a.length!==b.length||a.some((w,i)=>!sameCoordinates(w,b[i])))return pending('两侧原始说明的等级身份未配对，不把缺失等级认定为新增或删除。');
  const pairs=a.map((w,i)=>({old:w,now:b[i]})).filter(p=>p.old.value!==p.now.value);
  if(!pairs.length)return {changes:[],baseline:a,current:b,correction:'两侧同一技能原始说明相同，差异来自解析表达或重建知识。'};
  // One source-backed skill text fact, retaining every paired level as evidence.
  const outcome=confirmed(pairs.map(p=>p.old),pairs.map(p=>p.now),'map_text',{
   oldValue:pairs.map(p=>`${p.old.level??1}级：${plain(p.old.value)}`).join('\n'),
   newValue:pairs.map(p=>`${p.now.level??1}级：${plain(p.now.value)}`).join('\n')
  });
  return {...outcome,changes:outcome.changes.map(c=>({...c,...('skillName' in change?{skillName:(change.skillName??'').replace(/\[(?:\d+级|Max)\]/giu,'').trim()}:{}),field:`${change.field}（${pairs.length}个等级）`,identity:{...identity,levelId:undefined},evidenceKind:'map_description' as const}))};
 }
 if(field.startsWith('unit.')){
  const capture=field.match(/^unit\.capture:([\x20-\x7e]{4}):([\x20-\x7e]{4}):random_condition$/u);
  if(!hero&&capture){
   const a=old.captureBinding?.(identity.entityId,capture[2],capture[1]),b=current.captureBinding?.(identity.entityId,capture[2],capture[1]);if(!a||!b)return pending([old.captureBindingProblem?.()&&'旧版：'+old.captureBindingProblem!(),current.captureBindingProblem?.()&&'新版：'+current.captureBindingProblem!()].filter(Boolean).join('；')||'缺少同一目标/能力的完整字面分支、触发器条件/动作及声明入口关联；不能借投影概率或其中一处技能编号替代。');
   const valid=(value:typeof a)=>value&&value.unitId===identity.entityId&&value.abilityId===capture[2]&&value.captureAbilityId===capture[1]&&value.scope==='declared_trigger_and_literal_branch_not_runtime'&&value.witnesses.length>0&&value.witnesses.every(w=>w.member==='war3map.j'&&w.line>0&&Number.isSafeInteger(w.byteOffset));if(!valid(a)||!valid(b))return pending('声明分支的来源坐标或稳定身份不完整。');
   if(a.lower===b.lower&&a.upper===b.upper&&a.hit===b.hit)return {changes:[],baseline:a.witnesses,current:b.witnesses,correction:'双方同一字面分支的随机区间和命中值相同，显示概率差异未证明来源变化。'};
   const labels=(index:SourceFieldIndex,id:string)=>{const ws=index.texts(id,'Tip'),values=ws.map(w=>nativeAbilitySourceLabel(w,Number(index.ability(id,'levels')?.value)));return ws.length&&values.every(Boolean)&&new Set(values).size===1?{value:values[0]!,witnesses:ws}:null;},ac=labels(old,capture[1]),bc=labels(current,capture[1]),an=labels(old,capture[2]),bn=labels(current,capture[2]);if(!ac||!bc||!an||!bn)return pending('关联技能及额外技能缺少各自版本的唯一原始名称，不能借角色或投影标签。');
   const display=(c:typeof a)=>`随机整数范围${c.lower}至${c.upper}，命中值${c.hit}`,outcome=confirmed([...a.witnesses,...ac.witnesses,...an.witnesses],[...b.witnesses,...bc.witnesses,...bn.witnesses],'script_declaration',{oldValue:display(a),newValue:display(b)});
   return {...outcome,changes:outcome.changes.map(c=>({...c,field:`「${bc.value}」关联的「${bn.value}」随机判定配置（脚本声明）`,sourceProof:c.sourceProof?{...c.sourceProof,captureDeclaration:{targetUnitId:identity.entityId,captureAbilityId:capture[1],abilityId:capture[2],scope:'declared_trigger_and_literal_branch_not_runtime' as const,exclusiveSpellGateCertified:false as const,runtimeCertified:false as const}}:undefined,direction:'neutral' as const,note:'完整入口条件、动作、目标字面分支及声明注册路径分别保留；不把入口中的技能引用解释为独占门禁。这里只确认随机区间/命中条件配置，不证明成功驯化、有效概率、包装执行、实例或已有技能去重。'}))};
  }
  if(!hero&&field==='unit.ability_list'){
   const a=old.unitAbilityList?.(identity.entityId),b=current.unitAbilityList?.(identity.entityId),valid=(w:FieldWitness|undefined|null)=>w&&w.objectId===identity.entityId&&w.member==='Units\\UnitAbilities.slk'&&w.field==='abilList';
   if(!valid(a)||!valid(b))return pending('双方完整显式技能名单未独立取得；缺失、占位、重复或单位覆盖不能当作空名单。');
   const ids=(w:FieldWitness)=>w.value===''?[]:w.value.split(',').map(id=>id.trim()).sort(),aa=ids(a!),bb=ids(b!),added=bb.filter(id=>!aa.includes(id)),removed=aa.filter(id=>!bb.includes(id));
   if(!added.length&&!removed.length)return {changes:[],baseline:[a!],current:[b!],correction:'两侧原图显式成员集合相同，不认定成员新增或移除；原图顺序差异仍由来源对账保留。'};
   const labels=(index:SourceFieldIndex,list:string[],mapSha:string)=>{const witnesses:FieldWitness[]=[],values:string[]=[];for(const id of list){const source=index.texts(id,'Tip'),count=Number(index.ability(id,'levels')?.value),names=source.map(w=>nativeAbilitySourceLabel(w,count));if(!source.length||source.some(w=>w.objectId!==id||w.mapSha256!==mapSha||w.member==='war3map.w3a'&&w.valueType!==3)||names.some(n=>!n)||new Set(names).size!==1)return null;values.push(names[0]!);witnesses.push(...source);}return {text:values.length?values.join('、'):'显式空名单',witnesses};};
   const an=labels(old,aa,a!.mapSha256),bn=labels(current,bb,b!.mapSha256);if(!an||!bn)return pending('显式成员配置有差异，但成员名称尚无完整独立来源；保留待核实，不借投影或另一版本名称。');
   const outcome=confirmed([a!],[b!],'raw_attribute',{oldValue:an.text,newValue:bn.text});return {...outcome,changes:outcome.changes.map(c=>({...c,field:'原始技能名单（配置增删）',direction:'neutral' as const,note:'完整显式名单的成员集合发生变化；不据此认定脚本添加、驯化保留或实际运行技能新增/删除。',sourceProof:c.sourceProof?{...c.sourceProof,configuredMembership:{added,removed,baselineNames:an.witnesses,currentNames:bn.witnesses,scope:'explicit_unit_abilList_membership' as const,runtimeCertified:false as const}}:undefined}))};
  }
  const nativeAbilityField=field.match(/^unit\.ability:([\x20-\x7e]{4}):(levels|cooldown|range|area|duration)$/u),nativeAbility=nativeAbilityField?.[1];
  if(!hero&&nativeAbility){
   const am=old.unitAbilityBinding?.(identity.entityId,nativeAbility),bm=current.unitAbilityBinding?.(identity.entityId,nativeAbility),a=old.ability(nativeAbility,'levels'),b=current.ability(nativeAbility,'levels');
   const membership=(w:FieldWitness|undefined|null)=>w&&w.objectId===identity.entityId&&w.member==='Units\\UnitAbilities.slk'&&w.field==='abilList'&&w.value.split(',').map(id=>id.trim()).filter(id=>id===nativeAbility).length===1;
   const definition=(w:FieldWitness|null)=>w&&w.objectId===nativeAbility&&w.field==='levels'&&['Units\\AbilityData.slk','war3map.w3a'].includes(w.member)&&sourceInteger(w.value)!==null&&Number(w.value)>0;
   if(!membership(am)||!membership(bm)||!definition(a)||!definition(b)||a!.mapSha256!==am!.mapSha256||b!.mapSha256!==bm!.mapSha256)return pending('缺少同一原始单位显式技能列表、同一原生能力及合法等级数的双侧独立关联；不凭名称或保留技能投影补归属、默认或继承。');
   let aa=[a!],bb=[b!],caption='等级数',values:{oldValue:string;newValue:string}|undefined;
   if(nativeAbilityField![2]==='levels'){
    if(sourceInteger(a!.value)===sourceInteger(b!.value))return {changes:[],baseline:aa,current:bb,correction:'两侧显式绑定能力的原始等级数相同，仅等级数投影不同。'};
    if(sourceInteger(change.oldValue)!==sourceInteger(a!.value)||sourceInteger(change.newValue)!==sourceInteger(b!.value))return pending('技能等级数显示没有对应双方原始无量纲整数；不借缺失等级、默认或错误单位确认变化。');
   }else{
    const contracts:Record<string,{prefix:string;unit:string;caption:string}>={cooldown:{prefix:'Cool',unit:'秒',caption:'冷却配置'},range:{prefix:'Rng',unit:'',caption:'施法距离配置'},area:{prefix:'Area',unit:'',caption:'作用范围配置'},duration:{prefix:'Dur',unit:'秒',caption:'持续时间配置'}},contract=contracts[nativeAbilityField![2]];
    const count=Number(a!.value);if(count!==Number(b!.value)||count>1024)return pending('双方能力等级数未独立配对，或超过本读取合同的有限检查上限；不借默认等级或继承字段配对分级配置。');
    const columns=Array.from({length:count},(_,i)=>contract.prefix+(i+1)),oldFields=columns.map(c=>old.nativeAbilityField?.(nativeAbility,c)),newFields=columns.map(c=>current.nativeAbilityField?.(nativeAbility,c));
    const valid=(ws:Array<FieldWitness|null|undefined>,mapSha:string)=>ws.every((w,i)=>w&&w.objectId===nativeAbility&&w.mapSha256===mapSha&&w.field===columns[i]&&w.level===i+1&&['Units\\AbilityData.slk','war3map.w3a'].includes(w.member)&&(w.member!=='war3map.w3a'||w.valueType===1||w.valueType===2)&&sourceNumber(w.value)!==null&&Number(w.value)>=0);
    if(!valid(oldFields,a!.mapSha256)||!valid(newFields,b!.mapSha256))return pending('同一能力'+contract.caption+'缺少完整原始等级字段，或存在重复/非法字段；缺失等级不继承、不补零。');aa=oldFields as FieldWitness[];bb=newFields as FieldWitness[];
    if(aa.every((w,i)=>sameSourceNumber(w,bb[i])))return {changes:[],baseline:aa,current:bb,correction:'双方同一能力全部配对等级的原始'+contract.caption+'相同，仅聚合显示不同。'};
    const matches=(display:string,ws:FieldWitness[])=>{const scalar=contract.unit?numeric(display):/^[-+]?\d+(?:\.\d+)?$/u.test(display.trim())?Number(display):null;if(scalar!==null)return ws.every(w=>Object.is(Number(w.value),scalar));const parts=display.split('；'),pattern=new RegExp('^(\\d+)级\\s+([-+]?\\d+(?:\\.\\d+)?)'+contract.unit+'$','u');return parts.length===ws.length&&parts.every((part,i)=>{const m=part.trim().match(pattern);return m&&Number(m[1])===i+1&&Object.is(Number(m[2]),Number(ws[i].value));});};
    if(!matches(change.oldValue,aa)||!matches(change.newValue,bb))return pending(contract.caption+'显示的等级身份、顺序、单位或数值未对应原始字段；不能只匹配最后的数字。');
    const display=(ws:FieldWitness[])=>ws.every(w=>sameSourceNumber(w,ws[0]))?exactNumberText(ws[0])+contract.unit:ws.map(w=>`${w.level}级 ${exactNumberText(w)}${contract.unit}`).join('；');values={oldValue:display(aa),newValue:display(bb)};caption=contract.caption;
   }
   const an=old.texts(nativeAbility,'Tip'),bn=current.texts(nativeAbility,'Tip'),names=(ws:FieldWitness[],mapSha:string,count:number)=>{if(!ws.length||ws.some(w=>w.objectId!==nativeAbility||w.mapSha256!==mapSha||!['Units\\CampaignAbilityStrings.txt','war3map.w3a'].includes(w.member)||w.member==='war3map.w3a'&&w.valueType!==3))return [];const labels=ws.map(w=>nativeAbilitySourceLabel(w,count));return labels.every(Boolean)?[...new Set(labels as string[])]:[];};
   const oldNames=names(an,a!.mapSha256,Number(a!.value)),newNames=names(bn,b!.mapSha256,Number(b!.value));if(oldNames.length!==1||newNames.length!==1)return pending('原始能力名称未取得唯一来源标签；保留等级数候选，不能借投影名称标注归属。');
   const outcome=confirmed(aa,bb,'raw_attribute',values);return {...outcome,changes:outcome.changes.map(c=>({...c,field:`原始技能「${oldNames[0]===newNames[0]?newNames[0]:oldNames[0]+'→'+newNames[0]}」${caption}`,note:'单位显式技能列表、原生能力等级数及对应等级字段已独立核对；仅确认静态配置，不证明脚本添加、驯化保留、实际运行等级或技能效果。',sourceProof:c.sourceProof?{...c.sourceProof,configuredAbility:{abilityId:nativeAbility,baselineMembership:am!,currentMembership:bm!,baselineLevelCount:a!,currentLevelCount:b!,baselineNames:an,currentNames:bn,scope:'explicit_unit_abilList' as const,runtimeCertified:false as const}}:undefined}))};
  }
  if(!hero&&(field==='unit.armor_type'||/^unit\.weapon:[12]:damage$/u.test(field))){
   const a=old.unitAggregate?.(identity.entityId,field),b=current.unitAggregate?.(identity.entityId,field);
   if(!a||!b)return pending('缺少该单位两侧完整的原始类别/标签或基础伤害/骰子数量/面数；默认与继承值未证明，不能补零。');
   const validUnit=(w:FieldWitness,member:string,column:string)=>w.objectId===identity.entityId&&w.member===member&&w.field===column;
   if(field==='unit.armor_type'){
    const valid=(ws:FieldWitness[])=>ws.length===2&&validUnit(ws[0],'Units\\UnitBalance.slk','defType')&&ws[1].member==='war3mapSkin.txt'&&ws[1].objectId==='CustomSkin'&&ws[1].field==='ARMOR_'+ws[0].value.toUpperCase();
    if(!valid(a)||!valid(b))return pending('类别字段或地图内标签没有与同一单位及类别标记独立配对。');
    if(a[0].value===b[0].value&&a[1].value===b[1].value)return {changes:[],baseline:a,current:b,correction:'两侧原始类别及地图标签相同，差异来自解析投影。'};
    const label=(w:FieldWitness)=>plain(w.value).replace(/^种类\s*[:：]\s*/u,'').trim();
    const matches=(display:string,w:FieldWitness)=>plain(display)===label(w)||plain(display)+'护甲'===label(w);
    if(!matches(change.oldValue,a[1])||!matches(change.newValue,b[1]))return pending('显示类别未匹配本图原始标签；不能套用硬编码或其他版本名称。');
    const outcome=confirmed(a,b,a[0].value===b[0].value?'map_text':'raw_attribute');
    return {...outcome,changes:outcome.changes.map(c=>({...c,note:a[0].value===b[0].value?'原始类别标记相同，只确认地图类别说明文字变化；结算行为未确认。':'原始类别标记变化且双方地图标签独立对应；伤害倍率、技能结算和运行效果未确认。'}))};
   }
   const slot=field.match(/weapon:([12]):/u)![1],columns=['dmgplus','dice','sides'].map(key=>key+slot);
   if(a.length!==3||b.length!==3||a.some((w,i)=>!validUnit(w,'Units\\UnitWeapons.slk',columns[i])||!sameCoordinates(w,b[i])||b[i].member!==w.member))return pending('伤害基础值、骰子及面数未在同一单位、成员和攻击槽位完整配对。');
   const bounds=(ws:FieldWitness[])=>{const values=ws.map(w=>sourceInteger(w.value));if(values.some(v=>v===null||v<0))return null;const [base,dice,sides]=values as number[];if(dice>0&&sides===0)return null;const min=base+dice,max=base+dice*sides;return Number.isSafeInteger(min)&&Number.isSafeInteger(max)?{values,min:dice===0?base:min,max:dice===0?base:max}:null;};
   const aa=bounds(a),bb=bounds(b);if(!aa||!bb)return pending('原始伤害配置不是完整可解释的非负整数骰子输入；不截断小数、不补缺值，也不推断零面骰子的效果。');
   if(aa.values.every((v,i)=>v===bb.values[i]))return {changes:[],baseline:a,current:b,correction:'两侧完整原始伤害输入相同，仅伤害汇总投影不同。'};
   const displayMatches=(value:string,r:{min:number;max:number})=>{const m=value.trim().match(/^(\d+(?:\.0+)?)\s*[-–至]\s*(\d+(?:\.0+)?)$/u);return m?Number(m[1])===r.min&&Number(m[2])===r.max:r.min===r.max&&sourceInteger(value)===r.min;};
   if(!displayMatches(change.oldValue,aa)||!displayMatches(change.newValue,bb))return pending('伤害汇总与双方完整配置输入的边界计算不符；不能把投影误差确认为版本伤害变化。');
   const outcome=confirmed(a,b,'raw_attribute');return {...outcome,changes:outcome.changes.map(c=>({...c,field:`攻击方式${slot==='1'?'一':'二'}伤害配置范围`,note:'仅为基础值与骰子输入的配置边界计算；随机分布、升级、脚本加成及护甲后的实际伤害未认证。',sourceProof:c.sourceProof?{...c.sourceProof,calculation:{kind:'configured_dice_bounds' as const,expression:'minimum=base+dice; maximum=base+dice*sides' as const,runtimeCertified:false as const}}:undefined}))};
  }
  const a=old.unit(identity.entityId,field,hero),b=current.unit(identity.entityId,field,hero);
  if(!a||!b)return pending(`${!a?'旧版':'新版'}缺少该对象字段或英雄战斗本体绑定的原始证据。`);
  if(!sameCoordinates(a,b)||a.binding!==b.binding)return pending('两侧战斗对象、形态或攻击槽位不同，字段语义未独立配对。');
  if(field==='unit.level'&&(sourceInteger(a.value)===null||sourceInteger(b.value)===null||Number(a.value)<1||Number(b.value)<1))return pending('原始单位等级不是已证明的正整数配置；不截断、不补默认等级，也不推断运行等级。');
  if(a.value!==b.value&&sameSourceFieldValue(a,b))return {changes:[],baseline:[a],current:[b],correction:'两侧同一原始数值相同，只存在数值字面格式或解析投影差异。'};
  if(a.value===b.value)return {changes:[],baseline:[a],current:[b],correction:'两侧同一原始字段相同，仅解析投影值不同。'};
  if(field==='unit.level'&&(sourceInteger(change.oldValue)!==sourceInteger(a.value)||sourceInteger(change.newValue)!==sourceInteger(b.value)))return pending('等级显示不是与原始配置对应的无量纲整数；不能把时间单位或其他错误投影确认为等级变化。');
  // Weapon object configuration is not a permanent runtime targeting mode.
  // Activation, ability state and scripted splash must be proved independently.
  if(/^weapTp[12]$/u.test(a.field)){
   const label=(v:string)=>({missile:'投射配置',msplash:'溅射配置',splash:'溅射配置',normal:'近战配置',artillery:'炮击配置'} as Record<string,string>)[v]??v;
   const outcome=confirmed([a],[b],'raw_attribute',{oldValue:label(a.value),newValue:label(b.value)});
   return {...outcome,changes:outcome.changes.map(c=>({...c,field:`武器配置（攻击${a.field.endsWith('2')?'2':'1'}）`,direction:'neutral' as const,note:'原始武器配置发生变化；实际单体或范围攻击取决于攻击槽位、技能激活与脚本条件，不能据此认定常态攻击方式变化。'}))};
  }
  if(!corresponds(change.oldValue,a)||!corresponds(change.newValue,b))return pending('显示值与原始字段语义不一致，不能把投影变化认定为地图属性变化。');const outcome=confirmed([a],[b],'raw_attribute');return a.binding?.startsWith('declared_construct:')?{...outcome,changes:outcome.changes.map(c=>({...c,field:c.field+'（声明构造配置）',note:'已确认双方声明构造对象的原始配置；触发执行、实际实例归属及最终效果仍未证明。'}))}:outcome;
 }
 if('engineBinding' in change&&change.engineBinding){
  const {abilityId,engineFields}=change.engineBinding,a=engineFields.map(f=>old.ability(abilityId,f)),b=engineFields.map(f=>current.ability(abilityId,f));
  if(!a.length||a.some(w=>!w)||b.some(w=>!w))return pending(`${a.some(w=>!w)?'旧版':'新版'}缺少绑定技能的分级原生字段证据。`);
  const aa=a as FieldWitness[],bb=b as FieldWitness[];if(aa.some((w,i)=>!sameCoordinates(w,bb[i])))return pending('技能或等级的原始字段未配对。');
  if(aa.every((w,i)=>sameSourceNumber(w,bb[i])))return {changes:[],baseline:aa,current:bb,correction:'两侧技能分级原始字段相同，差异来自解析表达。'};
  const displayMatches=(s:string,ws:FieldWitness[])=>{const scalar=numeric(s);if(scalar!==null)return ws.every(w=>numeric(w.value)===scalar);const chunks=s.split(/；/u);return chunks.length===ws.length&&chunks.every((chunk,i)=>{const m=chunk.match(/([-+]?\d+(?:\.\d+)?)秒\s*$/u);return m&&Number(m[1])===numeric(ws[i].value);});};
  if(!displayMatches(change.oldValue,aa)||!displayMatches(change.newValue,bb))return pending('分级显示值与原始字段不一致，需复核技能绑定。');const display=(ws:FieldWitness[])=>{const value=numeric(ws[0].value),unit=ws.every(w=>/^Cool/u.test(w.field))?'秒':'';return ws.every(w=>numeric(w.value)===value)?String(value)+unit:ws.map((w,i)=>`${w.level??i+1}级 ${w.value}${unit}`).join('；');};return confirmed(aa,bb,'raw_attribute',{oldValue:display(aa),newValue:display(bb)});
 }
 if('skillId' in identity&&identity.skillId&&field==='attack_type'){
  const a=old.attackTypes(identity.skillId),b=current.attackTypes(identity.skillId);
  if(a&&b&&sameCoordinates(a,b)&&a.value===b.value)return {changes:[],baseline:[a],current:[b],correction:'两侧原图均为同一随机攻击类型分支；内部变量名改变不属于攻击类型变化。'};
 }
 const sources='sources' in identity?identity.sources??[]:[],oldLines=sources.filter(s=>s.side==='baseline'&&s.sourceFile==='war3map.j').map(s=>Number(s.sourceLine)).filter(Number.isSafeInteger);
 if(oldLines.length){const a=old.scriptRegions(oldLines),b=current.scriptRegions([],a.map(w=>w.objectId));const newLines=sources.filter(s=>s.side==='current'&&s.sourceFile==='war3map.j').map(s=>Number(s.sourceLine));const covered=current.scriptRegions(newLines);
  if(a.length&&a.length===b.length&&a.every((w,i)=>w.value===b[i].value)&&covered.every(w=>b.some(x=>x.objectId===w.objectId)))return {changes:[],baseline:a,current:b,correction:'两侧已定位脚本函数及攻击类型常量相同；旧长公式/新短文本是解析知识差异。'};
 }
 const oldScriptProof=sources.some(s=>s.side==='baseline'&&s.sourceType==='reviewed_script_calculation'),newScriptProof=sources.some(s=>s.side==='current'&&s.sourceType==='reviewed_script_calculation');
 if(field==='damage'&&oldScriptProof!==newScriptProof)return pending(`${oldScriptProof?'新版':'旧版'}缺少同一技能的独立脚本公式、计算输入和分支条件证明；可读的伤害投影或说明文字不能替代该证明。`);
 const oldMissing=/未提取|无法确认|UNKNOWN|未确认|证据不足/u.test(change.oldValue),newMissing=/未提取|无法确认|UNKNOWN|未确认|证据不足/u.test(change.newValue);
 return pending(oldMissing||newMissing?`${oldMissing?'旧版':'新版'}尚未提取该机制的完整公式或条件关系；缺少独立语义证明，不认定为地图变化。`:'双方字段投影可读，但缺少同一技能与等级的完整计算关系证明；说明文字不能替代机制证据。');
}
/** Preserve source-proved object membership when later formula reconciliation
 * refreshes the same row. Other projections never promote an added/removed row. */
export function sourceValidatedTowerStatus(changes:Change[]):TowerComparisonStatus {
 const presence=changes.find(c=>c.assessment==='confirmed_change'&&c.sourceProof?.configuredUnitPresence);
 if(presence&&(presence.kind==='added'||presence.kind==='removed'))return presence.kind;
 return changes.some(c=>c.assessment==='confirmed_change')?'modified':changes.length?'uncertain':'unchanged';
}
export function applySourceFieldValidation(reports:Array<{summary:TowerComparisonSummary;towers:Array<{towerName:string;category?:string;status:string;changes:Change[]}>}>,old:SourceFieldIndex,current:SourceFieldIndex):SourceValidationSummary {
 const result:SourceValidationSummary={confirmed:0,pending:0,parserCorrections:0,blockedCandidates:0,corrections:[]};
 for(const report of reports){for(const tower of report.towers){const unit=sourceTowerUnit(tower);if(unit){const a=nativeCriticalConfigurations(old,unit),b=nativeCriticalConfigurations(current,unit);for(const abilityId of new Set([...a,...b].map(c=>c.abilityId)))for(const field of ['chance','multiplier'] as const){const ac=a.find(c=>c.abilityId===abilityId),bc=b.find(c=>c.abilityId===abilityId),af=ac?.fields.find(f=>f.field===field),bf=bc?.fields.find(f=>f.field===field);if(ac?.code.value===bc?.code.value&&ac?.levelCount.value===bc?.levelCount.value&&JSON.stringify(af?.values.map(w=>w?.value??null))===JSON.stringify(bf?.values.map(w=>w?.value??null)))continue;tower.changes.push({identity:{entityId:unit,skillId:abilityId,fieldId:`native.critical:${abilityId}:${field}`},scope:'技能',skillName:null,field:'原生致命一击参数配置',oldValue:'原图配置待核对',newValue:'原图配置待核对',kind:'uncertain',direction:'unknown',note:null});}}tower.changes=tower.changes.flatMap(change=>{const outcome=classifySourceFieldChange(change,old,current,tower.category==='英雄塔');if(outcome.correction){result.parserCorrections++;result.corrections.push({...(change.identity?{identity:{...change.identity,skillId:'skillId' in change.identity?change.identity.skillId:null}}:{}),towerName:tower.towerName,field:change.field,reason:outcome.correction,oldValue:change.oldValue,newValue:change.newValue,baseline:outcome.baseline??[],current:outcome.current??[]});}result.blockedCandidates+=outcome.changes.some(c=>c.assessment==='needs_review')?1:0;return outcome.changes;});result.confirmed+=tower.changes.filter(c=>c.assessment==='confirmed_change').length;result.pending+=tower.changes.filter(c=>c.assessment==='needs_review').length;tower.status=sourceValidatedTowerStatus(tower.changes);}for(const key of ['added','removed','modified','uncertain','unchanged'] as const)report.summary[key]=report.towers.filter(t=>t.status===key).length;}return result;
}

/** Reuse the paired native-field contract; monster membership/rules stay pending. */
export function applyMonsterSourceFieldValidation(report:MonsterComparisonReport,old:SourceFieldIndex,current:SourceFieldIndex,result:SourceValidationSummary):void {
 for(const monster of report.monsters){
  const captureCandidates=monsterCaptureSourceCandidates(monster),captureUnit=monsterCaptureUnitSource(monster);
  if(captureUnit){const keys=new Set(captureCandidates.map(c=>monsterSourceFieldIdentity(c)!.fieldId));for(const source of [...old.captureBindingsForUnit?.(captureUnit)??[],...current.captureBindingsForUnit?.(captureUnit)??[]]){const fieldId=`unit.capture:${source.captureAbilityId}:${source.abilityId}:random_condition`;if(keys.has(fieldId))continue;const candidate=nativeCaptureConditionCandidate(monster,source.captureAbilityId,source.abilityId);if(candidate){captureCandidates.push(candidate);keys.add(fieldId);}}}
  const captureKeys=new Set(captureCandidates.map(c=>{const i=monsterSourceFieldIdentity(c)!;return i.entityId+':'+i.fieldId;})),discovered=new Set<string>();
  // Replace only signed capture candidates belonging to this exact producer row.
  monster.changes=monster.changes.filter(c=>{const i=monsterSourceFieldIdentity(c);return !i||!captureKeys.has(i.entityId+':'+i.fieldId);});
  for(const change of captureCandidates){
   const identity=monsterSourceFieldIdentity(change)!,key=identity.entityId+':'+identity.fieldId;if(discovered.has(key))continue;discovered.add(key);
   const ids=identity.fieldId.match(/^unit\.capture:(.{4}):(.{4}):random_condition$/u)!;
   const oldSource=old.captureBinding?.(identity.entityId,ids[2],ids[1]),newSource=current.captureBinding?.(identity.entityId,ids[2],ids[1]);
   const differs=oldSource&&newSource&&(oldSource.lower!==newSource.lower||oldSource.upper!==newSource.upper||oldSource.hit!==newSource.hit);
   if(differs||!oldSource||!newSource||change.oldValue!==change.newValue){monster.changes.push(change);if(monster.status==='unchanged')monster.status='modified';}
  }
  const unit=monsterOrdinaryUnitSource(monster),a=unit?old.unitAbilityList?.(unit):null,b=unit?current.unitAbilityList?.(unit):null;
  if(a&&b){const set=(w:FieldWitness)=>w.value===''?'':w.value.split(',').map(id=>id.trim()).sort().join(','),count=(w:FieldWitness)=>w.value===''?0:w.value.split(',').length;if(set(a)!==set(b)){const change=nativeAbilityListCandidate(monster,`${count(a)}项显式配置成员（名称待核实）`,`${count(b)}项显式配置成员（名称待核实）`);if(change){monster.changes.push(change);if(monster.status==='unchanged')monster.status='modified';}}}
  monster.changes=monster.changes.flatMap((change):MonsterFieldChange[]=>{
   const identity=monsterSourceFieldIdentity(change);
   if(!identity){result.pending++;result.blockedCandidates++;const {sourceProof:unusedProof,identity:unusedIdentity,...unverified}=change;return [{...unverified,assessment:'needs_review' as const,note:change.note??'缺少双方同一原始单位字段的独立定位；出场、驯化、技能和新增删除候选保留，不能只凭解析输出确认。'}];}
   const candidate:PlayerFieldChange={...change,identity:{...identity,skillId:null},scope:'塔',skillName:null,kind:'modified',direction:'unknown',note:change.note??null};
   const outcome=classifySourceFieldChange(candidate,old,current,false);
   if(outcome.correction){result.parserCorrections++;result.corrections.push({identity:candidate.identity,towerName:monster.monsterName,field:change.field,reason:outcome.correction,oldValue:change.oldValue,newValue:change.newValue,baseline:outcome.baseline??[],current:outcome.current??[]});}
   return outcome.changes.map(c=>{
    const confirmed=c.assessment==='confirmed_change';if(confirmed)result.confirmed++;else{result.pending++;result.blockedCandidates++;}
    return {...change,identity:{...identity},field:confirmed?c.field+(c.sourceProof?.configuredAbility?'（原始能力配置）':c.sourceProof?.scope==='map_text'?'（原图类别说明）':c.sourceProof?.scope==='script_declaration'?'':'（原始单位配置）'):c.field,oldValue:c.oldValue,newValue:c.newValue,assessment:c.assessment,note:confirmed?(c.note?c.note+'；':'')+'双方原始字段已核对；实际出场、驯化、技能执行和最终效果仍需独立证明。':c.note??undefined,...(c.sourceProof?{sourceProof:c.sourceProof,runtimeEffectState:'unknown' as const}:{})};
   });
  });
  if(monster.status==='modified'&&!monster.changes.length)monster.status='unchanged';
 }
 report.summary.modified=report.monsters.filter(m=>m.status==='modified'&&!m.key.startsWith('monster-rule-')).length;
 report.summary.ruleModified=report.monsters.filter(m=>m.status==='modified'&&m.key.startsWith('monster-rule-')).length;
 report.summary.unchanged=report.monsters.filter(m=>m.status==='unchanged').length;
}
