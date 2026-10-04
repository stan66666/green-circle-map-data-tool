import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import parserConfig from '../../../../../config/map-parser.json' with { type: 'json' };
import reviewedGold from '../../../../../config/historical-comparison-gold.json' with { type: 'json' };

import { MapRepository } from '../../../maps/repository/map-repository.js';
import { ComparisonService } from '../comparison-service.js';

function databasePath(): string {
  return process.env.GREEN_CIRCLE_TEST_DATABASE
    ? path.resolve(process.env.GREEN_CIRCLE_TEST_DATABASE)
    : path.join(process.cwd(), 'app_data', 'database', 'green-circle.db');
}

describe('真实地图总对比入口回归', () => {
  it('正式库地图列表保留全部可选版本且不执行全量对比读取', async () => {
    const database = new DatabaseSync(
      databasePath(),
      { readOnly: true },
    );
    try {
      const repository = new MapRepository(database);
      const service = new ComparisonService({
        repository,
        expectedParserVersion: parserConfig.parserVersion,
        expectedProfileSchemaVersion: parserConfig.profileSchemaVersion,
      });
      const validate = vi.spyOn(service, 'assertMapReadyForComparison');
      const expected = repository.listMaps('withArchived')
        .filter((map) => map.dataRole !== 'bundled_history');
      const options = await service.listComparableMaps();
      expect(expected.length).toBeGreaterThanOrEqual(2);
      expect(new Set(options.map((map) => map.mapId))).toEqual(new Set(expected.map((map) => map.id)));
      expect(options.every((map) => map.status === 'ready' || map.status === 'needs_review')).toBe(true);
      expect(validate).not.toHaveBeenCalled();
    } finally {
      database.close();
    }
  });

  it('可以对比正式库中最近两张已解析地图', async () => {
    const database = new DatabaseSync(
      databasePath(),
      { readOnly: true },
    );

    try {
      database.exec('PRAGMA foreign_keys = ON;');
      const repository = new MapRepository(database);
      const maps = repository.listMaps('withArchived');
      expect(maps.length).toBeGreaterThanOrEqual(2);

      const report = await new ComparisonService({ repository }).compare({
        baselineMapId: maps[1].id,
        currentMapId: maps[0].id,
      });

      expect(report.summary.total).toBeGreaterThan(0);
      expect(report.monsterSummary.comparable).toBeGreaterThan(0);
    } finally {
      database.close();
    }
  }, 15_000);

  it('正式入口会显示 V8.5.8 到 V8.6.5 的三种新增怪物', async () => {
    const database = new DatabaseSync(
      databasePath(),
      { readOnly: true },
    );

    try {
      database.exec('PRAGMA foreign_keys = ON;');
      const repository = new MapRepository(database);
      const report = await new ComparisonService({ repository }).compare({
        baselineMapId: '5c1106ee-7347-4d6e-9039-4995922bea10',
        currentMapId: 'd29d68a2-4248-4041-8c66-6a906e6b343f',
      });

      expect(report.monsterSummary).toMatchObject({
        baselineTotal: 204,
        currentTotal: 207,
        added: 3,
        removed: 0,
      });
      expect(new Set(
        report.monsters
          .filter((monster) => monster.status === 'added')
          .map((monster) => monster.monsterName),
      )).toEqual(new Set(['金色的骑士', '强盗领主', '地狱火']));
    } finally {
      database.close();
    }
  }, 15_000);

  it('V8.7.9 到 V8.8.1 的公共事实补漏结果完整且区分推断数据', async () => {
    const database = new DatabaseSync(
      databasePath(),
      { readOnly: true },
    );

    try {
      database.exec('PRAGMA foreign_keys = ON;');
      const repository = new MapRepository(database);
      const report = await new ComparisonService({ repository }).compare({
        baselineMapId: '5af54bd3-b387-4ed6-982d-5cc1d3e5d355',
        currentMapId: '7961faf2-4336-4922-8a3f-540e8a8e1e68',
      });

      expect(report.commonFactComparison).toMatchObject({
        availability: 'complete',
        coverageComplete: false,
        legacySummary: {
          uncertain: 2,
          rawChanges: 623,
          semanticChanges: 181,
          structureChanges: 14,
          changedArtifacts: 6,
          unresolvedArtifacts: 0,
        },
      });
      expect(report.commonFactDomainCoverage).toMatchObject({
        availability: 'complete',
        coverageComplete: false,
        // Keep the old gold receipt intact. Stable field identity now retains
        // separate talent properties while preserving all three review rows.
        summary: {...reviewedGold.historicalDomain.expected, translated: 97, alreadyDisplayed: 94},
      });

      const supplements = report.commonFactDomainCoverage?.groups.flatMap(
        (group) => group.changes,
      ) ?? [];
      expect(supplements.map((change) => [
        change.ownerName,
        change.subjectName,
        change.field,
        change.certainty,
      ])).toEqual([
        ['天神塔', '雷霆一击', '费用', 'uncertain'],
        ['怪物公共规则', 'monster repository', '伤害', 'uncertain'],
        ['怪物公共规则', 'monster repository', 'randomSkillPool', 'uncertain'],
      ]);
      expect(supplements.slice(1).map((change) => change.id.split(':monster:')[0]))
        .toEqual(reviewedGold.historicalDomain.newReviewEvents.map((event) => event.eventId));
      expect(supplements.slice(1).every((change) => change.assessment === 'needs_review')).toBe(true);
      for (const expected of reviewedGold.historicalDomain.newReviewEvents) {
        expect(report.commonFactComparison?.changes.find((change) => change.factId === expected.eventId))
          .toMatchObject({ assessment: 'needs_review', certainty: 'uncertain', runtimeEffectState: 'unknown' });
      }
      expect(supplements[0]).toMatchObject({
        oldValue: '未找到',
        newValue: '0点魔法（用户确认）',
        certainty: 'uncertain',
        assessment: 'data_supplement',
      });
      const wolfLinkId = 'relation:f13722a6224feb2c7e1668ee';
      expect(report.commonFactComparison?.changes.some((change) => change.subjectId === wolfLinkId)).toBe(false);
      expect(report.commonFactComparison?.structureChanges.some((change) => change.recordId === wolfLinkId)).toBe(false);
    } finally {
      database.close();
    }
  }, 60_000);

  it('V8.8.1 到 V8.8.2 会显示三种驯化双技能且不制造内部单位噪声', async () => {
    const database = new DatabaseSync(databasePath(), { readOnly: true });
    try {
      database.exec('PRAGMA foreign_keys = ON;');
      const repository = new MapRepository(database);
      const report = await new ComparisonService({ repository }).compare({
        baselineMapId: '7961faf2-4336-4922-8a3f-540e8a8e1e68',
        currentMapId: '017fa366-23ee-4d51-9cfd-d238667d3cf1',
      });

      expect(report.monsterSummary).toMatchObject({
        baselineTotal: 207,
        currentTotal: 207,
        added: 0,
        removed: 0,
      });
      const changedMonsters = report.monsters.filter((monster) => monster.status === 'modified');
      for (const [monsterName, abilityName] of [
        ['剑士', '雷霆一击'],
        ['不死族巫师', '火焰雨'],
        ['小熊猫', '醉酒云雾'],
      ] as const) {
        const monster = changedMonsters.find((item) => item.monsterName === monsterName);
        expect(monster?.changes).toEqual(expect.arrayContaining([
          expect.objectContaining({ field: `驯化额外技能 · ${abilityName}` }),
        ]));
      }
      const panda = changedMonsters.find((monster) => monster.monsterName === '小熊猫');
      const pandaHaze = panda?.changes.find((change) =>
        change.field === '驯化额外技能 · 醉酒云雾');
      expect(pandaHaze?.newValue).toContain(
        '适用目标：第33波使用酒仙熊猫模型的“小熊猫”。',
      );
      for (const uniqueName of ['剑士', '不死族巫师']) {
        const uniqueMonster = changedMonsters.find((monster) =>
          monster.monsterName === uniqueName);
        const captureChange = uniqueMonster?.changes.find((change) =>
          change.field.startsWith('驯化额外技能 · '));
        expect(captureChange?.newValue).not.toContain('模型');
      }
      const sword = changedMonsters.find((monster) => monster.monsterName === '剑士');
      expect(sword?.changes).toEqual(expect.arrayContaining([
        expect.objectContaining({
          field: '第9波出现概率',
          oldValue: '31.25%（5/16）',
          newValue: '37.5%（3/8）',
        }),
      ]));
      expect(JSON.stringify(sword?.changes)).not.toMatch(/\d+-\d+\s*\/\s*\d+-\d+/u);

      const dualSkillAnnouncement = report.announcementAudit?.checks.find((check) =>
        /双技能/u.test(check.text));
      expect(dualSkillAnnouncement).toMatchObject({ status: 'matched' });
      expect(dualSkillAnnouncement?.actualChanges).toHaveLength(3);
      expect(dualSkillAnnouncement?.actualChanges.every((change) =>
        change.field.startsWith('驯化额外技能 · '))).toBe(true);

      const supplements = report.commonFactDomainCoverage?.groups.flatMap(
        (group) => group.changes,
      ) ?? [];
      expect(supplements.some((change) =>
        change.oldValue === '不适用（配置/升级按钮）' && change.newValue === '未找到')).toBe(false);
      expect(report.commonFactComparison?.structureChanges.filter((change) =>
        change.kind === 'modified')).toEqual([]);
    } finally {
      database.close();
    }
  }, 60_000);
});
