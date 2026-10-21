import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DesktopApi } from '@/shared/types/desktop-api.js';
import type { TowerPlayerProfile } from '@/modules/tower-player-profiles/types/tower-player-profile.js';
import { App } from '../App.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

// Shared modal/data behavior uses the model-card reading surface; the technology
// inline surface is covered independently below and in real Electron acceptance.
beforeEach(() => useInterfaceSettingsStore.setState({ theme: 'minimal' }));
afterEach(() => useInterfaceSettingsStore.setState({ theme: 'technology' }));

it('科技目录通过模型卡片打开中文技能，关闭后恢复卡片焦点', async () => {
  useInterfaceSettingsStore.setState({ theme: 'technology' });
  installTowerApi({ ...growthProfile, skills: growthProfile.skills.map(skill => ({ ...skill, reviewNotes: ['这个伤害公式需要人工核实'] })) });
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: '成长塔管理' }));
  expect(document.querySelector('.workbench-catalog')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: '成长塔详情' })).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const expand = await screen.findByRole('button', { name: '查看中文技能 风行塔' });
  await user.click(expand);
  const dialog = await screen.findByRole('dialog', { name: '成长塔详情' });
  expect(await within(dialog).findByRole('heading', { name: '疯狂箭 · 1级' })).toBeInTheDocument();
  expect(within(dialog).getByText('这个伤害公式需要人工核实')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: '关闭详情' }));
  expect(expand).toHaveFocus();
});

it('逐级说明保留当前等级附加条件，低等级不带入满级加成',async()=>{
  const low='增加20%的攻击速度；不能与加速光环叠加。';
  const high='增加300%的攻击速度；不能与加速光环叠加，流星伤害增加至150000，增加流星晕眩时间为1.5秒';
  const skill=growthProfile.skills[0],base=skill.levels[0];
  installTowerApi({...growthProfile,skills:[{...skill,name:'急速',levels:[{...base,key:'A04I:1',label:'1级',descriptions:[low],summaryLines:[low]},{...base,key:'A04I:11',label:'11级',descriptions:[high],summaryLines:[high]}],mapData:{perLevel:[],shared:[],allLevelOverview:[{label:'效果说明',value:high}]}}]});
  const user=userEvent.setup();render(<App />);
  await user.click(screen.getByRole('button',{name:'成长塔管理'}));await user.click(await screen.findByRole('button',{name:'查看中文技能 风行塔'}));
  const dialog=await screen.findByRole('dialog',{name:'成长塔详情'});
  const preview=dialog.querySelector('.skill-mechanism-preview')!;
  expect(preview).toHaveTextContent('增加20%');expect(preview).not.toHaveTextContent('1.5秒');
  await user.click(within(dialog).getByRole('button',{name:'查看急速11级数据'}));
  expect(preview).toHaveTextContent('增加300%');expect(preview).toHaveTextContent('流星伤害增加至150000');expect(preview).toHaveTextContent('1.5秒');expect(preview).toBeVisible();
});

const mapRecord = {
  id: 'map-1',
  seriesId: 'series-1',
  name: '绿色循环圈外传',
  version: '1.0',
  filePath: 'C:\\maps\\green.w3x',
  fileHash: 'hash-map-1',
  fileSize: 100,
  dataDirectory: 'C:\\app_data\\maps\\map-1',
  createdAt: '2026-07-11T10:00:00.000Z',
  updatedAt: '2026-07-11T10:00:00.000Z',
  notes: '',
};

const growthTower = {
  id: 'growth-1', mapId: 'map-1', mapName: mapRecord.name, mapVersion: '1.0',
  internalId: 'n041', legacyId: null, identityKey: 'internal:n041', towerName: '风行塔1级',
  towerType: 'growth', level: 1, attack: 90, attackMin: 80, attackMax: 100,
  attackSpeed: 1.2, attackInterval: 1.6, range: 1000,
  sourceFile: 'growth_towers/growth_towers.json', needsManualReview: true,
  skillData: { skills: [] }, cost: 1000, tags: ['远程'],
  createdAt: mapRecord.createdAt, updatedAt: mapRecord.updatedAt,
};

const heroTower = {
  id: 'hero-1', mapId: 'map-1', mapName: mapRecord.name, mapVersion: '1.0',
  internalId: 'h08O', legacyId: null, identityKey: 'internal:h08O', heroName: '地狱火',
  heroType: 'hero', level: 1, attack: 9, attackMin: 8, attackMax: 10,
  attackSpeed: 1.1, attackInterval: 1.4, range: 700,
  sourceFile: 'hero_towers/hero_towers.json', needsManualReview: true,
  skillData: { skills: [] }, cost: 1500, tags: ['召唤'],
  createdAt: mapRecord.createdAt, updatedAt: mapRecord.updatedAt,
};

const growthProfile: TowerPlayerProfile = {
  towerName: '风行塔', towerType: '成长塔', directOnly: false, directOnlyNote: '',
  stats: {
    type: '成长塔', level: '1', cost: '1000 金币', life: '1400', armor: '5',
    attack: '80 至 100', attackType: '穿刺', attackInterval: '1.6 秒', range: '1000',
    description: '可以成长的远程塔',
  },
  skills: [{
    name: '疯狂箭', relatedNames: [], summaryLines: ['攻击时射出疯狂箭'],
    descriptions: ['攻击时射出疯狂箭'],
    effect: '按游戏内说明执行', damage: '造成敏捷相关伤害', damageType: '穿刺伤害',
    cooldown: '未找到', range: '1000', probability: '未找到', trigger: '攻击时',
    levels: [
      {
        key: 'A001:1级', label: '1级', summaryLines: ['射出1支疯狂箭'],
        descriptions: ['攻击时射出1支疯狂箭'], effect: '按游戏内说明执行',
        damage: '造成100点穿刺伤害', damageType: '穿刺伤害', cooldown: '未找到',
        range: '1000', probability: '未找到', trigger: '攻击时',
      },
      {
        key: 'A001:满级', label: '满级', summaryLines: ['射出5支疯狂箭'],
        descriptions: ['攻击时射出5支疯狂箭'], effect: '按游戏内说明执行',
        damage: '造成500点穿刺伤害', damageType: '穿刺伤害', cooldown: '未找到',
        range: '1000', probability: '未找到', trigger: '攻击时',
      },
    ],
  }],
};

const heroProfile: TowerPlayerProfile = {
  towerName: '地狱火', towerType: '英雄塔', directOnly: true,
  directOnlyNote: '当前地图没有找到能够稳定归到这座塔的完整英雄技能面板。',
  stats: {
    type: '英雄塔', level: '1', cost: '1500 金币', life: '80808', armor: '5',
    attack: '8 至 10', attackType: '普通', attackInterval: '1.4 秒', range: '700',
    description: '可召唤额外地狱火战士',
  },
  skills: [{
    name: '回收', relatedNames: [], summaryLines: ['返还建造这个塔用掉的100%金币'],
    detailRows: [{ label: '家族召唤·加强天赋', value: '攻击力增加8000，攻击速度提高80%' }],
    descriptions: ['返还建造这个塔用掉的100%金币'],
    effect: '按游戏内说明执行', damage: '未找到可单独确认的实际伤害公式',
    damageType: '未找到', cooldown: '未找到', range: '未找到', probability: '未找到',
    trigger: '未找到', levels: [],
  }],
};

const fiveElementProfile: TowerPlayerProfile = {
  ...growthProfile,
  towerName: '五行塔',
  skills: [{
    ...growthProfile.skills[0],
    name: '切换五行',
    summaryLines: [
      '升级：200魔法 + 3木材',
      '金｜攻击光环 增加60%攻击力',
      '金｜五行塔 增加80点基础攻击力',
      '木｜五行塔 增加120点基础攻击力',
      '木｜减速光环 减少敌人10%移动速度',
      '水｜减速光环 减少敌人50%移动速度',
      '水｜加速光环 增加建筑30%攻击速度',
      '火｜加速光环 增加建筑10%攻击速度',
      '火｜减防光环 减少敌人20点护甲',
      '土｜减防光环 减少敌人18点护甲',
      '土｜攻击光环 增加建筑30%攻击力',
    ],
    fiveElementBranches: [
      {
        element: '木',
        name: '五行塔',
        levels: [
          {
            key: 'A0E2:1级', label: '1级', summaryLines: ['造成300点普通伤害'],
            descriptions: ['攻击时有12%的几率造成300点普通伤害'],
            effect: '按游戏内说明执行', damage: '300点普通伤害', damageType: '普通伤害',
            cooldown: '未找到', range: '未找到', probability: '12%', trigger: '攻击时',
          },
          {
            key: 'A0E2:2级', label: '2级', summaryLines: ['造成1200点普通伤害'],
            descriptions: ['攻击时有14%的几率造成1200点普通伤害'],
            effect: '按游戏内说明执行', damage: '1200点普通伤害', damageType: '普通伤害',
            cooldown: '未找到', range: '未找到', probability: '14%', trigger: '攻击时',
          },
        ],
      },
    ],
    levels: [],
  }],
};

function installTowerApi(
  profile: TowerPlayerProfile = growthProfile,
  selectedHeroProfile: TowerPlayerProfile = heroProfile,
) {
  const growthCreate = vi.fn(async () => growthTower);
  const growthDelete = vi.fn(async () => undefined);
  const heroCreate = vi.fn(async () => heroTower);
  const profileGet = vi.fn(async (input: { category: 'hero' | 'growth' }) =>
    input.category === 'hero' ? selectedHeroProfile : profile,
  );
  const api = {
    dashboard: { getSummary: vi.fn(async () => ({ mapCount: 1, growthTowerCount: 1, heroTowerCount: 1, recentMaps: [mapRecord] })) },
    maps: {
      list: vi.fn(async () => [mapRecord]),
      listData: vi.fn(async () => [mapRecord]),
      listArchived: vi.fn(async () => []),
      chooseAndPrepare: vi.fn(async () => null),
      confirm: vi.fn(async () => mapRecord),
      archive: vi.fn(),
      restore: vi.fn(),
    },
    growthTowers: {
      list: vi.fn(async () => [growthTower]), get: vi.fn(async () => growthTower),
      create: growthCreate, update: vi.fn(async () => growthTower), delete: growthDelete,
    },
    heroTowers: {
      list: vi.fn(async () => [heroTower]), get: vi.fn(async () => heroTower),
      create: heroCreate, update: vi.fn(async () => heroTower), delete: vi.fn(async () => undefined),
    },
    towerPlayerProfiles: { get: profileGet },
  };
  window.desktopApi = api as unknown as DesktopApi;
  return { api, growthCreate, growthDelete, heroCreate, profileGet };
}

describe('成长塔与英雄塔页面', () => {
  it('档案导航展开来源、定位技能并折叠较长机制，保留全部参数与核实提示', async () => {
    const detailRows = Array.from({ length: 7 }, (_, index) => ({ label: `机制参数${index + 1}`, value: `公式值 ${index + 10}` }));
    const profile: TowerPlayerProfile = { ...heroProfile, skills: [{ ...heroProfile.skills[0], detailRows, reviewNotes: ['这个公式仍需人工核实'] }] };
    const original = JSON.stringify(profile);
    installTowerApi(growthProfile, profile);
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '英雄塔管理' }));
    await user.click(await screen.findByRole('button', { name: '查看中文技能 地狱火' }));
    const details = await screen.findByRole('dialog', { name: '英雄塔详情' });
    await within(details).findByRole('heading', { name: '回收' });
    expect(details.querySelector('.profile-description')).not.toHaveAttribute('open');
    await user.click(within(details).getByRole('button', { name: '来源说明' }));
    expect(details.querySelector('.profile-description')).toHaveAttribute('open');
    expect(scroll).toHaveBeenCalled();
    const appendix = within(details).getByText('详细机制与公式 · 另 3 项参数').closest('details');
    expect(appendix).not.toHaveAttribute('open');
    expect(within(details).getByText('这个公式仍需人工核实')).toBeVisible();
    expect(within(details).getByText('机制参数4')).toBeVisible();
    await user.click(within(details).getByText('详细机制与公式 · 另 3 项参数'));
    expect(appendix).toHaveAttribute('open');
    expect(within(details).getByText('机制参数7')).toBeVisible();
    expect(JSON.stringify(profile)).toBe(original);
  });
  it('成长塔支持只读精简列表和详情', async () => {
    const { api } = installTowerApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '成长塔管理' }));

    expect(
      await screen.findByText('风行塔', { selector: '.tower-catalog-name' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('风行塔1级', { selector: '.tower-catalog-name' })).not.toBeInTheDocument();
    expect(screen.getByText('成长塔目录')).toBeInTheDocument();
    const towerCard = screen.getByRole('listitem', { name: '风行塔' });
    expect(within(towerCard).getByText('风行塔')).toBeInTheDocument();
    expect(within(towerCard).getByRole('img', { name: '风行塔模型展示图' })).toBeInTheDocument();
    expect(within(towerCard).queryByText('1.0')).not.toBeInTheDocument();
    expect(within(towerCard).queryByText('技能')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '攻击' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '排序' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /升序|降序/ })).not.toBeInTheDocument();
    expect(api.growthTowers.list).toHaveBeenCalledWith({
      mapId: 'map-1',
      sortBy: 'updatedAt',
      sortDirection: 'desc',
    });
    expect(screen.queryByRole('columnheader', { name: '内部 ID' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '核对' })).not.toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'n041' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '查看中文技能 风行塔' }),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: '查看中文技能 风行塔' }),
    );
    const details = await screen.findByRole('dialog', { name: '成长塔详情' });
    expect(details.parentElement?.parentElement).toBe(document.body);
    expect(await within(details).findByRole('heading', { name: '疯狂箭 · 1级' })).toBeInTheDocument();
    expect(within(details).getByText('1.6 秒')).toBeInTheDocument();
    expect(within(details).getByRole('heading', { name: '风行塔' })).toBeInTheDocument();
    expect(within(details).getByText('造成100点穿刺伤害')).toBeInTheDocument();
    await user.click(within(details).getByRole('button', { name: '查看疯狂箭满级数据' }));
    expect(within(details).getByText('造成500点穿刺伤害')).toBeInTheDocument();
    expect(within(details).queryByText('n041')).not.toBeInTheDocument();
    expect(within(details).queryByText('来源文件')).not.toBeInTheDocument();
    expect(within(details).queryByText('人工核对')).not.toBeInTheDocument();
    expect(within(details).queryByText('技能数据')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '关闭' }));

    expect(screen.queryByRole('button', { name: '新增成长塔' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '删除 风行塔' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑 风行塔' })).not.toBeInTheDocument();
  });

  it('地图技能数据优先显示，原文保持可展开且不会遮蔽待核实项', async () => {
    const { profileGet } = installTowerApi();
    profileGet.mockResolvedValue({
      ...heroProfile,
      skills: heroProfile.skills.map((skill) => ({
        ...skill,
        mapDataRows: [{ label: '伤害', value: '200点实际伤害' }],
        reviewNotes: ['消耗尚未核实'],
      })),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '英雄塔管理' }));
    await user.click(await screen.findByRole('button', { name: `查看中文技能 ${heroTower.heroName}` }));
    const details = await screen.findByRole('dialog', { name: '英雄塔详情' });
    expect(await within(details).findByText('200点实际伤害')).toBeVisible();
    expect(within(details).getByText('消耗尚未核实')).toBeVisible();
    const reference = within(details).getByText('游戏内原说明与等级说明（参考）');
    expect(reference.closest('details')).not.toHaveAttribute('open');
    await user.click(reference);
    expect(reference.closest('details')).toHaveAttribute('open');
  });

  it('冰龙技能等级下拉会同步切换当前等级地图参数，共用字段保持不变', async () => {
    const damages = [210, 840, 1890, 3360, 5250, 7560, 10290, 13440, 17010, 21000, 25410];
    const levels = damages.map((damage, index) => {
      const label = index === damages.length - 1 ? '满级' : `${index + 1}级`;
      const cooldown = index === damages.length - 1 ? '4秒' : '6.5秒';
      return {
        key: `A9IF:${label}`, label, summaryLines: [`造成${damage}点穿刺伤害`],
        descriptions: [`造成${damage}点穿刺伤害`], effect: '按游戏内说明执行',
        damage: `${damage}点穿刺伤害`, damageType: '穿刺伤害', cooldown,
        range: '100、400', probability: '未找到', trigger: '攻击敌人时',
      };
    });
    const iceDragonProfile: TowerPlayerProfile = {
      ...growthProfile,
      towerName: '冰龙塔',
      skills: [{
        ...growthProfile.skills[0],
        name: '冰封[1级]',
        levels,
        mapDataRows: [
          { label: '伤害', value: damages.join('；') },
          { label: '伤害类型', value: '穿刺伤害' },
          { label: '冷却', value: '6.5秒、6秒、5秒、4秒' },
          { label: '范围', value: '100、400' },
          { label: '持续时间', value: '持续6秒' },
          { label: '作用目标', value: '存活非建筑单位' },
        ],
        mapData: {
          perLevel: levels.map((level) => ({
            key: level.key,
            label: level.label,
            rows: [
              { label: '伤害', value: level.damage },
              { label: '冷却', value: level.cooldown },
            ],
          })),
          shared: [
            { label: '伤害类型', value: '穿刺伤害' },
            { label: '范围', value: '100、400' },
            { label: '持续时间', value: '持续6秒' },
            { label: '作用目标', value: '存活非建筑单位' },
            { label: '触发条件', value: '攻击敌人时' },
          ],
          allLevelOverview: [
            { label: '伤害', value: damages.join('；') },
            { label: '冷却', value: '6.5秒、6秒、5秒、4秒' },
          ],
        },
      }],
    };
    installTowerApi(iceDragonProfile);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '成长塔管理' }));
    await user.click(await screen.findByRole('button', { name: '查看中文技能 风行塔' }));
    const details = await screen.findByRole('dialog', { name: '成长塔详情' });
    const levelSelect = within(details).getByRole('combobox', { name: '冰封技能等级' });

    expect(within(details).getByRole('heading', { name: '冰封 · 1级' })).toBeInTheDocument();
    expect(within(within(details).getByLabelText('冰封1级当前等级数据')).getByText('210点穿刺伤害')).toBeInTheDocument();
    expect(within(details).getByText('查看全部等级').closest('details')).not.toHaveAttribute('open');

    await user.selectOptions(levelSelect, 'A9IF:3级');
    expect(within(details).getByRole('heading', { name: '冰封 · 3级' })).toBeInTheDocument();
    const levelThree = within(details).getByLabelText('冰封3级当前等级数据');
    expect(within(levelThree).getByText('1890点穿刺伤害')).toBeInTheDocument();
    expect(levelThree).toHaveTextContent('持续6秒');
    expect(levelThree).toHaveTextContent('存活非建筑单位');
    expect(levelThree).not.toHaveTextContent(damages.join('；'));

    await user.selectOptions(levelSelect, 'A9IF:满级');
    expect(within(details).getByRole('heading', { name: '冰封 · 满级' })).toBeInTheDocument();
    const maximumLevel = within(details).getByLabelText('冰封满级当前等级数据');
    expect(within(maximumLevel).getByText('25410点穿刺伤害')).toBeInTheDocument();
    expect(maximumLevel).toHaveTextContent('4秒');
    expect(maximumLevel).toHaveTextContent('持续6秒');
  });

  it('英雄塔页面调用独立英雄塔接口', async () => {
    const { profileGet } = installTowerApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '英雄塔管理' }));
    expect(await screen.findByText('英雄塔目录')).toBeInTheDocument();
    expect(
      await screen.findByText(heroTower.heroName, { selector: '.tower-catalog-name' }),
    ).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: heroTower.heroName })).getByRole('img', { name: `${heroTower.heroName}模型展示图` })).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: `查看中文技能 ${heroTower.heroName}` }),
    );
    const details = await screen.findByRole('dialog', { name: '英雄塔详情' });
    expect(await within(details).findByText(heroProfile.directOnlyNote)).toBeInTheDocument();
    expect(within(details).getByRole('heading', { name: '回收' })).toBeInTheDocument();
    expect(within(details).getByText('家族召唤·加强天赋')).toBeInTheDocument();
    expect(within(details).getByText('基础攻击').parentElement).toHaveAttribute('data-fact-emphasis', 'primary');
    expect(within(details).getByText('攻击间隔').parentElement).not.toHaveAttribute('data-fact-emphasis');
    expect(within(details).getByLabelText('回收地图实际数据')).toHaveTextContent('攻击力增加8000');
    expect(within(details).queryByText('按游戏内说明执行')).not.toBeInTheDocument();
    expect(profileGet).toHaveBeenCalledWith({
      mapHash: mapRecord.fileHash,
      category: 'hero',
      towerId: 'h08O',
    });
    await user.click(within(details).getByRole('button', { name: '关闭' }));

    expect(screen.queryByRole('button', { name: '新增英雄塔' })).not.toBeInTheDocument();
  });

  it('英雄技能把重复档位压成首末数值并保留原始档案不变', async () => {
    const upgradeDescription = Array.from({ length: 29 }, (_, index) => {
      const level = index + 1;
      const strength = level <= 9 ? 3 : level <= 19 ? 4 : 5;
      return `${index ? '---' : ''}消耗${strength}点力量+${level * 100}金币 增加${level * 20}点释魂最大攻击力。`;
    }).join('；');
    const absorbSentence = '消耗1点力量 对怪物释魂后需要点击此吸收技能才能吸收该攻击力，否则可以重新释魂获得新的释魂攻击力。';
    const compactHero: TowerPlayerProfile = {
      ...heroProfile,
      skills: [
        {
          ...heroProfile.skills[0],
          name: '强化最大攻击力',
          descriptions: [`${upgradeDescription}；已升级至最大值`],
          summaryLines: ['消耗3点力量+100金币 增加20点释魂最大攻击力'],
        },
        {
          ...heroProfile.skills[0],
          name: '吸收',
          descriptions: [`${absorbSentence}；---${absorbSentence}；---${absorbSentence}`],
          summaryLines: [absorbSentence],
        },
      ],
    };
    installTowerApi(growthProfile, compactHero);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '英雄塔管理' }));
    await user.click(await screen.findByRole('button', { name: '查看中文技能 地狱火' }));
    const details = await screen.findByRole('dialog', { name: '英雄塔详情' });

    expect(details).toHaveTextContent('消耗3→5点力量+100→2900金币 增加20→580点释魂最大攻击力');
    expect(details).toHaveTextContent(absorbSentence.slice(0, -1));
    expect(details.textContent?.match(/否则可以重新释魂获得新的释魂攻击力/g)).toHaveLength(1);
    expect(within(details).getAllByText(/3→5|100→2900|20→580/).length).toBeGreaterThan(0);
    expect(compactHero.skills[0]?.descriptions[0]).toBe(`${upgradeDescription}；已升级至最大值`);
  });

  it('塔本体说明中的重复数值档位同样压成一行', async () => {
    const repeatedBody: TowerPlayerProfile = {
      ...growthProfile,
      stats: {
        ...growthProfile.stats,
        description: '增加10%攻击力；增加20%攻击力；增加30%攻击力',
      },
    };
    installTowerApi(repeatedBody);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '成长塔管理' }));
    await user.click(await screen.findByRole('button', { name: '查看中文技能 风行塔' }));
    const details = await screen.findByRole('dialog', { name: '成长塔详情' });

    expect(details).toHaveTextContent('增加10%→30%攻击力');
    expect(details.querySelector('.profile-mechanism')).toHaveTextContent('增加10%→30%攻击力');
    const appendix = details.querySelector('.profile-description');
    expect(appendix).not.toHaveAttribute('open');
    expect(appendix).toHaveTextContent(repeatedBody.stats.description);
    expect(repeatedBody.stats.description).toBe('增加10%攻击力；增加20%攻击力；增加30%攻击力');
  });

  it('编号天赋合并相同内容，后续天赋只显示新增说明', async () => {
    const sharedTalentLines = ['增加20%力量伤害', '增加12%攻击伤害', '增加30%攻击速度'];
    const talentProfile: TowerPlayerProfile = {
      ...heroProfile,
      skills: [
        {
          ...heroProfile.skills[0],
          name: '天赋[3]',
          descriptions: ['第三档独有技能说明', ...sharedTalentLines],
          summaryLines: [],
          damage: sharedTalentLines.join('；'),
        },
        {
          ...heroProfile.skills[0],
          name: '天赋[1]',
          descriptions: sharedTalentLines,
          summaryLines: [],
          damage: sharedTalentLines.join('；'),
        },
        {
          ...heroProfile.skills[0],
          name: '天赋[2]',
          descriptions: sharedTalentLines,
          summaryLines: [],
          damage: sharedTalentLines.join('；'),
        },
      ],
    };
    installTowerApi(growthProfile, talentProfile);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '英雄塔管理' }));
    await user.click(await screen.findByRole('button', { name: '查看中文技能 地狱火' }));
    const details = await screen.findByRole('dialog', { name: '英雄塔详情' });

    expect(within(details).getByRole('heading', { name: '天赋[1、2]' })).toBeInTheDocument();
    expect(within(details).getByRole('heading', { name: '天赋[3]' })).toBeInTheDocument();
    expect(within(details).queryByRole('heading', { name: '天赋[2]' })).not.toBeInTheDocument();
    expect(details.textContent?.match(/增加20%力量伤害/g)).toHaveLength(1);
    expect(details.textContent?.match(/第三档独有技能说明/g)).toHaveLength(1);
    expect(talentProfile.skills[0]?.descriptions).toEqual(['第三档独有技能说明', ...sharedTalentLines]);
  });

  it('五行塔按金木水火土单独切换显示', async () => {
    installTowerApi(fiveElementProfile);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '成长塔管理' }));
    await user.click(
      await screen.findByRole('button', { name: '查看中文技能 风行塔' }),
    );
    const details = await screen.findByRole('dialog', { name: '成长塔详情' });

    expect(within(details).getByRole('group', { name: '五行属性选择' })).toBeInTheDocument();
    expect(within(details).getByText('攻击光环 增加60%攻击力')).toBeInTheDocument();
    expect(within(details).queryByText('加速光环 增加建筑10%攻击速度')).not.toBeInTheDocument();

    await user.click(within(details).getByRole('button', { name: '查看火属性' }));
    expect(within(details).getByText('加速光环 增加建筑10%攻击速度')).toBeInTheDocument();
    expect(within(details).queryByText('攻击光环 增加60%攻击力')).not.toBeInTheDocument();

    await user.click(within(details).getByRole('button', { name: '查看木属性' }));
    const levelSelect = within(details).getByRole('combobox', { name: '木属性技能等级' });
    expect(within(details).getByText((_, element) => (
      element?.tagName === 'LI' && element.textContent === '攻击时有12%的几率造成300点普通伤害'
    ))).toBeInTheDocument();
    await user.selectOptions(levelSelect, '2级');
    expect(within(details).getByText((_, element) => (
      element?.tagName === 'LI' && element.textContent === '攻击时有14%的几率造成1200点普通伤害'
    ))).toBeInTheDocument();
    expect(within(details).queryByText((_, element) => (
      element?.tagName === 'LI' && element.textContent === '攻击时有12%的几率造成300点普通伤害'
    ))).not.toBeInTheDocument();
  });
});
