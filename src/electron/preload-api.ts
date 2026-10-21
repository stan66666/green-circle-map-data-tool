import type {} from '../shared/private-build.js';
import type { DesktopApi, IpcInvoke } from '../shared/types/desktop-api.js';
import { ipcChannels } from './ipc/channels.js';
import {readMapTaskResponse,type WorkbenchDesktopApi} from '../shared/workbench-api.js';

export function createDesktopApi(invoke: IpcInvoke): WorkbenchDesktopApi {
  return {
    ...(__GREEN_CIRCLE_PRIVATE_BUILD__ ? { beastmasterSkillLock: {
      getState: () => invoke(ipcChannels.beastmasterLockGetState) as ReturnType<DesktopApi['beastmasterSkillLock']['getState']>,
      configure: (configuration) => invoke(ipcChannels.beastmasterLockConfigure, configuration) as ReturnType<DesktopApi['beastmasterSkillLock']['configure']>,
    } } : {}) as Pick<DesktopApi, 'beastmasterSkillLock'>,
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
      delete: (mapId, confirmed) =>
        invoke(ipcChannels.mapsDelete, { mapId, confirmed }) as ReturnType<DesktopApi['maps']['delete']>,
      restore: (mapId) =>
        invoke(ipcChannels.mapsRestore, mapId) as ReturnType<
          DesktopApi['maps']['restore']
        >,
    },
    growthTowers: {
      list: (query) => invoke(ipcChannels.growthTowersList, query) as ReturnType<DesktopApi['growthTowers']['list']>,
    },
    heroTowers: {
      list: (query) => invoke(ipcChannels.heroTowersList, query) as ReturnType<DesktopApi['heroTowers']['list']>,
    },
    towerPlayerProfiles: {
      get: (input) =>
        invoke(ipcChannels.towerPlayerProfilesGet, input) as ReturnType<
          DesktopApi['towerPlayerProfiles']['get']
        >,
    },
    mapArtifacts: {
      listTasks:async()=>readMapTaskResponse(await invoke(ipcChannels.mapArtifactsListTasks)),
      cancel:(mapId)=>invoke(ipcChannels.mapArtifactsCancel,mapId) as Promise<import('../shared/types/safe-ipc.js').SafeIpcResult<boolean>>,
      getTaskStatus:(mapId)=>invoke(ipcChannels.mapArtifactsTaskStatus,mapId) as Promise<import('../shared/types/safe-ipc.js').SafeIpcResult<import('../shared/types/task-status.js').ComparisonTaskStatus>>,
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
      ...{getCached:(input:import('../modules/comparison/types/comparison.js').ComparisonRequest)=>invoke(ipcChannels.comparisonCached,input) as Promise<import('../shared/types/safe-ipc.js').SafeIpcResult<import('../modules/comparison/types/comparison.js').MapComparisonReport|null>>},
      getTaskStatus:()=>invoke(ipcChannels.comparisonStatus) as Promise<import('../shared/types/safe-ipc.js').SafeIpcResult<import('../shared/types/task-status.js').ComparisonTaskStatus>>,
      cancel:()=>invoke(ipcChannels.comparisonCancel) as Promise<import('../shared/types/safe-ipc.js').SafeIpcResult<boolean>>,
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
    pets: {
      listMaps: () =>
        invoke(ipcChannels.petsListMaps) as ReturnType<DesktopApi['pets']['listMaps']>,
      getMapData: (mapId) =>
        invoke(ipcChannels.petsGetMapData, mapId) as ReturnType<DesktopApi['pets']['getMapData']>,
    },
    classifiedTowers: {
      getReconstruction: (mapId,towerId) => invoke(ipcChannels.classifiedTowersGetReconstruction,mapId,towerId) as ReturnType<DesktopApi['classifiedTowers']['getReconstruction']>,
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
      delete: (backupId, confirmed) =>
        invoke(ipcChannels.backupDelete, { backupId, confirmed }) as ReturnType<DesktopApi['backup']['delete']>,
      restore: (backupId) =>
        invoke(ipcChannels.backupRestore, backupId) as ReturnType<DesktopApi['backup']['restore']>,
    },
  };
}
