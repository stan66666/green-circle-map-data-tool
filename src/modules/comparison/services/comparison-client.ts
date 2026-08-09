import type {
  ComparableMapOption,
  ComparisonRequest,
  MapComparisonReport,
} from '../types/comparison.js';

export interface ComparisonClient {
  listMaps(): Promise<ComparableMapOption[]>;
  parseMap(mapId: string): Promise<void>;
  compare(input: ComparisonRequest): Promise<MapComparisonReport>;
}

function unwrap<T>(
  result:
    | { ok: true; data: T }
    | { ok: false; error: { message: string } },
): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

export const comparisonClient: ComparisonClient = {
  listMaps: async () => unwrap(await window.desktopApi.comparison.listMaps()),
  parseMap: async (mapId) => {
    unwrap(await window.desktopApi.mapArtifacts.parse(mapId));
  },
  compare: async (input) =>
    unwrap(await window.desktopApi.comparison.compare(input)),
};
