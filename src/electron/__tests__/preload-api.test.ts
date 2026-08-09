import { createDesktopApi } from '../preload-api.js';
import { ipcChannels } from '../ipc/channels.js';
import type { IpcInvoke } from '../../shared/types/desktop-api.js';

describe('预加载桥接', () => {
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
    await api.maps.restore('map-1');
    await api.growthTowers.list();
    await api.heroTowers.list();
    await api.towerPlayerProfiles.get({
      mapHash: 'a'.repeat(64),
      category: 'hero',
      towerId: 'hero-a',
    });
    await api.battleRecords.create({
      mapId: 'map-1',
      playedAt: '2026-07-14T01:00:00.000Z',
      difficulty: 'unknown',
      result: 'unfinished',
      playerCount: null,
      durationSeconds: null,
      notes: '',
      towerDataStatus: 'not_recorded',
      growthTowers: [],
      heroTowers: [],
    });
    await api.battleRecords.listActiveMaps();
    await api.battleRecords.listGrowthTowersByMap('map-1');
    await api.battleRecords.listHeroTowersByMap('map-1');
    await api.mapArtifacts.listStatuses();
    await api.mapArtifacts.parse('map-1');
    await api.comparison.listMaps();
    await api.comparison.compare({ baselineMapId: 'map-old', currentMapId: 'map-new' });
    await api.monsters.listMaps();
    await api.monsters.getMapData('map-1');
    await api.classifiedTowers.listMaps();
    await api.classifiedTowers.getMapData('map-1');
    await api.backup.list();
    await api.backup.create();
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
      ipcChannels.mapsRestore,
      ipcChannels.growthTowersList,
      ipcChannels.heroTowersList,
      ipcChannels.towerPlayerProfilesGet,
      ipcChannels.battleRecordsCreate,
      ipcChannels.battleRecordsListActiveMaps,
      ipcChannels.battleRecordsListGrowthTowersByMap,
      ipcChannels.battleRecordsListHeroTowersByMap,
      ipcChannels.mapArtifactsListStatuses,
      ipcChannels.mapArtifactsParse,
      ipcChannels.comparisonListMaps,
      ipcChannels.comparisonCompare,
      ipcChannels.monstersListMaps,
      ipcChannels.monstersGetMapData,
      ipcChannels.classifiedTowersListMaps,
      ipcChannels.classifiedTowersGetMapData,
      ipcChannels.backupList,
      ipcChannels.backupCreate,
      ipcChannels.backupRestore,
    ]);
    expect(Object.keys(api)).toEqual([
      'windowControls',
      'dashboard',
      'maps',
      'growthTowers',
      'heroTowers',
      'towerPlayerProfiles',
      'battleRecords',
      'mapArtifacts',
      'comparison',
      'monsters',
      'classifiedTowers',
      'backup',
    ]);
    expect(Object.keys(api.battleRecords)).toEqual([
      'create',
      'listActiveMaps',
      'listGrowthTowersByMap',
      'listHeroTowersByMap',
    ]);
    expect(Object.keys(api.monsters)).toEqual(['listMaps', 'getMapData']);
    expect(Object.keys(api.classifiedTowers)).toEqual(['listMaps', 'getMapData']);
  });
});
