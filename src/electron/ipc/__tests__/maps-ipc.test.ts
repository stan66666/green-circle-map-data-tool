import { ipcChannels } from '../channels.js';
import { registerMapIpc } from '../maps-ipc.js';
import type { MapRecord } from '@/modules/maps/types/map.js';

describe('地图 IPC 注册', () => {
  it('注册固定的首页与地图通道', () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const ipc = {
      handle: (channel: string, listener: (...args: unknown[]) => unknown) => {
        handlers.set(channel, listener);
      },
    };
    const mapService = {
      getDashboardSummary: vi.fn(),
      listMaps: vi.fn(),
      listDataMaps: vi.fn(),
      listArchivedMaps: vi.fn(),
      prepareMap: vi.fn(),
      confirmMap: vi.fn(),
      archiveMap: vi.fn(),
      restoreMap: vi.fn(),
    };
    const dialog = { chooseMapFile: vi.fn(async () => null) };

    registerMapIpc({ ipc, mapService, dialog });

    expect([...handlers.keys()].sort()).toEqual(
      [
        ipcChannels.dashboardSummary,
        ipcChannels.mapsChooseAndPrepare,
        ipcChannels.mapsConfirm,
        ipcChannels.mapsListArchived,
        ipcChannels.mapsArchive,
        ipcChannels.mapsRestore,
        ipcChannels.mapsList,
        ipcChannels.mapsListData,
      ].sort(),
    );
  });

  it('用户取消文件选择时不调用地图预检', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const ipc = {
      handle: (channel: string, listener: (...args: unknown[]) => unknown) => {
        handlers.set(channel, listener);
      },
    };
    const mapService = {
      getDashboardSummary: vi.fn(),
      listMaps: vi.fn(),
      listDataMaps: vi.fn(),
      listArchivedMaps: vi.fn(),
      prepareMap: vi.fn(),
      confirmMap: vi.fn(),
      archiveMap: vi.fn(),
      restoreMap: vi.fn(),
    };
    const dialog = { chooseMapFile: vi.fn(async () => null) };
    registerMapIpc({ ipc, mapService, dialog });

    const handler = handlers.get(ipcChannels.mapsChooseAndPrepare);
    expect(await handler?.({})).toBeNull();
    expect(mapService.prepareMap).not.toHaveBeenCalled();
  });

  it('地图登记成功后自动启动该地图的解析任务', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const ipc = {
      handle: (channel: string, listener: (...args: unknown[]) => unknown) => {
        handlers.set(channel, listener);
      },
    };
    const addedMap = {
      id: 'map-1',
      seriesId: 'series-1',
      name: '测试地图',
      version: '1.0',
      filePath: 'C:\\maps\\test.w3x',
      repositoryFilePath: 'C:\\data\\map-1\\source\\test.w3x',
      fileHash: 'a'.repeat(64),
      fileSize: 100,
      fileModifiedAt: '2026-07-14T08:07:48.000Z',
      dataDirectory: 'C:\\data\\map-1',
      createdAt: '2026-07-15T01:00:00.000Z',
      updatedAt: '2026-07-15T01:00:00.000Z',
      notes: '',
      deletedAt: null,
    };
    const mapService = {
      getDashboardSummary: vi.fn(),
      listMaps: vi.fn(),
      listDataMaps: vi.fn(),
      listArchivedMaps: vi.fn(),
      prepareMap: vi.fn(),
      confirmMap: vi.fn(async () => addedMap),
      archiveMap: vi.fn(),
      restoreMap: vi.fn(),
    };
    const mapArtifactService = { startParsing: vi.fn(async () => undefined) };
    const log = vi.fn();
    registerMapIpc({
      ipc,
      mapService,
      dialog: { chooseMapFile: vi.fn(async () => null) },
      mapArtifactService,
      log,
    });

    const confirm = handlers.get(ipcChannels.mapsConfirm);
    const result = await confirm?.({}, {
      pendingId: 'pending-1',
      mode: 'new-map',
      version: '1.0',
    });

    expect(result).toBe(addedMap);
    await vi.waitFor(() =>
      expect(mapArtifactService.startParsing).toHaveBeenCalledWith('map-1'),
    );
  });

  it('移出和恢复通道校验地图编号与确认标记', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const ipc = {
      handle: (channel: string, listener: (...args: unknown[]) => unknown) => {
        handlers.set(channel, listener);
      },
    };
    const mapService = {
      getDashboardSummary: vi.fn(),
      listMaps: vi.fn(),
      listDataMaps: vi.fn(),
      listArchivedMaps: vi.fn(),
      prepareMap: vi.fn(),
      confirmMap: vi.fn(),
      archiveMap: vi.fn(async () => ({ id: 'map-1' }) as MapRecord),
      restoreMap: vi.fn(async () => ({ id: 'map-1' }) as MapRecord),
    };
    registerMapIpc({
      ipc,
      mapService,
      dialog: { chooseMapFile: vi.fn(async () => null) },
    });

    const archive = handlers.get(ipcChannels.mapsArchive);
    const restore = handlers.get(ipcChannels.mapsRestore);
    await expect(archive?.({}, { mapId: '../bad', confirmed: true })).rejects.toThrow(
      '地图编号无效',
    );
    await expect(archive?.({}, { mapId: 'map-1', confirmed: false })).rejects.toThrow(
      '需要确认',
    );
    await archive?.({}, { mapId: 'map-1', confirmed: true });
    await restore?.({}, 'map-1');

    expect(mapService.archiveMap).toHaveBeenCalledWith('map-1', true);
    expect(mapService.restoreMap).toHaveBeenCalledWith('map-1');
  });
});
