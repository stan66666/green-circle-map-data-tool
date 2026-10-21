/** Native file families scope raw IDs and player labels; unknown schemas stay unknown. */
/** Canonical decimal text, with no binary Number rounding or unit stripping. */
function decimalKey(value:string):string|null{
 const m=value.trim().match(/^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/iu);if(!m)return null;
 const exponent=Number(m[4]??0);if(!Number.isSafeInteger(exponent)||Math.abs(exponent)>10000)return null;
 let digits=(m[2]+(m[3]??'')).replace(/^0+/u,''),scale=exponent-(m[3]?.length??0);
 if(!digits)return m[1]==='-'?'-0':'0';
 while(digits.endsWith('0')){digits=digits.slice(0,-1);scale++;}
 return (m[1]==='-'?'-':'')+digits+'e'+scale;
}
export function exactSourceDecimalEqual(a:string,b:string):boolean{const key=decimalKey(a);return key!==null&&key===decimalKey(b);}
export function isNumericSourceField(member:string,field:string):boolean{
 const leaf=member.replace(/\\/gu,'/').split('/').at(-1)?.toLowerCase();
 const fields:Record<string,RegExp>={
  'unitbalance.slk':/^(?:HP|def|defUp|spd|level|manaN|mana0|regenHP|regenMana|minSpd|maxSpd|goldcost|lumbercost|bldtm)$/u,
  'unitdata.slk':/^(?:level|spd)$/u,
  'unitweapons.slk':/^(?:cool|Farea|Harea|Qarea|dmgplus|dice|sides|rangeN|dmgpt|backSw)[12]$/u,
  'abilitydata.slk':/^(?:levels|(?:Cool|Cost|Area|Rng|HeroDur|Dur)\d+)$/u,
  'war3map.w3a':/^(?:levels|(?:Cool|Cost|Area|Rng|HeroDur|Dur)\d+)$/u,
 };
 return Boolean(leaf&&fields[leaf]?.test(field)&&(leaf==='war3map.w3a'||member.replace(/\\/gu,'/').toLowerCase().startsWith('units/')));
}
export function sameSourceFieldValue(a:{member:string;field:string;value:string;float32Bits?:string},b:{member:string;field:string;value:string;float32Bits?:string}):boolean{
 return a.member===b.member&&a.field===b.field&&(!a.float32Bits||!b.float32Bits||a.float32Bits===b.float32Bits)&&
  (a.value===b.value||isNumericSourceField(a.member,a.field)&&exactSourceDecimalEqual(a.value,b.value));
}
export function sourceObjectFamily(member:string):'unit'|'ability'|'upgrade'|'item'|'map'|null{
 const name=member.replace(/\\/gu,'/').toLowerCase();if(name==='war3map.w3i')return 'map';if(!name.startsWith('units/'))return null;
 const leaf=name.split('/').at(-1)!;
 if(/(?:unit(?:weapons|balance|data|ui|abilities)[.]slk|unitstrings[.]txt)$/u.test(leaf))return 'unit';
 if(/(?:abilitydata[.]slk|abilitystrings[.]txt)$/u.test(leaf))return 'ability';
 if(/(?:upgradedata[.]slk|upgradestrings[.]txt)$/u.test(leaf))return 'upgrade';
 if(/(?:itemdata[.]slk|itemstrings[.]txt)$/u.test(leaf))return 'item';return null;
}
const labels:Record<string,string>={cool1:'攻击间隔（攻击1）',cool2:'攻击间隔（攻击2）',weapTp1:'武器配置（攻击1）',weapTp2:'武器配置（攻击2）',atkType1:'攻击类型（攻击1）',atkType2:'攻击类型（攻击2）',HP:'生命值',def:'护甲',spd:'移动速度',Farea1:'全额溅射范围（攻击1）',Harea1:'半额溅射范围（攻击1）',Qarea1:'四分之一溅射范围（攻击1）',Hotkey:'快捷键',mapName:'地图名称',description:'地图说明',loadingText:'载入说明及更新公告',loadingTitle:'载入标题',loadingSubtitle:'载入副标题',saveCount:'地图保存次数',editorVersion:'编辑器版本',Name:'名称',Tip:'提示文本',Ubertip:'详细说明'};
const numericLabels:Record<string,string>={dmgplus:'攻击伤害配置值',dice:'伤害骰数',sides:'伤害骰面数',rangeN:'攻击距离',dmgpt:'攻击伤害时点',backSw:'攻击后摇',defUp:'护甲增量配置值',manaN:'魔法上限',mana0:'初始魔法',regenHP:'生命恢复',regenMana:'魔法恢复',minSpd:'最低移动速度',maxSpd:'最高移动速度',goldcost:'金币费用',lumbercost:'木材费用',bldtm:'建造时间',Cool:'技能冷却',Cost:'魔法消耗',Area:'作用范围',Rng:'施法距离',HeroDur:'英雄持续时间',Dur:'持续时间'};
export function playerSourceFieldLabel(member:string,field:string):string|null{
 const family=sourceObjectFamily(member),leaf=member.replace(/\\/gu,'/').split('/').at(-1)?.toLowerCase();
 const strings=family!==null&&/strings[.]txt$/iu.test(member);
 const allowed=family==='map'?new Set(['mapName','description','loadingText','loadingTitle','loadingSubtitle']):strings?new Set(['Name','Tip','Ubertip','Hotkey']):leaf==='unitweapons.slk'?new Set(['cool','weapTp','atkType','Farea','Harea','Qarea','dmgplus','dice','sides','rangeN','dmgpt','backSw']):leaf==='unitbalance.slk'?new Set(['HP','def','spd','defUp','manaN','mana0','regenHP','regenMana','minSpd','maxSpd','goldcost','lumbercost','bldtm']):leaf==='abilitydata.slk'?new Set(['Cool','Cost','Area','Rng','HeroDur','Dur']):new Set<string>();
 if(!family||!allowed.has(field)&&!allowed.has(field.replace(/\d+$/u,'')))return null;
 if(labels[field])return labels[field];
 if(numericLabels[field])return numericLabels[field];
 const m=field.match(/^([A-Za-z]+)(\d+)$/u),name=m&&numericLabels[m[1]];
 return name?`${name}（${['Cool','Cost','Area','Rng','HeroDur','Dur'].includes(m![1])?m![2]+'级':'攻击'+m![2]}）`:null;
}
