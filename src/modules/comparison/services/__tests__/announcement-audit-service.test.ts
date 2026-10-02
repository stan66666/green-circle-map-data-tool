import { describe, expect, it } from 'vitest';

import type { TowerComparisonReport } from '../../types/comparison.js';
import { buildAnnouncementAudit } from '../announcement-audit-service.js';

const towerReport: TowerComparisonReport = {
  baselineLabel: '旧地图',
  currentLabel: '新地图',
  summary: { total: 3, added: 0, removed: 0, modified: 3, uncertain: 0, unchanged: 0 },
  towers: [
    {
      towerName: '月之女神',
      category: '英雄塔',
      status: 'modified',
      changes: [
        {
          scope: '技能',
          skillName: '精灵守卫',
          field: '伤害',
          oldValue: '智力×3',
          newValue: '智力×智力＋攻击力×4',
          kind: 'modified',
          direction: 'neutral',
          note: null,
        },
      ],
    },
    {
      towerName: '图腾',
      category: '英雄塔',
      status: 'modified',
      changes: [
        {
          scope: '技能',
          skillName: '传送',
          field: '触发概率',
          oldValue: '技能等级×12%',
          newValue: '技能等级×25%',
          kind: 'modified',
          direction: 'buff',
          note: null,
        },
      ],
    },
    {
      towerName: '剑圣塔1级',
      category: '成长塔',
      status: 'modified',
      changes: [
        {
          scope: '塔',
          skillName: null,
          field: '基础攻击',
          oldValue: '80-100',
          newValue: '100-130',
          kind: 'modified',
          direction: 'buff',
          note: null,
        },
      ],
    },
  ],
};

describe('announcement audit service', () => {
  it('links vague announcement lines to the complete actual tower changes', () => {
    const result = buildAnnouncementAudit({
      announcement: {
        schemaVersion: 1,
        mapSha256: 'a'.repeat(64),
        sourceFile: 'war3map.w3i',
        sourceField: 'loadingScreenText',
        sourceFileSha256: 'b'.repeat(64),
        w3iFormatVersion: 25,
        noticeFound: true,
        title: '更新简介',
        rawText: '【更新简介】\n1.月之女神加强\n2.图腾塔加强',
        entries: [
          { index: 1, text: '月之女神加强' },
          { index: 2, text: '图腾塔加强' },
        ],
      },
      towerReport,
      monsterReport: { summary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 }, monsters: [] },
      isLikelyAdjacentVersion: true,
    });

    expect(result.checks[0]).toMatchObject({ status: 'matched', mentionedEntities: ['月之女神'] });
    expect(result.checks[0].actualChanges[0]).toMatchObject({
      entityName: '月之女神',
      field: '伤害',
      oldValue: '智力×3',
      newValue: '智力×智力＋攻击力×4',
    });
    expect(result.unannouncedTowerNames).toEqual(['剑圣塔1级']);
  });

  it('keeps every actual change when the map has no announcement', () => {
    const result = buildAnnouncementAudit({
      announcement: null,
      towerReport,
      monsterReport: { summary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 }, monsters: [] },
      isLikelyAdjacentVersion: false,
    });

    expect(result.noticeFound).toBe(false);
    expect(result.unannouncedTowerNames).toEqual(['月之女神', '图腾', '剑圣塔1级']);
    expect(result.actualComparisonPreserved).toBe(true);
  });

  it('marks an unchanged line copied from the baseline announcement as carried over', () => {
    const announcement = {
      schemaVersion: 1 as const,
      mapSha256: 'a'.repeat(64),
      sourceFile: 'war3map.w3i' as const,
      sourceField: 'loadingScreenText' as const,
      sourceFileSha256: 'b'.repeat(64),
      w3iFormatVersion: 25,
      noticeFound: true,
      title: '更新简介',
      rawText: '1.月之女神加强',
      entries: [{ index: 1, text: '月之女神加强' }],
    };
    const unchangedReport: TowerComparisonReport = {
      baselineLabel: '旧地图',
      currentLabel: '新地图',
      summary: { total: 1, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 1 },
      towers: [{ towerName: '月之女神', category: '英雄塔', status: 'unchanged', changes: [] }],
    };

    const result = buildAnnouncementAudit({
      announcement,
      baselineAnnouncement: announcement,
      towerReport: unchangedReport,
      monsterReport: { summary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 }, monsters: [] },
      isLikelyAdjacentVersion: true,
    });

    expect(result.checks[0]?.status).toBe('carried_over');
  });

  it('公告核对只折叠完全相同的行并保留不等价的完整证据', () => {
    const duplicateReport: TowerComparisonReport = {
      baselineLabel: '旧地图',
      currentLabel: '新地图',
      summary: { total: 1, added: 0, removed: 0, modified: 1, uncertain: 0, unchanged: 0 },
      towers: [{
        towerName: '猛犸',
        category: '英雄塔',
        status: 'modified',
        changes: [
          {
            scope: '技能',
            skillName: '雷霆',
            field: '实际效果',
            oldValue: '降低30%-60%移动速度；降低30%移动速度；造成100点伤害',
            newValue: '降低30%-60%移动速度；降低4点护甲；降低30%移动速度；造成100点伤害',
            kind: 'modified',
            direction: 'neutral',
            note: null,
          },
          {
            scope: '技能',
            skillName: '雷霆',
            field: '实际效果',
            oldValue: '降低30%移动速度；造成100点伤害',
            newValue: '降低30%移动速度；降低4点护甲；造成100点伤害',
            kind: 'modified',
            direction: 'neutral',
            note: null,
          },
          {
            scope: '技能',
            skillName: '雷霆',
            field: '实际效果',
            oldValue: '降低30%移动速度；造成100点伤害',
            newValue: '降低30%移动速度；降低4点护甲；造成100点伤害',
            kind: 'modified',
            direction: 'neutral',
            note: null,
          },
        ],
      }],
    };

    const result = buildAnnouncementAudit({
      announcement: {
        schemaVersion: 1,
        mapSha256: 'a'.repeat(64),
        sourceFile: 'war3map.w3i',
        sourceField: 'loadingScreenText',
        sourceFileSha256: 'b'.repeat(64),
        w3iFormatVersion: 25,
        noticeFound: true,
        title: '更新简介',
        rawText: '1.猛犸加强',
        entries: [{ index: 1, text: '猛犸加强' }],
      },
      towerReport: duplicateReport,
      monsterReport: { summary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 }, monsters: [] },
      isLikelyAdjacentVersion: true,
    });

    expect(result.checks[0].actualChanges).toEqual([
      expect.objectContaining({
        entityName: '猛犸',
        skillName: '雷霆',
        oldValue: '降低30%-60%移动速度；降低30%移动速度；造成100点伤害',
        newValue: '降低30%-60%移动速度；降低4点护甲；降低30%移动速度；造成100点伤害',
      }),
      expect.objectContaining({
        entityName: '猛犸',
        skillName: '雷霆',
        oldValue: '降低30%移动速度；造成100点伤害',
        newValue: '降低30%移动速度；降低4点护甲；造成100点伤害',
      }),
    ]);
  });

  it('双技能公告只接受对应机制变化并识别简称', () => {
    const result = buildAnnouncementAudit({
      announcement: {
        schemaVersion: 1,
        mapSha256: 'a'.repeat(64),
        sourceFile: 'war3map.w3i',
        sourceField: 'loadingScreenText',
        sourceFileSha256: 'b'.repeat(64),
        w3iFormatVersion: 25,
        noticeFound: true,
        title: '更新简介',
        rawText: '1.调整怪物9波剑士、22波巫师、33波熊猫有几率双技能',
        entries: [{ index: 1, text: '调整怪物9波剑士、22波巫师、33波熊猫有几率双技能' }],
      },
      towerReport: { ...towerReport, towers: [], summary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0 } },
      monsterReport: {
        summary: { baselineTotal: 3, currentTotal: 3, comparable: 3, added: 0, removed: 0, modified: 3, unchanged: 0 },
        monsters: ['剑士', '不死族巫师', '小熊猫'].map((monsterName, index) => ({
          key: `monster-${index + 1}`,
          monsterName,
          appearsInWaves: [],
          dataScopes: ['波次怪物' as const],
          status: 'modified' as const,
          changes: [
            { field: '攻击方式一攻击力', oldValue: '10', newValue: '20' },
            { field: `驯化额外技能 · 技能${index + 1}`, oldValue: '旧版本没有', newValue: '额外技能判定 1/3' },
          ],
        })),
      },
      isLikelyAdjacentVersion: true,
    });

    expect(result.checks[0]).toMatchObject({
      status: 'matched',
      mentionedEntities: ['剑士', '不死族巫师', '小熊猫'],
    });
    expect(result.checks[0]?.actualChanges).toHaveLength(3);
    expect(result.checks[0]?.actualChanges.every((change) => change.field.includes('驯化额外技能'))).toBe(true);
  });

  it('不会用普通攻击变化冒充双技能变化', () => {
    const result = buildAnnouncementAudit({
      announcement: {
        schemaVersion: 1,
        mapSha256: 'a'.repeat(64),
        sourceFile: 'war3map.w3i',
        sourceField: 'loadingScreenText',
        sourceFileSha256: 'b'.repeat(64),
        w3iFormatVersion: 25,
        noticeFound: true,
        title: '更新简介',
        rawText: '1.剑士有几率双技能',
        entries: [{ index: 1, text: '剑士有几率双技能' }],
      },
      towerReport: { ...towerReport, towers: [], summary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0 } },
      monsterReport: {
        summary: { baselineTotal: 1, currentTotal: 1, comparable: 1, added: 0, removed: 0, modified: 1, unchanged: 0 },
        monsters: [{
          key: 'monster-1', monsterName: '剑士', appearsInWaves: [9], dataScopes: ['波次怪物'], status: 'modified',
          changes: [{ field: '攻击方式一攻击力', oldValue: '10', newValue: '20' }],
        }],
      },
      isLikelyAdjacentVersion: true,
    });

    expect(result.checks[0]?.status).toBe('mentioned_no_change');
    expect(result.checks[0]?.actualChanges).toEqual([]);
  });

  it('可从分类塔、规则池与关系事实映射公告，而不依赖公告专用白名单', () => {
    const result = buildAnnouncementAudit({
      announcement: {
        schemaVersion: 1,
        mapSha256: 'a'.repeat(64),
        sourceFile: 'war3map.w3i',
        sourceField: 'loadingScreenText',
        sourceFileSha256: 'b'.repeat(64),
        w3iFormatVersion: 25,
        noticeFound: true,
        title: '更新简介',
        rawText: '1.兽王有2%概率抓到双技能怪物\n2.冰封塔调整\n3.固定英雄新增凤凰塔',
        entries: [
          { index: 1, text: '兽王有2%概率抓到双技能怪物' },
          { index: 2, text: '冰封塔调整' },
          { index: 3, text: '固定英雄新增凤凰塔' },
        ],
      },
      towerReport: { ...towerReport, towers: [], summary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0 } },
      monsterReport: {
        summary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 },
        monsters: [{
          key: 'rule:beastmaster', monsterName: '兽王宝宝随机技能池', appearsInWaves: [], dataScopes: ['兽王宝宝'], status: 'modified',
          changes: [{ field: '双技能额外判定', oldValue: '没有额外随机技能判定', newValue: '2%（1/50）' }],
        }],
      },
      classifiedTowerReport: {
        summary: { total: 1, added: 0, removed: 0, modified: 1, uncertain: 0, unchanged: 0, coverageOnly: 0 },
        towers: [{
          categoryId: 'original', categoryLabel: '原生塔', towerName: '冰封塔', subgroup: '', status: 'modified',
          changes: [{ subjectName: '冰封', field: '1级效果', oldValue: '范围650，0.2秒', newValue: '范围700，0.3秒', kind: 'modified', direction: 'neutral' }],
        }],
      },
      commonFactDomainCoverage: {
        availability: 'complete', coverageComplete: true,
        summary: { translated: 1, alreadyDisplayed: 0, supplemental: 1, uncertain: 0, unassigned: 0, rawChanges: 1, byDomain: { hero_tower: 1, growth_tower: 0, classified_tower: 0, monster: 0, pet: 0, unassigned: 0 } },
        groups: [{
          domain: 'hero_tower', ownerId: 'fixed-heroes', ownerName: '英雄旗帜固定英雄',
          changes: [{ id: 'phoenix', domain: 'hero_tower', ownerId: 'fixed-heroes', ownerName: '英雄旗帜固定英雄', subjectName: '凤凰塔', field: '固定英雄名单', sourceFieldPath: 'structure.relation.rule_has_member', oldValue: '未出现', newValue: '已出现', kind: 'added', certainty: 'confirmed' }],
        }],
        issues: [],
      },
      isLikelyAdjacentVersion: true,
    });

    expect(result.checks.map((check) => check.status)).toEqual(['matched', 'matched', 'matched']);
    expect(result.checks[0]?.actualChanges[0]?.field).toBe('双技能额外判定');
    expect(result.checks[1]?.actualChanges[0]?.entityType).toBe('分类塔');
    expect(result.checks[2]?.actualChanges[0]?.field).toBe('固定英雄名单');
  });
});
