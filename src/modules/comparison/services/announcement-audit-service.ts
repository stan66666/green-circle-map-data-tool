import type { UpdateAnnouncementDocument } from '../types/map-artifact.js';
import type {
  AnnouncementActualChange,
  AnnouncementAudit,
  ClassifiedTowerComparisonReport,
  CommonFactDomainCoverageReport,
  MonsterComparisonReport,
  PlayerMonsterComparison,
  PlayerTowerComparison,
  TowerComparisonReport,
} from '../types/comparison.js';
import { deduplicateComparisonChanges } from '../utils/comparison-change-deduplication.js';

interface BuildAnnouncementAuditInput {
  announcement: UpdateAnnouncementDocument | null;
  baselineAnnouncement?: UpdateAnnouncementDocument | null;
  towerReport: TowerComparisonReport;
  monsterReport: MonsterComparisonReport;
  classifiedTowerReport?: ClassifiedTowerComparisonReport;
  commonFactDomainCoverage?: CommonFactDomainCoverageReport;
  isLikelyAdjacentVersion: boolean;
}

interface EntityMatch {
  identity: string;
  name: string;
  aliases: string[];
  actualChanges: AnnouncementActualChange[];
}

function compactText(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('zh-CN')
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function towerAliases(name: string): string[] {
  const compact = compactText(name);
  const withoutLevel = compact.replace(/(?:塔)?(?:\d+级|max)$/iu, '');
  const withoutTower = withoutLevel.replace(/塔$/u, '');
  const withoutRole = withoutTower.replace(/(?:觉醒者|召唤师|指挥官)$/u, '');
  return [...new Set([compact, withoutLevel, withoutTower, withoutRole])]
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);
}

function monsterAliases(name: string): string[] {
  const compact = compactText(name);
  const withoutFaction = compact.replace(/^(?:不死族|亡灵族|兽族|人族|暗夜精灵族)/u, '');
  const withoutSize = withoutFaction.length > 2
    ? withoutFaction.replace(/^[小大]/u, '')
    : withoutFaction;
  const withoutPool = withoutFaction.replace(/(?:宝宝)?随机技能池$/u, '');
  return [...new Set([compact, withoutFaction, withoutSize, withoutPool])]
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);
}

function mentionsAlias(text: string, alias: string): boolean {
  if (alias.length > 1) return text.includes(alias);
  // A single character may also be part of another entity's name. Require
  // an explicit subject/action position and a tower/property suffix.
  const escaped=alias.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
  return new RegExp(`(?:^|加强|增强|削弱|调整|优化|修复|提高|降低|增加|减少)${escaped}(?=的|塔|基础|技能|攻击|伤害|冷却|攻速|加强|削弱|调整|$)`,'u').test(text);
}

function deduplicateActualChanges(
  changes: AnnouncementActualChange[],
): AnnouncementActualChange[] {
  return deduplicateComparisonChanges(
    changes,
    (change) => [
      change.entityType,
      change.entityName,
      change.skillName ?? '',
    ].join('\u0000'),
  );
}

function towerActualChanges(tower: PlayerTowerComparison): AnnouncementActualChange[] {
  return deduplicateActualChanges(tower.changes
    .filter((change) => change.kind !== 'uncertain'&&(!change.assessment||change.assessment==='confirmed_change'))
    .map((change) => ({
      entityType: tower.category,
      entityName: tower.towerName,
      skillName: change.skillName,
      field: change.field,
      oldValue: change.oldValue,
      newValue: change.newValue,
    })));
}

function monsterActualChanges(
  monster: PlayerMonsterComparison,
): AnnouncementActualChange[] {
  return deduplicateActualChanges(monster.changes
    .filter(change => !change.assessment || change.assessment === 'confirmed_change')
    .map((change) => ({
    entityType: '怪物',
    entityName: monster.monsterName,
    skillName: null,
    field: change.field,
    oldValue: change.oldValue,
    newValue: change.newValue,
  })));
}

function announcementRelevantChanges(
  entryText: string,
  changes: AnnouncementActualChange[],
): AnnouncementActualChange[] {
  if (/双技能|两个技能/u.test(entryText)) {
    return changes.filter((change) => /驯化额外技能|双技能/u.test(change.field));
  }
  const speed=/攻击速度|攻速/u.test(entryText),damage=/伤害/u.test(entryText);
  if(speed||damage)return changes.filter(change=>
    (speed&&/攻击速度|攻速|攻击间隔/u.test(change.field))||
    (damage&&/伤害|计算式/u.test(change.field)));

  return changes;
}

function entitiesFromReports(
  towerReport: TowerComparisonReport,
  monsterReport: MonsterComparisonReport,
  classifiedTowerReport?: ClassifiedTowerComparisonReport,
  commonFactDomainCoverage?: CommonFactDomainCoverageReport,
): EntityMatch[] {
  const towers = towerReport.towers.map((tower) => ({
    identity: `${tower.category}:${tower.towerName}`,
    name: tower.towerName,
    aliases: towerAliases(tower.towerName),
    actualChanges: towerActualChanges(tower),
  }));
  const monstersByName = new Map<string, EntityMatch>();
  for (const monster of monsterReport.monsters) {
    const existing = monstersByName.get(monster.monsterName);
    if (existing) {
      existing.actualChanges.push(...monsterActualChanges(monster));
      existing.actualChanges = deduplicateActualChanges(existing.actualChanges);
      continue;
    }
    monstersByName.set(monster.monsterName, {
      identity: `怪物:${monster.monsterName}`,
      name: monster.monsterName,
      aliases: monsterAliases(monster.monsterName),
      actualChanges: monsterActualChanges(monster),
    });
  }
  const classified = (classifiedTowerReport?.towers ?? []).map((tower) => ({
    identity: `分类塔:${tower.towerName}`,
    name: tower.towerName,
    aliases: towerAliases(tower.towerName),
    actualChanges: deduplicateActualChanges(tower.changes
      .filter((change) => change.kind !== 'uncertain'&&(!change.assessment||change.assessment==='confirmed_change'))
      .map((change) => ({
        entityType: '分类塔' as const,
        entityName: tower.towerName,
        skillName: change.subjectName || null,
        field: change.field,
        oldValue: change.oldValue,
        newValue: change.newValue,
      }))),
  }));
  const common = (commonFactDomainCoverage?.groups ?? []).flatMap((group) =>
    group.changes
      .filter((change) => change.certainty === 'confirmed'&&(!change.assessment||change.assessment==='confirmed_change'))
      .map((change) => ({
        identity: `公共事实:${change.id}`,
        name: change.subjectName || group.ownerName,
        aliases: [...new Set([
          ...towerAliases(group.ownerName),
          ...towerAliases(change.subjectName),
        ])],
        actualChanges: [{
          entityType: '系统规则' as const,
          entityName: group.ownerName,
          skillName: change.subjectName || null,
          field: change.field,
          oldValue: change.oldValue,
          newValue: change.newValue,
        }],
      })),
  );
  return [...towers, ...classified, ...monstersByName.values(), ...common];
}

export function buildAnnouncementAudit(
  input: BuildAnnouncementAuditInput,
): AnnouncementAudit {
  const entities = entitiesFromReports(
    input.towerReport,
    input.monsterReport,
    input.classifiedTowerReport,
    input.commonFactDomainCoverage,
  );
  const mentionedEntityIds = new Set<string>();
  const announcement = input.announcement;
  const baselineEntries = new Set(
    (input.baselineAnnouncement?.entries ?? []).map((entry) => compactText(entry.text)),
  );

  const checks = announcement?.noticeFound
    ? announcement.entries.map((entry) => {
        const entryText = compactText(entry.text);
        // Apply each clause's topic only to its own entities. A speed change
        // for one hero must not claim another hero's damage announcement.
        const clauses=entry.text.split(/[/／;；,，\n]/u).map(compactText).filter(Boolean);
        const matchedEntities=entities.filter(entity=>clauses.some(clause=>
          entity.aliases.some(alias=>mentionsAlias(clause,alias))));
        matchedEntities.forEach(entity=>mentionedEntityIds.add(entity.identity));
        const relevantByEntity=new Map(matchedEntities.map(entity=>[entity.identity,
          deduplicateActualChanges(clauses.filter(clause=>entity.aliases.some(alias=>mentionsAlias(clause,alias)))
            .flatMap(clause=>announcementRelevantChanges(clause,entity.actualChanges)))]));
        const entitiesWithRelevantChanges=matchedEntities.filter(entity=>relevantByEntity.get(entity.identity)!.length>0);
        const actualChanges=deduplicateActualChanges(entitiesWithRelevantChanges.flatMap(entity=>relevantByEntity.get(entity.identity)!));
        return {
          index: entry.index,
          text: entry.text,
          status:
            actualChanges.length > 0
              ? entitiesWithRelevantChanges.length === matchedEntities.length
                ? ('matched' as const)
                : ('partially_matched' as const)
              : baselineEntries.has(entryText)
                ? ('carried_over' as const)
              : matchedEntities.length > 0
                ? ('mentioned_no_change' as const)
                : ('unresolved' as const),
          mentionedEntities: [...new Set(matchedEntities.map((entity) => entity.name))],
          actualChanges,
        };
      })
    : [];

  const unannouncedTowerNames = entities
    .filter(
      (entity) =>
        !entity.identity.startsWith('怪物:') &&
        entity.actualChanges.length > 0 &&
        !mentionedEntityIds.has(entity.identity),
    )
    .map((entity) => entity.name);
  const unannouncedMonsterNames = entities
    .filter(
      (entity) =>
        entity.identity.startsWith('怪物:') &&
        entity.actualChanges.length > 0 &&
        !mentionedEntityIds.has(entity.identity),
    )
    .map((entity) => entity.name);

  return {
    noticeFound: announcement?.noticeFound ?? false,
    title: announcement?.title ?? null,
    rawText: announcement?.rawText ?? '',
    isLikelyAdjacentVersion: input.isLikelyAdjacentVersion,
    checks,
    unannouncedTowerNames: [...new Set(unannouncedTowerNames)],
    unannouncedMonsterNames: [...new Set(unannouncedMonsterNames)],
    actualComparisonPreserved: true,
  };
}
