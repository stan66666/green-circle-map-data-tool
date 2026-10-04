import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DesktopApi } from '@/shared/types/desktop-api.js';
import { ComparisonPage } from '../pages/ComparisonPage.js';
import { comparisonStore } from '../store/comparison-store.js';

const maps = [
  { mapId: 'new', mapName: '新地图', version: '2.0', fileModifiedAt: '2026-07-13T08:07:48.000Z', isLatest: true, status: 'not_parsed' as const, parsedAt: null },
  { mapId: 'old', mapName: '旧地图', version: '1.0', fileModifiedAt: '2026-07-02T06:46:50.000Z', isLatest: false, isArchived: true, status: 'ready' as const, parsedAt: null },
];

function installApi() {
  let parsed = false;
  const listMaps = vi.fn(async () => ({
    ok: true as const,
    data: maps.map((map) =>
      map.mapId === 'new' && parsed ? { ...map, status: 'ready' as const } : map,
    ),
  }));
  const parse = vi.fn(async () => {
    parsed = true;
    return {
      ok: true as const,
      data: {
        mapId: 'new', mapName: '新地图', mapVersion: '2.0', mapSha256: 'b'.repeat(64),
        status: 'ready' as const, message: '解析完成', parsedAt: null,
        counts: { heroTowers: 34, growthTowers: 17, skills: 100 }, cacheHit: false,
      },
    };
  });
  const compare = vi.fn(async () => ({
    ok: true as const,
    data: {
      baselineLabel: '旧地图 1.0',
      currentLabel: '新地图 2.0',
      summary: { total: 3, added: 0, removed: 0, modified: 1, uncertain: 1, unchanged: 1 },
      towers: [
        {
          towerName: '水魔',
          category: '英雄塔' as const,
          status: 'modified' as const,
          changes: [
            {
              scope: '技能' as const,
              skillName: '水流冲击',
              field: '实际伤害',
              oldValue: '100',
              newValue: '120',
              kind: 'modified' as const,
              direction: 'buff' as const,
              note: null,
            },
            {
              scope: '技能' as const,
              skillName: '水流冲击',
              field: '冷却',
              oldValue: '5秒',
              newValue: '7秒',
              kind: 'modified' as const,
              direction: 'nerf' as const,
              note: null,
            },
            {
              scope: '技能' as const,
              skillName: '水流冲击',
              field: '技能描述',
              oldValue: '攻击时获得水元素保护，并提高自身的攻击范围。',
              newValue: '攻击时获得强化水元素保护，并提高自身的攻击范围。',
              kind: 'modified' as const,
              direction: 'neutral' as const,
              note: null,
            },
          ],
        },
        {
          towerName: '图腾',
          category: '英雄塔' as const,
          status: 'uncertain' as const,
          changes: [
            {
              scope: '技能' as const,
              skillName: '图腾之力',
              field: '实际伤害',
              oldValue: '未找到',
              newValue: '需要确认',
              kind: 'uncertain' as const,
              direction: 'neutral' as const,
              note: '当前数据不足，不能确认是否修改',
            },
          ],
        },
        {
          towerName: '剑圣',
          category: '成长塔' as const,
          status: 'unchanged' as const,
          changes: [],
        },
      ],
      monsterSummary: { baselineTotal: 2, currentTotal: 3, comparable: 2, added: 1, removed: 0, modified: 1, unchanged: 1 },
      monsters: [
        {
          key: 'monster-1',
          monsterName: '弓箭手',
          appearsInWaves: [20],
          dataScopes: ['波次怪物'] as ['波次怪物'],
          status: 'modified' as const,
          changes: [
            {
              field: '攻击方式一攻击力',
              oldValue: '2-2',
              newValue: '3000-3000',
            },
          ],
        },
        {
          key: 'monster-2',
          monsterName: '强盗',
          appearsInWaves: [1],
          dataScopes: ['波次怪物'] as ['波次怪物'],
          status: 'unchanged' as const,
          changes: [],
        },
        {
          key: 'monster-3',
          monsterName: '强盗领主',
          appearsInWaves: [34],
          dataScopes: ['波次怪物', '兽王宝宝', '伏魔宝宝'] as ['波次怪物', '兽王宝宝', '伏魔宝宝'],
          status: 'added' as const,
          changes: [
            {
              field: '怪物状态',
              oldValue: '旧版本不存在',
              newValue: '新版本新增',
              kind: 'added' as const,
            },
          ],
        },
      ],
      classifiedTowerSummary: {
        total: 2,
        added: 0,
        removed: 0,
        modified: 1,
        uncertain: 0,
        unchanged: 1,
        coverageOnly: 1,
      },
      classifiedTowers: [
        {
          categoryId: 'original' as const,
          categoryLabel: '原始塔',
          towerName: '群攻塔',
          subgroup: '主分类',
          status: 'modified' as const,
          changes: [
            {
              subjectName: '塔本体 · 1级',
              field: '攻击',
              oldValue: '100',
              newValue: '130',
              kind: 'modified' as const,
              direction: 'buff' as const,
            },
          ],
        },
        {
          categoryId: 'support' as const,
          categoryLabel: '辅助塔',
          towerName: '萨满塔',
          subgroup: '辅助塔',
          status: 'unchanged' as const,
          changes: [],
        },
      ],
      announcementAudit: {
        noticeFound: true,
        title: '更新简介',
        rawText: '【更新简介】\n1.水魔加强\n2.平衡其他内容',
        isLikelyAdjacentVersion: true,
        checks: [
          {
            index: 1,
            text: '水魔加强',
            status: 'matched' as const,
            mentionedEntities: ['水魔'],
            actualChanges: [
              {
                entityType: '英雄塔' as const,
                entityName: '水魔',
                skillName: '水流冲击',
                field: '实际伤害',
                oldValue: '100',
                newValue: '120',
              },
            ],
          },
          {
            index: 2,
            text: '平衡其他内容',
            status: 'unresolved' as const,
            mentionedEntities: [],
            actualChanges: [],
          },
        ],
        unannouncedTowerNames: ['图腾'],
        unannouncedMonsterNames: ['弓箭手'],
        actualComparisonPreserved: true as const,
      },
      commonFactDomainCoverage: {
        availability: 'complete' as const,
        coverageComplete: true,
        summary: {
          translated: 5,
          alreadyDisplayed: 3,
          supplemental: 2,
          uncertain: 1,
          unassigned: 0,
          rawChanges: 18,
          byDomain: {
            hero_tower: 0,
            growth_tower: 0,
            classified_tower: 0,
            monster: 1,
            pet: 1,
            unassigned: 0,
          },
        },
        groups: [
          {
            domain: 'monster' as const,
            ownerId: 'unit:captain',
            ownerName: '船长',
            changes: [{
              id: 'captain-chance',
              domain: 'monster' as const,
              ownerId: 'unit:captain',
              ownerName: '船长',
              subjectName: '第9波',
              field: '触发概率',
              sourceFieldPath: 'appearance.chance.displayText',
              oldValue: '出现概率 43.75%（7/16）',
              newValue: '出现概率 18.75%（3/16）',
              kind: 'modified' as const,
              certainty: 'confirmed' as const,
            }],
          },
          {
            domain: 'pet' as const,
            ownerId: 'unit:wolf',
            ownerName: '小狼',
            changes: [{
              id: 'wolf-association',
              domain: 'pet' as const,
              ownerId: 'unit:wolf',
              ownerName: '小狼',
              subjectName: '小狼',
              field: '联动效果',
              sourceFieldPath: 'association.details',
              oldValue: '风行塔攻速联动',
              newValue: '未出现',
              kind: 'removed' as const,
              certainty: 'uncertain' as const,
            }],
          },
        ],
        issues: [],
      },
    },
  }));
  window.desktopApi = {
    comparison: { listMaps, compare },
    mapArtifacts: { listStatuses: vi.fn(), parse },
  } as unknown as DesktopApi;
  return { listMaps, parse, compare };
}

beforeEach(() => {
  useInterfaceSettingsStore.setState({ theme: 'minimal' });
  comparisonStore.getState().reset();
});

describe('完整统计与真实筛选', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  });
  async function openReport(adjust?: (report: Awaited<ReturnType<ReturnType<typeof installApi>['compare']>>['data']) => void) {
    const api = installApi();
    const response = await api.compare();
    adjust?.(response.data);
    api.compare.mockResolvedValue(response);
    render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '开始对比' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));
    await screen.findByRole('region', { name: '总对比结果' });
  }

  it.each(['minimal', 'technology', 'anime'] as const)('%s结构保留旧新值、待核对语义及真实加强筛选', async (theme) => {
    useInterfaceSettingsStore.setState({ theme });
    await openReport();
    const module = screen.getByRole('heading', { name: '水魔' }).closest('article')!;
    const record = within(module).getByText('实际伤害').closest(theme === 'minimal' ? 'tr' : 'article')!;
    expect(record).toHaveTextContent('100');
    expect(record).toHaveTextContent('120');
    expect(module).toHaveTextContent('旧值 · 1.0');
    expect(module).toHaveTextContent('新值 · 2.0');
    expect(screen.queryByRole('heading', { name: '图腾' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '只看待核对，共2项' }));
    const review = screen.getByRole('heading', { name: '图腾' }).closest('article')!;
    expect(review).toHaveTextContent('需要确认');
    expect(review).toHaveTextContent('当前数据不足，不能确认是否修改');
    await userEvent.click(screen.getByRole('button', { name: '只看加强，共3项' }));
    expect(within(module).queryByText('冷却')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '图腾' })).not.toBeInTheDocument();
  });

  it('加强筛选隐藏同塔削弱行，并筛选其他模块；可搜索技能和清空恢复', async () => {
    await openReport();
    await userEvent.click(screen.getByRole('button', { name: '只看加强，共3项' }));
    const tower = screen.getByRole('heading', { name: '水魔' }).closest('article')!;
    expect(within(tower).getByText('实际伤害')).toBeInTheDocument();
    expect(within(tower).queryByText('冷却')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '图腾' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '怪物数据' }));
    expect(screen.getByRole('heading', { name: '弓箭手' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '强盗领主' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '查看全部变化，共5项' }));
    const search = screen.getByRole('searchbox', { name: '搜索名称或技能' });
    await userEvent.type(search, '图腾之力');
    expect(screen.queryByRole('heading', { name: '水魔' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '图腾' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '只看待核对，共2项' }));
    await userEvent.type(search, '图腾之力');
    expect(screen.getByRole('heading', { name: '图腾' })).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.click(screen.getByRole('button', { name: /查看全部变化/ }));
    expect(screen.getByRole('heading', { name: '水魔' })).toBeInTheDocument();
  });

  it('资料补充独立筛选，不显示加强百分比或当作待核对', async () => {
    await openReport(report => {
      const tower = report.towers.find(tower => tower.towerName === '图腾')!;
      Object.assign(tower.changes[0], {newValue:'100',assessment:'data_supplement'});
    });
    await userEvent.click(screen.getByRole('button', {name:'只看资料补充，共1项'}));
    const tower = screen.getByRole('heading', {name:'图腾'}).closest('article')!;
    expect(tower).toHaveTextContent('资料补充');
    expect(tower).toHaveTextContent('不能认定地图作者修改了数值');
    expect(tower).not.toHaveTextContent('提升');
    expect(tower).not.toHaveTextContent('%');
    expect(screen.queryByRole('heading', {name:'水魔'})).not.toBeInTheDocument();
  });

  it('补充与待核对的颜色依据返回的确认程度，不能仅按新增删除上色', async () => {
    await openReport(report => {
      Object.assign(report.commonFactDomainCoverage.groups[0].changes[0], { assessment: 'data_supplement', kind: 'added' });
      Object.assign(report.commonFactDomainCoverage.groups[1].changes[0], { assessment: 'needs_review', certainty: 'confirmed', kind: 'removed' });
    });
    const panel = screen.getByRole('region', { name: '全量补漏核对' });
    await userEvent.click(screen.getByRole('button', { name: /只看资料补充/ }));
    const supplement = within(panel).getByText('触发概率').closest('.common-fact-supplement-row');
    expect(supplement).toHaveAttribute('data-change-tone', 'supplement');
    expect(supplement).toHaveTextContent('资料补充');
    await userEvent.click(screen.getByRole('button', { name: /只看待核对/ }));
    const review = within(panel).getByText('联动效果').closest('.common-fact-supplement-row');
    expect(review).toHaveAttribute('data-change-tone', 'uncertain');
    expect(review).toHaveTextContent('待核对');
  });

  it('宠物及待核对入口展示实际匹配内容，待核对不冒充加强', async () => {
    await openReport();
    await userEvent.click(screen.getByRole('button', { name: '只看宠物变化，共1项' }));
    const panel = screen.getByRole('region', { name: '全量补漏核对' });
    expect(within(panel).getByRole('heading', { name: '小狼' })).toBeInTheDocument();
    expect(within(panel).queryByRole('heading', { name: '船长' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '水魔' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '只看待核对，共2项' }));
    expect(screen.getByRole('heading', { name: '图腾' })).toBeInTheDocument();
    expect(within(panel).getByText('联动效果')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '水魔' })).not.toBeInTheDocument();
  });

  it('同一对象的补充字段计入差异但不重复计对象', async () => {
    await openReport(report => {
      report.commonFactDomainCoverage.groups[0].ownerName = '弓箭手';
      report.commonFactDomainCoverage.groups[0].ownerId = 'unit:monster-1';
    });
    expect(screen.getByRole('region', { name: '总对比结果' })).toHaveTextContent('6 个变化对象，9 项差异');
  });

  it('只有补充变化时仍显示非零总数并能定位宠物', async () => {
    await openReport(report => {
      report.towers = [];
      report.monsters = [];
      report.classifiedTowers = [];
    });
    expect(screen.getByRole('region', { name: '总对比结果' })).toHaveTextContent('2 个变化对象，2 项差异');
    await userEvent.click(screen.getByRole('button', { name: '只看宠物变化，共1项' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: '小狼' }).closest('article')).toHaveFocus());
  });
});

describe('纯中文地图对比页面', () => {
  it('公告核对聚合关联对象且不重复展示实际数值', async () => {
    const api = installApi();
    const response = await api.compare();
    const check = response.data.announcementAudit.checks[0]!;
    if (check.status !== 'matched') throw new Error('Expected a matched announcement fixture');
    check.actualChanges.push({
      entityType: '英雄塔', entityName: '水魔', skillName: '水流冲击',
      field: '范围', oldValue: '300', newValue: '350',
    });
    api.compare.mockResolvedValue(response);
    render(<ComparisonPage />);
    await userEvent.click(await screen.findByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '开始对比' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));
    const panel = await screen.findByRole('region', { name: '公告核对结果' });
    expect(panel).toHaveTextContent('已关联 2 项实际变化');
    expect(within(panel).getByRole('button', { name: '定位到水魔的2项实际变化' })).toBeInTheDocument();
    expect(within(panel).queryByLabelText('100 → 120')).not.toBeInTheDocument();
    const towerModule = screen.getByRole('heading', { name: '水魔' }).closest('article')!;
    const changeRow = within(towerModule).getByText('实际伤害').closest('tr')!;
    expect(within(changeRow).getByText('100')).toHaveClass('comparison-old-value');
    expect(within(changeRow).getByText('120')).toHaveClass('comparison-new-fragment');
  });

  it('mounts large supplemental results only while expanded', async () => {
    const api = installApi();
    const response = await api.compare();
    const coverage = response.data.commonFactDomainCoverage;
    coverage.summary.supplemental = 7;
    const group = coverage.groups[0];
    if (group.domain !== 'monster') throw new Error('Expected the monster fixture');
    coverage.groups = [{ ...group, changes: Array.from({ length: 7 }, (_, index) => ({
      ...group.changes[0], id: `supplement-${index}`,
    })) }];
    api.compare.mockResolvedValue(response);
    const view = render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.click(await screen.findByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '开始对比' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));
    const toggle = await screen.findByText('查看当前筛选的其它数据（7 项）');
    expect(view.container.querySelectorAll('.common-fact-supplement-row')).toHaveLength(0);
    await userEvent.click(toggle);
    await waitFor(() => expect(view.container.querySelectorAll('.common-fact-supplement-row')).toHaveLength(7));
    await userEvent.click(toggle);
    await waitFor(() => expect(view.container.querySelectorAll('.common-fact-supplement-row')).toHaveLength(0));
  });

  it('shows loading and makes selectors available when the map list arrives', async () => {
    const api = installApi();
    let resolveMaps!: (value: Awaited<ReturnType<typeof api.listMaps>>) => void;
    api.listMaps.mockImplementationOnce(() => new Promise((resolve) => { resolveMaps = resolve; }));
    render(<ComparisonPage />);
    expect(screen.getByRole('status')).toHaveTextContent('正在加载地图列表');
    expect(screen.getByLabelText('新地图')).toBeDisabled();
    resolveMaps({ ok: true, data: maps });
    await waitFor(() => expect(screen.getByLabelText('新地图')).toBeEnabled());
    expect(screen.queryByText('正在加载地图列表')).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'old');
    expect(screen.getByLabelText('新地图')).toHaveValue('old');
  });

  it('offers a retry when map-list loading fails', async () => {
    const api = installApi();
    api.listMaps.mockRejectedValueOnce(new Error('地图列表暂时无法读取'));
    render(<ComparisonPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('地图列表暂时无法读取');
    await userEvent.click(screen.getByRole('button', { name: '重新加载地图' }));
    await waitFor(() => expect(screen.getByLabelText('新地图')).toHaveValue('new'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('显示两张地图选择、解析状态和解析入口', async () => {
    installApi();
    render(<ComparisonPage />);

    expect(await screen.findByRole('heading', { name: '地图数据对比' })).toBeInTheDocument();
    expect(screen.getByLabelText('旧地图')).toBeInTheDocument();
    expect(screen.getByLabelText('新地图')).toBeInTheDocument();
    expect(
      screen.getAllByRole('option', {
        name: '2.0（最新地图） · 新地图',
      }),
    ).toHaveLength(1);
    expect(
      screen.getAllByRole('option', {
        name: '1.0 · 旧地图 · 历史保留',
      }),
    ).toHaveLength(2);

    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    expect(screen.getByLabelText('新地图')).toHaveAccessibleDescription('2026-07-13 16:07');
    expect(screen.getByLabelText('新地图')).toHaveAttribute('title', '2.0（最新地图） · 2026-07-13 16:07 · 新地图');
    expect(screen.getByText('尚未解析')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '解析新地图' })).toBeInTheDocument();
  });

  it('切换到其他页面时不清空已经选择的两个地图版本', async () => {
    installApi();
    const view = render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');

    view.unmount();

    expect(comparisonStore.getState()).toMatchObject({
      baselineMapId: 'old',
      currentMapId: 'new',
    });
  });

  it('解析完成后展示每座塔的中文变化且不显示技术证据', async () => {
    const api = installApi();
    const view = render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(api.parse).toHaveBeenCalledWith('new'));
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));

    expect(await screen.findByRole('heading', { name: '水魔' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '水魔头像' })).toBeInTheDocument();
    expect(screen.getAllByText('水流冲击')).toHaveLength(3);
    expect(screen.getAllByText('实际伤害')).toHaveLength(1);
    expect(screen.getByText('本次对比确认 1 座塔有变化，共 3 项具体改动')).toBeInTheDocument();
    expect(screen.getByText('另有 1 座塔需要确认')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '只看有变化' })).toBeChecked();
    expect(screen.queryByRole('heading', { name: '剑圣' })).not.toBeInTheDocument();

    const towerContent = within(screen.getByRole('heading', { name: '水魔' }).closest('article')!);
    const oldValue = towerContent.getByText('100');
    expect(oldValue.tagName).toBe('DIV');
    expect(oldValue).toHaveClass('comparison-old-value');
    expect(screen.getByText('提升 20（20%）')).toBeInTheDocument();
    expect(screen.getByText('延长 2（40%）')).toBeInTheDocument();
    expect(screen.getAllByText('加强').length).toBeGreaterThan(0);
    expect(screen.getAllByText('削弱').length).toBeGreaterThan(0);
    expect(screen.getByText('有加强也有削弱')).toBeInTheDocument();
    expect(screen.getByText('内容有变化')).toBeInTheDocument();
    expect(towerContent.getByText('120')).toHaveClass('comparison-new-fragment');
    expect(towerContent.getByText('120').closest('[data-change-tone]')).toHaveAttribute('data-change-tone', 'buff');
    expect(towerContent.getByText('7秒').closest('[data-change-tone]')).toHaveAttribute('data-change-tone', 'nerf');
    expect(towerContent.getByText('强化').closest('[data-change-tone]')).toHaveAttribute('data-change-tone', 'neutral');
    expect(screen.getByText('强化')).toHaveClass('comparison-new-fragment');
    expect(screen.getByText('3 项变化')).toBeInTheDocument();

    const modifiedTower = screen.getByRole('heading', { name: '水魔' }).closest('article');
    expect(modifiedTower).toHaveClass('is-confirmed-change');
    await userEvent.click(screen.getByRole('button', { name: /只看待核对/ }));
    const uncertainTower = screen.getByRole('heading', { name: '图腾' }).closest('article');
    expect(uncertainTower).not.toHaveClass('is-confirmed-change');

    await userEvent.click(screen.getByRole('button', { name: /查看全部变化/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: '只看有变化' }));
    expect(screen.getByRole('heading', { name: '剑圣' })).toBeInTheDocument();
    expect(screen.getByText('本版本未发现变化')).toBeInTheDocument();

    for (const forbidden of ['h001', 'A001', 'war3map.j', '来源文件', '行号', '可信度', '人工核对']) {
      expect(view.container.textContent).not.toContain(forbidden);
    }
  });

  it('怪物对比显示新增、删除以及生命、护甲和攻击力变化', async () => {
    const api = installApi();
    const view = render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(api.parse).toHaveBeenCalledWith('new'));
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));
    await userEvent.click(screen.getByRole('button', { name: '怪物数据' }));

    expect(await screen.findByRole('heading', { name: '弓箭手' })).toBeInTheDocument();
    expect(screen.getByText(/第20波/)).toBeInTheDocument();
    expect(screen.getByText('攻击方式一攻击力')).toBeInTheDocument();
    expect(screen.getByText('2-2')).toHaveClass('comparison-old-value');
    expect(screen.getByText('3000-3000')).toHaveClass('comparison-new-fragment');
    expect(screen.getByText('本次对比发现 2 种怪物有变化，共 2 项差异')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '强盗领主' })).toBeInTheDocument();
    expect(screen.getAllByText('新增').length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: '强盗' })).not.toBeInTheDocument();

    for (const forbidden of ['攻击类型', '攻击间隔', '攻击范围', '移动速度', 'n001', 'war3map.j']) {
      expect(view.container.textContent).not.toContain(forbidden);
    }
  });

  it('分类塔对比按五类显示1级、满级和技能实际变化', async () => {
    const api = installApi();
    render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(api.parse).toHaveBeenCalledWith('new'));
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));
    await userEvent.click(screen.getByRole('button', { name: '分类塔' }));

    expect(await screen.findByRole('heading', { name: '群攻塔' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '未来塔' })).not.toBeInTheDocument();
    expect(screen.getByText('原始塔 · 主分类')).toBeInTheDocument();
    expect(screen.getByText('塔本体 · 1级')).toBeInTheDocument();
    expect(
      screen.getByText('另有 1 个项目只在一边的数据快照中出现，未计入地图更新'),
    ).toBeInTheDocument();
    expect(screen.queryByText('旧版未收录')).not.toBeInTheDocument();
    expect(screen.queryByText('新版新增')).not.toBeInTheDocument();
    expect(screen.getByText('提升 30（30%）')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '旧值 · 1.0' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '新值 · 2.0' })).toBeInTheDocument();
    expect(screen.getByText('旧地图 1.0 → 新地图 2.0')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '萨满塔' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '辅助塔' }));
    expect(screen.queryByRole('heading', { name: '群攻塔' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '待归类' }));
    expect(screen.getByText('当前分类没有实际变化')).toBeInTheDocument();
  });

  it('公告只作为核对线索，并在其下保留真实全量对比', async () => {
    const api = installApi();
    render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(api.parse).toHaveBeenCalledWith('new'));
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));

    expect(await screen.findByRole('heading', { name: '公告核对' })).toBeInTheDocument();
    expect(screen.getByText('水魔加强')).toBeInTheDocument();
    expect(screen.getByText('公告提及，且找到实际改动')).toBeInTheDocument();
    const announcementPanel = screen.getByRole('region', { name: '公告核对结果' });
    expect(announcementPanel).toHaveTextContent('已关联 1 项实际变化');
    expect(within(announcementPanel).getByRole('button', { name: '定位到水魔的1项实际变化' })).toBeInTheDocument();
    expect(within(announcementPanel).queryByLabelText('100 → 120')).not.toBeInTheDocument();
    const towerModule = screen.getByRole('heading', { name: '水魔' }).closest('article')!;
    const changeRow = within(towerModule).getByText('实际伤害').closest('tr')!;
    expect(within(changeRow).getByText('100')).toHaveClass('comparison-old-value');
    expect(within(changeRow).getByText('120')).toHaveClass('comparison-new-fragment');
    expect(changeRow).toHaveAttribute('data-change-tone', 'buff');
    expect(screen.getByText('公告未提及的实际改动')).toBeInTheDocument();
    expect(screen.getByText('弓箭手')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '地图真实全量对比' }),
    ).toBeInTheDocument();
    const totalResult = screen.getByRole('region', { name: '总对比结果' });
    expect(totalResult).toHaveTextContent('7 个变化对象，9 项差异');
    expect(totalResult).toHaveTextContent('3 / 3 个模块发现变化');
    const moduleBranches = screen.getByRole('region', { name: '对比模块分支' });
    expect(within(moduleBranches).getByRole('button', { name: '分类塔' })).toHaveTextContent('1 座变化 · 1 项');
    expect(within(moduleBranches).getByRole('button', { name: '塔数据' })).toHaveTextContent('2 座变化 · 4 项');
    expect(within(moduleBranches).getByRole('button', { name: '怪物数据' })).toHaveTextContent('2 种变化 · 2 项');
    expect(screen.getByRole('region', { name: '变化快速导航' })).toHaveTextContent('全局变化索引');
    expect(screen.getByRole('heading', { name: '水魔' })).toBeInTheDocument();
  });

  it('展示公共事实层的补漏结果且不暴露底层路径', async () => {
    const api = installApi();
    const view = render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(api.parse).toHaveBeenCalledWith('new'));
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));

    const panel = await screen.findByRole('region', { name: '全量补漏核对' });
    expect(panel).not.toHaveTextContent('底层检查 18 条原始变化');
    await userEvent.click(within(panel).getByText(/查看当前筛选的其它数据/));
    expect(panel).not.toHaveTextContent('底层检查 18 条原始变化');
    expect(panel).toHaveTextContent('已在主对比展示 3');
    expect(panel).toHaveTextContent('底层补充 2');
    expect(panel).toHaveTextContent('需要核对 1');
    expect(panel).toHaveTextContent('船长');
    expect(panel).toHaveTextContent('出现概率 18.75%（3/16）');
    await userEvent.click(screen.getByRole('button', { name: /只看待核对/ }));
    expect(panel).toHaveTextContent('联动效果待核对');
    await userEvent.click(screen.getByRole('button', { name: /只看宠物变化/ }));
    expect(panel).toHaveTextContent('小狼');
    expect(view.container.textContent).not.toContain('appearance.chance.displayText');
  });

  it('点击公告未提及名称会切换到正确数据页并定位具体条目', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    const api = installApi();
    render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(api.parse).toHaveBeenCalledWith('new'));
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));

    await userEvent.click(
      await screen.findByRole('button', { name: '定位到水魔的1项实际变化' }),
    );
    expect(screen.getByRole('button', { name: '塔数据' })).toHaveAttribute('aria-pressed', 'true');
    const matchedTowerModule = (await screen.findByRole('heading', { name: '水魔' })).closest('article');
    await waitFor(() => {
      expect(matchedTowerModule).toHaveClass('is-announcement-target');
      expect(matchedTowerModule).toHaveFocus();
    });

    await userEvent.click(
      await screen.findByRole('button', { name: '查看弓箭手的具体改动' }),
    );
    expect(screen.getByRole('button', { name: '怪物数据' })).toHaveAttribute('aria-pressed', 'true');
    const monsterModule = (await screen.findByRole('heading', { name: '弓箭手' })).closest('article');
    await waitFor(() => {
      expect(monsterModule).toHaveClass('is-announcement-target');
      expect(monsterModule).toHaveFocus();
    });

    await userEvent.click(screen.getByRole('button', { name: '查看图腾的具体改动' }));
    expect(screen.getByRole('button', { name: '塔数据' })).toHaveAttribute('aria-pressed', 'true');
    const towerModule = (await screen.findByRole('heading', { name: '图腾' })).closest('article');
    await waitFor(() => {
      expect(towerModule).toHaveClass('is-announcement-target');
      expect(towerModule).toHaveFocus();
    });
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it('变化快速导航按改动类型切换页面并支持前后定位', async () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    const api = installApi();
    render(<ComparisonPage />);
    await screen.findByRole('heading', { name: '地图数据对比' });
    await userEvent.selectOptions(screen.getByLabelText('旧地图'), 'old');
    await userEvent.selectOptions(screen.getByLabelText('新地图'), 'new');
    await userEvent.click(screen.getByRole('button', { name: '解析新地图' }));
    await waitFor(() => expect(api.parse).toHaveBeenCalledWith('new'));
    await userEvent.click(screen.getByRole('button', { name: '开始对比' }));

    const navigator = await screen.findByRole('region', { name: '变化快速导航' });
    expect(navigator).toHaveTextContent('全部 5');
    await userEvent.click(screen.getByRole('button', { name: '只看怪物变化，共3项' }));
    expect(screen.getByRole('button', { name: '怪物数据' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('heading', { name: '弓箭手' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '下一处变化' }));
    const addedMonster = (await screen.findByRole('heading', { name: '强盗领主' })).closest('article');
    await waitFor(() => expect(addedMonster).toHaveFocus());

    await userEvent.click(screen.getByRole('button', { name: '只看加强，共3项' }));
    expect(screen.getByRole('button', { name: '塔数据' })).toHaveAttribute('aria-pressed', 'true');
    const strengthenedTower = (await screen.findByRole('heading', { name: '水魔' })).closest('article');
    await waitFor(() => expect(strengthenedTower).toHaveFocus());
  });
});
