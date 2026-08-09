import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DesktopApi } from '../../../../shared/types/desktop-api.js';
import { battleRecordEditorStore } from '../../store/battle-record-editor-store.js';
import { BattleRecordsPage } from '../BattleRecordsPage.js';

const mapOptions = [
  { id: 'map-1', name: '绿色循环圈外传', version: '1.0' },
  { id: 'map-2', name: '绿色循环圈外传', version: '2.0' },
];
const growthOptions = [{
  id: 'growth-1', mapId: 'map-1', name: '剑圣塔1级', internalId: 'shared-id',
  identityKey: 'internal:shared-id', type: '成长塔',
}];
const heroOptions = [{
  id: 'hero-1', mapId: 'map-1', name: '水魔', internalId: 'shared-id',
  identityKey: 'internal:shared-id', type: '英雄塔',
}];

function installApi(options?: {
  mapsError?: boolean;
  createError?: boolean;
}) {
  const create = vi.fn(async (
    _input: Parameters<DesktopApi['battleRecords']['create']>[0],
  ) => options?.createError
    ? {
        ok: false as const,
        error: {
          code: 'GROWTH_TOWER_MAP_MISMATCH',
          message: '成长塔不属于本局地图版本。',
          retryable: false,
          safeContext: {},
        },
      }
    : { ok: true as const, data: { id: 'battle-1' } });
  const battleRecords: DesktopApi['battleRecords'] = {
    create,
    listActiveMaps: vi.fn(async () => options?.mapsError
      ? {
          ok: false as const,
          error: {
            code: 'DATABASE_OPERATION_FAILED', message: '地图加载失败。',
            retryable: true, safeContext: {},
          },
        }
      : { ok: true as const, data: mapOptions }),
    listGrowthTowersByMap: vi.fn(async (mapId) => ({
      ok: true as const,
      data: mapId === 'map-1' ? growthOptions : [],
    })),
    listHeroTowersByMap: vi.fn(async (mapId) => ({
      ok: true as const,
      data: mapId === 'map-1' ? heroOptions : [],
    })),
  };
  window.desktopApi = { battleRecords } as DesktopApi;
  return { create, battleRecords };
}

beforeEach(() => {
  battleRecordEditorStore.getState().reset();
});

describe('新增对局页面', () => {
  it('显示全部基础字段、明确结果和塔状态，不出现后续阶段入口', async () => {
    installApi();
    render(<BattleRecordsPage />);
    expect(await screen.findByRole('heading', { name: '新增对局' })).toBeInTheDocument();
    for (const label of [
      '地图版本', '对局日期和时间', '难度', '玩家人数',
      '时长小时', '时长分钟', '时长秒', '备注',
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    for (const label of ['成功', '失败', '未完成', '未记录塔信息', '已记录塔信息']) {
      expect(screen.getByRole('radio', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText('本局塔信息尚未录入')).toBeInTheDocument();
    expect(screen.queryByText('对局列表')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /删除|编辑|详情/ })).not.toBeInTheDocument();
  });

  it('选择地图后显示两类独立选项，支持搜索、添加和明细 0', async () => {
    const { create } = installApi();
    const user = userEvent.setup();
    render(<BattleRecordsPage />);
    await screen.findByRole('option', { name: '绿色循环圈外传 / 1.0' });
    expect(screen.getByLabelText('地图版本')).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('地图版本'), 'map-1');
    await user.click(screen.getByRole('radio', { name: '已记录塔信息' }));
    expect(await screen.findByText('已记录，塔明细为零')).toBeInTheDocument();

    await user.type(screen.getByLabelText('搜索成长塔'), 'shared-id');
    await user.click(screen.getByRole('button', { name: '添加成长塔' }));
    await user.type(screen.getByLabelText('搜索英雄塔'), '水魔');
    await user.click(screen.getByRole('button', { name: '添加英雄塔' }));
    expect(screen.getByText('剑圣塔1级')).toBeInTheDocument();
    expect(screen.getByText('水魔')).toBeInTheDocument();

    await user.type(screen.getByLabelText('剑圣塔1级 总伤害'), '0');
    await user.type(screen.getByLabelText('水魔 击杀数'), '0');
    await user.click(screen.getByRole('button', { name: '设为未知难度' }));
    await user.click(screen.getByRole('radio', { name: '成功' }));
    await user.click(screen.getByRole('button', { name: '保存对局' }));

    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    const payload = create.mock.calls[0][0];
    expect(payload).toMatchObject({
      difficulty: 'unknown', result: 'success', towerDataStatus: 'recorded',
      growthTowers: [expect.objectContaining({ totalDamage: 0 })],
      heroTowers: [expect.objectContaining({ kills: 0 })],
    });
    expect(await screen.findByRole('status')).toHaveTextContent('battle-1');
    expect(screen.getByRole('button', { name: '继续新增' })).toBeInTheDocument();
  });

  it('字段错误靠近输入显示，失败保留内容且不显示堆栈或 SQL', async () => {
    installApi({ createError: true });
    const user = userEvent.setup();
    render(<BattleRecordsPage />);
    await screen.findByRole('option', { name: '绿色循环圈外传 / 1.0' });
    await user.click(screen.getByRole('button', { name: '保存对局' }));
    expect(screen.getByText('请选择地图版本。')).toBeInTheDocument();
    expect(screen.getByText('难度不能为空。')).toBeInTheDocument();
    expect(screen.getByText('请选择对局结果。')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('地图版本'), 'map-1');
    await user.click(screen.getByRole('button', { name: '设为未知难度' }));
    await user.click(screen.getByRole('radio', { name: '失败' }));
    await user.type(screen.getByLabelText('备注'), '失败后保留');
    await user.click(screen.getByRole('button', { name: '保存对局' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('成长塔不属于本局地图版本。');
    expect(screen.getByLabelText('备注')).toHaveValue('失败后保留');
    expect(document.body.textContent).not.toMatch(/SQLITE|SELECT|at BattleRecord/);
  });

  it('地图为空和加载失败分别显示明确状态与重试入口', async () => {
    const { battleRecords } = installApi({ mapsError: true });
    const user = userEvent.setup();
    render(<BattleRecordsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('地图加载失败。');
    battleRecords.listActiveMaps = vi.fn(async () => ({ ok: true as const, data: [] }));
    await user.click(screen.getByRole('button', { name: '重试加载地图' }));
    expect(await screen.findByText('当前没有可用于新增对局的活动地图。')).toBeInTheDocument();
  });

  it('切换地图和清空塔信息均使用页面确认对话框', async () => {
    installApi();
    const user = userEvent.setup();
    render(<BattleRecordsPage />);
    await screen.findByRole('option', { name: '绿色循环圈外传 / 1.0' });
    await user.selectOptions(screen.getByLabelText('地图版本'), 'map-1');
    await user.click(screen.getByRole('radio', { name: '已记录塔信息' }));
    await user.click(screen.getByRole('button', { name: '添加成长塔' }));
    await user.selectOptions(screen.getByLabelText('地图版本'), 'map-2');
    const mapDialog = await screen.findByRole('dialog', { name: '确认切换地图版本' });
    await user.click(within(mapDialog).getByRole('button', { name: '取消' }));
    expect(screen.getByLabelText('地图版本')).toHaveValue('map-1');

    await user.click(screen.getByRole('radio', { name: '未记录塔信息' }));
    const clearDialog = await screen.findByRole('dialog', { name: '确认清空塔明细' });
    await user.click(within(clearDialog).getByRole('button', { name: '确认清空' }));
    expect(screen.getByText('本局塔信息尚未录入')).toBeInTheDocument();
    expect(screen.queryByText('剑圣塔1级')).not.toBeInTheDocument();
  });
});
