import type {
  ActualMapEvidenceDocument,
  ActualSkillEvidence,
  ActualTowerEvidence,
  InternalPlayerProfileDocument,
  MapArtifactCompleteness,
  MapArtifactManifest,
} from '../types/map-artifact.js';
import type {
  ComparisonChangeKind,
  PlayerFieldIdentity,
  PlayerFieldChange,
  PlayerTowerCategory,
  PlayerTowerComparison,
  TowerComparisonReport,
  TowerComparisonStatus,
} from '../types/comparison.js';
import { classifyChangeDirection } from '../utils/change-magnitude.js';
import { assessDataChange, assessmentNotes } from '../utils/change-assessment.js';
import { deduplicateComparisonChanges } from '../utils/comparison-change-deduplication.js';
import { compareOperand, isScriptAliasValue } from '../utils/script-semantic-comparison.js';
import { aggregateSemanticChanges } from '../utils/comparison-semantic-aggregation.js';

const UNKNOWN = '未找到';
const UNCERTAIN = '当前无法确认';
const sourceTowerUnits=new WeakMap<object,string>();
export function sourceTowerUnit(tower:object){return sourceTowerUnits.get(tower)??null;}

interface BuildComparisonInput {
  baselineLabel: string;
  currentLabel: string;
  baselineManifest: MapArtifactManifest;
  currentManifest: MapArtifactManifest;
  baselineProfiles: InternalPlayerProfileDocument;
  currentProfiles: InternalPlayerProfileDocument;
  baselineEvidence: ActualMapEvidenceDocument;
  currentEvidence: ActualMapEvidenceDocument;
}

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return UNKNOWN;
  const text = String(value)
    .replace(/\|c[0-9a-fA-F]{8}/g, '')
    .replace(/\|[rRnN]/g, ' ')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || UNKNOWN;
}

function playerSkillName(value: unknown): string {
  const cleanOne = (item: string) =>
    item
      .replace(/\[\*\d+\]/gu, '')
      .replace(/\s*-\s*\[(?:等级\s*(?:\d+|Max)|Max|关闭)\]\s*$/iu, '')
      .replace(/\s*——\s*等级\s*(?:\d+|Max)\s*$/iu, '')
      .replace(/\s*\[(?:<真>)?Max\]\s*$/iu, '')
      .replace(/\s*[（(]?等级\s*\d+[）)]?\s*$/u, '')
      .replace(/^\[([^\]]+)\]$/u, '$1')
      .trim();
  const parts = cleanText(value)
    .split(/[,，]/u)
    .map(cleanOne)
    .filter(Boolean);
  if (parts.length > 1 && parts.every((part) => part === parts[0])) return parts[0];
  if (parts.length > 1) {
    const variantBases = parts.map((part) =>
      part.replace(/【[^】]+】.*$/u, '').replace(/[（(][A-Za-z][）)]$/u, '').trim(),
    );
    if (variantBases[0] && variantBases.every((part) => part === variantBases[0])) {
      return variantBases[0];
    }
  }
  return cleanOne(parts.join('、'));
}

function normalized(value: unknown): string {
  return cleanText(value).replace(/\s+/g, ' ').trim();
}

function isUnknown(value: string): boolean {
  return value === UNKNOWN;
}

function rawFieldName(key: string): string {
  const semantic = key.includes(':') ? key.slice(key.lastIndexOf(':') + 1) : key;
  return semantic.startsWith('value.') ? semantic.slice('value.'.length) : semantic;
}

const unorderedListFieldNames = new Set(['attack_type', 'damage_type']);

function comparisonFieldIdentity(
  entityId: string,
  skillId: string | null,
  fieldId: string,
  baselineSources: ActualSkillEvidence['sources'] = [],
  currentSources: ActualSkillEvidence['sources'] = [],
): PlayerFieldIdentity {
  const abilityId = fieldId.match(/^ability:([^:]+):/u)?.[1];
  const rawField = rawFieldName(fieldId);
  const select = (
    sources: ActualSkillEvidence['sources'],
    side: 'baseline' | 'current',
  ) => (sources ?? [])
    .filter((source) =>
      (!abilityId || source.ability_id === abilityId)
      && (source.raw_field === rawField || rawFieldName(source.raw_field) === rawField),
    )
    .map((source) => ({
      side,
      abilityId: source.ability_id,
      sourceFile: source.source_file,
      sourceLine: source.source_line,
      sourceType: source.source_type,
      rawField: source.raw_field,
    }));
  const sources = [
    ...select(baselineSources, 'baseline'),
    ...select(currentSources, 'current'),
  ];
  return {
    entityId,
    skillId,
    fieldId,
    mechanicId: JSON.stringify([entityId, skillId, fieldId.match(/unit\.form:([^:]+)/u)?.[1] ?? entityId,
      fieldId.match(/(?:level|variant):([^:]+)/u)?.[1] ?? null,
      skillId ? abilityId ?? skillId : fieldId.replace(/^unit\.form:[^:]+:/u, 'unit.')]),
    ...(fieldId.match(/unit\.form:([^:]+)/u) ? { formId: fieldId.match(/unit\.form:([^:]+)/u)![1] } : {}),
    ...(fieldId.match(/(?:level|variant):([^:]+)/u) ? { variantId: fieldId.match(/(?:level|variant):([^:]+)/u)![1] } : {}),
    ...(sources.length ? { sources } : {}),
  };
}

function attachFieldIdentity<T extends PlayerFieldChange>(
  change: T,
  identity: PlayerFieldIdentity,
): T {
  Object.defineProperty(change, 'identity', {
    configurable: true,
    enumerable: true,
    value: identity,
    writable: true,
  });
  return change;
}

const UNIT_FIELD_LABELS: Record<string, string> = {
  name: '名称',
  cost: '费用',
  life: '生命',
  armor: '护甲',
  attack: '攻击',
  attack_type: '攻击类型',
  attack_interval: '攻击间隔',
  attack_range: '范围',
  weapon_type: '攻击方式',
  movement: '移动速度',
  description: '游戏内说明',
  targets: '攻击目标',
};

function playerTargetLabel(value: string | undefined): string {
  if (!value) return '';
  const targets = new Set(value.toLowerCase().split(',').map((item) => item.trim()));
  const enemy = targets.has('enemy') || targets.has('enemies');
  const ground = targets.has('ground');
  const air = targets.has('air');
  const structure = targets.has('structure');
  if (enemy && ground && air) return '地面和空中敌人';
  if (enemy && ground) return '地面敌人';
  if (enemy && air) return '空中敌人';
  if (structure && targets.size === 1) return '建筑';
  const labels = [
    ground ? '地面单位' : '',
    air ? '空中单位' : '',
    enemy ? '敌人' : '',
    structure ? '建筑' : '',
    targets.has('item') ? '物品' : '',
    targets.has('ward') ? '守卫' : '',
  ].filter(Boolean);
  return [...new Set(labels)].join('、');
}

function playerWeaponMode(value: string | undefined): string {
  const normalizedValue = value?.trim().toLowerCase() ?? '';
  if (normalizedValue === 'msplash' || normalizedValue === 'artillery') return '范围攻击';
  if (normalizedValue === 'missile' || normalizedValue === 'instant') return '单体攻击';
  if (normalizedValue === 'aline') return '直线攻击';
  return '攻击';
}

function formDisplayName(rawName: string): string {
  if (/(?:max|满级|最高|最终)/iu.test(rawName)) return '满级';
  return rawName;
}

function unitFieldLabel(key: string, fields: Record<string, string>): string | null {
  const form = key.match(/^unit\.form:([^:]+):(.+)$/);
  const baseWeapon = key.match(/^unit\.weapon:([^:]+):(.+)$/);
  if (!form && !baseWeapon) return null;

  const identity = form?.[1] ?? '';
  const remainder = form?.[2] ?? baseWeapon?.[2] ?? '';
  const parts = remainder.split(':');
  const metric = parts.at(-1) ?? '';
  const formName = form
    ? formDisplayName(cleanText(fields[`unit.form:${identity}:name`] ?? '升级形态'))
    : '';
  const label = UNIT_FIELD_LABELS[metric] ?? '实际数值';
  const targetKey = key.slice(0, key.lastIndexOf(':') + 1) + 'targets';
  if (parts[0] !== 'weapon') return `${formName}${label}`;

  const weaponTypeKey = key.slice(0, key.lastIndexOf(':') + 1) + 'weapon_type';
  const mode = playerWeaponMode(fields[weaponTypeKey]);
  const metricLabels: Record<string, string> = {
    attack: '伤害',
    attack_type: '类型',
    attack_interval: '间隔',
    attack_range: '范围',
    weapon_type: '方式',
    targets: '目标',
  };
  const target = playerTargetLabel(fields[targetKey]);
  const targetSuffix = target && metric === 'targets' ? `（${target}）` : '';
  return `${formName}${mode}${metricLabels[metric] ?? label}${targetSuffix}`;
}

function fieldLabel(
  key: string,
  fields: Record<string, string> = {},
  category?: PlayerTowerCategory,
): string {
  const reviewedLabels: Record<string, string> = {
    'reviewed.ice_slow': '冰封范围伤害减速（1～11级）',
    'reviewed.breath_path_slow': '吐息路径附加减速（1～11级）',
    'reviewed.armor_restore': '吐息减甲恢复条件',
  };
  if (reviewedLabels[key]) return reviewedLabels[key];
  const relatedUnit = key.match(/^related_unit:([^:]+):(.+)$/u);
  if (relatedUnit) {
    const prefix = `related_unit:${relatedUnit[1]}:`;
    const nestedFields = Object.fromEntries(
      Object.entries(fields)
        .filter(([fieldKey]) => fieldKey.startsWith(prefix))
        .map(([fieldKey, value]) => [fieldKey.slice(prefix.length), value]),
    );
    const rawUnitName = cleanText(nestedFields['unit.name'] ?? relatedUnit[1]);
    const unitName = rawUnitName.replace(/(?:\(\)|（）)$/u, '+');
    return `${unitName}·${fieldLabel(relatedUnit[2], nestedFields, category)}`;
  }
  const familyVariant = key.match(
    /^family_summon:variant:([^:]+):(attack|attack_interval|attack_range|damage_area)$/u,
  );
  if (familyVariant) {
    const labels: Record<string, string> = {
      attack: '攻击力',
      attack_interval: '攻击间隔',
      attack_range: '攻击距离',
      damage_area: '伤害范围',
    };
    return `狂暴猫·${familyVariant[1]}${labels[familyVariant[2]]}`;
  }
  if (key === 'family_summon:skill_pool') return '狂暴猫可获得技能';
  if (key === 'family_summon:family_talent') return '家族召唤加强天赋';
  if (key === 'family_summon:capture_talent') return '感化捕捉加强天赋';
  const soulAbsorb = key.match(/^soul_absorb:(normal|aura|critical):(min|max)$/u);
  if (soulAbsorb) {
    const targetLabels: Record<string, string> = {
      normal: '普通怪',
      aura: '光环怪',
      critical: '暴击',
    };
    const boundLabels: Record<string, string> = { min: '最小攻击', max: '最大攻击' };
    return `释魂·${targetLabels[soulAbsorb[1]]}${boundLabels[soulAbsorb[2]]}`;
  }
  const unitLabel = unitFieldLabel(key, fields);
  if (unitLabel) return unitLabel;
  const semantic = key.includes(':') ? key.slice(key.lastIndexOf(':') + 1) : key;
  const raw = rawFieldName(key);
  if (key === 'script.fingerprint') return '实际计算规则';
  if (semantic === 'name' || key === 'tower.name') return key === 'tower.name' ? '塔名称' : '技能名称';
  if (semantic === 'description' || key === 'tower.description') return key === 'tower.description' ? '塔说明' : '游戏内中文说明';
  if (key === 'tower.type') return '类型';
  if (key === 'tower.level' || /^levels?$/i.test(raw) || /^reqLevel/i.test(raw)) return '等级';
  if (key === 'tower.cost') return '费用';
  const basePrefix = category === '成长塔' && key.startsWith('unit.') ? '1级' : '';
  if (key === 'unit.life') return `${basePrefix}生命`;
  if (key === 'unit.armor') return `${basePrefix}护甲`;
  if (key === 'unit.attack') return `${basePrefix}攻击`;
  if (key === 'unit.attack_type') return `${basePrefix}攻击类型`;
  if (key === 'unit.attack_interval') return `${basePrefix}攻击间隔`;
  if (key === 'unit.attack_range' || /^Rng/i.test(raw) || /^Area/i.test(raw)) return `${basePrefix}范围`;
  if (key === 'unit.weapon_type') return `${basePrefix}攻击方式`;
  if (key === 'unit.movement') return `${basePrefix}移动方式`;
  if (/^Cool/i.test(raw)) return '冷却';
  if (/^damage$/i.test(raw)) return '实际伤害';
  if (/^attack_type$/i.test(raw)) return '攻击类型';
  if (/^damage_type$/i.test(raw)) return '伤害类型';
  if (/^range$/i.test(raw)) return '作用范围';
  if (/^probability$/i.test(raw)) return '概率';
  if (/^trigger$/i.test(raw)) return '触发条件';
  if (/^effect$/i.test(raw)) return '实际效果';
  if (/^(Cost|Mana)/i.test(raw)) return '魔法消耗';
  if (/^(Dur|HeroDur|Cast)/i.test(raw)) return '持续时间';
  if (/^targs/i.test(raw)) return '作用目标';
  if (/^(Buff|Effect|Efct|UnitID)/i.test(raw)) return '关联效果';
  return '实际数值';
}

function translateTargets(value: string): string {
  const replacements: Array<[RegExp, string]> = [
    [/\benemies?\b/gi, '敌人'],
    [/\ball(?:y|ies)\b/gi, '友军'],
    [/\bground\b/gi, '地面单位'],
    [/\bair\b/gi, '空中单位'],
    [/\bstructure\b/gi, '建筑'],
    [/\btree\b/gi, '树木'],
    [/\bbridge\b/gi, '桥梁'],
  ];
  return replacements.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), value);
}

function playerValue(key: string, value: unknown, side: 'old' | 'new'): string {
  if (key === 'script.fingerprint') {
    return side === 'old' ? '旧版本计算规则' : '实际计算规则已改变';
  }
  const label = fieldLabel(key);
  if (label === '关联效果') {
    return side === 'old' ? '原有关联效果' : '关联效果已改变';
  }
  const raw = rawFieldName(key);
  if (raw === 'weapon_type' || raw === 'unit.weapon_type') {
    const text = cleanText(value);
    return isUnknown(text) ? UNKNOWN : playerWeaponMode(text);
  }
  if (raw === 'targets') return playerTargetLabel(cleanText(value)) || UNKNOWN;
  let text = translateTargets(cleanText(value));
  text = text.replace(/\bCD\s*(?=\d)/giu, '冷却').replace(/\s+/g, ' ').trim();
  if (/\b(?:function|call|set|return|if|then|endif|GetUnit|SetUnit|UnitDamage)\b/i.test(text)) {
    return side === 'old' ? '旧版本实际规则' : '实际规则已改变';
  }
  return text || (side === 'old' ? '原有值' : '新值已改变');
}

interface ProbabilityChangeDetail {
  oldValue: string;
  newValue: string;
}

function probabilityEffectKey(key: string): string {
  return key.replace(/probability$/iu, 'effect');
}

function probabilityClauseMap(
  fields: Record<string, string>,
  probabilityKey: string,
): Map<string, string> | null {
  const effect = cleanText(fields[probabilityEffectKey(probabilityKey)]);
  if (isUnknown(effect)) return null;
  const clauses = effect
    .split(/[；;\r\n]+/u)
    .map((clause) => clause.trim())
    .filter((clause) =>
      /(?:概率|几率)/u.test(clause) && /\d+(?:\.\d+)?[%％]/u.test(clause),
    );
  if (clauses.length === 0) return null;
  return new Map(clauses.map((clause) => [
    normalized(clause)
      .replace(/\d+(?:\.\d+)?(?:[%％])?/gu, '#')
      .replace(/\s+/gu, ''),
    clause,
  ]));
}

function playerProbabilityClause(value: string): string {
  return cleanText(value)
    .replace(/^\[([^\]]+)\]/u, '$1：')
    .replace(/<上限(\d+)/gu, '（上限$1）')
    .replace(/几率伤害为/gu, '几率使伤害变为');
}

function specificProbabilityChanges(
  key: string,
  oldFields: Record<string, string>,
  newFields: Record<string, string>,
): ProbabilityChangeDetail[] | null {
  if (rawFieldName(key).toLocaleLowerCase('zh-CN') !== 'probability') return null;
  const oldClauses = probabilityClauseMap(oldFields, key);
  const newClauses = probabilityClauseMap(newFields, key);
  if (!oldClauses || !newClauses) return null;

  const changes: ProbabilityChangeDetail[] = [];
  for (const [signature, oldClause] of oldClauses) {
    const newClause = newClauses.get(signature);
    if (!newClause || normalized(oldClause) === normalized(newClause)) continue;
    const oldPercentages = oldClause.match(/\d+(?:\.\d+)?[%％]/gu) ?? [];
    const newPercentages = newClause.match(/\d+(?:\.\d+)?[%％]/gu) ?? [];
    if (oldPercentages.join('\u0000') === newPercentages.join('\u0000')) continue;
    changes.push({
      oldValue: playerProbabilityClause(oldClause),
      newValue: playerProbabilityClause(newClause),
    });
  }
  return changes;
}

function statusChange(
  scope: '塔' | '技能',
  skillName: string | null,
  entityId: string,
  skillId: string | null,
  kind: ComparisonChangeKind,
  oldValue: string,
  newValue: string,
  baselineSources: ActualSkillEvidence['sources'] = [],
  currentSources: ActualSkillEvidence['sources'] = [],
): PlayerFieldChange {
  return attachFieldIdentity({
    scope,
    skillName,
    field: scope === '塔' ? '塔状态' : '技能状态',
    oldValue,
    newValue,
    kind,
    direction: 'neutral',
    note: null,
  }, comparisonFieldIdentity(
      entityId,
      skillId,
      '__status__',
      baselineSources,
      currentSources,
    ));
}

function growthComparisonFields(fields: Record<string, string>): Record<string, string> {
  const formNames = Object.entries(fields)
    .map(([key, value]) => ({ match: key.match(/^unit\.form:([^:]+):name$/u), value }))
    .filter((item): item is { match: RegExpMatchArray; value: string } => Boolean(item.match));
  const maxForms = new Set(
    formNames
      .filter((item) => /(?:max|满级|最高|最终)/iu.test(item.value))
      .map((item) => item.match[1]),
  );
  if (maxForms.size === 0) return fields;
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => {
      const form = key.match(/^unit\.form:([^:]+):/u);
      return !form || maxForms.has(form[1]);
    }),
  );
}

function compareFieldMaps(
  oldFields: Record<string, string>,
  newFields: Record<string, string>,
  scope: '塔' | '技能',
  skillName: string | null,
  entityId: string,
  skillId: string | null,
  baselineSources: ActualSkillEvidence['sources'],
  currentSources: ActualSkillEvidence['sources'],
  completeness: MapArtifactCompleteness,
  category?: PlayerTowerCategory,
  oldProofs: ActualSkillEvidence['semanticProofs'] = {},
  newProofs: ActualSkillEvidence['semanticProofs'] = {},
  oldOrigins: ActualSkillEvidence['field_origins'] = {},
  newOrigins: ActualSkillEvidence['field_origins'] = {},
): PlayerFieldChange[] {
  const keys = [...new Set([...Object.keys(oldFields), ...Object.keys(newFields)])].sort();
  const semanticValue = (key: string, value: unknown): string => {
    const text = normalized(value);
    const raw = rawFieldName(key).toLowerCase();
    if (!unorderedListFieldNames.has(raw)) return text;
    return [...new Set(text.split(/[、；;,]/u).map((item) => item.trim()).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right, 'zh-CN'))
      .join('、');
  };
  const rawChangedKeys = keys.filter(
    (key) => semanticValue(key, oldFields[key]) !== semanticValue(key, newFields[key])
      || /(?:attack_type|damage_type)$/u.test(key) && (oldProofs[key]?.state === 'proven' || newProofs[key]?.state === 'proven')
        && compareOperand(oldProofs[key], newProofs[key]) !== 'equal',
  );
  const specificFields = new Set(['damage', 'probability', 'trigger', 'effect']);
  const changedKeys = rawChangedKeys.filter((key) => key !== 'script.fingerprint').filter((key) => {
    if (oldOrigins[key] === 'description_projection' && newOrigins[key] === 'description_projection') return false;
    const nestedSemantic = key.match(/^ability:[^:]+:(.+)$/u)?.[1];
    if (nestedSemantic && (oldFields[nestedSemantic] !== undefined || newFields[nestedSemantic] !== undefined)) {
      return false;
    }
    const match = key.match(/^ability:([^:]+):description$/u);
    if (!match) return true;
    return !rawChangedKeys.some((candidate) => {
      const nested = candidate.match(/^ability:([^:]+):(.+)$/u);
      return nested?.[1] === match[1] && specificFields.has(rawFieldName(candidate));
    });
  });
  const changes: PlayerFieldChange[] = [];
  const seen = new Set<string>();
  const labelFields = { ...oldFields, ...newFields };

  for (const key of changedKeys) {
    const aliasField = /(?:attack_type|damage_type)$/u.test(key) && (isScriptAliasValue(oldFields[key]) || isScriptAliasValue(newFields[key]));
    const aliasComparison = aliasField ? compareOperand(oldProofs[key], newProofs[key]) : null;
    if (aliasComparison === 'equal') continue;
    const oneSidedField = oldFields[key] === undefined || newFields[key] === undefined;
    const nestedAbility = key.match(/^ability:([^:]+):/u)?.[1];
    const nestedName = nestedAbility
      ? playerSkillName(labelFields[`ability:${nestedAbility}:name`] ?? skillName)
      : skillName;
    const probabilityChanges = specificProbabilityChanges(key, oldFields, newFields);
    if (probabilityChanges !== null) {
      for (const probabilityChange of probabilityChanges) {
        const field = '具体概率';
        const marker = [
          key,
          field,
          probabilityChange.oldValue,
          probabilityChange.newValue,
          'modified',
        ].join('\u0000');
        if (seen.has(marker)) continue;
        seen.add(marker);
        changes.push(attachFieldIdentity({
          scope,
          skillName: nestedName,
          field,
          oldValue: probabilityChange.oldValue,
          newValue: probabilityChange.newValue,
          kind: 'modified',
          direction: classifyChangeDirection(
            probabilityChange.oldValue,
            probabilityChange.newValue,
            field,
          ),
          note: null,
        }, comparisonFieldIdentity(
            entityId,
            skillId,
            key,
            baselineSources,
            currentSources,
          )));
      }
      continue;
    }
    const oldValue = oldFields[key] === undefined ? '未提取到' : playerValue(key, oldFields[key], 'old');
    const rawNew = newFields[key] === undefined ? '未提取到' : playerValue(key, newFields[key], 'new');
    const assessment = aliasComparison === 'unknown' || oldValue === rawNew ? 'needs_review' : assessDataChange(oldValue, rawNew, oneSidedField);
    const kind: ComparisonChangeKind = assessment === 'confirmed_change' ? 'modified' : 'uncertain';
    const newValue = rawNew;
    const label = fieldLabel(key, labelFields, category);
    const nestedField = key.match(/^ability:([^:]+):(.+)$/u);
    const canonicalKey = nestedField && nestedField[1] === skillId
      && oldFields[nestedField[2]] === oldFields[key] && newFields[nestedField[2]] === newFields[key]
      ? nestedField[2] : key;
    const marker = `${key}\u0000${label}\u0000${oldValue}\u0000${newValue}\u0000${kind}`;
    if (seen.has(marker)) continue;
    seen.add(marker);
    changes.push(attachFieldIdentity({
      scope,
      skillName: nestedName,
      field: label,
      evidenceKind: oldOrigins[key] === 'map_text' || newOrigins[key] === 'map_text' ? 'map_description' : 'source_data',
      oldValue,
      newValue,
      kind,
      assessment,
      sourceTextChange: 'observed',
      runtimeEffectState: oldOrigins[key] === 'reviewed_script' && newOrigins[key] === 'reviewed_script'
        && assessment === 'confirmed_change' ? 'scalar_field_known'
        : /说明|描述|效果|规则/u.test(label) || classifyChangeDirection(oldValue, newValue, label) === 'unknown' ? 'unknown' : 'scalar_field_known',
      semanticEventId: JSON.stringify([entityId, skillId, canonicalKey]),
      ...(canonicalKey !== key ? { projectionOf: JSON.stringify([entityId, skillId, canonicalKey]) } : {}),
      direction: kind === 'modified'
        ? classifyChangeDirection(oldValue, newValue, label)
        : 'neutral',
      note: oldValue === newValue ? '底层来源有变化，但显示文本相同；需要核对解释或来源变化，不能认定玩法改动。' : assessment === 'confirmed_change' ? null : assessmentNotes[assessment],
    }, comparisonFieldIdentity(
        entityId,
        skillId,
        key,
        baselineSources,
        currentSources,
      )));
  }
  return changes;
}

function skillIdentity(skill: ActualSkillEvidence): string {
  return skill.skill_key.trim();
}

function topLevelAbilityIds(skills: ActualSkillEvidence[]): Set<string> {
  const result = new Set<string>();
  for (const skill of skills) {
    for (const key of Object.keys(skill.fields)) {
      const abilityId = key.match(/^ability:([^:]+):/u)?.[1];
      if (abilityId) result.add(abilityId);
    }
  }
  return result;
}

function omitDuplicatedRelatedAbilities(
  fields: Record<string, string>,
  topLevelIds: Set<string>,
): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).filter(([key]) => {
    const relatedAbilityId = key.match(/^related_unit:[^:]+:ability:([^:]+):/u)?.[1];
    return !relatedAbilityId || !topLevelIds.has(relatedAbilityId);
  }));
}

function compareSkills(
  baseline: ActualTowerEvidence,
  current: ActualTowerEvidence,
  completeness: MapArtifactCompleteness,
): PlayerFieldChange[] {
  const oldSkills = new Map(baseline.skills.map((skill) => [skillIdentity(skill), skill]));
  const newSkills = new Map(current.skills.map((skill) => [skillIdentity(skill), skill]));
  const identities = [...new Set([...oldSkills.keys(), ...newSkills.keys()])].sort();
  const duplicatedRelatedAbilityIds = topLevelAbilityIds([
    ...baseline.skills,
    ...current.skills,
  ]);
  const changes: PlayerFieldChange[] = [];

  for (const identity of identities) {
    const oldSkill = oldSkills.get(identity);
    const newSkill = newSkills.get(identity);
    if (!oldSkill && newSkill) {
      changes.push(statusChange(
        '技能', playerSkillName(newSkill.name), baseline.tower_key, identity,
        'added', UNKNOWN, '新增', [], newSkill.sources,
      ));
      continue;
    }
    if (oldSkill && !newSkill) {
      const confirmed = completeness.skillText && completeness.skillValues;
      changes.push(statusChange(
        '技能', playerSkillName(oldSkill.name), baseline.tower_key, identity,
        confirmed ? 'removed' : 'uncertain', '存在', confirmed ? '已删除' : UNCERTAIN,
        oldSkill.sources, [],
      ));
      continue;
    }
    if (!oldSkill || !newSkill) continue;
    changes.push(
      ...compareFieldMaps(
        omitDuplicatedRelatedAbilities(oldSkill.fields, duplicatedRelatedAbilityIds),
        omitDuplicatedRelatedAbilities(newSkill.fields, duplicatedRelatedAbilityIds),
        '技能',
        playerSkillName(newSkill.fields.name?.startsWith('成长技能切换')
          ? newSkill.fields.name : newSkill.name || oldSkill.name),
        baseline.tower_key,
        identity,
        oldSkill.sources,
        newSkill.sources,
        completeness,
        undefined,
        oldSkill.semanticProofs,
        newSkill.semanticProofs,
        oldSkill.field_origins,
        newSkill.field_origins,
      ),
    );
  }
  return changes;
}

function moduleStatus(changes: PlayerFieldChange[]): TowerComparisonStatus {
  if (changes.some((change) => change.kind === 'uncertain')) return 'uncertain';
  return changes.length > 0 ? 'modified' : 'unchanged';
}

function deduplicateTowerChanges(changes: PlayerFieldChange[]): PlayerFieldChange[] {
  const deduplicated = deduplicateComparisonChanges(
    changes,
    (change) => JSON.stringify([
      change.scope,
      change.identity?.entityId ?? '',
      change.identity?.skillId ?? change.skillName ?? '',
      change.identity?.fieldId ?? change.field,
      change.kind,
    ]),
  );
  const result: PlayerFieldChange[] = [];
  const repeatedTalentIndexes = new Map<string, number>();
  const repeatedTalentSlots = new Map<number, Set<number>>();
  for (const change of deduplicated) {
    const talent = change.kind === 'modified'
      ? change.skillName?.match(/^天赋\[(\d+)\]$/u)
      : null;
    if (!talent) {
      result.push(change);
      continue;
    }
    const marker = [
      change.identity?.entityId ?? '',
      change.identity?.fieldId ?? change.field,
      change.scope,
      change.field,
      change.oldValue,
      change.newValue,
      change.kind,
      change.direction,
      change.note ?? '',
    ].join('\u0000');
    const existingIndex = repeatedTalentIndexes.get(marker);
    if (existingIndex === undefined) {
      const index = result.length;
      result.push(change);
      repeatedTalentIndexes.set(marker, index);
      repeatedTalentSlots.set(index, new Set([Number(talent[1])]));
      continue;
    }
    const slots = repeatedTalentSlots.get(existingIndex) ?? new Set<number>();
    slots.add(Number(talent[1]));
    repeatedTalentSlots.set(existingIndex, slots);
    const merged = {
      ...result[existingIndex],
      skillName: `天赋[${[...slots].sort((left, right) => left - right).join('、')}]`,
    };
    result[existingIndex] = attachFieldIdentity(merged, {
      ...result[existingIndex]!.identity!,
      skillIds: [...new Set([
        ...(result[existingIndex]!.identity!.skillIds ?? [result[existingIndex]!.identity!.skillId!]),
        ...(change.identity?.skillIds ?? (change.identity?.skillId ? [change.identity.skillId] : [])),
      ])].sort(),
    });
  }
  return result;
}

function compareCategory(
  baselineRows: ActualTowerEvidence[],
  currentRows: ActualTowerEvidence[],
  category: PlayerTowerCategory,
  completeness: MapArtifactCompleteness,
): PlayerTowerComparison[] {
  const baseline = new Map(baselineRows.map((tower) => [tower.tower_key, tower]));
  const current = new Map(currentRows.map((tower) => [tower.tower_key, tower]));
  const identities = [...new Set([...baseline.keys(), ...current.keys()])].sort();

  return identities.map((identity) => {
    const oldTower = baseline.get(identity);
    const newTower = current.get(identity);
    if (!oldTower && newTower) {
      return {
        towerName: cleanText(newTower.tower_name),
        category,
        status: 'added',
        // The tower is the business entity. Its skills are part of the newly
        // added entity, not seven additional balance changes. Keeping a single
        // status row also makes forward and reverse comparison symmetric.
        changes: [statusChange('塔', null, newTower.tower_key, null, 'added', UNKNOWN, '新增')],
      };
    }
    if (oldTower && !newTower) {
      const confirmed = completeness.towerInventory;
      return {
        towerName: cleanText(oldTower.tower_name),
        category,
        status: confirmed ? 'removed' : 'uncertain',
        changes: [statusChange(
          '塔', null, oldTower.tower_key, null,
          confirmed ? 'removed' : 'uncertain', '存在', confirmed ? '已删除' : UNCERTAIN,
        )],
      };
    }
    if (!oldTower || !newTower) throw new Error('塔比较状态无效');

    const oldTowerFields = category === '成长塔'
      ? growthComparisonFields(oldTower.fields)
      : oldTower.fields;
    const newTowerFields = category === '成长塔'
      ? growthComparisonFields(newTower.fields)
      : newTower.fields;
    const changes = compareFieldMaps(
      oldTowerFields,
      newTowerFields,
      '塔',
      null,
      oldTower.tower_key,
      null,
      [],
      [],
      completeness,
      category,
    );
    changes.push(...compareSkills(oldTower, newTower, completeness));
    for (const change of changes) {
      if (change.identity?.fieldId !== 'cooldown') continue;
      const oldSkill = oldTower.skills.find(s => s.skill_key === change.identity?.skillId);
      const newSkill = newTower.skills.find(s => s.skill_key === change.identity?.skillId);
      const oldBinding = oldSkill?.field_lineage?.cooldown, newBinding = newSkill?.field_lineage?.cooldown;
      if (oldBinding?.proof === 'bound_engine_level_values_renderer' && newBinding?.proof === oldBinding.proof
        && oldBinding.abilityId === newBinding.abilityId
        && JSON.stringify(oldBinding.engineFields) === JSON.stringify(newBinding.engineFields)) {
        change.engineBinding = { abilityId: newBinding.abilityId, engineFields: newBinding.engineFields };
      }
    }
    const aggregation = aggregateSemanticChanges(deduplicateTowerChanges(changes));
    for (const change of aggregation.changes) {
      if (change.identity?.fieldId === 'cooldown' && change.skillName?.startsWith('成长技能切换')) {
        const modes = (value: string) => value.replace('一级', '冰封模式').replace('二级', '吐息模式').replace('三级', '狂龙模式');
        change.oldValue = modes(change.oldValue); change.newValue = modes(change.newValue);
      }
    }
    const deduplicatedChanges = aggregation.changes;
    const row:PlayerTowerComparison={
      towerName: cleanText(newTower.tower_name || oldTower.tower_name),
      category,
      status: moduleStatus(deduplicatedChanges),
      changes: deduplicatedChanges,
      ...(aggregation.projections.length ? { rawCandidateCount: changes.length, semanticProjections: aggregation.projections } : {}),
    };
    sourceTowerUnits.set(row,oldTower.tower_key);return row;
  });
}

export function buildTowerComparisonReport(input: BuildComparisonInput): TowerComparisonReport {
  void input.baselineProfiles;
  void input.currentProfiles;
  const towers = [
    ...compareCategory(
      input.baselineEvidence.hero_towers,
      input.currentEvidence.hero_towers,
      '英雄塔',
      input.currentManifest.completeness,
    ),
    ...compareCategory(
      input.baselineEvidence.growth_towers,
      input.currentEvidence.growth_towers,
      '成长塔',
      input.currentManifest.completeness,
    ),
  ];
  if(/^[a-f0-9]{64}$/u.test(input.baselineManifest.mapSha256) && input.baselineManifest.mapSha256===input.currentManifest.mapSha256) {
    for(const tower of towers){tower.status='unchanged';tower.changes=[];delete tower.semanticProjections;delete tower.rawCandidateCount;}
  }
  return {
    baselineLabel: cleanText(input.baselineLabel),
    currentLabel: cleanText(input.currentLabel),
    summary: {
      total: towers.length,
      added: towers.filter((tower) => tower.status === 'added').length,
      removed: towers.filter((tower) => tower.status === 'removed').length,
      modified: towers.filter((tower) => tower.status === 'modified').length,
      uncertain: towers.filter((tower) => tower.status === 'uncertain').length,
      unchanged: towers.filter((tower) => tower.status === 'unchanged').length,
    },
    towers,
  };
}
