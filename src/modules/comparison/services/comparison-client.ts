import type {
  ComparableMapOption,
  ComparisonRequest,
  MapComparisonReport,
} from '../types/comparison.js';

export interface ComparisonClient {
  getCached?(input:ComparisonRequest):Promise<MapComparisonReport|null>;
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
  getCached:async input=>{
    // Optional transport capability, independent of persisted fact schemas.
    const api=window.desktopApi.comparison as typeof window.desktopApi.comparison&{getCached?:(input:ComparisonRequest)=>Promise<import('@/shared/types/safe-ipc.js').SafeIpcResult<MapComparisonReport|null>>};
    const result=await api.getCached?.(input);return result?unwrap(result):null;
  },
  listMaps: async () => unwrap(await window.desktopApi.comparison.listMaps()),
  parseMap: async (mapId) => {
    unwrap(await window.desktopApi.mapArtifacts.parse(mapId));
  },
  compare: async (input) =>
    unwrap(await window.desktopApi.comparison.compare(input)),
};
