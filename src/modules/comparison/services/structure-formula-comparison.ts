import type {SourceChangeReconciliation} from './source-change-reconciliation.js';
import type {PlayerFieldChange,SourceValidationSummary} from '../types/comparison.js';
function argumentsOf(source:string,name:string):string[]|null{
 const start=source.indexOf(name+' (');if(start<0)return null;let depth=0,part='';const args:string[]=[];
 for(const token of source.slice(start+name.length+2).trim().split(/\s+/u)){if(token==='('){depth++;part+=' ( ';}else if(token===')'){if(!depth){args.push(part.trim());return args;}depth--;part+=' ) ';}else if(token===','&&!depth){args.push(part.trim());part='';}else part+=token+' ';}return null;
}
/** Player formula from actual native operands, never tooltip text or old output.
 * Unsupported operands/actor combinations remain unproven. */
export function readableDamageFormula(statement:string):string|null{
 const spec=statement.includes('UnitDamagePointLoc (')?{name:'UnitDamagePointLoc',index:4}:statement.includes('UnitDamageTarget (')?{name:'UnitDamageTarget',index:2}:null;
 if(!spec)return null;const args=argumentsOf(statement,spec.name);if(!args?.[spec.index])return null;
 let expression=args[spec.index].replace(/\s+/gu,' '),actor:string|undefined;
 const attributes:Record<string,string>={Str:'力量',Agi:'敏捷',Int:'智力'};
 const native=/GetHero(Str|Agi|Int) \( ([^,()]+) , (true|false) \)/gu;
 expression=expression.replace(native,(_,attribute:string,unit:string,bonus:string)=>{if(actor&&actor!==unit.trim())return '@unsupported_actor';actor=unit.trim();return (bonus==='false'?'基础':'总')+attributes[attribute];});
 expression=expression.replace(/GetHeroStatBJ \( bj_HEROSTAT_(STR|AGI|INT) , ([^,()]+) , (true|false) \)/gu,(_,attribute:string,unit:string,bonus:string)=>{if(actor&&actor!==unit.trim())return '@unsupported_actor';actor=unit.trim();return (bonus==='false'?'基础':'总')+({STR:'力量',AGI:'敏捷',INT:'智力'} as Record<string,string>)[attribute];});
 for(let i=0;i<8;i++){const next=expression.replace(/I2R \( ([^()]+) \)/gu,'$1');if(next===expression)break;expression=next;}
 // Any unresolved symbol, function or cast prevents a player formula assertion.
 if(/[A-Za-z_@:$]/u.test(expression)||!actor)return null;
 expression=expression.replace(/(\d+)\s+[.]\s*(\d+)/gu,'$1.$2').replace(/(\d+)\s+[.]/gu,'$1').replace(/\*/gu,'×').replace(/\//gu,'÷').replace(/\s+/gu,' ').trim();
 // Canonical square-over-divisor form only for explicitly real-valued operands.
 // Integer division is intentionally not reassociated.
 if(/I2R\s+\(/u.test(args[spec.index]))expression=expression.replace(/^(基础|总)(敏捷|力量|智力) × \( \1\2 ÷ (\d+(?:\.\d+)?) \)$/u,'($1$2 × $1$2) ÷ $3');
 return expression;
}
export function applyLocatedFormulaChanges(towers:Array<{towerName?:string;changes:PlayerFieldChange[]}>,source:SourceChangeReconciliation,validation:SourceValidationSummary|undefined){
 if(!source.inventoryVerified||!source.scriptLocators||source.scriptLocators.issues.length)return;
 const member=source.members.find(m=>m.member==='war3map.j');if(!member?.oldHash||!member.newHash)return;
 for(const tower of towers)for(const change of tower.changes){
  if(change.assessment!=='needs_review'||change.identity?.fieldId!=='damage')continue;
  const sources=change.identity.sources??[],oldLines=new Set(sources.filter(s=>s.side==='baseline'&&s.sourceType==='reviewed_script_calculation'&&s.sourceFile==='war3map.j').map(s=>Number(s.sourceLine)));
  const newLines=new Set(sources.filter(s=>s.side==='current'&&s.sourceType==='reviewed_script_calculation'&&s.sourceFile==='war3map.j').map(s=>Number(s.sourceLine)));
  const matches=source.scriptLocators.changedStatements.filter(c=>oldLines.has(c.oldLine)||newLines.has(c.newLine)),pairs=matches.map(c=>({c,old:readableDamageFormula(c.oldStatement),now:readableDamageFormula(c.newStatement)}));
  if(!pairs.length){
   const oldSourceLines=[...oldLines],newSourceLines=[...newLines],functions=source.scriptLocators.equivalentFunctions;
   const paired=functions.filter(f=>oldSourceLines.some(line=>line>=f.oldStart&&line<=f.oldEnd)&&newSourceLines.some(line=>line>=f.newStart&&line<=f.newEnd));
   const covered=oldSourceLines.length>0&&newSourceLines.length>0
    &&oldSourceLines.every(line=>paired.some(f=>line>=f.oldStart&&line<=f.oldEnd))
    &&newSourceLines.every(line=>paired.some(f=>line>=f.newStart&&line<=f.newEnd));
   if(covered){
    // Function/callee/global-write equivalence does not cover an incoming
    // trigger registration, invocation owner or a different runtime branch.
    // Preserve the object-level candidate instead of treating that gap as closed.
    change.kind='uncertain';change.direction='unknown';
    change.note='已定位的原图计算程序等价，但尚未取得双侧触发、调用归属与完整输入证明。长短表达差异不计为已确认地图变化，候选仍待核实。';
   }
   continue;
  }
  if(!pairs.length||pairs.some(p=>!p.old||!p.now)||new Set(pairs.map(p=>p.old)).size!==1||new Set(pairs.map(p=>p.now)).size!==1)continue;
  // All literal differences in the located source region must belong to these
  // actual damage expressions; unrelated conditions are not silently folded in.
  if(pairs.some(p=>p.c.changedLiterals.some(l=>!p.old!.includes(l.oldValue)||!p.now!.includes(l.newValue))))continue;
  change.oldValue=pairs[0].old!;change.newValue=pairs[0].now!;change.field='伤害计算式（护甲结算前）';change.kind='modified';change.assessment='confirmed_change';change.direction='unknown';change.note='双方实际脚本的计算式已核实；函数及符号配对、调用位置保留。最终游戏伤害仍受条件和结算影响。';
  const witness=(side:'baseline'|'current')=>pairs.map(({c,old,now})=>({mapSha256:side==='baseline'?source.baselineSha256:source.currentSha256,member:'war3map.j',memberSha256:side==='baseline'?member.oldHash!:member.newHash!,objectId:change.identity!.skillId!,field:'native_damage_operand',value:side==='baseline'?old!:now!,line:side==='baseline'?c.oldLine:c.newLine,binding:c.oldFunction+'→'+c.newFunction}));
  change.sourceProof={scope:'mechanic_formula',baseline:witness('baseline'),current:witness('current'),runtimeEffect:'unknown'};
  if(validation){validation.confirmed++;validation.pending--;validation.blockedCandidates--;}
 }
}
