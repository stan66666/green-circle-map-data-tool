import { mkdir, mkdtemp, readFile, readdir, writeFile, stat, utimes, unlink } from 'node:fs/promises';
import * as canonicalReader from '@/modules/maps/services/canonical-coverage-service.js';
import os from 'node:os';
import path from 'node:path';

import { TowerPlayerProfileReader } from '../tower-player-profile-reader.js';
import {sourceHintFixture,withHintSources} from '@/modules/comparison/__tests__/fixtures/source-hint-fixture.js';

const mapHash = 'a'.repeat(64);

function documentFixture() {
  return {
    schema_version: 1,
    map_sha256: mapHash,
    hero_towers: [
      {
        tower_id: 'hero-a',
        tower_name: '月之女神',
        tower_type: '英雄塔',
        direct_only: false,
        direct_only_note: '',
        stats: {
          type: '英雄塔', level: '1', cost: '1500 金币', life: '80808', armor: '5',
          attack: '8 至 10', attackType: '普通', attackInterval: '1 秒', range: '700',
          description: '可随机获得天赋',
        },
        skills: [
          {
            name: '天赋[3]', related_names: ['精灵一击', '群体流星'],
            descriptions: ['攻击时触发天赋'], effect: '按游戏内说明执行', damage: '未找到',
            damage_type: '未找到', cooldown: '未找到', range: '未找到',
            probability: '未找到', trigger: '攻击时',
            detail_rows: [
              { key: 'family_talent', label: '家族召唤·加强天赋', value: '攻击力增加8000' },
            ],
          },
        ],
      },
    ],
    growth_towers: [],
  };
}

describe('TowerPlayerProfileReader', () => {
  it('keeps a max-level tooltip aggregate out of lower-level parameter rows',()=>withHintSources(async root=>{
    const directory=path.join(root,'artifacts/player_profiles'),moduleDirectory=path.join(root,'artifacts/tower_database/hero_towers');await mkdir(directory,{recursive:true});await mkdir(moduleDirectory,{recursive:true});
    const doc=documentFixture();doc.hero_towers[0].tower_id='h001';const skill=doc.hero_towers[0].skills[0];Object.assign(skill,{skill_key:'A001',levels:[1,2].map(n=>({key:'A001:'+n+'级',label:n+'级',summary_lines:[n===1?'增加20%攻击速度':'增加30%攻击速度，并增加另一技能晕眩时间为1.5秒'],descriptions:[n===1?'增加20%攻击速度':'增加30%攻击速度，并增加另一技能晕眩时间为1.5秒'],effect:'按游戏内说明执行',damage:'未找到可单独确认的实际伤害公式',damage_type:'未找到',cooldown:'未找到',range:'未找到',probability:'未找到',trigger:'未找到'}))});
    const file=path.join(directory,'player_profiles.json');await writeFile(file,JSON.stringify(doc));await writeFile(path.join(moduleDirectory,'h001.json'),JSON.stringify({map_sha256:mapHash,category:'hero',skills:[{skill_id:'A001',actual_data:{duration:'晕眩时间为1.5秒',damage:'未找到可单独确认的实际伤害公式',targets:'跨等级对象目标过滤'},unresolved_fields:[],review_notes:[]}]}));
    const result=await new TowerPlayerProfileReader(file).get({mapHash,category:'hero',towerId:'h001'}),data=result!.skills[0].mapData!;
    expect(data.shared.some(r=>r.label==='持续时间'||r.label==='作用目标'||r.label==='伤害')).toBe(false);expect(data.perLevel[0].rows.some(r=>r.value.includes('1.5'))).toBe(false);expect(data.allLevelOverview).toContainEqual({label:'持续时间',value:'晕眩时间为1.5秒'});expect(result!.skills[0].levels[1].descriptions[0]).toContain('1.5秒');
  }));
  it('reuses only parameter facts and invalidates same-size source edits, restored timestamps and removed inputs',()=>withHintSources(async root=>{
    const member=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"h001"\nC;X2;K"A001"\nE');
    const fixture=await sourceHintFixture(root,'new',{code:'AOcr',levels:'1',DataA1:'15',DataB1:'8'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:member}]}),directory=path.join(fixture.directory,'artifacts/player_profiles');
    await mkdir(directory,{recursive:true});const doc=documentFixture();doc.map_sha256=fixture.mapSha;doc.hero_towers[0].tower_id='h001';Object.assign(doc.hero_towers[0].skills[0],{skill_key:'A001'});const file=path.join(directory,'player_profiles.json');await writeFile(file,JSON.stringify(doc));
    const reader=new TowerPlayerProfileReader(file),request={mapHash:fixture.mapSha,category:'hero' as const,towerId:'h001'},spy=vi.spyOn(canonicalReader,'readCanonicalFactSnapshot');
    const value=(profile:Awaited<ReturnType<typeof reader.get>>)=>profile?.skills[0].mapDataRows?.find(row=>row.label==='原生致命一击伤害倍数配置')?.value;
    try{
      expect(value(await reader.get(request))).toBe('1级 8倍');expect(value(await reader.get(request))).toBe('1级 8倍');expect(spy).toHaveBeenCalledTimes(1);
      const memberFile=path.join(fixture.directory,'source/member-1.bin'),original=await readFile(memberFile),metadata=await stat(memberFile);
      await writeFile(memberFile,original.toString('utf8').replace('K"8"','K"9"'));await utimes(memberFile,metadata.atime,metadata.mtime);
      expect(value(await reader.get(request))).toBeUndefined();expect(spy).toHaveBeenCalledTimes(2);
      await writeFile(memberFile,original);await utimes(memberFile,metadata.atime,metadata.mtime);expect(value(await reader.get(request))).toBe('1级 8倍');expect(spy).toHaveBeenCalledTimes(3);
      await unlink(memberFile);expect(value(await reader.get(request))).toBeUndefined();expect(spy).toHaveBeenCalledTimes(3);
      await writeFile(memberFile,original);expect(value(await reader.get(request))).toBe('1级 8倍');expect(spy).toHaveBeenCalledTimes(4);
      const inventoryFile=path.join(fixture.directory,'artifacts/coverage/runs/hint-contract/source_inventory.json'),inventory=await readFile(inventoryFile);
      await writeFile(inventoryFile,inventory.toString('utf8').replace('Units\\\\UnitAbilities.slk','Units\\\\UnitAbilitieX.slk'));expect(value(await reader.get(request))).toBeUndefined();
      await writeFile(inventoryFile,inventory);expect(value(await reader.get(request))).toBe('1级 8倍');
      const originalFile=path.join(fixture.directory,'source/original.w3x'),archive=await readFile(originalFile);await writeFile(originalFile,Buffer.alloc(archive.length));expect(value(await reader.get(request))).toBeUndefined();
      await writeFile(originalFile,archive);expect(value(await reader.get(request))).toBe('1级 8倍');
    }finally{spy.mockRestore();}
  }));
  it('uses original critical parameter facts in normal details while full damage and missing levels stay unknown',()=>withHintSources(async root=>{
    const member=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"h001"\nC;X2;K"A001"\nE'),fixture=await sourceHintFixture(root,'new',{code:'AOcr',levels:'2',DataA1:'15',DataB1:'8',DataB2:'9'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:member}]}),directory=path.join(fixture.directory,'artifacts/player_profiles');await mkdir(directory,{recursive:true});const doc=documentFixture();doc.map_sha256=fixture.mapSha;doc.hero_towers[0].tower_id='h001';Object.assign(doc.hero_towers[0].skills[0],{skill_key:'A001'});const file=path.join(directory,'player_profiles.json');await writeFile(file,JSON.stringify(doc));const profile=await new TowerPlayerProfileReader(file).get({mapHash:fixture.mapSha,category:'hero',towerId:'h001'});expect(profile?.skills[0].mapDataRows).toContainEqual({label:'原生致命一击伤害倍数配置',value:'1级 8倍；2级 9倍'});expect(profile?.skills[0].mapDataRows).toContainEqual({label:'原生致命一击几率配置',value:'1级 15%；2级 来源缺失，待核实'});expect(profile?.skills[0].damage).toBe('未找到');expect(profile?.skills[0].reviewNotes).toContain('致命一击参数按原图逐级核对；原生触发、脚本追加伤害和最终结算仍待独立核实。');
  }));
  it('局部计算仅在地图、塔和已审阅字段均匹配时单独显示', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-bounded-proof-'));
    const profileDirectory = path.join(directory, 'player_profiles');
    const moduleDirectory = path.join(directory, 'tower_database', 'hero_towers');
    await mkdir(profileDirectory, { recursive: true });
    await mkdir(moduleDirectory, { recursive: true });
    const document = documentFixture();
    document.hero_towers[0]!.tower_id = 'h001';
    Object.assign(document.hero_towers[0]!.skills[0]!, { skill_key: 'A001' });
    const profilePath = path.join(profileDirectory, 'player_profiles.json');
    await writeFile(profilePath, JSON.stringify(document));
    const modulePath = path.join(moduleDirectory, 'h001.json');
    const coverage = { status: 'bounded', mapSha256: mapHash, towerId: 'h001' };
    const module = { map_sha256: mapHash, category: 'hero', skills: [{
      skill_id: 'A001', actual_data: { damage: '局部计算200点', cooldown: '3秒' },
      field_origins: { damage: 'reviewed_script', cooldown: 'engine_field' },
      formula_coverage: coverage, unresolved_fields: [], review_notes: ['原生结算尚未核实'],
    }] };
    const reader = new TowerPlayerProfileReader(profilePath);
    await writeFile(modulePath, JSON.stringify(module));
    const result = await reader.get({ mapHash, category: 'hero', towerId: 'h001' });
    expect(result?.skills[0]?.reviewedCalculationRows).toEqual([{ label: '伤害', value: '局部计算200点' }]);
    expect(result?.skills[0]?.damage).toBe('未找到');
    expect(result?.skills[0]?.reviewNotes).toContain('原生结算尚未核实');
    for (const mismatch of [{ ...coverage, towerId: 'h002' }, { ...coverage, mapSha256: 'b'.repeat(64) }, { ...coverage, status: 'unknown' }]) {
      module.skills[0]!.formula_coverage = mismatch;
      await writeFile(modulePath, JSON.stringify(module));
      expect((await reader.get({ mapHash, category: 'hero', towerId: 'h001' }))?.skills[0]?.reviewedCalculationRows).toBeUndefined();
    }
  });
  it('按技能编号接入同版本地图数据，保留原说明并标出未核实消耗', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-map-skill-'));
    const profileDirectory = path.join(directory, 'player_profiles');
    const moduleDirectory = path.join(directory, 'tower_database', 'hero_towers');
    await mkdir(profileDirectory, { recursive: true });
    await mkdir(moduleDirectory, { recursive: true });
    const document = documentFixture();
    document.hero_towers[0]!.tower_id = 'h001';
    Object.assign(document.hero_towers[0]!.skills[0]!, { skill_key: 'A001' });
    const profilePath = path.join(profileDirectory, 'player_profiles.json');
    await writeFile(profilePath, JSON.stringify(document));
    const module = {
      map_sha256: mapHash, category: 'hero', skills: [{
        skill_id: 'A001', actual_data: { damage: '200点', cooldown: '3秒', resource_cost: '未找到' },
        unresolved_fields: ['resource_cost'], review_notes: [],
      }],
    };
    const modulePath = path.join(moduleDirectory, 'h001.json');
    await writeFile(modulePath, JSON.stringify(module));
    const reader = new TowerPlayerProfileReader(profilePath);
    const result = await reader.get({ mapHash, category: 'hero', towerId: 'h001' });
    expect(result?.skills[0]?.mapDataRows).toEqual([
      { label: '伤害', value: '200点' }, { label: '冷却', value: '3秒' },
    ]);
    expect(result?.skills[0]?.mapData).toEqual({
      perLevel: [],
      shared: [{ label: '伤害', value: '200点' }, { label: '冷却', value: '3秒' }],
      allLevelOverview: [{ label: '伤害', value: '200点' }, { label: '冷却', value: '3秒' }],
    });
    expect(result?.skills[0]?.descriptions).toEqual(['攻击时触发天赋']);
    expect(result?.skills[0]?.reviewNotes).toEqual(['消耗尚未核实']);
    expect(JSON.stringify(result)).not.toContain('A001');
    await writeFile(modulePath, JSON.stringify({ ...module, map_sha256: 'b'.repeat(64) }));
    await expect(reader.get({ mapHash, category: 'hero', towerId: 'h001' })).rejects.toThrow('中文塔档案格式无效');
  });
  it('按地图仓库记录读取该版本自己的解析档案', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-map-'));
    const artifactDirectory = path.join(directory, 'artifacts', 'player_profiles');
    await mkdir(artifactDirectory, { recursive: true });
    const currentDocument = documentFixture();
    currentDocument.schema_version = 2;
    await writeFile(
      path.join(artifactDirectory, 'player_profiles.json'),
      JSON.stringify(currentDocument),
      'utf8',
    );
    const reader = new TowerPlayerProfileReader({
      listMaps: () => [
        {
          fileHash: mapHash,
          dataDirectory: directory,
          deletedAt: null,
        },
      ],
    });

    const profile = await reader.get({ mapHash, category: 'hero', towerId: 'hero-a' });

    expect(profile).toMatchObject({ towerName: '月之女神' });
  });

  it('读取当前生成器输出的第三版中文塔档案', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-v3-'));
    const filePath = path.join(directory, 'player_profiles.json');
    const currentDocument = documentFixture();
    currentDocument.schema_version = 3;
    await writeFile(filePath, JSON.stringify(currentDocument), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    const profile = await reader.get({ mapHash, category: 'hero', towerId: 'hero-a' });

    expect(profile).toMatchObject({ towerName: '月之女神' });
  });

  it('读取第四版成长塔逐等级技能资料', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-v4-'));
    const filePath = path.join(directory, 'player_profiles.json');
    const currentDocument = documentFixture();
    const growthProfile = currentDocument.hero_towers[0];
    if (!growthProfile) throw new Error('测试成长塔缺失');
    Object.assign(growthProfile.skills[0], {
      summary_lines: ['1级造成100点伤害'],
      levels: [
        {
          key: 'A001:1级', label: '1级', summary_lines: ['造成100点伤害'],
          descriptions: ['造成100点伤害'], effect: '按游戏内说明执行', damage: '造成100点伤害',
          damage_type: '普通伤害', cooldown: '1秒', range: '300', probability: '20%',
          trigger: '攻击时',
        },
      ],
      five_element_branches: [
        {
          element: '木',
          name: '强化五行',
          levels: [
            {
              key: 'A0E2:1级', label: '1级', summary_lines: ['造成300点普通伤害'],
              descriptions: ['攻击时造成300点普通伤害'], effect: '按游戏内说明执行',
              damage: '300点普通伤害', damage_type: '普通伤害', cooldown: '未找到',
              range: '未找到', probability: '12%', trigger: '攻击时',
            },
          ],
        },
      ],
    });
    await writeFile(filePath, JSON.stringify({
      ...currentDocument,
      schema_version: 4,
      hero_towers: [],
      growth_towers: [growthProfile],
    }), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    const profile = await reader.get({ mapHash, category: 'growth', towerId: 'hero-a' });

    expect(profile?.skills[0]?.summaryLines).toEqual(['1级造成100点伤害']);
    expect(profile?.skills[0]?.levels[0]).toMatchObject({
      key: 'A001:1级', label: '1级', damage: '造成100点伤害',
    });
    expect(profile?.skills[0]?.fiveElementBranches?.[0]).toMatchObject({
      element: '木', name: '强化五行',
    });
    expect(profile?.skills[0]?.fiveElementBranches?.[0]?.levels[0]?.damage).toBe('300点普通伤害');
  });

  it('把逐等级地图参数与共用参数分开，等级数量来自解析档案', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-level-map-'));
    const profileDirectory = path.join(directory, 'player_profiles');
    const moduleDirectory = path.join(directory, 'tower_database', 'growth_towers');
    await mkdir(profileDirectory, { recursive: true });
    await mkdir(moduleDirectory, { recursive: true });
    const document = documentFixture();
    const profile = document.hero_towers[0]!;
    profile.tower_id = 'hID1';
    Object.assign(profile.skills[0]!, {
      skill_key: 'A9IF', name: '冰封[1级]',
      levels: [
        { key: 'A9IF:1级', label: '1级', summary_lines: ['1级说明'], descriptions: ['1级说明'], effect: '按游戏内说明执行', damage: '210点穿刺伤害', damage_type: '穿刺伤害', cooldown: '6.5秒', range: '100、400', probability: '未找到', trigger: '攻击敌人时' },
        { key: 'A9IF:3级', label: '3级', summary_lines: ['3级说明'], descriptions: ['3级说明'], effect: '按游戏内说明执行', damage: '1890点穿刺伤害', damage_type: '穿刺伤害', cooldown: '6.5秒', range: '100、400', probability: '未找到', trigger: '攻击敌人时' },
        { key: 'A9IF:满级', label: '满级', summary_lines: ['满级说明'], descriptions: ['满级说明'], effect: '按游戏内说明执行', damage: '25410点穿刺伤害', damage_type: '穿刺伤害', cooldown: '4秒', range: '100、400', probability: '未找到', trigger: '攻击敌人时' },
      ],
    });
    const profilePath = path.join(profileDirectory, 'player_profiles.json');
    await writeFile(profilePath, JSON.stringify({
      ...document, schema_version: 4, hero_towers: [], growth_towers: [profile],
    }));
    await writeFile(path.join(moduleDirectory, 'hID1.json'), JSON.stringify({
      map_sha256: mapHash,
      category: 'growth',
      skills: [{
        skill_id: 'A9IF',
        actual_data: {
          effect: '各等级完整说明', damage: '210；1890；25410', damage_type: '穿刺伤害',
          cooldown: '6.5秒、4秒', range: '100、400', duration: '持续6秒',
          targets: '存活非建筑单位', trigger: '攻击敌人时',
        },
        unresolved_fields: [], review_notes: [],
      }],
    }));
    const reader = new TowerPlayerProfileReader(profilePath);

    const result = await reader.get({ mapHash, category: 'growth', towerId: 'hID1' });
    const mapData = result?.skills[0]?.mapData;

    expect(mapData?.perLevel).toHaveLength(3);
    expect(mapData?.perLevel[0]).toMatchObject({
      key: 'A9IF:1级', label: '1级',
      rows: [{ label: '伤害', value: '210点穿刺伤害' }, { label: '冷却', value: '6.5秒' }],
    });
    expect(mapData?.perLevel[1]?.rows).toEqual([
      { label: '伤害', value: '1890点穿刺伤害' }, { label: '冷却', value: '6.5秒' },
    ]);
    expect(mapData?.perLevel[2]?.rows).toEqual([
      { label: '伤害', value: '25410点穿刺伤害' }, { label: '冷却', value: '4秒' },
    ]);
    expect(mapData?.shared).toEqual([
      { label: '伤害类型', value: '穿刺伤害' },
      { label: '范围', value: '100、400' },
      { label: '触发条件', value: '攻击敌人时' },
    ]);
    expect(mapData?.allLevelOverview).toContainEqual({ label: '伤害', value: '210；1890；25410' });
    expect(mapData?.allLevelOverview).toContainEqual({ label: '持续时间', value: '持续6秒' });
    expect(mapData?.allLevelOverview).toContainEqual({ label: '作用目标', value: '存活非建筑单位' });
  });

  it('当前全部地图中的英雄塔和成长塔中文档案都能逐条读取', async () => {
    const {historicalMapsDirectory} = await import('../../../../test/historical-inputs.js');
    const mapsDirectory = historicalMapsDirectory();
    const mapDirectories = await readdir(mapsDirectory);
    let profileCount = 0;

    for (const mapDirectory of mapDirectories) {
      const filePath = path.join(
        mapsDirectory,
        mapDirectory,
        'artifacts',
        'player_profiles',
        'player_profiles.json',
      );
      let raw: string;
      try {
        raw = await readFile(filePath, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      const document = JSON.parse(raw) as {
        map_sha256: string;
        hero_towers: Array<{ tower_id: string }>;
        growth_towers: Array<{ tower_id: string }>;
      };
      const reader = new TowerPlayerProfileReader(filePath);

      for (const [category, profiles] of [
        ['hero', document.hero_towers],
        ['growth', document.growth_towers],
      ] as const) {
        for (const storedProfile of profiles) {
          const profile = await reader.get({
            mapHash: document.map_sha256,
            category,
            towerId: storedProfile.tower_id,
          });
          expect(profile, `${mapDirectory}/${category}/${storedProfile.tower_id}`).not.toBeNull();
          profileCount += 1;
        }
      }
    }

    expect(profileCount).toBeGreaterThanOrEqual(351);
  }, 180_000);

  it('按地图哈希、分类和稳定身份读取档案，返回值不暴露稳定身份', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-'));
    const filePath = path.join(directory, 'player_profiles.json');
    await writeFile(filePath, JSON.stringify(documentFixture()), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    const profile = await reader.get({ mapHash, category: 'hero', towerId: 'hero-a' });

    expect(profile).toMatchObject({ towerName: '月之女神', towerType: '英雄塔' });
    expect(profile?.skills[0]?.relatedNames).toEqual(['精灵一击', '群体流星']);
    expect(profile?.skills[0]?.detailRows).toEqual([
      { label: '家族召唤·加强天赋', value: '攻击力增加8000' },
    ]);
    expect(profile).not.toHaveProperty('towerId');
    expect(profile).not.toHaveProperty('sourceFile');
  });

  it('地图哈希不匹配时不串用当前档案', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-'));
    const filePath = path.join(directory, 'player_profiles.json');
    await writeFile(filePath, JSON.stringify(documentFixture()), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    await expect(
      reader.get({ mapHash: 'b'.repeat(64), category: 'hero', towerId: 'hero-a' }),
    ).resolves.toBeNull();
  });

  it('损坏档案被明确拒绝', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'tower-player-profile-'));
    const filePath = path.join(directory, 'player_profiles.json');
    await writeFile(filePath, JSON.stringify({ schema_version: 1 }), 'utf8');
    const reader = new TowerPlayerProfileReader(filePath);

    await expect(
      reader.get({ mapHash, category: 'hero', towerId: 'hero-a' }),
    ).rejects.toThrow('中文塔档案格式无效');
  });
});
