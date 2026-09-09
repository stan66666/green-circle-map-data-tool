import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { MapPreparation, MapRecord } from '@/modules/maps/types/map.js';
import type { DesktopApi } from '@/shared/types/desktop-api.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { App } from '../App.js';

const mapRecord: MapRecord = {
  id: 'map-1',
  seriesId: 'series-1',
  name: '绿色循环圈外传',
  version: '1.0',
  filePath: 'C:\\maps\\绿色循环圈外传.w3x',
  repositoryFilePath: 'C:\\app_data\\maps\\map-1\\source\\绿色循环圈外传.w3x',
  fileHash: 'abc123',
  fileSize: 1_024,
  fileModifiedAt: '2026-07-13T08:07:48.000Z',
  dataDirectory: 'C:\\app_data\\maps\\map-1',
  createdAt: '2026-07-11T10:00:00.000Z',
  updatedAt: '2026-07-11T10:00:00.000Z',
  notes: '',
  deletedAt: null,
};

function installApi(overrides?: Partial<DesktopApi['maps']>) {
  const api: DesktopApi = {
    windowControls: {
      minimize: vi.fn(async () => undefined),
      toggleMaximize: vi.fn(async () => false),
      close: vi.fn(async () => undefined),
    },
    dashboard: {
      getSummary: vi.fn(async () => ({
        mapCount: 2,
        growthTowerCount: 3,
        heroTowerCount: 4,
        recentMaps: [mapRecord],
      })),
    },
    maps: {
      list: vi.fn(async () => [mapRecord]),
      listData: vi.fn(async () => [mapRecord]),
      listArchived: vi.fn(async () => []),
      chooseAndPrepare: vi.fn(async () => null),
      confirm: vi.fn(async () => mapRecord),
      archive: vi.fn(async () => ({
        ...mapRecord,
        deletedAt: '2026-07-19T00:00:00.000Z',
      })),
      restore: vi.fn(async () => mapRecord),
      ...overrides,
    },
    growthTowers: {
      list: vi.fn(async () => []),
    },
    heroTowers: {
      list: vi.fn(async () => []),
    },
    towerPlayerProfiles: {
      get: vi.fn(async () => null),
    },
    mapArtifacts: {
      listStatuses: vi.fn(async () => ({ ok: true as const, data: [] })),
      parse: vi.fn(),
    },
    comparison: {
      listMaps: vi.fn(async () => ({ ok: true as const, data: [] })),
      compare: vi.fn(),
    },
    monsters: {
      listMaps: vi.fn(async () => ({ ok: true as const, data: [] })),
      getMapData: vi.fn(),
    },
    pets: {
      listMaps: vi.fn(async () => ({ ok: true as const, data: [] })),
      getMapData: vi.fn(),
    },
    classifiedTowers: {
      listMaps: vi.fn(async () => ({ ok: true as const, data: [] })),
      getMapData: vi.fn(),
    },
    backup: {
      list: vi.fn(async () => ({ ok: true as const, data: { backups: [], issues: [] } })),
      create: vi.fn(),
      delete: vi.fn(),
      restore: vi.fn(),
    },
  };
  window.desktopApi = api;
  return api;
}

describe('应用首页和导航', () => {
  beforeEach(() => useInterfaceSettingsStore.setState({ theme: 'technology', motionPreference: 'standard' }));
  afterEach(() => window.history.replaceState({}, '', '/'));

  it('截图参数可以直接打开指定页面', async () => {
    installApi();
    window.history.replaceState({}, '', '/?captureRoute=comparison');

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: '地图数据对比' }),
    ).toBeInTheDocument();
  });

  it('简约主题保留原有首页、真实统计和全部业务导航', async () => {
    installApi();
    useInterfaceSettingsStore.setState({ theme: 'minimal' });
    render(<App />);

    expect(await screen.findByText('绿色循环圈地图数据管理')).toBeInTheDocument();
    expect(screen.getByText('无聊的小工具')).toBeInTheDocument();
    const projectIntro = screen.getByRole('region', { name: '软件简介' });
    expect(projectIntro).toHaveTextContent(
      '闲着无聊做来玩的地图数据小工具',
    );
    expect(projectIntro).toHaveTextContent(
      '留在玩家的小圈子里',
    );
    expect(screen.getByText('孤独的菜鸟')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '一键添加地图' })).not.toBeInTheDocument();
    expect(screen.getByText('地图总数', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('成长塔', { selector: 'dt' }).nextElementSibling).toHaveTextContent('3');
    expect(screen.getByText('英雄塔', { selector: 'dt' }).nextElementSibling).toHaveTextContent('4');
    expect(screen.queryByText('全息数据中枢')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '科技主题数据中枢' })).not.toBeInTheDocument();
    expect(screen.queryByText('地图版本（版本号与修改时间）')).not.toBeInTheDocument();
    const themeScene = screen.getByRole('region', { name: '首页贪吃蛇小游戏' });
    expect(themeScene).toHaveAttribute('data-game-status', 'idle');
    expect(screen.queryByRole('application', { name: '贪吃蛇棋盘' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('屏幕方向键')).not.toBeInTheDocument();
    const ambientOutro = document.querySelector('.home-ambient-outro');
    expect(ambientOutro).toHaveAttribute('aria-hidden', 'true');
    expect(ambientOutro?.querySelectorAll('button, a, input')).toHaveLength(0);
    expect(themeScene.nextElementSibling).toBe(ambientOutro);
    expect(ambientOutro?.nextElementSibling).toBe(projectIntro);
    expect(screen.getByRole('button', { name: '开始贪吃蛇' })).toBeInTheDocument();

    for (const label of [
      '首页',
      '地图管理',
      '成长塔管理',
      '英雄塔管理',
      '分类塔数据',
      '怪物数据',
      '宠物数据',
      '数据对比',
      '解析检查',
      '备份恢复',
      '界面设置',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }

    await userEvent.click(screen.getByRole('button', { name: '地图管理' }));
    expect(await screen.findByRole('button', { name: '一键添加地图' })).toBeInTheDocument();
  });

  it('首页贪吃蛇可以主动开始、暂停和继续', async () => {
    installApi();
    useInterfaceSettingsStore.setState({ theme: 'minimal' });
    render(<App />);
    await screen.findByRole('heading', { name: '绿色循环圈地图数据管理' });

    const game = screen.getByRole('region', { name: '首页贪吃蛇小游戏' });
    await userEvent.click(screen.getByRole('button', { name: '开始贪吃蛇' }));

    expect(game).toHaveAttribute('data-game-status', 'running');
    expect(screen.getByRole('application', { name: '贪吃蛇棋盘' })).toBeInTheDocument();
    expect(screen.getByLabelText('屏幕方向键')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '暂停' }));
    expect(screen.getByRole('button', { name: '继续' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('已暂停');
    await userEvent.click(screen.getByRole('button', { name: '继续' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it.each(['anime', 'technology'] as const)('%s 首页显示真实版本，小游戏只在打开窗口后挂载', async (theme) => {
    installApi();
    useInterfaceSettingsStore.setState({ theme });
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.open = false; } });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole('table', { name: '最近地图版本' })).toHaveTextContent('1.0');
    expect(screen.getByText('地图总数', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    expect(screen.queryByRole('region', { name: '首页贪吃蛇小游戏' })).not.toBeInTheDocument();
    expect(document.querySelector('.home-ambient-outro')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '打开贪吃蛇小游戏' }));
    const dialog = screen.getByRole('dialog', { name: '贪吃蛇' });
    expect(dialog).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '开始贪吃蛇' }));
    expect(screen.getByRole('application', { name: '贪吃蛇棋盘' })).toBeInTheDocument();
    fireEvent(dialog, new window.Event('cancel', { bubbles: false, cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('application', { name: '贪吃蛇棋盘' })).not.toBeInTheDocument();
    const key = new window.KeyboardEvent('keydown', { code: 'ArrowDown', cancelable: true });
    document.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(false);
    await user.click(screen.getByRole('button', { name: '查看怪物' }));
    expect(await screen.findByRole('heading', { name: '怪物数据' })).toBeInTheDocument();
  });

  it('科技导航可展开收起而不重置当前页面', async () => {
    installApi();
    useInterfaceSettingsStore.setState({ theme: 'technology' });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '地图管理' }));
    const page = await screen.findByRole('heading', { name: '地图管理' });
    await user.click(screen.getByRole('button', { name: '展开导航' }));
    expect(screen.getByRole('button', { name: '收起导航' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: '地图管理' })).toBe(page);
    await user.click(screen.getByRole('button', { name: '收起导航' }));
    expect(screen.getByRole('button', { name: '展开导航' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('heading', { name: '地图管理' })).toBe(page);
  });

  it('二次元只保留五个导航，收起不重置页面且不影响科技导航', async () => {
    installApi();
    useInterfaceSettingsStore.setState({ theme: 'anime' });
    const user = userEvent.setup();
    render(<App />);
    const nav = within(screen.getByRole('navigation', { name: '主导航' }));
    expect(nav.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      '首页', '地图管理', '解析检查', '备份恢复', '界面设置',
    ]);
    expect([...document.querySelectorAll('.nav-chapter')].map((element) => element.textContent)).toEqual(['01', '02', '03', '04', '05']);
    expect(screen.getByRole('button', { name: '收起导航' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: '查看英雄塔' }));
    const heading = await screen.findByRole('heading', { name: '英雄塔管理' });
    await user.click(screen.getByRole('button', { name: '收起导航' }));
    expect(screen.getByRole('button', { name: '展开导航' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('heading', { name: '英雄塔管理' })).toBe(heading);
    await user.click(nav.getByRole('button', { name: '界面设置' }));
    await user.click(screen.getByRole('button', { name: /科技风/u }));
    expect(nav.getAllByRole('button')).toHaveLength(11);
    expect(screen.getByRole('button', { name: '展开导航' })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: '展开导航' }));
    await user.click(screen.getByRole('button', { name: /二次元/u }));
    expect(nav.getAllByRole('button')).toHaveLength(5);
    expect(screen.getByRole('button', { name: '展开导航' })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: '展开导航' }));
    expect(screen.getByRole('button', { name: '收起导航' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: /简约/u }));
    expect(nav.getAllByRole('button')).toHaveLength(11);
    expect(screen.queryByRole('button', { name: '收起导航' })).not.toBeInTheDocument();
  });

  it('空地图库提供添加入口且不虚构最新版本', async () => {
    const api = installApi();
    vi.mocked(api.dashboard.getSummary).mockResolvedValue({ mapCount: 0, growthTowerCount: 0, heroTowerCount: 0, recentMaps: [] });
    useInterfaceSettingsStore.setState({ theme: 'anime' });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText('还没有地图，添加后会在这里显示。')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '最近地图版本' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '添加地图' }));
    expect(await screen.findByRole('button', { name: '一键添加地图' })).toBeInTheDocument();
  });

  it('分类塔入口打开独立页面', async () => {
    installApi();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '分类塔数据' }));

    expect(await screen.findByRole('heading', { name: '分类塔数据' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '地图版本' })).toBeInTheDocument();
  });

  it('导航中的怪物数据入口打开怪物页面', async () => {
    installApi();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '怪物数据' }));

    expect(await screen.findByRole('heading', { name: '怪物数据' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '新增对局' })).not.toBeInTheDocument();
  });

  it('宠物数据使用独立导航和页面', async () => {
    installApi();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '宠物数据' }));

    expect(await screen.findByRole('heading', { name: '宠物数据' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '地图版本' })).toBeInTheDocument();
  });

  it('解析检查显示每个版本的真实发现数量和变化', async () => {
    const api = installApi();
    vi.mocked(api.mapArtifacts.listStatuses).mockResolvedValue({
      ok: true,
      data: [
        { mapId: 'map-new', mapName: '新版', mapVersion: '8.8.0', mapSha256: 'b'.repeat(64), status: 'needs_review', message: '需要确认', parsedAt: '2026-07-19T00:00:00.000Z', counts: { heroTowers: 35, growthTowers: 18, monsters: 130, waves: 40, skills: 200 }, cacheHit: true },
        { mapId: 'map-old', mapName: '旧版', mapVersion: '8.7.4', mapSha256: 'a'.repeat(64), status: 'ready', message: '解析完成', parsedAt: '2026-07-18T00:00:00.000Z', counts: { heroTowers: 34, growthTowers: 17, monsters: 128, waves: 40, skills: 190 }, cacheHit: true },
      ],
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '解析检查' }));
    expect(await screen.findByRole('heading', { name: '解析检查' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /8\.8\.0.*需要确认.*35.*18.*130/u })).toBeInTheDocument();
    expect(screen.getAllByText('新增 1').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('新增 2')).toBeInTheDocument();
  });

  it('三种界面风格会立即应用到整个应用', async () => {
    installApi();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const user = userEvent.setup();
    render(<App />);
    expect(document.querySelector('.technology-particle-field')).not.toBeInTheDocument();
    expect(document.querySelector('.theme-motion-layer')).toHaveAttribute('data-motion-theme', 'technology');
    await user.click(screen.getByRole('button', { name: '界面设置' }));
    expect(await screen.findByRole('heading', { name: '界面设置' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /二次元/u }));
    expect(document.documentElement.dataset.theme).toBe('anime');
    expect(document.querySelector('.app-shell')).toHaveClass('theme-anime');
    expect(document.querySelector('.theme-motion-layer')).toHaveAttribute('data-motion-theme', 'anime');
    expect(document.querySelector('.technology-particle-field')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /简约/u }));
    expect(document.documentElement.dataset.theme).toBe('minimal');
    expect(document.querySelector('.theme-motion-layer')).toHaveAttribute('data-motion-theme', 'minimal');
    expect(document.querySelector('.technology-particle-field')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /科技风/u }));
    expect(document.documentElement.dataset.theme).toBe('technology');
    expect(document.querySelector('.technology-particle-field')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /减弱动效/u }));
    expect(document.documentElement.dataset.motion).toBe('reduced');
    expect(document.querySelector('.app-shell')).toHaveAttribute('data-motion', 'reduced');
    expect(window.localStorage.getItem('green-circle.interface-motion')).toBe('reduced');
    await user.click(screen.getByRole('button', { name: /标准动效/u }));
    expect(document.documentElement.dataset.motion).toBe('standard');
    expect(document.querySelector('.app-shell')).toHaveAttribute('data-motion', 'standard');
  });

  it('按钮按下时生成当前主题的动态反馈', () => {
    installApi();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    render(<App />);

    const mapsButton = screen.getByRole('button', { name: '地图管理' });
    fireEvent.pointerDown(mapsButton, { clientX: 20, clientY: 20 });

    expect(mapsButton.querySelector('.theme-button-ripple')).toHaveAttribute(
      'data-ripple-theme',
      'technology',
    );
  });

  it('进入地图管理后显示数据库中的地图记录', async () => {
    installApi();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '地图管理' }));

    expect(await screen.findByRole('heading', { name: '地图管理' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '绿色循环圈外传最新地图' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '1.0' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'abc123' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '地图修改时间' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2026-07-13 16:07' })).toBeInTheDocument();
    expect(screen.getByText('地图副本已保存')).toBeInTheDocument();
  });
});

describe('一键添加地图交互', () => {
  it('用户取消文件选择时不显示错误', async () => {
    const api = installApi();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '地图管理' }));
    await user.click(await screen.findByRole('button', { name: '一键添加地图' }));

    expect(api.maps.chooseAndPrepare).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('全新地图选择后直接登记并立即刷新地图库', async () => {
    const addedMap: MapRecord = {
      ...mapRecord,
      id: 'map-new',
      name: 'qcloud_20192932',
      version: 'qcloud_20192932',
      fileHash: 'new-hash',
      fileModifiedAt: '2026-07-20T08:22:28.000Z',
    };
    let activeMaps = [mapRecord];
    const confirm = vi.fn(async () => {
      activeMaps = [addedMap, mapRecord];
      return addedMap;
    });
    installApi({
      list: vi.fn(async () => activeMaps),
      chooseAndPrepare: vi.fn(async (): Promise<MapPreparation> => ({
        pendingId: 'pending-new',
        status: 'new-map',
        file: {
          name: 'qcloud_20192932',
          fileName: 'qcloud_20192932.w3x',
          filePath: 'C:\\maps\\qcloud_20192932.w3x',
          fileHash: 'new-hash',
          fileSize: 1_917_104,
          fileModifiedAt: '2026-07-20T08:22:28.000Z',
        },
      })),
      confirm,
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '地图管理' }));
    await user.click(await screen.findByRole('button', { name: '一键添加地图' }));

    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith({
        pendingId: 'pending-new',
        mode: 'new-map',
        version: 'qcloud_20192932',
      }),
    );
    expect(await screen.findByRole('cell', { name: 'qcloud_20192932最新地图' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('同名不同哈希可以明确添加为旧地图的新版本', async () => {
    const confirm = vi.fn(async () => ({ ...mapRecord, id: 'map-2', version: '1.1' }));
    installApi({
      chooseAndPrepare: vi.fn(async (): Promise<MapPreparation> => ({
        pendingId: 'pending-1',
        status: 'needs-choice',
        file: {
          name: '绿色循环圈外传',
          fileName: '绿色循环圈外传_1.1.w3x',
          filePath: 'C:\\maps\\绿色循环圈外传_1.1.w3x',
          fileHash: 'hash-2',
          fileSize: 2_048,
          fileModifiedAt: '2026-07-14T08:07:48.000Z',
        },
        existingSeriesId: 'series-1',
        existingSeriesName: '绿色循环圈外传',
      })),
      confirm,
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '地图管理' }));
    await user.click(await screen.findByRole('button', { name: '一键添加地图' }));
    expect(await screen.findByRole('dialog', { name: '发现同名地图' })).toBeInTheDocument();

    await user.clear(screen.getByLabelText('地图版本'));
    await user.type(screen.getByLabelText('地图版本'), '1.1');
    await user.click(screen.getByRole('button', { name: '作为旧地图的新版本' }));

    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith({
        pendingId: 'pending-1',
        mode: 'new-version',
        version: '1.1',
      }),
    );
  });

  it('重复哈希只提示已存在且不允许再次写入', async () => {
    const confirm = vi.fn(async () => mapRecord);
    installApi({
      chooseAndPrepare: vi.fn(async (): Promise<MapPreparation> => ({
        pendingId: 'pending-1',
        status: 'duplicate',
        file: {
          name: mapRecord.name,
          fileName: '绿色循环圈外传.w3x',
          filePath: mapRecord.filePath,
          fileHash: mapRecord.fileHash,
          fileSize: mapRecord.fileSize,
          fileModifiedAt: mapRecord.fileModifiedAt!,
        },
        existingMap: mapRecord,
      })),
      confirm,
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '地图管理' }));
    await user.click(await screen.findByRole('button', { name: '一键添加地图' }));

    expect(await screen.findByRole('dialog', { name: '地图已存在' })).toBeInTheDocument();
    expect(screen.getByText('数据库中已有相同文件哈希的地图。')).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('重新添加已移除地图时直接恢复原记录并重新显示', async () => {
    const archivedMap = {
      ...mapRecord,
      deletedAt: '2026-07-18T10:00:00.000Z',
    };
    let activeMaps: MapRecord[] = [];
    let archivedMaps: MapRecord[] = [archivedMap];
    const restore = vi.fn(async () => {
      activeMaps = [mapRecord];
      archivedMaps = [];
      return mapRecord;
    });
    const confirm = vi.fn(async () => mapRecord);
    installApi({
      list: vi.fn(async () => activeMaps),
      listArchived: vi.fn(async () => archivedMaps),
      chooseAndPrepare: vi.fn(async (): Promise<MapPreparation> => ({
        pendingId: 'pending-archived',
        status: 'archived-duplicate',
        file: {
          name: archivedMap.name,
          fileName: '绿色循环圈外传.w3x',
          filePath: archivedMap.filePath,
          fileHash: archivedMap.fileHash,
          fileSize: archivedMap.fileSize,
          fileModifiedAt: archivedMap.fileModifiedAt!,
        },
        existingMap: archivedMap,
      })),
      confirm,
      restore,
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '地图管理' }));
    await user.click(await screen.findByRole('button', { name: '一键添加地图' }));

    await waitFor(() => expect(restore).toHaveBeenCalledWith('map-1'));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: '地图数据已保留' })).not.toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: '移出地图库：绿色循环圈外传' }),
    ).toBeInTheDocument();
  });
});

describe('地图显示管理', () => {
  it('移出只隐藏地图库记录，并可从已移除地图恢复', async () => {
    let activeMaps = [mapRecord];
    let archivedMaps: typeof mapRecord[] = [];
    const archive = vi.fn(async () => {
      const archived = {
        ...mapRecord,
        deletedAt: '2026-07-19T00:00:00.000Z',
      };
      activeMaps = [];
      archivedMaps = [archived];
      return archived;
    });
    const restore = vi.fn(async () => {
      activeMaps = [mapRecord];
      archivedMaps = [];
      return mapRecord;
    });
    installApi({
      list: vi.fn(async () => activeMaps),
      listArchived: vi.fn(async () => archivedMaps),
      archive,
      restore,
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '地图管理' }));

    await user.click(
      await screen.findByRole('button', { name: '移出地图库：绿色循环圈外传' }),
    );
    expect(
      await screen.findByRole('dialog', { name: '从地图库移除地图' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/塔、技能、怪物和对比数据都会继续保留/u)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认移出' }));

    await waitFor(() => expect(archive).toHaveBeenCalledWith('map-1', true));
    expect(await screen.findByText('数据库当前没有显示中的地图。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '已移除地图（1）' }));
    expect(screen.getByText('解析数据已保留')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: '恢复到地图库：绿色循环圈外传' }),
    );

    await waitFor(() => expect(restore).toHaveBeenCalledWith('map-1'));
    expect(
      await screen.findByRole('button', { name: '移出地图库：绿色循环圈外传' }),
    ).toBeInTheDocument();
  });
});
