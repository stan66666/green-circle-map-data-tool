import type { DesktopApi, IpcInvoke } from '../shared/types/desktop-api.js';
import { ipcChannels } from './ipc/channels.js';

export function createDesktopApi(invoke: IpcInvoke): DesktopApi {
  return {
    windowControls: {
      minimize: () =>
        invoke(ipcChannels.windowMinimize) as ReturnType<
          DesktopApi['windowControls']['minimize']
        >,
      toggleMaximize: () =>
        invoke(ipcChannels.windowToggleMaximize) as ReturnType<
          DesktopApi['windowControls']['toggleMaximize']
        >,
      close: () =>
        invoke(ipcChannels.windowClose) as ReturnType<
          DesktopApi['windowControls']['close']
        >,
    },
    dashboard: {
      getSummary: () =>
        invoke(ipcChannels.dashboardSummary) as ReturnType<DesktopApi['dashboard']['getSummary']>,
    },
    maps: {
      list: () => invoke(ipcChannels.mapsList) as ReturnType<DesktopApi['maps']['list']>,
      listData: () =>
        invoke(ipcChannels.mapsListData) as ReturnType<DesktopApi['maps']['listData']>,
      listArchived: () =>
        invoke(ipcChannels.mapsListArchived) as ReturnType<
          DesktopApi['maps']['listArchived']
        >,
      chooseAndPrepare: () =>
        invoke(ipcChannels.mapsChooseAndPrepare) as ReturnType<
          DesktopApi['maps']['chooseAndPrepare']
        >,
      confirm: (input) =>
        invoke(ipcChannels.mapsConfirm, input) as ReturnType<DesktopApi['maps']['confirm']>,
      archive: (mapId, confirmed) =>
        invoke(ipcChannels.mapsArchive, { mapId, confirmed }) as ReturnType<
          DesktopApi['maps']['archive']
        >,
      restore: (mapId) =>
        invoke(ipcChannels.mapsRestore, mapId) as ReturnType<
          DesktopApi['maps']['restore']
        >,
    },
    growthTowers: {
      list: (query) => invoke(ipcChannels.growthTowersList, query) as ReturnType<DesktopApi['growthTowers']['list']>,
      get: (id) => invoke(ipcChannels.growthTowersGet, id) as ReturnType<DesktopApi['growthTowers']['get']>,
      create: (input) => invoke(ipcChannels.growthTowersCreate, input) as ReturnType<DesktopApi['growthTowers']['create']>,
      update: (id, input) => invoke(ipcChannels.growthTowersUpdate, { id, input }) as ReturnType<DesktopApi['growthTowers']['update']>,
      delete: (id, confirmed) => invoke(ipcChannels.growthTowersDelete, { id, confirmed }) as ReturnType<DesktopApi['growthTowers']['delete']>,
    },
    heroTowers: {
      list: (query) => invoke(ipcChannels.heroTowersList, query) as ReturnType<DesktopApi['heroTowers']['list']>,
      get: (id) => invoke(ipcChannels.heroTowersGet, id) as ReturnType<DesktopApi['heroTowers']['get']>,
      create: (input) => invoke(ipcChannels.heroTowersCreate, input) as ReturnType<DesktopApi['heroTowers']['create']>,
      update: (id, input) => invoke(ipcChannels.heroTowersUpdate, { id, input }) as ReturnType<DesktopApi['heroTowers']['update']>,
      delete: (id, confirmed) => invoke(ipcChannels.heroTowersDelete, { id, confirmed }) as ReturnType<DesktopApi['heroTowers']['delete']>,
    },
    towerPlayerProfiles: {
      get: (input) =>
        invoke(ipcChannels.towerPlayerProfilesGet, input) as ReturnType<
          DesktopApi['towerPlayerProfiles']['get']
        >,
    },
    battleRecords: {
      create: (input) =>
        invoke(ipcChannels.battleRecordsCreate, input) as ReturnType<
          DesktopApi['battleRecords']['create']
        >,
      listActiveMaps: () =>
        invoke(ipcChannels.battleRecordsListActiveMaps) as ReturnType<
          DesktopApi['battleRecords']['listActiveMaps']
        >,
      listGrowthTowersByMap: (mapId) =>
        invoke(
          ipcChannels.battleRecordsListGrowthTowersByMap,
          mapId,
        ) as ReturnType<DesktopApi['battleRecords']['listGrowthTowersByMap']>,
      listHeroTowersByMap: (mapId) =>
        invoke(
          ipcChannels.battleRecordsListHeroTowersByMap,
          mapId,
        ) as ReturnType<DesktopApi['battleRecords']['listHeroTowersByMap']>,
    },
    mapArtifacts: {
      listStatuses: () =>
        invoke(ipcChannels.mapArtifactsListStatuses) as ReturnType<
          DesktopApi['mapArtifacts']['listStatuses']
        >,
      parse: (mapId) =>
        invoke(ipcChannels.mapArtifactsParse, mapId) as ReturnType<
          DesktopApi['mapArtifacts']['parse']
        >,
    },
    comparison: {
      listMaps: () =>
        invoke(ipcChannels.comparisonListMaps) as ReturnType<
          DesktopApi['comparison']['listMaps']
        >,
      compare: (input) =>
        invoke(ipcChannels.comparisonCompare, input) as ReturnType<
          DesktopApi['comparison']['compare']
        >,
    },
    monsters: {
      listMaps: () =>
        invoke(ipcChannels.monstersListMaps) as ReturnType<
          DesktopApi['monsters']['listMaps']
        >,
      getMapData: (mapId) =>
        invoke(ipcChannels.monstersGetMapData, mapId) as ReturnType<
          DesktopApi['monsters']['getMapData']
        >,
    },
    classifiedTowers: {
      listMaps: () =>
        invoke(ipcChannels.classifiedTowersListMaps) as ReturnType<
          DesktopApi['classifiedTowers']['listMaps']
        >,
      getMapData: (mapId) =>
        invoke(ipcChannels.classifiedTowersGetMapData, mapId) as ReturnType<
          DesktopApi['classifiedTowers']['getMapData']
        >,
    },
    backup: {
      list: () =>
        invoke(ipcChannels.backupList) as ReturnType<DesktopApi['backup']['list']>,
      create: () =>
        invoke(ipcChannels.backupCreate) as ReturnType<DesktopApi['backup']['create']>,
      restore: (backupId) =>
        invoke(ipcChannels.backupRestore, backupId) as ReturnType<DesktopApi['backup']['restore']>,
    },
  };
}
