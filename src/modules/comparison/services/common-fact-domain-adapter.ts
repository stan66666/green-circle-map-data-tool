import type {
  CommonFactEntity,
  CommonFactLayerDocument,
  CommonFactRelation,
} from '@/shared/types/common-fact-layer.js';
import { isMonsterGameplayAbility } from '@/modules/monsters/services/monster-ability-visibility.js';
import { assessDataChange } from '../utils/change-assessment.js';
import { semanticValue } from '../utils/fact-knowledge.js';
import type {
  ClassifiedTowerComparisonReport,
  CommonFactComparisonReport,
  CommonFactDomainChange,
  CommonFactDomainCoverageReport,
  CommonFactDomainId,
  MonsterComparisonReport,
  SourceValidationSummary,
  SourceChangeProof,
  TowerComparisonReport,
} from '../types/comparison.js';

interface DomainOwner {
  domain: CommonFactDomainId;
  id: string;
  name: string;
}

interface DisplayedChange {
  sourceProof?:SourceChangeProof;
  scopedIdentity?:boolean;
  stableBindings?: string[];
  assessment?: CommonFactDomainChange['assessment'];
  domain: CommonFactDomainId;
  ownerId: string;
  ownerName: string;
  subjectName: string;
  field: string;
  oldValue: string;
  newValue: string;
  kind: 'added' | 'removed' | 'modified' | 'uncertain';
}

interface BuildDomainCoverageInput {
  sourceValidation?:SourceValidationSummary;
  baseline: CommonFactLayerDocument | null;
  current: CommonFactLayerDocument | null;
  commonReport: CommonFactComparisonReport;
  towerReport: TowerComparisonReport;
  classifiedTowerReport: ClassifiedTowerComparisonReport;
  monsterReport: MonsterComparisonReport;
}

const PROPAGATING_RELATIONS = new Set([
  'tower_has_skill',
  'skill_has_level',
  'skill_binds_ability',
  'unit_has_weapon',
  'unit_has_attack_variant',
  'variant_enables_weapon',
  'unit_retains_ability',
  'unit_gains_capture_ability',
  'pet_has_ability',
  'pet_has_candy_level',
]);

function directOwner(entity: CommonFactEntity): DomainOwner | null {
  const roles = new Set(entity.roles);
  let domain: CommonFactDomainId | null = null;
  if (roles.has('tower:hero') || roles.has('tower:英雄塔')) domain = 'hero_tower';
  else if (roles.has('tower:growth') || roles.has('tower:成长塔')) domain = 'growth_tower';
  else if (roles.has('tower:classified')) domain = 'classified_tower';
  else if (roles.has('pet') || roles.has('pet_repository')) domain = 'pet';
  else if (roles.has('monster') || roles.has('monster_repository')) domain = 'monster';
  if (!domain) return null;
  const repositoryName = roles.has('monster_repository')
    ? '怪物公共规则'
    : roles.has('pet_repository')
      ? '宠物公共规则'
      : '';
  return {
    domain,
    id: entity.id,
    name: repositoryName || entity.name || entity.nativeId || entity.id,
  };
}

function ownerKey(owner: DomainOwner): string {
  return `${owner.domain}:${owner.id}`;
}

function addOwner(
  owners: Map<string, Map<string, DomainOwner>>,
  subjectId: string,
  owner: DomainOwner,
): boolean {
  const current = owners.get(subjectId) ?? new Map<string, DomainOwner>();
  const key = ownerKey(owner);
  if (current.has(key)) return false;
  current.set(key, owner);
  owners.set(subjectId, current);
  return true;
}

function buildOwnership(documents: CommonFactLayerDocument[]) {
  const entities = new Map<string, CommonFactEntity>();
  const relations = new Map<string, CommonFactRelation>();
  for (const document of documents) {
    for (const entity of document.entities) entities.set(entity.id, entity);
    for (const relation of document.relations) relations.set(relation.id, relation);
  }
  const owners = new Map<string, Map<string, DomainOwner>>();
  for (const entity of entities.values()) {
    const owner = directOwner(entity);
    if (owner) addOwner(owners, entity.id, owner);
  }

  let changed = true;
  for (let pass = 0; changed && pass < 8; pass += 1) {
    changed = false;
    for (const relation of relations.values()) {
      if (!PROPAGATING_RELATIONS.has(relation.type)) continue;
      for (const owner of owners.get(relation.fromEntityId)?.values() ?? []) {
        if (addOwner(owners, relation.toEntityId, owner)) changed = true;
      }
    }
  }
  for (const relation of relations.values()) {
    const relationOwners = owners.get(relation.fromEntityId)
      ?? owners.get(relation.toEntityId);
    for (const owner of relationOwners?.values() ?? []) {
      addOwner(owners, relation.id, owner);
    }
  }
  return { entities, relations, owners };
}

function snakeCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9_\u4e00-\u9fff]+/g, '_')
    .toLowerCase();
}

function fieldConcept(value: string): string {
  const field = snakeCase(value);
  if (field.includes('association')) return 'pet_association';
  if (field.includes('攻击方式') && field.includes('攻击力')) return 'damage';
  const concepts: Array<[string, string[]]> = [
    ['attack_interval', ['attack_interval', '攻击间隔', '攻击速度', '攻速']],
    ['attack_type', ['attack_type', '攻击类型']],
    ['attack_targets', ['targets', 'target_type', '攻击目标']],
    ['damage_type', ['damage_type', '伤害类型']],
    ['damage', ['damage', '伤害']],
    ['attack', ['attack', '攻击力', '攻击']],
    ['range', ['range', '射程', '范围']],
    ['probability', ['probability', 'chance', '概率', '几率']],
    ['cooldown', ['cooldown', '冷却']],
    ['duration', ['duration', '持续时间']],
    ['health', ['health', 'life', '生命']],
    ['armor', ['armor', '护甲']],
    ['speed', ['speed', '移动速度', '移速']],
    ['skill_content', [
      'effect',
      'description',
      'summary_lines',
      '实际效果',
      '技能内容',
      '技能说明',
      '说明',
      '效果',
    ]],
    ['cost', ['cost', '费用', '金币']],
    ['count', ['count', '数量', '个数']],
    ['level', ['level', '等级']],
    ['name', ['name', '名称']],
  ];
  for (const [concept, aliases] of concepts) {
    if (aliases.some((alias) => field.includes(alias))) return concept;
  }
  const last = value.split(/[./]/).filter(Boolean).at(-1) ?? value;
  return snakeCase(last);
}

function fieldLabel(value: string): string {
  if (value.endsWith('.reviewed.ice_slow')) return '冰封范围伤害减速（1～11级）';
  if (value.endsWith('.reviewed.breath_path_slow')) return '吐息路径附加减速（1～11级）';
  if (value.endsWith('.reviewed.armor_restore')) return '吐息减甲恢复条件';
  if (/^(skill|tower)\.mechanisms\./.test(value)) {
    const mechanismLabels: Record<string, string> = {
      combat: '战斗分支与伤害公式', resource_cost: '资源扣除公式与条件',
      learning: '技能学习与附属能力', configuration: '配置参数与条件',
    };
    return mechanismLabels[value.split('.').at(-1) ?? ''] ?? '技能机制';
  }
  if (value === 'skill.mechanismRoles') return '技能机制分类';
  const labels: Record<string, string> = {
    attack_interval: '攻击间隔',
    attack_type: '攻击类型',
    attack_targets: '攻击目标',
    damage_type: '伤害类型',
    damage: '伤害',
    attack: '攻击力',
    range: '射程',
    probability: '触发概率',
    cooldown: '冷却时间',
    duration: '持续时间',
    health: '生命值',
    armor: '护甲',
    speed: '移动速度',
    skill_content: '技能内容',
    pet_association: '联动效果',
    cost: '费用',
    count: '数量',
    level: '等级',
    name: '名称',
  };
  const concept = fieldConcept(value);
  if (labels[concept]) return labels[concept];
  const last = value.split(/[./]/).filter(Boolean).at(-1) ?? value;
  if (/^data[a-z]\d+$/i.test(last)) return `地图参数 ${last}`;
  return last.replaceAll('_', ' ') || '内容';
}

function formatValue(value: unknown, missing: string): string {
  if (value === undefined) return missing;
  if (value === null) return '空值';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value === 'string') return value.trim() || '空文本';
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  if (Array.isArray(value)) {
    return value.map((item) => formatValue(item, missing)).join('；');
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const label = typeof record.label === 'string' ? record.label.trim() : '';
    const effect = typeof record.effect === 'string' ? record.effect.trim() : '';
    if (label || effect) return [label, effect].filter(Boolean).join('：');
  }
  return JSON.stringify(value);
}

function withoutPetSourceLocations(value: unknown): unknown {
  // Common Fact comparison owns operand proofs. Translated descriptions do
  // not establish target or variable equivalence, and raw evidence stays here.
  return semanticValue(value);
}

function formatFactValue(fieldPath: string, value: unknown, missing: string): string {
  if (fieldPath === 'skill.mechanismRoles' && Array.isArray(value)) {
    const labels: Record<string, string> = {
      learning: '学习', configuration: '配置', combat: '战斗执行',
      resource_cost: '资源扣除', unclassified: '尚未分类',
    };
    return value.map((item) => labels[String(item)] ?? String(item)).join('、');
  }
  if (!/^(skill|tower)\.mechanisms\./.test(fieldPath) || !Array.isArray(value)) {
    return formatValue(value, missing);
  }
  return `${value.length}条条件操作，公式和条件保留在来源记录中`;
}

function subjectLabel(
  subjectKind: 'entity' | 'relation',
  subjectId: string,
  entities: Map<string, CommonFactEntity>,
  relations: Map<string, CommonFactRelation>,
): string {
  if (subjectKind === 'relation') {
    const relation = relations.get(subjectId);
    const from = relation ? entities.get(relation.fromEntityId) : undefined;
    const to = relation ? entities.get(relation.toEntityId) : undefined;
    if (relation && (
      relation.type === 'unit_retains_ability'
      || relation.type === 'tower_has_skill'
      || relation.type === 'pet_has_ability'
      || relation.type === 'rule_has_member'
    )) {
      const context = relation.type === 'unit_retains_ability'
        ? ({ wave: '波次怪物', beastmaster: '兽王宝宝', fumo: '伏魔宝宝' } as Record<string, string>)[relation.qualifier.split('@')[1] ?? '']
        : '';
      return [context, to?.name || to?.nativeId || relation.type].filter(Boolean).join(' · ');
    }
    return from?.name || from?.nativeId || relation?.type || '关联数据';
  }
  const entity = entities.get(subjectId);
  if (!entity) return subjectId;
  if (entity.kind === 'skill_level') {
    const parent = [...relations.values()].find(
      (relation) => relation.type === 'skill_has_level' && relation.toEntityId === entity.id,
    );
    const skill = parent ? entities.get(parent.fromEntityId) : undefined;
    if (skill) return `${skill.name || skill.nativeId} · ${entity.name || entity.nativeId}`;
  }
  if (entity.kind === 'weapon') {
    const slot = entity.nativeId.split(':').at(-1);
    return slot ? `攻击方式${slot}` : '攻击方式';
  }
  return entity.name || entity.nativeId || entity.id;
}

function normalizeValue(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s，。；、：:【】\[\]()（）'"`]/g, '');
}

function valueMatches(candidate: string, displayed: string): boolean {
  const missing = /^(?:未找到|未提取到|旧值缺失|新值缺失)$/u;
  if (missing.test(candidate) && missing.test(displayed)) return true;
  const left = normalizeValue(candidate);
  const right = normalizeValue(displayed);
  if (left === right) return true;
  if (!left || !right || left === '未出现' || right === '未出现') return false;
  return left.length >= 2 && (right.includes(left) || left.includes(right));
}

function numericTokens(value: string): Set<string> {
  return new Set(value.match(/\d+(?:\.\d+)?%?/g) ?? []);
}

function numericEvidenceMatches(candidate: string, displayed: string): boolean {
  const candidateTokens = numericTokens(candidate);
  const displayedTokens = numericTokens(displayed);
  if (candidateTokens.size === 0 || displayedTokens.size === 0) return false;
  const matches = [...displayedTokens].filter((token) => candidateTokens.has(token)).length;
  return matches >= Math.min(2, displayedTokens.size);
}

function subjectMatches(left: string, right: string): boolean {
  const normalizedLeft = normalizeValue(left);
  const normalizedRight = normalizeValue(right);
  if (normalizedLeft === normalizedRight
    || normalizedLeft.includes(normalizedRight)
    || normalizedRight.includes(normalizedLeft)) return true;
  const base = (value: string) => value
    .replace(/[\[【].*$/u, '')
    .replace(/\s*·\s*(?:\d+|max|最大)级.*$/iu, '');
  const leftBase = normalizeValue(base(left));
  const rightBase = normalizeValue(base(right));
  return leftBase.length >= 2 && leftBase === rightBase;
}

function candidatePriority(change: CommonFactDomainChange): number {
  const path = change.sourceFieldPath.toLowerCase();
  if (path.endsWith('displaytext')) return 100;
  if (path.endsWith('.details')) return 95;
  if (path.includes('actual_effect') || path.includes('actualeffect')) return 90;
  if (path.startsWith('level.series.')) return 85;
  if (path === 'skill.comparison.description') return 80;
  if (path.includes('description')) return 70;
  if (path.endsWith('percenttext')) return 60;
  if (path.endsWith('numerator') || path.endsWith('denominator')) return 10;
  return 50;
}

function mergeCandidates(changes: CommonFactDomainChange[]): CommonFactDomainChange[] {
  const ordinary: CommonFactDomainChange[] = [];
  const levelGroups = new Map<string, Array<{ level: string; change: CommonFactDomainChange }>>();
  for (const change of changes) {
    const match = change.subjectName.match(/^(.*?)\s*·\s*(\d+|MAX|最大)级$/iu);
    if (!match) {
      ordinary.push(change);
      continue;
    }
    const key = [
      change.domain,
      normalizeValue(change.ownerName),
      normalizeValue(match[1]),
      fieldConcept(change.field),
    ].join('|');
    const rows = levelGroups.get(key) ?? [];
    rows.push({ level: match[2], change });
    levelGroups.set(key, rows);
  }
  for (const rows of levelGroups.values()) {
    if (rows.length === 1) {
      ordinary.push(rows[0].change);
      continue;
    }
    rows.sort((left, right) => {
      const leftNumber = Number.parseInt(left.level, 10);
      const rightNumber = Number.parseInt(right.level, 10);
      if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) return leftNumber - rightNumber;
      if (Number.isFinite(leftNumber)) return -1;
      if (Number.isFinite(rightNumber)) return 1;
      return left.level.localeCompare(right.level, 'zh-CN');
    });
    const first = rows[0].change;
    ordinary.push({
      ...first,
      id: `level-series:${rows.map((row) => row.change.id).join(':')}`,
      subjectName: first.subjectName.replace(/\s*·\s*(?:\d+|MAX|最大)级$/iu, ''),
      field: `各级${first.field}`,
      sourceFieldPath: `level.series.${fieldConcept(first.field)}`,
      oldValue: rows.map((row) => `${row.level}级 ${row.change.oldValue}`).join('；'),
      newValue: rows.map((row) => `${row.level}级 ${row.change.newValue}`).join('；'),
      certainty: rows.some((row) => row.change.certainty === 'uncertain') ? 'uncertain' : 'confirmed',
    });
  }
  const merged = new Map<string, CommonFactDomainChange>();
  for (const change of ordinary) {
    const key = [
      change.domain,
      normalizeValue(change.ownerName),
      normalizeValue(change.subjectName),
      change.stableBinding ?? fieldConcept(change.field),
    ].join('|');
    const existing = merged.get(key);
    if (!existing
      || candidatePriority(change) > candidatePriority(existing)
      || candidatePriority(change) === candidatePriority(existing)
        && existing.kind !== 'modified' && change.kind === 'modified') {
      merged.set(key, change);
    }
  }
  return [...merged.values()];
}

function monsterHasDisplayedChange(
  candidate: CommonFactDomainChange,
  displayed: DisplayedChange[],
): boolean {
  return displayed.some((change) =>
    change.domain === 'monster'
    && (change.ownerName === candidate.ownerName || change.ownerId === candidate.ownerId));
}

function isMonsterVariantDetail(
  candidate: CommonFactDomainChange,
  displayed: DisplayedChange[],
): boolean {
  if (candidate.domain !== 'monster' || !monsterHasDisplayedChange(candidate, displayed)) {
    return false;
  }
  if (candidate.sourceFieldPath.startsWith('appearance.')) return false;
  if (/(^|[.])(ability|skill)([.]|$)/i.test(candidate.sourceFieldPath)) return false;
  return candidate.kind === 'added' || candidate.kind === 'removed';
}

function collectDisplayed(input: Pick<BuildDomainCoverageInput,'towerReport'|'classifiedTowerReport'|'monsterReport'>): DisplayedChange[] {
  const result: DisplayedChange[] = [];
  for (const tower of input.towerReport.towers) {
    const domain = tower.category === '英雄塔' ? 'hero_tower' : 'growth_tower';
    for (const change of [...tower.changes, ...tower.semanticProjections ?? []]) {
      result.push({
        sourceProof:change.sourceProof,
        scopedIdentity:Boolean(change.identity?.formId||change.identity?.levelId||change.identity?.variantId),
        stableBindings: change.identity ? [...new Set([change.identity.skillId, ...change.identity.skillIds ?? []])].map(skillId => JSON.stringify([change.identity!.entityId, skillId, change.identity!.fieldId])) : undefined,
        assessment: change.assessment ?? assessDataChange(change.oldValue, change.newValue, change.kind === 'uncertain'),
        domain,
        ownerId: '',
        ownerName: tower.towerName,
        subjectName: change.skillName ?? tower.towerName,
        field: change.field,
        oldValue: change.oldValue,
        newValue: change.newValue,
        kind: change.kind,
      });
    }
  }
  for (const tower of input.classifiedTowerReport.towers) {
    for (const change of tower.changes) {
      result.push({
        sourceProof:change.sourceProof,
        scopedIdentity:false,
        stableBindings:change.identity?[JSON.stringify([change.identity.entityId,null,change.identity.fieldId])]:undefined,
        assessment:change.assessment,
        domain: 'classified_tower',
        ownerId: '',
        ownerName: tower.towerName,
        subjectName: change.subjectName,
        field: change.field,
        oldValue: change.oldValue,
        newValue: change.newValue,
        kind: change.kind,
      });
    }
  }
  for (const monster of input.monsterReport.monsters) {
    for (const change of monster.changes) {
      const domains:CommonFactDomainId[]=[];
      if(monster.dataScopes.includes('波次怪物'))domains.push('monster');
      if(monster.dataScopes.some(scope=>scope==='兽王宝宝'||scope==='伏魔宝宝'))domains.push('pet');
      if(!domains.length)domains.push('monster');
      for(const domain of domains)result.push({
        sourceProof:change.sourceProof,
        assessment:change.assessment,
        scopedIdentity:false,
        stableBindings:change.identity?[JSON.stringify([change.identity.entityId,null,change.identity.fieldId])]:undefined,
        domain,
        ownerId: `unit:${change.identity?.entityId??monster.key}`,
        ownerName: monster.monsterName,
        subjectName: monster.monsterName,
        field: change.field,
        oldValue: change.oldValue,
        newValue: change.newValue,
        kind: change.kind ?? 'modified',
      });
    }
  }
  return result;
}

/** Carry the independent paired-field verdict through the supplemental path.
 * A readable old/new projection cannot override a pending or correction verdict. */
export function reconcileCommonFactSourceValidation(changes:CommonFactDomainChange[],input:Pick<BuildDomainCoverageInput,'towerReport'|'classifiedTowerReport'|'monsterReport'|'sourceValidation'>):void {
  if(!input.sourceValidation)return;
  const displayed=collectDisplayed(input);
  const sameValues=(a:{oldValue:string;newValue:string},b:{oldValue:string;newValue:string})=>normalizeValue(a.oldValue)===normalizeValue(b.oldValue)&&normalizeValue(a.newValue)===normalizeValue(b.newValue);
  const sourceHashesValid=(p:Pick<SourceChangeProof,'baseline'|'current'>)=>p.baseline.length>0&&p.current.length>0&&[...p.baseline,...p.current].every(w=>/^[a-f0-9]{64}$/u.test(w.mapSha256)&&/^[a-f0-9]{64}$/u.test(w.memberSha256))&&p.baseline.every(a=>p.current.every(b=>a.mapSha256!==b.mapSha256));
  for(const candidate of changes){
    if(!['hero_tower','growth_tower','classified_tower','monster','pet','unassigned'].includes(candidate.domain))continue;
    // Existing knowledge gains remain knowledge gains, never author updates.
    if(candidate.assessment==='data_supplement')continue;
    const original=candidate.sourceValidation?{originalAssessment:candidate.sourceValidation.originalAssessment,originalCertainty:candidate.sourceValidation.originalCertainty}:{originalAssessment:candidate.assessment,originalCertainty:candidate.certainty};
    const corrections=input.sourceValidation.corrections.filter(c=>{
      const i=c.identity;
      return i&&!i.formId&&!i.levelId&&!i.variantId&&candidate.ownerId==='unit:'+i.entityId
        &&candidate.stableBinding===JSON.stringify([i.entityId,i.skillId,i.fieldId])&&sameValues(candidate,c)
        &&sourceHashesValid(c)&&c.baseline.length===c.current.length&&c.baseline.every((a,n)=>{const b=c.current[n];return a.objectId===b.objectId&&a.field===b.field&&a.level===b.level&&a.value===b.value;});
    });
    if(corrections.length===1){
      candidate.assessment='data_supplement';candidate.certainty='uncertain';
      candidate.sourceValidation={...original,classification:'parser_correction',reason:corrections[0].reason};continue;
    }
    const matches=displayed.filter(c=>c.domain===candidate.domain&&!c.scopedIdentity&&c.stableBindings?.includes(candidate.stableBinding??'')&&sameValues(candidate,c));
    if(matches.length===1&&matches[0].assessment==='confirmed_change'&&matches[0].sourceProof&&sourceHashesValid(matches[0].sourceProof)){
      candidate.assessment='confirmed_change';candidate.certainty='confirmed';
      candidate.sourceValidation={...original,classification:'confirmed_change',reason:'同一对象、技能及字段沿用主对比的双侧原图证明。'};
    }else{
      candidate.assessment='needs_review';candidate.certainty='uncertain';
      candidate.sourceValidation={...original,classification:'needs_review',reason:'补充投影未取得同一对象、技能、字段与数值的唯一双侧来源判定；不能替代主对比的待核实结论。'};
    }
  }
}

function isAlreadyDisplayed(
  candidate: CommonFactDomainChange,
  displayed: DisplayedChange[],
): boolean {
  return displayed.some((change) => {
    if (change.domain !== candidate.domain) return false;
    const sameOwner = change.ownerId === candidate.ownerId
      || change.ownerName === candidate.ownerName;
    if (!sameOwner) return false;
    // A knowledge gain can already be visible as a more conservative pending
    // primary row. The exact same bound missing->known pair adds no new value
    // evidence; keeping it only forward duplicates the field asymmetrically.
    // Never merge a different field/known value or a scoped form/level here,
    // and never change the primary verdict into a confirmed author update.
    const missing = /^(?:未找到|未提取到|旧值缺失|新值缺失)$/u;
    const pendingPrimaryCoversGain = candidate.assessment === 'data_supplement'
      && change.assessment === 'needs_review' && !change.scopedIdentity
      && missing.test(candidate.oldValue) && missing.test(change.oldValue)
      && !missing.test(candidate.newValue)
      && normalizeValue(candidate.newValue) === normalizeValue(change.newValue);
    if (candidate.stableBinding && change.stableBindings) return change.stableBindings.includes(candidate.stableBinding)
      && (candidate.assessment === change.assessment || pendingPrimaryCoversGain)
      && (candidate.assessment === 'confirmed_change'
        || valueMatches(candidate.oldValue, change.oldValue) && valueMatches(candidate.newValue, change.newValue));
    const candidateConcept = fieldConcept(candidate.field);
    const displayedConcept = fieldConcept(change.field);
    if (candidate.domain === 'monster' && candidateConcept === displayedConcept) return true;
    if (candidateConcept === displayedConcept
      && subjectMatches(candidate.subjectName, change.subjectName)) return true;
    const valuesMatch = (
      valueMatches(candidate.oldValue, change.oldValue)
      && valueMatches(candidate.newValue, change.newValue)
    ) || (
      numericEvidenceMatches(candidate.oldValue, change.oldValue)
      && numericEvidenceMatches(candidate.newValue, change.newValue)
    );
    if (candidateConcept === 'probability'
      && subjectMatches(candidate.subjectName, change.subjectName)
      && valueMatches(candidate.newValue, change.newValue)
      && /^(?:未出现|未找到|旧值缺失)$/u.test(candidate.oldValue)) {
      return true;
    }
    if (!valuesMatch) return false;
    return candidateConcept === displayedConcept
      || candidateConcept === 'damage' && displayedConcept === 'skill_content'
      || candidateConcept === 'probability'
      || candidateConcept === 'damage_type';
  });
}

function isDisplayableFactPath(path: string): boolean {
  const normalized = path.toLowerCase();
  if (normalized.startsWith('ability.monster.')
    || normalized.startsWith('capturebonus.')
    || /^capturerules\.(beastmaster|fumo)\.additionalrandomskillrolls(?:\.|$)/.test(normalized)) {
    return false;
  }
  if (normalized === 'appearance.mode' || normalized === 'appearance.chance.status') {
    return false;
  }
  if (/^skill\.comparison\.(?:ability:[^:]+:)?value\./i.test(path)
    || /^skill\.comparison\.related_unit:[^:]+:ability:[^:]+:value\./i.test(path)) {
    return false;
  }
  return !normalized.includes('summoncontext.skillcasttiming');
}

function isMeaningfulStructureChange(
  recordType: 'entity' | 'relation',
  recordId: string,
  kind: 'added' | 'removed' | 'modified',
  relations: Map<string, CommonFactRelation>,
): boolean {
  if (recordType !== 'relation' || kind === 'modified') return false;
  const relation = relations.get(recordId);
  return relation?.type === 'tower_has_skill'
    || relation?.type === 'pet_has_ability'
    || relation?.type === 'rule_has_member';
}

function emptyByDomain(): Record<CommonFactDomainId, number> {
  return {
    hero_tower: 0,
    growth_tower: 0,
    classified_tower: 0,
    monster: 0,
    pet: 0,
    unassigned: 0,
  };
}

export function buildCommonFactDomainCoverage(
  input: BuildDomainCoverageInput,
): CommonFactDomainCoverageReport {
  if (!input.baseline || !input.current || input.commonReport.availability !== 'complete') {
    return {
      availability: input.commonReport.availability,
      coverageComplete: false,
      summary: {
        translated: 0,
        alreadyDisplayed: 0,
        supplemental: 0,
        uncertain: 0,
        unassigned: 0,
        rawChanges: input.commonReport.summary.rawChanges,
        byDomain: emptyByDomain(),
      },
      groups: [],
      issues: input.commonReport.issues,
    };
  }

  const { entities, relations, owners } = buildOwnership([input.baseline, input.current]);
  const wholeObjectChanges = new Set<string>();
  for (const tower of input.towerReport.towers) {
    if (tower.status === 'added' || tower.status === 'removed') {
      const domain = tower.category === '英雄塔' ? 'hero_tower' : 'growth_tower';
      wholeObjectChanges.add(`${domain}:${normalizeValue(tower.towerName)}`);
    }
  }
  for (const tower of input.classifiedTowerReport.towers) {
    if (tower.status === 'added' || tower.status === 'removed') {
      wholeObjectChanges.add(`classified_tower:${normalizeValue(tower.towerName)}`);
    }
  }
  for (const monster of input.monsterReport.monsters) {
    if (monster.status === 'added' || monster.status === 'removed') {
      wholeObjectChanges.add(`monster:${normalizeValue(monster.monsterName)}`);
    }
  }
  const isExcludedMonsterSubject = (subjectId: string) => {
    const relation = relations.get(subjectId);
    const ids = relation ? [relation.fromEntityId, relation.toEntityId] : [subjectId];
    return ids.some(id => !isMonsterGameplayAbility({ abilityId: entities.get(id)?.nativeId }));
  };
  const candidates = new Map<string, CommonFactDomainChange>();
  for (const change of input.commonReport.changes) {
    if (change.comparisonClass === 'technical') continue;
    if (!isDisplayableFactPath(change.fieldPath)) continue;
    if ((/^captureRules\.(beastmaster|fumo)\.(randomSkillPool|scriptDamageByAbility)(\.|$)/.test(change.fieldPath)
      || change.fieldPath === 'ability.monster.scriptDamageEffects')
      && change.kind === 'modified'
      && JSON.stringify(withoutPetSourceLocations(change.oldValue)) === JSON.stringify(withoutPetSourceLocations(change.newValue))) continue;
    const subjectOwners = [...(owners.get(change.subjectId)?.values() ?? [])];
    const resolvedOwners = subjectOwners.length > 0
      ? subjectOwners
      : [{
        domain: 'unassigned' as const,
        id: `unassigned:${change.subjectId}`,
        name: change.subjectName,
      }];
    for (const owner of resolvedOwners) {
      if (wholeObjectChanges.has(`${owner.domain}:${normalizeValue(owner.name)}`)) continue;
      if ((owner.domain === 'monster' || owner.domain === 'pet') && isExcludedMonsterSubject(change.subjectId)) continue;
      const candidate: CommonFactDomainChange = {
        id: `${change.factId}:${ownerKey(owner)}`,
        domain: owner.domain,
        ownerId: owner.id,
        ownerName: owner.name,
        subjectName: subjectLabel(
          change.subjectKind,
          change.subjectId,
          entities,
          relations,
        ),
        field: fieldLabel(change.fieldPath),
        sourceFieldPath: change.fieldPath,
        oldValue: change.kind === 'added'
          ? '未出现'
          : formatFactValue(change.fieldPath, change.oldValue, '旧值缺失'),
        newValue: change.kind === 'removed'
          ? '未出现'
          : formatFactValue(change.fieldPath, change.newValue, '新值缺失'),
        kind: change.kind,
        certainty: change.certainty,
      };
      const skillSubject = change.subjectId.match(/^skill:([^:]+):([^:]+)$/u);
      const skillField = change.fieldPath.match(/^skill\.(?:actual|comparison)\.(.+)$/u);
      const towerField = change.fieldPath.match(/^tower\.actual\.(.+)$/u);
      if (skillSubject && skillField) candidate.stableBinding = JSON.stringify([skillSubject[1], skillSubject[2], skillField[1]]);
      else if (towerField && change.subjectId.startsWith('unit:')) candidate.stableBinding = JSON.stringify([change.subjectId.slice(5), null, towerField[1]]);
      candidate.assessment = change.assessment ?? assessDataChange(candidate.oldValue, candidate.newValue, change.certainty === 'uncertain');
      if (change.baselineStatus === 'unresolved' && change.currentStatus === 'confirmed') {
        candidate.assessment = 'data_supplement';
      }
      if (/^(skill|tower)\.mechanisms\./.test(change.fieldPath)
        && change.kind === 'modified' && candidate.oldValue === candidate.newValue) {
        candidate.newValue += '（条件或参数已变化）';
      }
      const dedupeKey = [
        candidate.domain,
        candidate.ownerId,
        candidate.subjectName,
        candidate.stableBinding ?? fieldConcept(candidate.field),
        normalizeValue(candidate.oldValue),
        normalizeValue(candidate.newValue),
        candidate.kind,
      ].join('|');
      const existing = candidates.get(dedupeKey);
      if (!existing || existing.certainty === 'confirmed' && candidate.certainty === 'uncertain') {
        candidates.set(dedupeKey, candidate);
      }
    }
  }

  for (const change of input.commonReport.structureChanges) {
    const subjectOwners = [...(owners.get(change.recordId)?.values() ?? [])];
    const resolvedOwners = subjectOwners.length > 0
      ? subjectOwners
      : [{
        domain: 'unassigned' as const,
        id: `unassigned:${change.recordId}`,
        name: change.recordId,
      }];
    for (const owner of resolvedOwners) {
      if (wholeObjectChanges.has(`${owner.domain}:${normalizeValue(owner.name)}`)) continue;
      if ((owner.domain === 'monster' || owner.domain === 'pet') && isExcludedMonsterSubject(change.recordId)) continue;
      const candidate: CommonFactDomainChange = {
        id: `structure:${change.recordType}:${change.recordId}:${ownerKey(owner)}`,
        domain: owner.domain,
        ownerId: owner.id,
        ownerName: owner.name,
        subjectName: subjectLabel(
          change.recordType,
          change.recordId,
          entities,
          relations,
        ),
        field: change.recordType === 'entity'
          ? '数据对象'
          : relations.get(change.recordId)?.type === 'rule_has_member'
            ? '固定英雄名单'
            : '技能关联',
        sourceFieldPath: change.recordType === 'relation'
          ? `structure.relation.${relations.get(change.recordId)?.type ?? 'unknown'}`
          : 'structure.entity',
        oldValue: change.kind === 'added'
          ? '未出现'
          : change.kind === 'removed'
            ? '已出现'
            : formatValue(change.oldValue, '旧结构'),
        newValue: change.kind === 'removed'
          ? '未出现'
          : change.kind === 'added'
            ? '已出现'
            : formatValue(change.newValue, '新结构'),
        kind: change.kind,
        certainty: change.certainty,
      };
      if (isMeaningfulStructureChange(
        change.recordType,
        change.recordId,
        change.kind,
        relations,
      )) {
        candidates.set(candidate.id, candidate);
      }
    }
  }

  const translated = mergeCandidates([...candidates.values()]).sort((left, right) =>
    left.domain.localeCompare(right.domain)
    || left.ownerName.localeCompare(right.ownerName, 'zh-CN')
    || left.subjectName.localeCompare(right.subjectName, 'zh-CN')
    || left.field.localeCompare(right.field, 'zh-CN'));
  const displayed = collectDisplayed(input);
  reconcileCommonFactSourceValidation(translated,input);
  const supplemental = translated.filter(
    (candidate) => !isAlreadyDisplayed(candidate, displayed)
      && !isMonsterVariantDetail(candidate, displayed),
  );
  const byDomain = emptyByDomain();
  for (const change of supplemental) byDomain[change.domain] += 1;
  const grouped = new Map<string, CommonFactDomainChange[]>();
  for (const change of supplemental) {
    const key = `${change.domain}:${change.ownerId}`;
    const rows = grouped.get(key) ?? [];
    rows.push(change);
    grouped.set(key, rows);
  }
  const groups = [...grouped.values()].map((changes) => ({
    domain: changes[0].domain,
    ownerId: changes[0].ownerId,
    ownerName: changes[0].ownerName,
    changes,
  })).sort((left, right) =>
    left.domain.localeCompare(right.domain)
    || left.ownerName.localeCompare(right.ownerName, 'zh-CN'));
  const unassigned = supplemental.filter((change) => change.domain === 'unassigned').length;
  const issues = [...input.commonReport.issues];
  if (unassigned > 0) issues.push(`有 ${unassigned} 条变化尚未归属到业务对象`);

  return {
    availability: 'complete',
    coverageComplete: input.commonReport.coverageComplete && unassigned === 0,
    summary: {
      translated: translated.length,
      alreadyDisplayed: translated.length - supplemental.length,
      supplemental: supplemental.length,
      uncertain: supplemental.filter((change) => change.certainty === 'uncertain').length,
      unassigned,
      rawChanges: input.commonReport.summary.rawChanges,
      byDomain,
    },
    groups,
    issues: [...new Set(issues)],
  };
}
