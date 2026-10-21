import { ipcChannels } from '../channels.js';
import { registerMapArtifactsIpc } from '../map-artifacts-ipc.js';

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
    listStatuses: vi.fn(async () => []),
    startParsing: vi.fn(async () => ({
      mapId: 'map-1',
      mapName: '测试地图',
      mapVersion: '1.0',
      mapSha256: 'a'.repeat(64),
      status: 'parsing' as const,
      message: '已转入后台解析',
      parsedAt: null,
      counts: null,
      cacheHit: false,
    })),
  };
  const log = vi.fn();
  return { handlers, ipc, service, log, removeHandler };
}

describe('地图解析 IPC', () => {
  it('重复注册时替换五个固定白名单通道', () => {
    const value = harness();
    registerMapArtifactsIpc(value);
    registerMapArtifactsIpc(value);

    expect([...value.handlers.keys()].sort()).toEqual(
      [ipcChannels.mapArtifactsListStatuses, ipcChannels.mapArtifactsParse,ipcChannels.mapArtifactsCancel,ipcChannels.mapArtifactsTaskStatus,ipcChannels.mapArtifactsListTasks].sort(),
    );
    expect(value.removeHandler).toHaveBeenCalledTimes(10);
  });

  it('只接受地图编号，不接受路径或命令对象', async () => {
    const value = harness();
    registerMapArtifactsIpc(value);
    const parse = value.handlers.get(ipcChannels.mapArtifactsParse);

    expect(await parse?.({}, 'map-1')).toMatchObject({
      ok: true,
      data: { status: 'parsing', message: '已转入后台解析' },
    });
    expect(value.service.startParsing).toHaveBeenCalledWith('map-1', true);
    expect(await parse?.({}, { mapId: 'map-1', path: 'C:\\secret' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(value.service.startParsing).toHaveBeenCalledTimes(1);
  });

  it('内部错误不会发送给页面', async () => {
    const value = harness();
    value.service.startParsing.mockRejectedValue(
      new Error('C:\\secret\\green-circle.db SQL stack'),
    );
    registerMapArtifactsIpc(value);
    const parse = value.handlers.get(ipcChannels.mapArtifactsParse);

    const result = await parse?.({}, 'map-1');

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'MAP_PARSE_FAILED', message: '地图解析失败，请重试' },
    });
    expect(JSON.stringify(result)).not.toContain('green-circle.db');
    expect(value.log).toHaveBeenCalled();
  });
});
