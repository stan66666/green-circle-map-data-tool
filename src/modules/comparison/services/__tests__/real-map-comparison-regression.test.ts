import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type {
  ActualMapEvidenceDocument,
  InternalPlayerProfileDocument,
  MapArtifactManifest,
  UpdateAnnouncementDocument,
} from '../../types/map-artifact.js';
import { buildTowerComparisonReport } from '../tower-comparison-service.js';
import {
  buildMonsterComparisonCoverage,
  buildMonsterComparisonReport,
} from '../monster-comparison-service.js';
import { buildAnnouncementAudit } from '../announcement-audit-service.js';

const MAPS = {
  oldest: '5c1106ee-7347-4d6e-9039-4995922bea10',
  newMonsters: 'd29d68a2-4248-4041-8c66-6a906e6b343f',
  strengthened: 'b01e5ffc-31bb-4574-aea1-57d2776b2275',
  baseline: '44034ea2-1d28-4bf0-9da3-549072827188',
  next: '4b71b5ae-da9d-40d9-90ce-9452ca29eb35',
  latest: 'f8db1bb5-a01e-40f2-8011-caa3d08c56d4',
} as const;

const ALL_VERSION_MAP_IDS = [
  'b47f4674-19ce-44df-9579-f77b41bcd284',
  'a8b28dcf-8d49-4986-bc8d-5fb002209a40',
  '847a516b-74db-4e06-aa1b-33840baf5ba7',
  '5c1106ee-7347-4d6e-9039-4995922bea10',
  'd29d68a2-4248-4041-8c66-6a906e6b343f',
  'b01e5ffc-31bb-4574-aea1-57d2776b2275',
  '44034ea2-1d28-4bf0-9da3-549072827188',
  '4b71b5ae-da9d-40d9-90ce-9452ca29eb35',
  'f8db1bb5-a01e-40f2-8011-caa3d08c56d4',
  'c302b47d-5734-4c55-997c-06a7efd5d3f9',
  'fa24c4f3-aa5a-4225-bf0b-c194995732cf',
  'f7e1a768-b1c3-4223-aee6-56e1a5bf92b8',
  'f209a262-4f72-4c9b-b7f4-75af2a9c8036',
  '819987a4-bede-4d98-b56d-75c2f149c7f0',
  '5af54bd3-b387-4ed6-982d-5cc1d3e5d355',
  '7961faf2-4336-4922-8a3f-540e8a8e1e68',
  '017fa366-23ee-4d51-9cfd-d238667d3cf1',
] as const;

interface Artifact {
  manifest: MapArtifactManifest;
  profiles: InternalPlayerProfileDocument;
  evidence: ActualMapEvidenceDocument;
  announcement: UpdateAnnouncementDocument;
}

async function readJson<T>(filePath: string): Promise<T> {
  return JSON.parse(await readFile(filePath, 'utf8')) as T;
}

async function artifact(mapId: string): Promise<Artifact> {
  const root = path.join(process.cwd(), 'app_data', 'maps', mapId, 'artifacts');
  return {
    manifest: await readJson<MapArtifactManifest>(path.join(root, 'manifest.json')),
    profiles: await readJson<InternalPlayerProfileDocument>(
      path.join(root, 'player_profiles', 'player_profiles.json'),
    ),
    evidence: await readJson<ActualMapEvidenceDocument>(
      path.join(root, 'player_profiles', 'comparison_evidence.json'),
    ),
    announcement: await readJson<UpdateAnnouncementDocument>(
      path.join(root, 'announcements', 'update_announcement.json'),
    ),
  };
}

async function monsterRepository(mapId: string): Promise<unknown> {
  return readJson<unknown>(
    path.join(
      process.cwd(),
      'app_data',
      'maps',
      mapId,
      'artifacts',
      'monsters',
      'monster_repository.json',
    ),
  );
}

function rawMonsterIds(repository: unknown): Set<string> {
  if (!repository || typeof repository !== 'object' || Array.isArray(repository)) return new Set();
  const document = repository as Record<string, unknown>;
  const ids = new Set<string>();
  const add = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const monster = value as Record<string, unknown>;
    const id = typeof monster.monsterId === 'string'
      ? monster.monsterId
      : typeof monster.unitId === 'string'
        ? monster.unitId
        : '';
    if (id) ids.add(id);
  };
  if (Array.isArray(document.waves)) {
    for (const rawWave of document.waves) {
      if (!rawWave || typeof rawWave !== 'object' || Array.isArray(rawWave)) continue;
      const candidates = (rawWave as Record<string, unknown>).candidates;
      if (Array.isArray(candidates)) candidates.forEach(add);
    }
  }
  for (const field of ['beastmasterPets', 'fumoPets']) {
    const pets = document[field];
    if (Array.isArray(pets)) pets.forEach(add);
  }
  return ids;
}

function compare(baseline: Artifact, current: Artifact) {
  return buildTowerComparisonReport({
    baselineLabel: '旧地图',
    currentLabel: '新地图',
    baselineManifest: baseline.manifest,
    currentManifest: current.manifest,
    baselineProfiles: baseline.profiles,
    currentProfiles: current.profiles,
    baselineEvidence: baseline.evidence,
    currentEvidence: current.evidence,
  });
}

test('V8.7.8 到 V8.7.9 不把解析器攻击栏变化误报为地图改动', async () => {
  const baseline = await artifact('819987a4-bede-4d98-b56d-75c2f149c7f0');
  const current = await artifact('5af54bd3-b387-4ed6-982d-5cc1d3e5d355');
  const report = compare(baseline, current);

  expect(report.summary).toMatchObject({
    total: 52,
    added: 0,
    removed: 0,
    modified: 0,
    uncertain: 0,
    unchanged: 52,
  });
  for (const [category, towerId] of [
    ['hero_towers', 'h08B'],
    ['growth_towers', 'h00Z'],
    ['growth_towers', 'n05Q'],
  ] as const) {
    const oldTower = baseline.evidence[category].find((tower) => tower.tower_key === towerId);
    const newTower = current.evidence[category].find((tower) => tower.tower_key === towerId);
    expect(oldTower).toBeDefined();
    expect(newTower).toEqual(oldTower);
  }
});

test('shows every real hero attack interval change in the newest map', async () => {
  const baseline = await artifact('fa24c4f3-aa5a-4225-bf0b-c194995732cf');
  const current = await artifact('f7e1a768-b1c3-4223-aee6-56e1a5bf92b8');
  const report = compare(baseline, current);
  const changes = report.towers.flatMap((tower) =>
    tower.changes
      .filter((change) => change.field === '攻击间隔')
      .map((change) => ({
        towerName: tower.towerName,
        oldValue: change.oldValue,
        newValue: change.newValue,
        direction: change.direction,
      })),
  );

  expect(changes).toEqual([
    { towerName: '神幻', oldValue: '1.1', newValue: '0.95', direction: 'buff' },
    { towerName: '先知', oldValue: '1.45', newValue: '1.38', direction: 'buff' },
  ]);
});

test('newest tower comparison and announcement preserve full skill-effect values', async () => {
  const baseline = await artifact('fa24c4f3-aa5a-4225-bf0b-c194995732cf');
  const current = await artifact('f7e1a768-b1c3-4223-aee6-56e1a5bf92b8');
  const report = compare(baseline, current);
  const mammoth = report.towers.find((tower) => tower.towerName === '猛犸');
  const thunderChanges = mammoth?.changes.filter((change) => change.skillName === '雷霆') ?? [];
  const thunderEffectChanges = thunderChanges.filter((change) => change.field === '实际效果');

  expect(thunderEffectChanges).toHaveLength(1);
  expect(thunderEffectChanges[0]).toMatchObject({
    field: '实际效果',
    oldValue: '让附近敌人降低30%-60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；让附近敌人降低30%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；让附近敌人降低60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒',
    newValue: '让附近敌人降低30%-60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；[原始或另类塔个数不能超过10个否则计算为10个] 【释放技能降低敌人4点护甲】；让附近敌人降低30%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；让附近敌人降低60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒',
    identity: expect.objectContaining({ entityId: 'h05R', skillId: 'A0M8', fieldId: 'effect' }),
  });
  expect(thunderChanges).toEqual(expect.arrayContaining([
    expect.objectContaining({ field: '实际伤害' }),
  ]));
  expect(mammoth?.changes).toEqual(expect.arrayContaining([
    expect.objectContaining({
      skillName: '雷霆', field: '实际效果', identity: expect.objectContaining({ entityId: 'h05R', skillId: 'A0M8', fieldId: 'effect' }),
      oldValue: '让附近敌人降低30%-60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；让附近敌人降低30%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；让附近敌人降低60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒',
      newValue: '让附近敌人降低30%-60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；[原始或另类塔个数不能超过10个否则计算为10个] 【释放技能降低敌人4点护甲】；让附近敌人降低30%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒；让附近敌人降低60%移动速度，且受到最大[40乘敏捷乘上限原始个数+100]（最小50%）点的无视护甲通用伤害，冷却4秒',
    }),
    expect.objectContaining({
      skillName: '狂妄', field: '实际效果', identity: expect.objectContaining({ entityId: 'h05R', skillId: 'A0M9', fieldId: 'effect' }),
      oldValue: '每次释放技能有45%几率自动刷新技能，雷霆技能降低移动速度增加30%，践踏晕眩时间增加1秒，有20%几率晕眩敌人2秒且造成攻击的20倍伤害',
      newValue: '每次释放技能有45%几率自动刷新技能，雷霆技能降低移动速度增加30%，践踏晕眩时间增加1秒，有20%几率晕眩敌人2秒且造成攻击的20倍伤害；[元神只继承刷新技能效果] 【释放技能降低敌人10点护甲】',
    }),
    expect.objectContaining({
      skillName: '践踏', field: '实际效果', identity: expect.objectContaining({ entityId: 'h05R', skillId: 'A0MA', fieldId: 'effect' }),
      oldValue: '让附近敌人晕眩1秒，且受到最大[210乘智力乘上限另类塔+200]（最小0%）点的通用伤害，冷却2.5秒',
      newValue: '让附近敌人晕眩1秒，且受到最大[210乘智力乘上限另类塔+200]（最小0%）点的通用伤害，冷却2.5秒；[原始或另类塔个数不能超过10个否则计算为10个] 【释放技能降低敌人6点护甲】',
    }),
    expect.objectContaining({
      skillName: '力量', field: '实际效果', kind: 'uncertain',
      identity: expect.objectContaining({ entityId: 'h05R', skillId: 'A0MB', fieldId: 'effect' }),
      oldValue: '未提取到',
      newValue: '雷霆：40乘（力量+敏捷）乘上限原始个数+100 践踏：210乘（力量+智力）乘上限另类个数+200 [元神可继承该技能] 【释放技能降低敌人14点护甲】',
    }),
    expect.objectContaining({
      skillName: '元神', field: '实际效果', identity: expect.objectContaining({ entityId: 'h05R', skillId: 'A0PL', fieldId: 'effect' }),
      oldValue: '猛犸可在地图任意地点召唤元神，在猛犸1000范围内释放造成与猛犸同等伤害，在猛犸1000范围外释放造成猛犸33%的伤害，持续3秒，冷却12秒；猛犸可在地图任意地点召唤元神，在猛犸1000范围内释放造成与猛犸同等伤害，在猛犸1000范围外释放造成猛犸33%的伤害，持续3秒，冷却12秒（技能冷却可被刷新）；[当前为自动释放技能，点击学习该技能可切换为手动释放]；[当前为手动释放技能，点击学习该技能可切换为自动释放]',
      newValue: '猛犸可在地图任意地点召唤元神，在猛犸1000范围内释放造成与猛犸同等伤害，在猛犸1000范围外释放造成猛犸40%的伤害，持续3秒，冷却12秒；[可刷新技能冷却] 【释放技能降低敌人8点护甲】；猛犸可在地图任意地点召唤元神，在猛犸1000范围内释放造成与猛犸同等伤害，在猛犸1000范围外释放造成猛犸40%的伤害，持续3秒，冷却12秒（技能冷却可被刷新）；[当前为自动释放技能，点击学习该技能可切换为手动释放] 【释放技能降低敌人8点护甲】；[当前为手动释放技能，点击学习该技能可切换为自动释放] 【释放技能降低敌人8点护甲】',
    }),
  ]));
  expect(JSON.stringify(mammoth)).not.toContain('未找到');
  expect(JSON.stringify(mammoth)).not.toContain('元神【自动】');

  const audit = buildAnnouncementAudit({
    announcement: current.announcement,
    baselineAnnouncement: baseline.announcement,
    towerReport: report,
    monsterReport: {
      summary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 },
      monsters: [],
    },
    isLikelyAdjacentVersion: true,
  });
  const mammothNotice = audit.checks.find((check) => check.mentionedEntities.includes('猛犸'));
  expect(mammothNotice?.actualChanges.length).toBeGreaterThanOrEqual(5);
  expect(
    mammothNotice?.actualChanges.filter(
      (change) => change.skillName === '雷霆' && change.field === '实际效果',
    ),
  ).toEqual([
    expect.objectContaining({
      oldValue: thunderEffectChanges[0]!.oldValue,
      newValue: thunderEffectChanges[0]!.newValue,
    }),
  ]);
});

describe('真实地图对比回归', () => {
  it('样本版本使用当前解析器并保留已核实英雄塔的完整中文技能', async () => {
    const parserConfig = await readJson<{ parserVersion: string; readCompatibleParserVersions: string[] }>(path.resolve('config/map-parser.json'));
    const expected = new Map<string, string[]>([
      ['h05Z', ['感化魔兽[需要消耗8木材]', '放逐随从', '选择技能[当前1]', '家族召唤']],
      ['h061', ['混乱[消耗14点敏捷]', '龙族[消耗8点力量]', '拷贝神技[消耗倍率乘90点智力]']],
      ['h06T', ['释魂术', '命运（等级 1）', '强化最小攻击', '强化最大攻击力[等级 1]', '吸收（当前吸收个数：0）']],
      ['h075', ['魂(等级 1)', '药水（普通伤害）', '药水（穿刺伤害）', '药水（魔法伤害）', '药水（混乱伤害）']],
      ['h08B', ['祈祷技能', '自爆巨魔（力量）', '召唤巨魔']],
      ['h08O', ['地狱恩赐', '地狱契约', '切换']],
      ['h05X', [
        '功勋[等级 1]',
        '[属性选择：力量]',
        '自爆地精[关闭]不消耗魔法',
        '火箭轰炸[关闭]不消耗魔法',
        '超度之光[关闭]不消耗魔法',
        '点金[关闭]不消耗魔法',
      ]],
    ]);
    const forbidden = new Set(['随机建造', '回收', '查询']);

    for (const mapId of Object.values(MAPS)) {
      const current = await artifact(mapId);
      // Historical fixtures deliberately retain parser 43; only the latest five are backfilled.
      expect([parserConfig.parserVersion, ...parserConfig.readCompatibleParserVersions]).toContain(current.manifest.parserVersion);
      for (const [towerId, skillNames] of expected) {
        const tower = current.profiles.hero_towers.find((item) => item.tower_id === towerId);
        expect(tower?.direct_only).toBe(false);
        expect(tower?.skills.map((skill) => skill.name)).toEqual(skillNames);
        expect(tower?.skills.every((skill) => skill.descriptions.length > 0)).toBe(true);
      }
      const allSkills = [
        ...current.profiles.hero_towers,
        ...current.profiles.growth_towers,
      ].flatMap((tower) => tower.skills);
      expect(allSkills.some((skill) => forbidden.has(skill.name))).toBe(false);
      expect(allSkills.every((skill) => skill.descriptions.length > 0)).toBe(true);

      const supplemental = new Map([
        ['h05I', '巫祭'],
        ['h06L', '范围攻击'],
        ['h073', '切换效果'],
        ['h093', '随机天赋'],
        ['h097', '天赋进阶'],
      ]);
      for (const [towerId, skillName] of supplemental) {
        const tower = current.profiles.hero_towers.find((item) => item.tower_id === towerId);
        expect(tower?.skills.some((skill) => skill.name === skillName)).toBe(true);
      }

      const growthEvidence = current.evidence.growth_towers;
      const sacred = growthEvidence.find((tower) => tower.tower_key === 'h00Z');
      const barrage = growthEvidence.find((tower) => tower.tower_key === 'h03U');
      expect(Object.keys(sacred?.fields ?? {}).filter((key) => key.startsWith('unit.form:')))
        .toEqual(expect.arrayContaining([expect.stringContaining('h00R')]));
      expect(Object.keys(sacred?.fields ?? {}).some((key) => key.includes('h00S'))).toBe(false);
      expect(Object.keys(barrage?.fields ?? {}).some((key) => key.includes('h01K'))).toBe(true);
      expect(Object.keys(barrage?.fields ?? {}).some((key) => key.includes('h01S'))).toBe(false);

      const troll = current.profiles.hero_towers.find((item) => item.tower_id === 'h08B');
      const infernal = current.profiles.hero_towers.find((item) => item.tower_id === 'h08O');
      expect(troll?.skills.find((skill) => skill.name === '祈祷技能')?.descriptions).toHaveLength(6);
      expect(infernal?.skills.find((skill) => skill.name === '地狱恩赐')?.descriptions).toHaveLength(5);
    }
  });

  it('最老版完整保留成长塔并显示剑圣在内的全部已确认变化', async () => {
    const report = compare(await artifact(MAPS.oldest), await artifact(MAPS.baseline));
    const changed = report.towers.filter((tower) => tower.status !== 'unchanged');

    expect(report.summary.total).toBe(52);
    expect(new Set(changed.map((tower) => tower.towerName))).toEqual(
      new Set([
        '箭灵',
        '战神',
        '电法',
        '凤凰',
        '月之女神',
        '图腾',
        '剑圣塔1级',
        '魔幻塔1级',
        '人马塔',
      ]),
    );
    const sword = changed.find((tower) => tower.towerName === '剑圣塔1级');
    const magic = changed.find((tower) => tower.towerName === '魔幻塔1级');
    const moon = changed.find((tower) => tower.towerName === '月之女神');
    const totem = changed.find((tower) => tower.towerName === '图腾');
    expect(sword).toMatchObject({ category: '成长塔', status: 'modified' });
    expect(sword?.changes).toContainEqual(
      expect.objectContaining({
        skillName: '风暴之魂',
        field: '实际效果',
        oldValue: expect.stringContaining('每攻击8次'),
        newValue: expect.stringContaining('每攻击6次'),
      }),
    );
    expect(sword?.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: '满级单体攻击伤害',
          oldValue: '2000-2000',
          newValue: '3000-3000',
          direction: 'buff',
        }),
        expect.objectContaining({
          field: '满级单体攻击间隔',
          oldValue: '0.3',
          newValue: '0.35',
          direction: 'nerf',
        }),
        expect.objectContaining({
          field: '满级范围攻击伤害',
          oldValue: '2000-2000',
          newValue: '3000-3000',
          direction: 'buff',
        }),
        expect.objectContaining({
          field: '满级范围攻击间隔',
          oldValue: '0.8',
          newValue: '0.7',
          direction: 'buff',
        }),
      ]),
    );
    expect(sword?.changes.some((change) => /[2-9]级/u.test(change.field))).toBe(false);
    expect(magic?.changes.filter((change) => change.scope === '塔')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: '1级攻击', oldValue: '25-25', newValue: '40-40', direction: 'buff' }),
        expect.objectContaining({ field: '1级攻击间隔', oldValue: '0.8', newValue: '1.2', direction: 'nerf' }),
        expect.objectContaining({ field: '满级攻击', oldValue: '4000-4000', newValue: '8000-8000', direction: 'buff' }),
        expect.objectContaining({ field: '满级攻击间隔', oldValue: '0.55', newValue: '0.4', direction: 'buff' }),
      ]),
    );
    const moonDamage = moon?.changes.find(
      (change) => change.field === '实际伤害'
        && change.oldValue.includes('智力乘60+攻击力')
        && change.newValue.includes('智力乘智力+攻击力乘4'),
    );
    expect(moonDamage?.oldValue).toContain('智力乘60+攻击力');
    expect(moonDamage?.newValue).toContain('智力乘智力+攻击力乘4');
    const moonEffect = moon?.changes.find(
      (change) => change.field === '实际效果'
        && change.newValue.includes('大精灵是小精灵2倍攻速'),
    );
    expect(moonEffect?.oldValue).not.toContain('大精灵是小精灵2倍攻速');
    expect(moonEffect?.newValue).toContain('大精灵是小精灵2倍攻速');
    expect(totem?.changes).toContainEqual(
      expect.objectContaining({
        field: '概率',
        oldValue: '技能每级12%',
        newValue: '技能每级25%',
      }),
    );
    expect(
      changed.flatMap((tower) => tower.changes).filter((change) => change.scope === '塔'),
    ).toHaveLength(8);
    const growthTowerFields = changed
      .filter((tower) => tower.category === '成长塔')
      .flatMap((tower) => tower.changes)
      .filter((change) => change.scope === '塔')
      .map((change) => change.field);
    expect(growthTowerFields.some((field) => /[2-9]级/u.test(field))).toBe(false);
    expect(report.towers).not.toContainEqual(
      expect.objectContaining({ towerName: '剑圣塔1级', category: '英雄塔' }),
    );
    expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toMatch(
      /A01H|DataA1|source_file|source_line|war3map\.j|GetUnit|UnitDamage/,
    );
  });

  it('月之女神与图腾的加强发生在公告首次出现的实际版本区间', async () => {
    const oldMap = await artifact(MAPS.oldest);
    const strengthenedMap = await artifact(MAPS.strengthened);
    const report = compare(oldMap, strengthenedMap);

    const moon = report.towers.find((tower) => tower.towerName === '月之女神');
    const totem = report.towers.find((tower) => tower.towerName === '图腾');
    const moonDamage = moon?.changes.find((change) => change.field === '实际伤害');
    expect(moonDamage?.oldValue).toContain('智力乘60+攻击力');
    expect(moonDamage?.newValue).toContain('智力乘智力+攻击力乘4');
    expect(totem?.changes).toContainEqual(
      expect.objectContaining({ field: '概率', oldValue: '技能每级12%', newValue: '技能每级25%' }),
    );

    const repeatedMap = await artifact(MAPS.baseline);
    const repeatedReport = compare(strengthenedMap, repeatedMap);
    const audit = buildAnnouncementAudit({
      announcement: repeatedMap.announcement,
      baselineAnnouncement: strengthenedMap.announcement,
      towerReport: repeatedReport,
      monsterReport: buildMonsterComparisonReport(
        await monsterRepository(MAPS.strengthened),
        await monsterRepository(MAPS.baseline),
      ),
      isLikelyAdjacentVersion: true,
    });
    expect(audit.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: 'carried_over',
          mentionedEntities: expect.arrayContaining(['月之女神']),
        }),
        expect.objectContaining({
          status: 'carried_over',
          mentionedEntities: expect.arrayContaining(['图腾']),
        }),
      ]),
    );
  });

  it('中间版本同时报告公告内龙鹰和公告未提及的成长塔实际变化', async () => {
    const baseline = await artifact(MAPS.baseline);
    const current = await artifact(MAPS.next);
    const report = compare(baseline, current);
    const changed = report.towers.filter((tower) => tower.status !== 'unchanged');

    expect(report.summary.total).toBe(52);
    expect(new Set(changed.map((tower) => tower.towerName))).toEqual(
      new Set(['龙鹰']),
    );
    const dragon = changed.find((tower) => tower.towerName === '龙鹰');
    expect(dragon).toMatchObject({ category: '英雄塔', status: 'modified' });
    expect(dragon?.changes.some((change) => change.scope === '塔')).toBe(false);

    const audit = buildAnnouncementAudit({
      announcement: current.announcement,
      towerReport: report,
      monsterReport: buildMonsterComparisonReport(
        await monsterRepository(MAPS.baseline),
        await monsterRepository(MAPS.next),
      ),
      isLikelyAdjacentVersion: true,
    });
    expect(current.announcement.sourceField).toBe('loadingScreenText');
    expect(current.announcement.entries).toHaveLength(5);
    expect(audit.checks).toContainEqual(
      expect.objectContaining({
        status: 'matched',
        mentionedEntities: expect.arrayContaining(['龙鹰']),
      }),
    );
    expect(audit.unannouncedTowerNames).toEqual([]);
  });

  it('最后两版的英雄塔和成长塔实际数据没有变化', async () => {
    const report = compare(await artifact(MAPS.next), await artifact(MAPS.latest));

    expect(report.summary).toMatchObject({ total: 52, modified: 0, added: 0, removed: 0, uncertain: 0, unchanged: 52 });
  });

  it('真实怪物对比同时报告弓箭手攻击力和五个已解析概率变化', async () => {
    const report = buildMonsterComparisonReport(
      await monsterRepository(MAPS.oldest),
      await monsterRepository(MAPS.baseline),
    );
    const changed = report.monsters.filter((monster) => monster.status === 'modified');

    expect(new Set(changed.map((monster) => monster.monsterName))).toEqual(new Set([
      '地狱火', '弓箭手', '女妖', '骑士', '强盗领主', '森林蜘蛛',
    ]));
    expect(changed.find((monster) => monster.monsterName === '弓箭手')).toMatchObject({
      monsterName: '弓箭手',
      changes: [
        { field: '攻击方式一攻击力', oldValue: '2-2', newValue: '3000-3000' },
        { field: '攻击方式二攻击力', oldValue: '2-2', newValue: '3000-3000' },
        { field: '第21波出现概率', oldValue: '3.33%（1/30）', newValue: '13.33%（2/15）' },
      ],
    });
    for (const name of ['地狱火', '女妖', '骑士', '强盗领主']) {
      expect(changed.find((monster) => monster.monsterName === name)?.changes)
        .toEqual([expect.objectContaining({ field: expect.stringMatching(/出现概率$/u) })]);
    }
    expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toMatch(
      /monsterId|unitId|sourceLine|war3map\.j/,
    );
  });

  it('V8.5.8 到 V8.6.5 会显示全部三种新增怪物', async () => {
    const report = buildMonsterComparisonReport(
      await monsterRepository(MAPS.oldest),
      await monsterRepository(MAPS.newMonsters),
    );
    const added = report.monsters.filter((monster) => monster.status === 'added');

    expect(report.summary).toMatchObject({
      baselineTotal: 204,
      currentTotal: 207,
      comparable: 204,
      added: 3,
      removed: 0,
    });
    expect(new Set(added.map((monster) => monster.monsterName))).toEqual(
      new Set(['金色的骑士', '强盗领主', '地狱火']),
    );
    expect(added.find((monster) => monster.monsterName === '强盗领主')).toMatchObject({
      status: 'added',
      appearsInWaves: [34],
      dataScopes: ['波次怪物', '兽王宝宝', '伏魔宝宝'],
      changes: [
        {
          field: '怪物状态',
          oldValue: '旧版本不存在',
          newValue: '新版本新增',
          kind: 'added',
        },
      ],
    });
    expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toMatch(/n09J|monsterId|unitId|sourceLine/);
  });

  it('V8.7.9 到 V8.8.1 单列剑士同名分支并汇总出现概率', async () => {
    const report = buildMonsterComparisonReport(
      await monsterRepository('5af54bd3-b387-4ed6-982d-5cc1d3e5d355'),
      await monsterRepository('7961faf2-4336-4922-8a3f-540e8a8e1e68'),
    );
    const swordsmen = report.monsters.filter((monster) => monster.monsterName === '剑士');

    expect(swordsmen).toHaveLength(1);
    expect(swordsmen[0]).toMatchObject({
      status: 'modified',
      appearsInWaves: [9],
      changes: [
        { field: '第9波出现概率', oldValue: '6.25%（1/16）', newValue: '31.25%（5/16）' },
        {
          field: '同名怪物分支',
          oldValue: '没有额外同名分支',
          newValue: '第9波 25%（1/4），攻击方式一 1161-1162，间隔 0.3，类型 通用，范围 200，目标 敌人、地面、空中，武器类型 投射物，启用状态 地图未直接标明，攻击方式二 481-481，间隔 0.3，类型 通用，范围 200，目标 敌人、地面、空中，武器类型 弹射，启用状态 地图未直接标明',
        },
      ],
    });
    expect(report.monsters.some((monster) => (
      monster.monsterName === '剑士' && monster.status === 'added'
    ))).toBe(false);
  });

  it('全部十七个版本的一百三十六组怪物对比都不会漏掉单边身份', async () => {
    const repositories = await Promise.all(ALL_VERSION_MAP_IDS.map(monsterRepository));

    for (let oldIndex = 0; oldIndex < repositories.length - 1; oldIndex += 1) {
      for (let newIndex = oldIndex + 1; newIndex < repositories.length; newIndex += 1) {
        const baseline = rawMonsterIds(repositories[oldIndex]);
        const current = rawMonsterIds(repositories[newIndex]);
        const report = buildMonsterComparisonReport(
          repositories[oldIndex],
          repositories[newIndex],
        );
        const expectedAdded = [...current].filter((id) => !baseline.has(id)).length;
        const expectedRemoved = [...baseline].filter((id) => !current.has(id)).length;
        const coverage = buildMonsterComparisonCoverage(
          repositories[oldIndex],
          repositories[newIndex],
        );
        const playerAdded = expectedAdded - coverage.absorbedCurrentInternalVariants;
        const playerRemoved = expectedRemoved - coverage.absorbedBaselineInternalVariants;

        expect(report.summary).toMatchObject({
          baselineTotal: coverage.baselinePlayerTotal,
          currentTotal: coverage.currentPlayerTotal,
          comparable: coverage.baselinePlayerTotal - playerRemoved,
          added: playerAdded,
          removed: playerRemoved,
        });
        expect(report.monsters.filter((monster) => monster.status === 'added')).toHaveLength(playerAdded);
        expect(report.monsters.filter((monster) => monster.status === 'removed')).toHaveLength(playerRemoved);
      }
    }
  });

  it('最后三个版本的怪物生命、护甲和攻击力没有变化', async () => {
    const baseline = await monsterRepository(MAPS.baseline);
    const next = await monsterRepository(MAPS.next);
    const latest = await monsterRepository(MAPS.latest);

    expect(buildMonsterComparisonReport(baseline, next).summary).toMatchObject({
      comparable: 207,
      modified: 0,
      unchanged: 207,
    });
    expect(buildMonsterComparisonReport(next, latest).summary).toMatchObject({
      comparable: 207,
      modified: 0,
      unchanged: 207,
    });
  });

  it('V8.7.9 到 V8.8.1 显示渔人八种鱼人的攻击间隔加强', async () => {
    const report = compare(
      await artifact('5af54bd3-b387-4ed6-982d-5cc1d3e5d355'),
      await artifact('7961faf2-4336-4922-8a3f-540e8a8e1e68'),
    );
    const fisher = report.towers.find((tower) => tower.towerName === '渔人');
    const intervalChanges = fisher?.changes.filter((change) => (
      change.field.endsWith('·攻击间隔')
    ));

    expect(fisher?.status).toBe('modified');
    expect(intervalChanges).toHaveLength(8);
    expect(intervalChanges).toEqual(expect.arrayContaining([
      expect.objectContaining({ skillName: '甲', field: '甲·攻击间隔', oldValue: '1.6', newValue: '1.4' }),
      expect.objectContaining({ skillName: '甲', field: '甲+·攻击间隔', oldValue: '1.6', newValue: '1.4' }),
      expect.objectContaining({ skillName: '乙', field: '乙·攻击间隔', oldValue: '1.8', newValue: '1.6' }),
      expect.objectContaining({ skillName: '乙', field: '乙+·攻击间隔', oldValue: '1.1', newValue: '1' }),
      expect.objectContaining({ skillName: '丙', field: '丙·攻击间隔', oldValue: '1.8', newValue: '1.6' }),
      expect.objectContaining({ skillName: '丙', field: '丙+·攻击间隔', oldValue: '1.1', newValue: '1' }),
      expect.objectContaining({ skillName: '丁', field: '丁·攻击间隔', oldValue: '2.2', newValue: '2' }),
      expect.objectContaining({ skillName: '丁', field: '丁+·攻击间隔', oldValue: '1.5', newValue: '1.4' }),
    ]));
  });

  it('V8.7.9 到 V8.8.1 明确显示月之女神具体哪条天赋概率降低', async () => {
    const report = compare(
      await artifact('5af54bd3-b387-4ed6-982d-5cc1d3e5d355'),
      await artifact('7961faf2-4336-4922-8a3f-540e8a8e1e68'),
    );
    const moon = report.towers.find((tower) => tower.towerName === '月之女神');
    const probabilityChanges = moon?.changes.filter((change) => /概率/u.test(change.field));

    expect(probabilityChanges).toEqual([
      expect.objectContaining({
        skillName: '天赋[1、2、3]',
        field: '具体概率',
        oldValue: '大地之力：增加4%几率使伤害变为无视护甲（上限5）',
        newValue: '大地之力：增加2%几率使伤害变为无视护甲（上限5）',
        direction: 'nerf',
      }),
    ]);
  });

});
