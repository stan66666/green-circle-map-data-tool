import type { ConfirmMapInput } from '../types/map.js';

export const mapsClient = {
  list: () => window.desktopApi.maps.list(),
  listData: () => window.desktopApi.maps.listData(),
  listArchived: () => window.desktopApi.maps.listArchived(),
  chooseAndPrepare: () => window.desktopApi.maps.chooseAndPrepare(),
  confirm: (input: ConfirmMapInput) => window.desktopApi.maps.confirm(input),
  archive: (mapId: string, confirmed: boolean) =>
    window.desktopApi.maps.archive(mapId, confirmed),
  restore: (mapId: string) => window.desktopApi.maps.restore(mapId),
  delete: (mapId: string, confirmed: boolean) => window.desktopApi.maps.delete(mapId, confirmed),
};

export const dashboardClient = {
  getSummary: () => window.desktopApi.dashboard.getSummary(),
};
