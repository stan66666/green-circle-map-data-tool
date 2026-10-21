import type {
  ClassifiedTower,
  ClassifiedTowerDataView,
  ClassifiedTowerInteraction,
} from '@/modules/classified-towers/types/classified-tower.js';
import type {
  ClassifiedTowerComparison,
  ClassifiedTowerComparisonReport,
  ClassifiedTowerFieldChange,
  ComparisonChangeKind,
  TowerComparisonStatus,
} from '../types/comparison.js';
import { classifyChangeDirection } from '../utils/change-magnitude.js';
import { assessDataChange } from '../utils/change-assessment.js';

const UNKNOWN = '未找到';

interface FlatField {
  subjectName: string;
  field: string;
  value: string;
}

function clean(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

function attachIdentity<T extends ClassifiedTowerFieldChange>(
  change: T,
  entityId: string,
  fieldId: string,
): T {
  Object.defineProperty(change, 'identity', {
    configurable: true,
    enumerable: true,
    value: { entityId, fieldId },
    writable: true,
  });
  return change;
}

function known(value: string): boolean {
  const normalized = clean(value);
  return normalized.length > 0 && normalized !== UNKNOWN;
}

function addField(
  fields: Map<string, FlatField>,
  identity: string,
  subjectName: string,
  field: string,
  value: string,
): void {
  if (!known(value)) return;
  fields.set(identity, { subjectName, field, value: clean(value) });
}

function occurrenceIdentity(
  counts: Map<string, number>,
  prefix: string,
): string {
  const count = (counts.get(prefix) ?? 0) + 1;
  counts.set(prefix, count);
  return `${prefix}:${count}`;
}

function flattenTower(tower: ClassifiedTower): Map<string, FlatField> {
  const fields = new Map<string, FlatField>();
  const levelCounts = new Map<string, number>();
  for (const level of tower.bodyLevels) {
    const levelName = clean(level.level) || '本体';
    const identity = occurrenceIdentity(levelCounts, levelName);
    const subject = `塔本体 · ${levelName}`;
    addField(fields, `body:${identity}:attack`, subject, '攻击', level.attack);
    addField(fields, `body:${identity}:attackType`, subject, '攻击类型', level.attackType);
    addField(fields, `body:${identity}:attackInterval`, subject, '攻击间隔', level.attackInterval);
    addField(fields, `body:${identity}:range`, subject, '范围', level.range);
    addField(fields, `body:${identity}:cost`, subject, '费用', level.cost);
  }

  const skillCounts = new Map<string, number>();
  for (const skill of tower.skills) {
    const skillName = clean(skill.name) || '技能';
    const scope = clean(skill.scope);
    const skillKey = clean(skill.key) || `${skillName}|${scope}`;
    const identity = occurrenceIdentity(skillCounts, `skill:${skillKey}`);
    const subject = scope ? `${skillName} · ${scope}` : skillName;
    addField(fields, `skill:${identity}:effect`, subject, '技能效果', skill.effect);
    addField(fields, `skill:${identity}:levelOne`, subject, '1级效果', skill.levelOne);
    addField(fields, `skill:${identity}:maximum`, subject, '满级效果', skill.maximum);
    addField(fields, `skill:${identity}:talents`, subject, '天赋效果', skill.talents);
    addField(fields, `skill:${identity}:damage`, subject, '伤害', skill.damage);
    addField(fields, `skill:${identity}:damageType`, subject, '伤害类型', skill.damageType);
    addField(fields, `skill:${identity}:cooldown`, subject, '冷却', skill.cooldown);
    addField(fields, `skill:${identity}:range`, subject, '范围', skill.range);
    addField(fields, `skill:${identity}:probability`, subject, '概率', skill.probability);
    addField(fields, `skill:${identity}:trigger`, subject, '触发条件', skill.trigger);
    addField(fields, `skill:${identity}:restrictions`, subject, '限制', skill.restrictions);
  }
  return fields;
}

function flattenInteraction(
  interaction: ClassifiedTowerInteraction,
): Map<string, FlatField> {
  const subject = clean(interaction.name) || '塔联动';
  const fields = new Map<string, FlatField>();
  addField(fields, 'requirements', subject, '联动条件', interaction.requirements.join(' + '));
  addField(fields, 'result', subject, '联动结果', interaction.result);
  addField(fields, 'effect', subject, '联动效果', interaction.effect);
  return fields;
}

function fieldChanges(
  baseline: Map<string, FlatField>,
  current: Map<string, FlatField>,
  entityId: string,
  addedOrRemoved?: 'added' | 'removed',
): ClassifiedTowerFieldChange[] {
  const identities = [...new Set([...baseline.keys(), ...current.keys()])].sort();
  const changes: ClassifiedTowerFieldChange[] = [];
  for (const identity of identities) {
    const oldField = baseline.get(identity);
    const newField = current.get(identity);
    const oldValue = oldField?.value ?? UNKNOWN;
    const newValue = newField?.value ?? (addedOrRemoved === 'removed' ? '已删除' : UNKNOWN);
    const assessment = addedOrRemoved ? 'confirmed_change' : assessDataChange(oldValue, newValue);
    const kind: ComparisonChangeKind = addedOrRemoved ?? (assessment === 'confirmed_change' ? 'modified' : 'uncertain');
    if (oldValue === newValue) continue;
    if (kind === 'modified' && oldValue === newValue) continue;
    const field = newField?.field ?? oldField?.field ?? '内容';
    changes.push(attachIdentity({
      subjectName: newField?.subjectName ?? oldField?.subjectName ?? '塔本体',
      field,
      oldValue,
      newValue,
      kind,
      assessment,
      direction:
        kind === 'modified'
          ? classifyChangeDirection(oldValue, newValue, field)
          : 'neutral',
    }, entityId, identity));
  }
  return changes;
}

function status(changes: ClassifiedTowerFieldChange[]): TowerComparisonStatus {
  if (changes.some(change => change.kind === 'uncertain')) return 'uncertain';
  return changes.length > 0 ? 'modified' : 'unchanged';
}

function presenceChange(kind: 'added' | 'removed', entityId: string): ClassifiedTowerFieldChange {
  return attachIdentity({
    subjectName: '塔本体',
    field: '塔状态',
    oldValue: kind === 'added' ? '旧版本不存在' : '旧版本存在',
    newValue: kind === 'added' ? '新版本新增' : '新版本已删除',
    kind,
    direction: 'neutral',
  }, entityId, '__status__');
}

function towerIdentity(categoryId: string, tower: ClassifiedTower): string {
  const internalId = clean(tower.internalId ?? '');
  return internalId
    ? `id:${internalId}`
    : `legacy:${categoryId}:${clean(tower.subgroup)}:${clean(tower.name)}`;
}

function compareTowers(
  baselineView: ClassifiedTowerDataView,
  currentView: ClassifiedTowerDataView,
): { towers: ClassifiedTowerComparison[]; coverageOnly: number } {
  const oldCategories = new Map(baselineView.categories.map((category) => [category.id, category]));
  const newCategories = new Map(currentView.categories.map((category) => [category.id, category]));
  const oldTowers = new Map(
    baselineView.categories.flatMap((category) =>
      category.towers.map((tower) => [
        towerIdentity(category.id, tower),
        { category, tower },
      ] as const),
    ),
  );
  const newTowers = new Map(
    currentView.categories.flatMap((category) =>
      category.towers.map((tower) => [
        towerIdentity(category.id, tower),
        { category, tower },
      ] as const),
    ),
  );
  const results: ClassifiedTowerComparison[] = [];
  let coverageOnly = 0;
  const oldInventory = baselineView.inventory;
  const newInventory = currentView.inventory;
  const presenceComparable =
    oldInventory?.isComplete === true
    && newInventory?.isComplete === true
    && oldInventory.parserVersion.length > 0
    && oldInventory.parserVersion === newInventory.parserVersion
    && oldInventory.profileSchemaVersion === newInventory.profileSchemaVersion;

  const identities = [...new Set([...oldTowers.keys(), ...newTowers.keys()])].sort();
  for (const identity of identities) {
    const oldRecord = oldTowers.get(identity);
    const newRecord = newTowers.get(identity);
    if (!oldRecord || !newRecord) {
      if (!presenceComparable || !identity.startsWith('id:')) {
        coverageOnly += 1;
        continue;
      }
      const kind = oldRecord ? 'removed' : 'added';
      const record = newRecord ?? oldRecord;
      if (!record) continue;
      results.push({
        categoryId: record.category.id,
        categoryLabel: record.category.label,
        towerName: clean(record.tower.name),
        subgroup: clean(record.tower.subgroup),
        status: kind,
        changes: [presenceChange(kind, towerIdentity(record.category.id, record.tower))],
      });
      continue;
    }
    const changes = fieldChanges(
      flattenTower(oldRecord.tower),
      flattenTower(newRecord.tower),
      towerIdentity(newRecord.category.id, newRecord.tower),
    );
    results.push({
      categoryId: newRecord.category.id,
      categoryLabel: newRecord.category.label,
      towerName: clean(newRecord.tower.name || oldRecord.tower.name),
      subgroup: clean(newRecord.tower.subgroup || oldRecord.tower.subgroup),
      status: status(changes),
      changes,
    });
  }

  const categoryIds = [...new Set([...oldCategories.keys(), ...newCategories.keys()])];
  for (const categoryId of categoryIds) {
    const oldCategory = oldCategories.get(categoryId);
    const newCategory = newCategories.get(categoryId);
    const categoryLabel = newCategory?.label ?? oldCategory?.label ?? '分类塔';
    const oldInteractions = new Map(
      (oldCategory?.interactions ?? []).map((item) => [clean(item.key), item]),
    );
    const newInteractions = new Map(
      (newCategory?.interactions ?? []).map((item) => [clean(item.key), item]),
    );
    const interactionNames = [...new Set([...oldInteractions.keys(), ...newInteractions.keys()])]
      .filter(Boolean)
      .sort();
    for (const interactionKey of interactionNames) {
      const oldInteraction = oldInteractions.get(interactionKey);
      const newInteraction = newInteractions.get(interactionKey);
      if (!oldInteraction || !newInteraction) {
        coverageOnly += 1;
        continue;
      }
      const changes = fieldChanges(
        flattenInteraction(oldInteraction),
        flattenInteraction(newInteraction),
        `${categoryId}:interaction:${interactionKey}`,
      );
      const name = clean(newInteraction.name || oldInteraction.name);
      results.push({
        categoryId,
        categoryLabel,
        towerName: name,
        subgroup: '塔联动',
        status: status(changes),
        changes,
      });
    }
  }
  const towers = results.sort((left, right) => {
    if (left.status !== right.status) {
      const order: Record<TowerComparisonStatus, number> = {
        modified: 0,
        added: 1,
        removed: 2,
        uncertain: 3,
        unchanged: 4,
      };
      return order[left.status] - order[right.status];
    }
    return left.towerName.localeCompare(right.towerName, 'zh-CN');
  });
  return { towers, coverageOnly };
}

export function buildClassifiedTowerComparisonReport(
  baseline: ClassifiedTowerDataView,
  current: ClassifiedTowerDataView,
): ClassifiedTowerComparisonReport {
  const comparison = compareTowers(baseline, current);
  const towers = comparison.towers;
  if(/^[a-f0-9]{64}$/u.test(baseline.mapSha256)&&baseline.mapSha256===current.mapSha256){for(const tower of towers){tower.status='unchanged';tower.changes=[];}comparison.coverageOnly=0;}
  return {
    summary: {
      total: towers.length,
      added: towers.filter((tower) => tower.status === 'added').length,
      removed: towers.filter((tower) => tower.status === 'removed').length,
      modified: towers.filter((tower) => tower.status === 'modified').length,
      uncertain: towers.filter((tower) => tower.status === 'uncertain').length,
      unchanged: towers.filter((tower) => tower.status === 'unchanged').length,
      coverageOnly: comparison.coverageOnly,
    },
    towers,
  };
}
