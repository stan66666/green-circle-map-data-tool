import { ipcChannels } from '../channels.js';
import { registerComparisonIpc } from '../comparison-ipc.js';
import { ComparisonTaskError } from '../../../modules/comparison/services/background-comparison-service.js';

function harness() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const removeHandler = vi.fn((channel: string) => handlers.delete(channel));
  const ipc = {
    handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => {
      if (handlers.has(channel)) throw new Error('duplicate handler');
      handlers.set(channel, handler);
    },
    removeHandler,
  };
  const service = {
    listComparableMaps: vi.fn(async () => []),
    compare: vi.fn(async () => ({
      baselineLabel: '旧地图',
      currentLabel: '新地图',
      summary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0 },
      towers: [],
      monsterSummary: { baselineTotal: 0, currentTotal: 0, comparable: 0, added: 0, removed: 0, modified: 0, unchanged: 0 },
      monsters: [],
      classifiedTowerSummary: { total: 0, added: 0, removed: 0, modified: 0, uncertain: 0, unchanged: 0, coverageOnly: 0 },
      classifiedTowers: [],
      announcementAudit: {
        noticeFound: false,
        title: null,
        rawText: '',
        isLikelyAdjacentVersion: true,
        checks: [],
        unannouncedTowerNames: [],
        unannouncedMonsterNames: [],
        actualComparisonPreserved: true as const,
      },
    })),
  };
  const log = vi.fn();
  return { handlers, ipc, service, log, removeHandler };
}

describe('地图数据对比 IPC', () => {
  it('returns a retryable timeout rather than leaving the renderer waiting', async () => {
    const value = harness();
    value.service.compare.mockRejectedValue(new ComparisonTaskError(
      'COMPARISON_TIMEOUT', '地图对比超时，可以重新对比', 'internal worker timeout',
    ));
    registerComparisonIpc(value);
    const result = await value.handlers.get(ipcChannels.comparisonCompare)?.({}, {
      baselineMapId: 'map-old', currentMapId: 'map-new',
    });
    expect(result).toMatchObject({ ok: false, error: {
      code: 'COMPARISON_TIMEOUT', message: '地图对比超时，可以重新对比', retryable: true,
    } });
    expect(JSON.stringify(result)).not.toContain('internal');
  });
  it('运行时校验两张地图编号并调用对比服务', async () => {
    const value = harness();
    registerComparisonIpc(value);
    const compare = value.handlers.get(ipcChannels.comparisonCompare);

    expect(
      await compare?.({}, { baselineMapId: 'map-old', currentMapId: 'map-new' }),
    ).toMatchObject({ ok: true });
    expect(value.service.compare).toHaveBeenCalledWith({
      baselineMapId: 'map-old',
      currentMapId: 'map-new',
    });

    expect(await compare?.({}, { baselineMapId: 'map-old', path: 'C:\\secret' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(value.service.compare).toHaveBeenCalledTimes(1);
  });

  it('重复注册不叠加 handler，未知错误使用安全中文', async () => {
    const value = harness();
    value.service.compare.mockRejectedValue(new Error('war3map.j SQL stack'));
    registerComparisonIpc(value);
    registerComparisonIpc(value);
    const compare = value.handlers.get(ipcChannels.comparisonCompare);

    const result = await compare?.({}, {
      baselineMapId: 'map-old',
      currentMapId: 'map-new',
    });

    expect(value.removeHandler).toHaveBeenCalledTimes(10);
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'COMPARISON_FAILED', message: '地图数据对比失败，请重试' },
    });
    expect(JSON.stringify(result)).not.toContain('war3map.j');
  });
});
