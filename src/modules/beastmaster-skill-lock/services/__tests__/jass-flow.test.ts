import { loadPrivateMapFixture } from '../../../../test/private-environment-inputs.js';
import vm from 'node:vm';
import { buildBeastmasterScriptPatch, applyBeastmasterScriptPatch, beastmasterNativeDeclaration } from '../jass-patch.js';


// Bounded replay of the actual verified BOn text. No hand-written copy of its branches.
function translated(body: Buffer) {
  return body.toString('utf8').split(/\r?\n/).slice(1, -1).map((line) => {
    const parts = line.split(/("(?:[^"\\]|\\.)*")/g);
    line = parts.map((part, index) => index % 2 ? part : part.replace(/\$([0-9A-F]+)/g, '0x$1')
      .replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\b/g, '!')).join('');
    if (line.startsWith('local ')) return line.replace(/^local (integer|boolean) /, 'let ') + ';';
    if (line.startsWith('if ')) return `if (${line.slice(3, -5)}) {`;
    if (line === 'else') return '} else {';
    if (line === 'endif') return '}';
    if (/^(set|call) /.test(line)) return line.slice(line.indexOf(' ') + 1) + ';';
    throw new Error(`Unsupported BOn replay statement: ${line}`);
  }).join('\n');
}
interface Input { enabled: boolean; first: number; second: number; extra?: boolean; unit?: number; ability?: number;
  targetType?: number; slot?: number; researched?: boolean; manaPaid?: boolean; retained?: boolean }
function replay(body: Buffer, input: Input) {
  const calls: unknown[][] = [], random: unknown[][] = [], abilities: number[] = [], checks: number[][] = [];
  let draws = 0;
  const context: Record<string, unknown> = {
    Iy: { 1: input.manaPaid ? 1 : 0 }, Lw: { 1: input.researched ? 1 : 0 }, Ix: {}, IP: 0, dS: null,
    IN: input.slot && input.slot > 1 ? 1 : 0, IL: input.slot && input.slot > 2 ? 1 : 0, IM: input.slot === 4 ? 1 : 0,
    IX: 0, IW: 0, IV: 0, UNIT_STATE_MANA: 100,
    GetTriggerPlayer: () => 1, GetConvertedPlayerId: (player: number) => player, GetTriggerUnit: () => 10,
    GetSpellTargetUnit: () => 20, GetOwningPlayer: () => 1, GetUnitLoc: () => 'location', GetUnitStateSwap: () => 100,
    GetUnitTypeId: (unit: number) => unit === 10 ? input.unit ?? 0x6e30364e : input.targetType ?? 0x68303030,
    GetSpellAbilityId: () => input.ability ?? 0x41304d4e, GetPlayerTechCountSimple: () => 1,
    GetUnitAbilityLevelSwapped: () => input.retained ? 1 : 0,
    GetRandomInt: (minimum: number, maximum: number) => {
      const result = maximum === 18 ? draws++ === 0 ? input.first : input.second : maximum === 50 ? input.extra === false ? 3 : 2 : maximum === 4 ? 1 : minimum;
      random.push([minimum, maximum, result]); return result;
    },
    BMSLGuardV1: (site: number, result: number) => {
      checks.push([site, result]); return input.enabled && Math.abs(site) <= 2 && Math.abs(site) >= 1;
    },
    UnitAddAbilityBJ: (ability: number, target: number) => { abilities.push(ability); calls.push(['ability', ability, target]); return true; },
  };
  for (const name of ['DoNothing', 'SetUnitManaBJ', 'SetPlayerTechResearchedSwap', 'DisplayTimedTextToPlayer', 'SetUnitOwner', 'SetUnitVertexColor', 'SetUnitUserData']) {
    context[name] = (...args: unknown[]) => { calls.push([name, ...args]); };
  }
  vm.runInNewContext(translated(body), context, { timeout: 1000 });
  const variables = Object.fromEntries(['Iy', 'Lw', 'Ix', 'IP', 'dS', 'IN', 'IL', 'IM', 'IX', 'IW', 'IV'].map((name) => [name, context[name]]));
  return { calls, random, abilities, variables, checks };
}
const expectedPool = [0x41304d52, 0x41304d4c, 0x41304a4e, 0x41304d4b, 0x41305047, 0x41304d55,
  0x41304d59, 0x41304d4d, 0x41304d56, 0x41304d57, 0x4130314b, 0x41304e31, 0x41304b39, 0x41303551,
  0x41305237, 0x4130534f, 0x41305537, 0x41304d54];

describe.each(['reference','current'] as const)('%s 真实兽王 JASS 行为回放', (name) => {
  const { source, evidence } = loadPrivateMapFixture(name);
  const patch=buildBeastmasterScriptPatch(source,evidence);
  it('仅改变 BOn 与独立 native 声明，其它塔/随机函数字节保持原样', () => {
    const memory = applyBeastmasterScriptPatch(source, patch);
    const reverted = memory.toString('utf8').replace(patch.replacementFunction.toString('utf8'), patch.originalFunction.toString('utf8'))
      .replace('\r\n' + beastmasterNativeDeclaration, '');
    expect(Buffer.from(reverted).equals(source)).toBe(true);
    const rng = (body: Buffer) => [...body.toString().matchAll(/GetRandomInt\([^\n]*?\)/g)].map((match) => match[0]);
    expect(rng(patch.replacementFunction)).toEqual(rng(patch.originalFunction));
  });
  it('补丁生成之后脚本发生变化就拒绝应用', () => {
    const changed=Buffer.from(source); changed[changed.length-1]^=1;
    expect(() => applyBeastmasterScriptPatch(changed,patch)).toThrow('SCRIPT_HASH_MISMATCH');
    expect(() => buildBeastmasterScriptPatch(Buffer.from(source.toString().replaceAll('GetSpellAbilityId()==$41304D4E','GetSpellAbilityId()==$41304E46')),evidence)).toThrow('CAPTURE_TRIGGER_ACTION');
  });
  it.each(Array.from({ length: 18 }, (_, n) => n + 1))('OFF 保留原第 %i 项、第二次随机、全部状态及副作用', (first) => {
    const input = { enabled: false, first, second: 19 - first };
    const original = replay(patch.originalFunction, input), off = replay(patch.replacementFunction, input);
    expect(off.abilities[0]).toBe(expectedPool[first - 1]);
    expect({ ...off, checks: [] }).toEqual({ ...original, checks: [] });
  });
  it.each(Array.from({ length: 18 }, (_, n) => n + 1))('ON 将两处第 %i 项结果替换为点金术，保留 RNG/后续状态', (first) => {
    const input = { enabled: true, first, second: 19 - first };
    const original = replay(patch.originalFunction, input), on = replay(patch.replacementFunction, input);
    expect(on.random).toEqual(original.random); expect(on.variables).toEqual(original.variables);
    expect(on.checks).toEqual([[1, first], [-1, 16], [2, 19 - first], [-2, 16]]);
    expect(on.abilities.filter((id) => id === 0x4130534f)).toHaveLength(2);
    expect(on.abilities.filter((id) => id === 0x41304d59)).toHaveLength(first === 7 || first === 12 ? 1 : 0);
    expect(on.abilities.filter((id) => id === 0x41304d5a)).toHaveLength(first === 7 || first === 12 ? 1 : 0);
    const meaningful = (calls: unknown[][]) => calls.filter((call) => !['ability', 'DisplayTimedTextToPlayer'].includes(String(call[0])));
    expect(meaningful(on.calls)).toEqual(meaningful(original.calls));
    const tail = (calls: unknown[][]) => calls.slice(calls.findIndex((call) => call[0] === 'SetUnitOwner'));
    expect(tail(on.calls)).toEqual(tail(original.calls));
  });
  it.each([0x68303937, 0x6e30364e, 0x6e303654])('单位 %i 必须同时满足 A0MN 才命中', (unit) => {
    const input = { enabled: true, first: 7, second: 14, unit, ability: 0x41304e46 };
    const original = replay(patch.originalFunction, input), on = replay(patch.replacementFunction, input);
    expect(on).toEqual(original); expect(on.checks).toEqual([]);
  });
  it('其它塔即使用 A0MN 也完全保持原流程', () => {
    const input = { enabled: true, first: 7, second: 11, unit: 0x68303937 };
    expect(replay(patch.replacementFunction, input)).toEqual(replay(patch.originalFunction, input));
  });
  it.each([0x68303758, 0x756e6563, 0x65303037, 0x68303030])('目标类型 %i 的条件能力与后续天赋/槽位保留', (targetType) => {
    for (const slot of [1, 2, 3, 4]) for (const researched of [false, true]) {
      const input = { enabled: true, first: 7, second: 7, targetType, slot, researched, retained: true, manaPaid: true };
      const original = replay(patch.originalFunction, input), on = replay(patch.replacementFunction, input);
      expect(on.random).toEqual(original.random); expect(on.variables).toEqual(original.variables);
      const tail = (calls: unknown[][]) => calls.slice(calls.findIndex((call) => call[0] === 'SetUnitOwner'));
      expect(tail(on.calls)).toEqual(tail(original.calls));
    }
  });
  it('没有第二次抽取时不人为增加第二次技能；关闭后回到原结果', () => {
    const input = { enabled: true, first: 8, second: 9, extra: false, unit: 0x6e303654 };
    expect(replay(patch.replacementFunction, input).checks).toEqual([[1, 8], [-1, 16]]);
    const off = { ...input, enabled: false };
    expect({ ...replay(patch.replacementFunction, off), checks: [] }).toEqual({ ...replay(patch.originalFunction, off), checks: [] });
  });
  it('覆盖两次抽取的全部 324 个结果组合', () => {
    for (let first = 1; first <= 18; first++) for (let second = 1; second <= 18; second++) {
      const input = { enabled: true, first, second, researched: true };
      const original = replay(patch.originalFunction, input), on = replay(patch.replacementFunction, input);
      expect(on.random).toEqual(original.random); expect(on.variables).toEqual(original.variables);
      expect(on.abilities.filter((ability) => ability === 0x4130534f)).toHaveLength(2);
      const auxiliaryCount = Number(first === 7) + Number(second === 7);
      expect(on.abilities.filter((ability) => ability === 0x41304d59)).toHaveLength(auxiliaryCount);
      expect(on.abilities.filter((ability) => ability === 0x41304d5a)).toHaveLength(auxiliaryCount);
    }
  });
});
