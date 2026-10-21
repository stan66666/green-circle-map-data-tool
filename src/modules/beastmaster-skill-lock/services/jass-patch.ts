import { createHash } from 'node:crypto';
export const beastmasterNativeDeclaration = 'native BMSLGuardV1 takes integer site, integer result returns boolean';
export const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
export interface BeastmasterMapEvidence {
  beastmasterIds: string[]; captureAbilityId: string; alchemySkillId: string; auxiliaryAbilityIds: string[];
  auxiliaryAbilityNames?: Record<string, string>;
}
// Reference evidence is for the original verified fixture; actual map loads supply their own object evidence.
export const referenceMapEvidence: BeastmasterMapEvidence = { beastmasterIds: ['n06N','n06T'], captureAbilityId: 'A0MN',
  alchemySkillId: 'A0SO', auxiliaryAbilityIds: ['A0MY','A0MZ'] };
export interface BeastmasterScriptPatch {
  originalFunction: Buffer; replacementFunction: Buffer; originalFunctionHash: string; replacementFunctionHash: string;
  scriptSha256: string; functionName: string; conditionName: string; registrationName: string;
  resultVariable: string; poolSize: number; resultIndex: number; auxiliaryIndex: number; auxiliaryAbilityIds: string[];
  beastmasterIds: string[]; captureAbilityId: string; alchemySkillId: string;
  sites: {site: number; sourceLine: number}[]; pool: {index: number; abilityIds: string[]}[];
}
export const rawcodeValue = (id: string): number => {
  if (!/^[A-Za-z0-9]{4}$/.test(id)) throw new Error('INVALID_OBJECT_RAWCODE');
  return Buffer.from(id, 'ascii').readUInt32BE();
};
const literal = (id: string) => '$' + rawcodeValue(id).toString(16).toUpperCase();
const literalId = (value: string) => value.startsWith('$') ? Buffer.from(value.slice(1).padStart(8,'0'),'hex').toString('ascii') : value.slice(1,-1);
const identifier = '[A-Za-z_][A-Za-z0-9_]*';
const raw = "(?:\\$[0-9A-Fa-f]{8}|'[A-Za-z0-9]{4}')";
function functions(text: string) {
  return [...text.matchAll(new RegExp(`^function (${identifier}) takes nothing returns (nothing|boolean)\\r?\\n[\\s\\S]*?^endfunction`, 'gm'))]
    .map((m) => ({ name: m[1], returnType: m[2], body: m[0], offset: m.index! }));
}
/** Resolve the action through the capture condition and trigger registration, then validate both complete pools. */
export function buildBeastmasterScriptPatch(source: Buffer, evidence = referenceMapEvidence): BeastmasterScriptPatch {
  const text = source.toString('utf8');
  if (text.includes('BMSLGuardV1') || text.includes('BMSLOriginal') || text.includes('BMSLApplied')) throw new Error('SCRIPT_SYMBOL_COLLISION');
  if (evidence.beastmasterIds.length !== 2 || new Set(evidence.beastmasterIds).size !== 2) throw new Error('BEASTMASTER_OBJECT_RELATION_MISSING');
  for (const id of [...evidence.beastmasterIds,evidence.captureAbilityId,evidence.alchemySkillId]) rawcodeValue(id);
  const all = functions(text), capture = literal(evidence.captureAbilityId);
  const conditions = all.filter((f) => f.returnType === 'boolean' && f.body.includes(`GetSpellAbilityId()==${capture}`) && f.body.includes('GetSpellTargetUnit()'));
  const candidates = all.flatMap((registration) => conditions.flatMap((condition) => {
    const trigger = registration.body.match(new RegExp(`call TriggerAddCondition\\((${identifier}),Condition\\(function ${condition.name}\\)\\)`))?.[1];
    if (!trigger || !registration.body.includes(`TriggerRegisterAnyUnitEventBJ(${trigger},EVENT_PLAYER_UNIT_SPELL_EFFECT)`)) return [];
    const actionName = registration.body.match(new RegExp(`call TriggerAddAction\\(${trigger},function (${identifier})\\)`))?.[1];
    const action = all.find((f) => f.name === actionName && f.returnType === 'nothing');
    if (!action || !action.body.includes('call SetUnitOwner(GetSpellTargetUnit(),GetTriggerPlayer(),true)') ||
        !action.body.includes('GetUnitAbilityLevelSwapped(')) return [];
    // Temporary target variables are allowed only outside the three user-data-marked pet slots.
    const petSlots = [...action.body.matchAll(new RegExp(`^set (${identifier})=GetSpellTargetUnit\\(\\)\\r?$`, 'gm'))]
      .filter((m) => action.body.includes(`call SetUnitUserData(${m[1]},1)`));
    if (petSlots.length !== 3 || !petSlots.every((m) => action.body.includes(`call SetUnitUserData(${m[1]},1)`))) return [];
    return [{ action, condition, registration }];
  }));
  if (candidates.length !== 1) throw new Error('CAPTURE_TRIGGER_ACTION_AND_STATE_FLOW_NOT_UNIQUE');
  const {action,condition,registration} = candidates[0];
  // The two named tower objects must be linked by the original construction/replacement code.
  if (!all.some((f) => f.body.includes('GetConstructedStructure()') && evidence.beastmasterIds.every((id) => f.body.includes(literal(id))))) {
    throw new Error('BEASTMASTER_TRANSFORMATION_RELATION_MISSING');
  }
  const original = action.body, lines = original.split(/\r?\n/), newline = original.includes('\r\n') ? '\r\n' : '\n';
  // Both verified compiler forms yield 1..poolSize. Keep the original RNG expressions verbatim.
  const rolls = [...original.matchAll(new RegExp(`^set (${identifier})=(?:GetRandomInt\\(1,(\\d+)\\)|1\\+ModuloInteger\\(GetRandomInt\\(0,15299\\)\\+GetRandomInt\\(0,15299\\),(\\d+)\\))\\r?$`, 'gm'))]
    .map((m) => ({ variable: m[1], size: m[2] ?? m[3] }));
  if (rolls.length !== 2 || rolls[0].variable !== rolls[1].variable || rolls[0].size !== rolls[1].size) throw new Error('RANDOM_RESULT_SITES_MISMATCH');
  const variable = rolls[0].variable, size = Number(rolls[0].size);
  if (size < 2 || size > 128) throw new Error('RANDOM_POOL_RANGE_UNSUPPORTED');
  const starts = lines.flatMap((line,index) => line === `if ${variable}==1 then` ? [index] : []);
  if (starts.length !== 2) throw new Error('FINAL_RESULT_LOCATIONS_NOT_UNIQUE');
  const ends: number[] = [], pools: {index: number; abilityIds: string[]}[][] = [];
  for (const start of starts) {
    let cursor=start; const pool: {index: number; abilityIds: string[]}[]=[];
    for (let index=1;index<=size;index++) {
      if (lines[cursor++] !== `if ${variable}==${index} then`) throw new Error('POOL_BRANCH_ORDER_OR_CONDITION_UNSUPPORTED');
      const ids:string[]=[];
      while (true) {
        const m=lines[cursor]?.match(new RegExp(`^call UnitAddAbilityBJ\\((${raw}),GetSpellTargetUnit\\(\\)\\)$`));
        if (!m) break; ids.push(literalId(m[1])); cursor++;
      }
      if (ids.length < 1 || ids.length > 2 || !/^call DisplayTimedTextToPlayer\(GetOwningPlayer\(GetTriggerUnit\(\)\),/.test(lines[cursor++] ?? '')) throw new Error('POOL_APPLICATION_OR_PROMPT_UNSUPPORTED');
      pool.push({index,abilityIds:ids});
      if (lines[cursor++] !== 'else') throw new Error('POOL_BRANCH_TAIL_UNSUPPORTED');
    }
    // Compiler versions emit either an empty else or DoNothing in the unreachable default.
    if (lines[cursor] === 'call DoNothing()') cursor++;
    for (let i=0;i<size;i++) if (lines[cursor++] !== 'endif') throw new Error('POOL_SCOPE_OR_BALANCE_UNSUPPORTED');
    pools.push(pool); ends.push(cursor-1);
  }
  if (JSON.stringify(pools[0]) !== JSON.stringify(pools[1])) throw new Error('TWO_RANDOM_POOLS_CONFLICT');
  const pool=pools[0], alchemy=pool.filter((p) => p.abilityIds.includes(evidence.alchemySkillId));
  if (alchemy.length !== 1 || alchemy[0].abilityIds.length !== 1) throw new Error('ALCHEMY_RESULT_NOT_UNIQUE');
  const auxiliaries=pool.filter((p) => p.abilityIds.length === 2);
  if (auxiliaries.length !== 1 || !auxiliaries[0].abilityIds.every((id) => evidence.auxiliaryAbilityIds.includes(id))) throw new Error('AUXILIARY_BRANCH_SEMANTICS_UNSUPPORTED');
  const aux=auxiliaries[0];
  if (evidence.auxiliaryAbilityNames && new Set(aux.abilityIds.map((id) => evidence.auxiliaryAbilityNames![id])).size !== 2) throw new Error('AUXILIARY_ATTACK_AND_SPEED_CONFLICT');
  const before=new Map<number,string[]>(), after=new Map<number,string[]>();
  starts.forEach((start,offset) => {
    const site=offset+1;
    before.set(start,[`set BMSLOriginal=${variable}`,
      `set BMSLApplied=(${evidence.beastmasterIds.map((id) => `GetUnitTypeId(GetTriggerUnit())==${literal(id)}`).join(' or ')}) and GetSpellAbilityId()==${capture} and BMSLGuardV1(${site},${variable})`,
      'if BMSLApplied then',`if ${variable}==${aux.index} then`,...aux.abilityIds.map((id) => `call UnitAddAbilityBJ(${literal(id)},GetSpellTargetUnit())`),
      'endif',`set ${variable}=${alchemy[0].index}`,'endif']);
    after.set(ends[offset],['if BMSLApplied then',`call BMSLGuardV1(-${site},${variable})`,`set ${variable}=BMSLOriginal`,'endif']);
  });
  const replacement=lines.flatMap((line,index) => [...(before.get(index) ?? []),line,
    ...(index===0?['local integer BMSLOriginal=0','local boolean BMSLApplied=false']:[]),...(after.get(index) ?? [])]).join(newline);
  const originalFunction=Buffer.from(original),replacementFunction=Buffer.from(replacement);
  return {originalFunction,replacementFunction,originalFunctionHash:sha256(originalFunction),replacementFunctionHash:sha256(replacementFunction),
    scriptSha256:sha256(source),functionName:action.name,conditionName:condition.name,registrationName:registration.name,resultVariable:variable,
    beastmasterIds:[...evidence.beastmasterIds],captureAbilityId:evidence.captureAbilityId,alchemySkillId:evidence.alchemySkillId,
    poolSize:size,resultIndex:alchemy[0].index,auxiliaryIndex:aux.index,auxiliaryAbilityIds:aux.abilityIds,
    sites:starts.map((start,index) => ({site:index+1,sourceLine:text.slice(0,action.offset).split(/\r?\n/).length+start})),pool};
}
export function applyBeastmasterScriptPatch(source: Buffer, patch: BeastmasterScriptPatch): Buffer {
  if (sha256(source) !== patch.scriptSha256) throw new Error('SCRIPT_HASH_MISMATCH');
  const position=source.indexOf(patch.originalFunction);
  if (position<0 || source.indexOf(patch.originalFunction,position+1)>=0) throw new Error('FUNCTION_MATCH_FAILED');
  const replaced=Buffer.concat([source.subarray(0,position),patch.replacementFunction,source.subarray(position+patch.originalFunction.length)]);
  const marker=Buffer.from('endglobals'),globalPosition=replaced.indexOf(marker);
  if (globalPosition<0 || replaced.indexOf(marker,globalPosition+1)>=0) throw new Error('GLOBALS_END_NOT_UNIQUE');
  const insertion=globalPosition+marker.length,newline=source.includes(Buffer.from('\r\n'))?'\r\n':'\n';
  return Buffer.concat([replaced.subarray(0,insertion),Buffer.from(newline+beastmasterNativeDeclaration),replaced.subarray(insertion)]);
}
