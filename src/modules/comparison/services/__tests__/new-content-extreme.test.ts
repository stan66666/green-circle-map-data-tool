import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { runMigrations } from '@/database/migrations/migrate.js';
import { GrowthTowerRepository } from '@/modules/growth-towers/repository/growth-tower-repository.js';
import { HeroTowerRepository } from '@/modules/hero-towers/repository/hero-tower-repository.js';
import { MapRepository } from '@/modules/maps/repository/map-repository.js';
import { MapTowerCatalogSyncService } from '@/modules/maps/services/map-tower-catalog-sync-service.js';
import type { MapRecord } from '@/modules/maps/types/map.js';
import type {
  InternalSkillProfile,
  InternalTowerProfile,
  TowerDatabaseModuleDocument,
} from '../../types/map-artifact.js';
import { ComparisonService } from '../comparison-service.js';
import { sourceHintFixture } from '../../__tests__/fixtures/source-hint-fixture.js';

const heroAdditionCount = 12;
const growthAdditionCount = 12;
const monsterAdditionCount = 64;

interface VersionFixture {
  includeNewContent: boolean;
  modifyNewContent: boolean;
}

function skill(id: string, name: string, damage: string, cooldown: string): InternalSkillProfile {
  return {
    skill_key: id,
    name,
    related_names: [],
    descriptions: [`${name}：造成 ${damage} 点伤害，冷却 ${cooldown} 秒。`],
    effect: `造成 ${damage} 点伤害`,
    damage,
    damage_type: '魔法伤害',
    cooldown,
    range: '600',
    probability: '100%',
    trigger: '主动释放',
  };
}

function tower(
  category: 'hero' | 'growth',
  id: string,
  name: string,
  modified: boolean,
): InternalTowerProfile {
  const isHero = category === 'hero';
  const damage = modified ? (isHero ? '1800' : '450') : (isHero ? '1200' : '300');
  const cooldown = modified ? '6' : '8';
  return {
    tower_id: id,
    tower_name: name,
    tower_type: isHero ? '英雄塔' : '成长塔',
    direct_only: false,
    direct_only_note: '',
    stats: {
      type: isHero ? '英雄塔' : '成长塔',
      level: '1',
      cost: isHero ? '1500 金币' : '1000 金币',
      life: '80000',
      armor: '5',
      attack: isHero ? '100 至 120' : '80 至 80',
      attackType: '普通',
      attackInterval: modified ? '0.9 秒' : '1.2 秒',
      range: '700',
      description: `${name}地图内说明`,
    },
    skills: [skill(`${isHero ? 'AH' : 'AG'}${id[1] === 'B' ? 'B0' : id.slice(-2)}`, `${name}技能`, damage, cooldown)],
  };
}

function stableTower(category: 'hero' | 'growth'): InternalTowerProfile {
  return tower(
    category,
    category === 'hero' ? 'hB00' : 'gB00',
    category === 'hero' ? '基准英雄' : '基准成长塔',
    false,
  );
}

function versionTowers(fixture: VersionFixture) {
  const heroes = [stableTower('hero')];
  const growth = [stableTower('growth')];
  if (fixture.includeNewContent) {
    heroes.push(...Array.from({ length: heroAdditionCount }, (_, index) =>
      tower('hero', `hN${String(index).padStart(2, '0')}`, `未来英雄${index + 1}`, fixture.modifyNewContent)));
    growth.push(...Array.from({ length: growthAdditionCount }, (_, index) =>
      tower('growth', `gN${String(index).padStart(2, '0')}`, `未来成长塔${index + 1}`, fixture.modifyNewContent)));
  }
  return { heroes, growth };
}

function sourceTable(columns: string[], rows: Array<Record<string, string>>): Buffer {
  const cell = (value: string) => `K"${value.replaceAll('"', '""')}"`;
  return Buffer.from(['ID;PWXL;N;E', `B;X${columns.length};Y${rows.length+1};D0`, ...columns.map((column, index) =>
    `C;X${index + 1};Y1;${cell(column)}`), ...rows.flatMap((row, rowIndex) =>
    columns.map((column, index) => `C;X${index + 1};Y${rowIndex + 2};${cell(row[column] ?? '_')}`)), 'E'].join('\n'));
}

async function writeVersionSource(root: string, side: string, fixture: VersionFixture) {
  const { heroes, growth } = versionTowers(fixture);
  const profiles = [...heroes, ...growth];
  const unitRows: Array<Record<string, string>> = profiles.flatMap(profile => {
    const row = { unitID: profile.tower_id, Name: profile.tower_name, HP: '80000', def: '5',
      level: '1', defType: 'normal', cool1: profile.stats.attackInterval.replace(' 秒', ''),
      rangeN1: '700', dmgplus1: '99', dice1: '1', sides1: '21', abilList: profile.skills[0]!.skill_key! };
    return profile.tower_type === '英雄塔'
      ? [row, { ...row, unitID: profile.tower_id.replace(/^h/u, 'H') }]
      : [row];
  });
  unitRows.push({ unitID: 'cB00', Name: '基准分类塔', HP: '1000', def: '1', level: '1',
    defType: 'normal', cool1: '1', rangeN1: '100', dmgplus1: '8', dice1: '2', sides1: '2', abilList: '' });
  const monsterRows = [{ ...monster(0, false), monsterId: 'mB00', name: '基准怪物', health: '1000', armorValue: '1' },
    ...(fixture.includeNewContent ? Array.from({ length: monsterAdditionCount }, (_, index) => monster(index, fixture.modifyNewContent)) : [])];
  unitRows.push(...monsterRows.map(row => ({ unitID: row.monsterId, Name: row.name, HP: row.health,
    def: row.armorValue, level: '1', defType: 'normal', cool1: '1', rangeN1: '100',
    dmgplus1: row.monsterId === 'mB00' ? '8' : fixture.modifyNewContent ? '120' : '80',
    dice1: row.monsterId === 'mB00' ? '2' : fixture.modifyNewContent ? '30' : '20', sides1: '2', abilList: '' })));
  const script = heroes.flatMap(profile => [
    `function Build_${profile.tower_id}_Condition takes nothing returns boolean`,
    `return GetUnitTypeId(GetConstructedStructure())=='${profile.tower_id}'`, 'endfunction',
    `function Build_${profile.tower_id}_Action takes nothing returns nothing`,
    `call CreateUnit(Player(0),'${profile.tower_id.replace(/^h/u, 'H')}',0,0,0)`, 'endfunction',
    `function Build_${profile.tower_id}_Init takes nothing returns nothing`,
    'call TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_CONSTRUCT_FINISH)',
    `call TriggerAddCondition(t,Condition(function Build_${profile.tower_id}_Condition))`,
    `call TriggerAddAction(t,function Build_${profile.tower_id}_Action)`, 'endfunction',
  ]);
  script.push('function main takes nothing returns nothing', ...heroes.map(profile =>
    `call Build_${profile.tower_id}_Init()`), 'endfunction');
  const unitSource=(idColumn:string,columns:string[])=>sourceTable([idColumn,...columns],unitRows.map(row=>({...row,[idColumn]:row.unitID!})));
  // The source fixture supplies real table-family ID columns and full B/E
  // bounds. A ready projection alone must never prove an object was absent.
  return sourceHintFixture(root, side, { marker: side }, false, 'Custom\\FixtureMarker.slk', {
    members: [
      { name: 'Units\\UnitUI.slk', bytes: unitSource('unitUIID',['Name']) },
      { name: 'Units\\UnitBalance.slk', bytes: unitSource('unitBalanceID',['HP', 'def', 'level', 'defType']) },
      { name: 'Units\\UnitWeapons.slk', bytes: unitSource('unitWeapID',['cool1', 'rangeN1', 'dmgplus1', 'dice1', 'sides1']) },
      { name: 'Units\\UnitAbilities.slk', bytes: unitSource('unitAbilID',['abilList']) },
      { name: 'Units\\CampaignUnitStrings.txt', bytes: Buffer.from(unitRows.map(row => `[${row.unitID}]\nName=${row.Name}`).join('\n')) },
      { name: 'Units\\AbilityData.slk', bytes: sourceTable(['alias', 'Cool1', 'DataA1'], profiles.map(profile =>
        ({ alias: profile.skills[0]!.skill_key!, Cool1: profile.skills[0]!.cooldown, DataA1: profile.skills[0]!.damage }))) },
      { name: 'Units\\CampaignAbilityStrings.txt', bytes: Buffer.from(profiles.map(profile =>
        `[${profile.skills[0]!.skill_key}]\nTip=${profile.skills[0]!.name}`).join('\n')) },
      { name: 'war3map.j', bytes: Buffer.from(script.join('\n')) },
    ],
  });
}

function towerModule(
  hash: string,
  category: 'hero' | 'growth',
  profile: InternalTowerProfile,
  modified: boolean,
): TowerDatabaseModuleDocument {
  const profileSkill = profile.skills[0]!;
  return {
    schema_version: 2,
    map_sha256: hash,
    category,
    tower: {
      tower_id: profile.tower_id,
      tower_name: profile.tower_name,
      tower_type: profile.tower_type,
      stats: { ...profile.stats },
      actual_fields: {
        'unit.attack': profile.stats.attack,
        'unit.attack_interval': profile.stats.attackInterval,
        'unit.attack_range': profile.stats.range,
      },
    },
    skills: [{
      skill_id: profileSkill.skill_key!,
      name: profileSkill.name,
      comparison_fields: {
        damage: profileSkill.damage,
        damage_type: profileSkill.damage_type,
        cooldown: profileSkill.cooldown,
        range: profileSkill.range,
        formula: modified ? '技能等级 × 1800' : '技能等级 × 1200',
      },
    }],
  };
}

function monster(index: number, modified: boolean) {
  return {
    monsterId: `m${String(index).padStart(3, '0')}`,
    unitId: `m${String(index).padStart(3, '0')}`,
    name: `未来怪物${index + 1}`,
    health: modified ? '6500' : '5000',
    armorType: '物理',
    armorValue: modified ? '8' : '5',
    attackForms: [{
      slot: 1,
      label: '攻击方式一',
      damage: modified ? '150-180' : '100-120',
    }],
  };
}

async function writeVersionArtifacts(map: MapRecord, fixture: VersionFixture): Promise<void> {
  const artifacts = path.join(map.dataDirectory, 'artifacts');
  const towerDatabase = path.join(artifacts, 'tower_database');
  await mkdir(path.join(artifacts, 'player_profiles'), { recursive: true });
  await mkdir(path.join(towerDatabase, 'hero_towers'), { recursive: true });
  await mkdir(path.join(towerDatabase, 'growth_towers'), { recursive: true });
  await mkdir(path.join(towerDatabase, 'classified_towers'), { recursive: true });
  await mkdir(path.join(artifacts, 'monsters'), { recursive: true });

  const { heroes, growth } = versionTowers(fixture);

  const profiles = {
    schema_version: 4,
    map_sha256: map.fileHash,
    hero_towers: heroes,
    growth_towers: growth,
    classified_towers: [],
  };
  await writeFile(
    path.join(artifacts, 'player_profiles', 'player_profiles.json'),
    JSON.stringify(profiles),
    'utf8',
  );

  const index = {
    schema_version: 2,
    map_sha256: map.fileHash,
    hero_towers: [] as Array<Record<string, string>>,
    growth_towers: [] as Array<Record<string, string>>,
    classified_towers: [] as Array<Record<string, string>>,
  };
  for (const [category, rows] of [['hero', heroes], ['growth', growth]] as const) {
    for (const profile of rows) {
      const module = towerModule(
        map.fileHash,
        category,
        profile,
        fixture.modifyNewContent && profile.tower_id[1] === 'N',
      );
      const serialized = JSON.stringify(module);
      const relativePath = `${category}_towers/${profile.tower_id}.json`;
      await writeFile(path.join(towerDatabase, relativePath), serialized, 'utf8');
      index[`${category}_towers`].push({
        tower_id: profile.tower_id,
        tower_name: profile.tower_name,
        path: relativePath,
        sha256: createHash('sha256').update(serialized).digest('hex'),
      });
    }
  }

  const classifiedModule = JSON.stringify({
    schema_version: 2,
    map_sha256: map.fileHash,
    category: 'growth',
    tower: {
      tower_id: 'cB00',
      tower_name: '基准分类塔',
      tower_type: '分类塔',
      actual_fields: {},
    },
    skills: [],
  });
  await writeFile(
    path.join(towerDatabase, 'classified_towers', 'cB00.json'),
    classifiedModule,
    'utf8',
  );
  index.classified_towers.push({
    tower_id: 'cB00',
    tower_name: '基准分类塔',
    path: 'classified_towers/cB00.json',
    sha256: createHash('sha256').update(classifiedModule).digest('hex'),
  });
  await writeFile(path.join(towerDatabase, 'index.json'), JSON.stringify(index), 'utf8');

  const monsters = [{
    monsterId: 'mB00',
    unitId: 'mB00',
    name: '基准怪物',
    health: '1000',
    armorType: '物理',
    armorValue: '1',
    attackForms: [{ slot: 1, label: '攻击方式一', damage: '10-12' }],
  }];
  if (fixture.includeNewContent) {
    monsters.push(...Array.from({ length: monsterAdditionCount }, (_, index) =>
      monster(index, fixture.modifyNewContent)));
  }
  await writeFile(
    path.join(artifacts, 'monsters', 'monster_repository.json'),
    JSON.stringify({
      schemaVersion: 7,
      mapSha256: map.fileHash,
      generatedFrom: 'fresh_map_unpack',
      waves: [{
        waveNumber: 49,
        label: '第49波',
        scenario: 1,
        candidates: monsters,
      }],
    }),
    'utf8',
  );

  await writeFile(
    path.join(artifacts, 'manifest.json'),
    JSON.stringify({
      schemaVersion: 1,
      profileSchemaVersion: 4,
      parserVersion: 'extreme-test',
      mapId: map.id,
      mapSha256: map.fileHash,
      mapVersion: map.version,
      sourceFile: `${map.id}.w3x`,
      parsedAt: '2026-08-13T01:00:00.000Z',
      status: 'ready',
      counts: {
        heroTowers: heroes.length,
        growthTowers: growth.length,
        classifiedTowers: 1,
        skills: heroes.length + growth.length,
        monsters: monsters.length,
        waves: 1,
      },
      completeness: {
        towerInventory: true,
        skillText: true,
        skillValues: true,
        monsterData: true,
      },
    }),
    'utf8',
  );
}

describe('新增内容跨版本极限验收', () => {
  it('批量新增内容能入独立版本仓库，并在下一版本继续显示准确差异', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'green-circle-new-content-extreme-'));
    const database = new DatabaseSync(':memory:');
    try {
      runMigrations(database);
      const maps = new MapRepository(database);
      const heroes = new HeroTowerRepository(database);
      const growth = new GrowthTowerRepository(database);
      const versions = [
        { id: 'baseline', version: 'V1.0.0', hash: 'a'.repeat(64), time: '2026-08-01T00:00:00.000Z' },
        { id: 'introduced', version: 'V1.1.0', hash: 'b'.repeat(64), time: '2026-08-02T00:00:00.000Z' },
        { id: 'modified', version: 'V1.2.0', hash: 'c'.repeat(64), time: '2026-08-03T00:00:00.000Z' },
      ];
      const fixtures: VersionFixture[] = [
        { includeNewContent: false, modifyNewContent: false },
        { includeNewContent: true, modifyNewContent: false },
        { includeNewContent: true, modifyNewContent: true },
      ];
      const sources = await Promise.all(versions.map((version, index) => writeVersionSource(root, version.id, fixtures[index]!)));
      const records = versions.map((version, index) => {
        const input = {
          seriesId: 'extreme-series',
          mapId: version.id,
          name: '极限测试地图',
          version: version.version,
          filePath: path.join(sources[index]!.directory, 'source/original.w3x'),
          repositoryFilePath: path.join(sources[index]!.directory, 'source/original.w3x'),
          fileHash: sources[index]!.mapSha,
          fileSize: 100,
          fileModifiedAt: version.time,
          dataDirectory: path.join(root, version.id),
          notes: '',
          timestamp: version.time,
        };
        return index === 0 ? maps.createNewSeries(input) : maps.createVersion(input);
      });

      await writeVersionArtifacts(records[0]!, { includeNewContent: false, modifyNewContent: false });
      await writeVersionArtifacts(records[1]!, { includeNewContent: true, modifyNewContent: false });
      await writeVersionArtifacts(records[2]!, { includeNewContent: true, modifyNewContent: true });

      let nextTowerId = 0;
      const sync = new MapTowerCatalogSyncService({
        database,
        maps,
        heroes,
        growth,
        createId: () => `extreme-tower-${++nextTowerId}`,
        now: () => '2026-08-13T02:00:00.000Z',
      });
      const syncResult = await sync.run();

      expect(syncResult).toMatchObject({
        mapsScanned: 3,
        mapsSynced: 3,
        heroInserted: 3 + heroAdditionCount * 2,
        growthInserted: 3 + growthAdditionCount * 2,
        failed: 0,
        unresolved: 0,
      });
      expect(heroes.list({ mapId: 'introduced' })).toHaveLength(1 + heroAdditionCount);
      expect(heroes.list({ mapId: 'modified' })).toHaveLength(1 + heroAdditionCount);
      expect(growth.list({ mapId: 'introduced' })).toHaveLength(1 + growthAdditionCount);
      expect(growth.list({ mapId: 'modified' })).toHaveLength(1 + growthAdditionCount);
      expect(heroes.list({ mapId: 'modified' }).find((item) => item.internalId === 'hN00')).toMatchObject({
        heroName: '未来英雄1',
        attackInterval: 0.9,
      });
      expect(growth.list({ mapId: 'modified' }).find((item) => item.internalId === 'gN00')?.skillData)
        .toMatchObject({ items: [{ name: '未来成长塔1技能', damage: '450' }] });

      const comparison = new ComparisonService({ repository: maps });
      const introduction = await comparison.compare({
        baselineMapId: 'baseline',
        currentMapId: 'introduced',
      });
      expect(introduction.summary).toMatchObject({
        added: heroAdditionCount + growthAdditionCount,
        removed: 0,
        modified: 0,
        uncertain: 0,
      });
      expect(introduction.monsterSummary).toMatchObject({
        added: monsterAdditionCount,
        removed: 0,
        modified: 0,
      });
      expect(introduction.towers).toEqual(expect.arrayContaining([
        expect.objectContaining({ towerName: '未来英雄1', category: '英雄塔', status: 'added' }),
        expect.objectContaining({ towerName: '未来成长塔1', category: '成长塔', status: 'added' }),
      ]));
      const removal = await comparison.compare({ baselineMapId:'introduced',currentMapId:'baseline' });
      expect(removal.summary).toMatchObject({added:0,removed:heroAdditionCount+growthAdditionCount,modified:0,uncertain:0});
      expect(removal.towers.find(row=>row.towerName==='未来英雄1')).toMatchObject({status:'removed',changes:[{sourceProof:{configuredUnitPresence:{scope:'unit_object_configuration_only',runtimeCertified:false}}}]});
      expect(introduction.monsters).toEqual(expect.arrayContaining([
        expect.objectContaining({ monsterName: '未来怪物1', status: 'added' }),
      ]));

      const modification = await comparison.compare({
        baselineMapId: 'introduced',
        currentMapId: 'modified',
      });
      expect(modification.summary).toMatchObject({
        added: 0,
        removed: 0,
        modified: heroAdditionCount + growthAdditionCount,
        uncertain: 0,
      });
      expect(modification.monsterSummary).toMatchObject({
        added: 0,
        removed: 0,
        modified: monsterAdditionCount,
      });
      const changedHero = modification.towers.find((item) => item.towerName === '未来英雄1');
      expect(changedHero).toMatchObject({ status: 'modified' });
      expect(changedHero?.changes).toEqual(expect.arrayContaining([
        expect.objectContaining({ oldValue: '1.2 秒', newValue: '0.9 秒' }),
        expect.objectContaining({ skillName: '未来英雄1技能', oldValue: '1200', newValue: '1800' }),
      ]));
      expect(modification.monsters.find((item) => item.monsterName === '未来怪物1')?.changes)
        .toEqual(expect.arrayContaining([
          expect.objectContaining({ oldValue: '5000', newValue: '6500' }),
          expect.objectContaining({ oldValue: '100-120', newValue: '150-180' }),
        ]));

      // Stable IDs stay in the independently inspectable development proof;
      // the player's rendered names, values and explanations remain readable.
      const playerText=JSON.stringify([
        ...modification.towers.map(row=>({name:row.towerName,changes:row.changes.map(({field,oldValue,newValue,skillName,note})=>({field,oldValue,newValue,skillName,note}))})),
        ...modification.monsters.map(row=>({name:row.monsterName,changes:row.changes.map(({field,oldValue,newValue,note})=>({field,oldValue,newValue,note}))})),
      ]);
      expect(playerText).not.toContain('hN00');
      expect(playerText).not.toContain('gN00');
      expect(playerText).not.toContain('m000');
    } finally {
      database.close();
      await rm(root, { recursive: true, force: true });
    }
  });
});
