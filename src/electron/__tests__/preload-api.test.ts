import { createDesktopApi } from '../preload-api.js';
import { ipcChannels } from '../ipc/channels.js';
import type { IpcInvoke } from '../../shared/types/desktop-api.js';

describe('预加载桥接', () => {
  it('普通入口不暴露私人功能通道', () => {
    const api = createDesktopApi(vi.fn<IpcInvoke>(async () => ({ ok: true })));
    expect(Object.hasOwn(api, 'beastmasterSkillLock')).toBe(false);
  });
  it('通过固定详情通道读取独立结构',async()=>{const invoke=vi.fn<IpcInvoke>(async()=>({ok:true,data:null}));await createDesktopApi(invoke).classifiedTowers.getReconstruction('map-1','n02S');expect(invoke).toHaveBeenCalledWith(ipcChannels.classifiedTowersGetReconstruction,'map-1','n02S');});
  it('只通过固定通道提供地图与首页方法', async () => {
    const invoke = vi.fn<IpcInvoke>(async () => ({ ok: true }));
    const api = createDesktopApi(invoke);

    await api.windowControls.minimize();
    await api.windowControls.toggleMaximize();
    await api.windowControls.close();
    await api.dashboard.getSummary();
    await api.maps.list();
    await api.maps.listData();
    await api.maps.listArchived();
    await api.maps.chooseAndPrepare();
    await api.maps.confirm({ pendingId: 'p1', mode: 'new-map', version: '1.0' });
    await api.maps.archive('map-1', true);
    await api.maps.delete('map-1', true);
    await api.maps.restore('map-1');
    await api.growthTowers.list();
    await api.heroTowers.list();
    await api.towerPlayerProfiles.get({
      mapHash: 'a'.repeat(64),
      category: 'hero',
      towerId: 'hero-a',
    });
    await api.mapArtifacts.cancel?.('map-1');
    await api.mapArtifacts.getTaskStatus?.('map-1');
    await api.mapArtifacts.listStatuses();
    await api.mapArtifacts.parse('map-1');
    await api.comparison.listMaps();
    await api.comparison.getTaskStatus?.();
    await api.comparison.cancel?.();
    await api.comparison.compare({ baselineMapId: 'map-old', currentMapId: 'map-new' });
    await api.monsters.listMaps();
    await api.monsters.getMapData('map-1');
    await api.pets.listMaps();
    await api.pets.getMapData('map-1');
    await api.classifiedTowers.listMaps();
    await api.classifiedTowers.getMapData('map-1');
    await api.backup.list();
    await api.backup.create();
    await api.backup.delete('full-backup-2026-07-19T00-00-00-000Z', true);
    await api.backup.restore('full-backup-2026-07-19T00-00-00-000Z');

    expect(invoke.mock.calls.map((call) => call[0])).toEqual([
      ipcChannels.windowMinimize,
      ipcChannels.windowToggleMaximize,
      ipcChannels.windowClose,
      ipcChannels.dashboardSummary,
      ipcChannels.mapsList,
      ipcChannels.mapsListData,
      ipcChannels.mapsListArchived,
      ipcChannels.mapsChooseAndPrepare,
      ipcChannels.mapsConfirm,
      ipcChannels.mapsArchive,
      ipcChannels.mapsDelete,
      ipcChannels.mapsRestore,
      ipcChannels.growthTowersList,
      ipcChannels.heroTowersList,
      ipcChannels.towerPlayerProfilesGet,
      ipcChannels.mapArtifactsCancel,
      ipcChannels.mapArtifactsTaskStatus,
      ipcChannels.mapArtifactsListStatuses,
      ipcChannels.mapArtifactsParse,
      ipcChannels.comparisonListMaps,
      ipcChannels.comparisonStatus,
      ipcChannels.comparisonCancel,
      ipcChannels.comparisonCompare,
      ipcChannels.monstersListMaps,
      ipcChannels.monstersGetMapData,
      ipcChannels.petsListMaps,
      ipcChannels.petsGetMapData,
      ipcChannels.classifiedTowersListMaps,
      ipcChannels.classifiedTowersGetMapData,
      ipcChannels.backupList,
      ipcChannels.backupCreate,
      ipcChannels.backupDelete,
      ipcChannels.backupRestore,
    ]);
    expect(Object.keys(api)).toEqual([
      'windowControls',
      'dashboard',
      'maps',
      'growthTowers',
      'heroTowers',
      'towerPlayerProfiles',
      'mapArtifacts',
      'comparison',
      'monsters',
      'pets',
      'classifiedTowers',
      'backup',
    ]);
    expect(Object.keys(api.monsters)).toEqual(['listMaps', 'getMapData']);
    expect(Object.keys(api.pets)).toEqual(['listMaps', 'getMapData']);
    expect(Object.keys(api.classifiedTowers)).toEqual(['getReconstruction', 'listMaps', 'getMapData']);
    expect(Object.keys(api.growthTowers)).toEqual(['list']);
    expect(Object.keys(api.heroTowers)).toEqual(['list']);
  });
});
