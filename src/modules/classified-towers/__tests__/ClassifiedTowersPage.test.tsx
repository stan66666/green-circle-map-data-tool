import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DesktopApi } from '@/shared/types/desktop-api.js';
import { ClassifiedTowersPage } from '../pages/ClassifiedTowersPage.js';
import { useClassifiedTowersStore } from '../store/classified-towers-store.js';

const data = {
  mapSha256: 'a'.repeat(64),
  sourceMode: 'verified_audit' as const,
  summary: { primaryTowerCount: 39, displayTowerCount: 47, categoryCount: 5 },
  categories: [
    {
      id: 'original' as const,
      label: '原始塔',
      towerCount: 1,
      towers: [{
        key: '主分类:群攻塔', name: '群攻塔', subgroup: '主分类',
        bodyLevels: [
          { level: '1级', attack: '130', attackType: '普通', attackInterval: '1.2', range: '900', cost: '800' },
          { level: '满级', attack: '3000', attackType: '普通', attackInterval: '0.5', range: '900', cost: '7000' },
        ],
        skills: [],
      }],
      interactions: [],
    },
    {
      id: 'support' as const,
      label: '辅助塔',
      towerCount: 2,
      towers: [
        { key: '辅助塔:萨满塔', name: '萨满塔', subgroup: '辅助塔', bodyLevels: [], skills: [{ key: 's1', name: '冰霜联动', scope: '', effect: '与冰霜塔配合后产生额外效果。', levelOne: '', maximum: '', talents: '', damage: '', damageType: '', cooldown: '', range: '', probability: '', trigger: '', restrictions: '' }] },
        { key: '联动塔:冰霜塔', name: '冰霜塔', subgroup: '联动塔', bodyLevels: [], skills: [] },
      ],
      interactions: [{ key: 'l1', name: '萨满塔 + 冰霜塔MAX', requirements: ['萨满塔', '冰霜塔MAX'], result: '小熊猫塔（风）', effect: '满足条件后可进化。' }],
    },
  ],
};

describe('分类塔页面', () => {
  beforeEach(() => {
    const maps = [{ mapId: 'map-1', mapName: '测试地图', mapVersion: 'V8.7.4', fileModifiedAt: '2026-07-22T10:00:00.000Z', isLatest: true, status: 'ready' as const }];
    useClassifiedTowersStore.getState().reset();
    window.desktopApi = {
      classifiedTowers: {
        listMaps: vi.fn(async () => ({ ok: true as const, data: maps })),
        getMapData: vi.fn(async () => ({ ok: true as const, data })),
      },
    } as unknown as DesktopApi;
  });

  afterEach(() => useClassifiedTowersStore.getState().reset());

  it('以下拉分类展示1级和满级数据，并切换到辅助联动', async () => {
    const user = userEvent.setup();
    render(<ClassifiedTowersPage />);

    const tower = await screen.findByRole('heading', { name: '群攻塔' });
    expect(tower).toBeInTheDocument();
    const card = tower.closest('article');
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText('1级')).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText('满级')).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText('3000')).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText('3000').closest('[data-fact]')).toHaveAttribute('data-fact', 'attack');

    await user.selectOptions(screen.getByRole('combobox', { name: '塔类别' }), 'support');
    expect(screen.getByRole('heading', { name: '萨满塔' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '冰霜塔' })).toBeInTheDocument();
    expect(screen.getByText('满足条件后可进化。')).toBeInTheDocument();
    expect(screen.queryByText('ability_id')).not.toBeInTheDocument();
    expect(screen.queryByText('来源文件')).not.toBeInTheDocument();
  });
});
