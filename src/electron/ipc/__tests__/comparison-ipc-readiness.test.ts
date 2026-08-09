import { ComparisonDataError } from '../../../modules/comparison/services/comparison-service.js';
import { ipcChannels } from '../channels.js';
import { registerComparisonIpc } from '../comparison-ipc.js';

describe('comparison IPC readiness errors', () => {
  it('returns a safe reparse instruction without exposing internal paths', async () => {
    const handlers = new Map<
      string,
      (event: unknown, ...args: unknown[]) => unknown
    >();
    registerComparisonIpc({
      ipc: {
        removeHandler: (channel) => handlers.delete(channel),
        handle: (channel, handler) => handlers.set(channel, handler),
      },
      service: {
        listComparableMaps: async () => [],
        compare: async () => {
          throw new ComparisonDataError(
            'map-old',
            'V8.7.4',
            'C:\\private\\tower_database\\index.json is missing',
          );
        },
      },
      log: () => undefined,
    });

    const result = await handlers.get(ipcChannels.comparisonCompare)?.(
      {},
      { baselineMapId: 'map-old', currentMapId: 'map-new' },
    );

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'COMPARISON_DATA_NOT_READY',
        message: '地图 V8.7.4 的解析数据不完整，请重新解析后再对比',
        safeContext: { mapId: 'map-old', mapVersion: 'V8.7.4' },
      },
    });
    expect(JSON.stringify(result)).not.toContain('tower_database');
    expect(JSON.stringify(result)).not.toContain('C:\\private');
  });
});
