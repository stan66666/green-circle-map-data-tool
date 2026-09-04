import { parentPort, workerData } from 'node:worker_threads';

import type { ComparisonWorkerRequest, ComparisonWorkerResponse } from '../modules/comparison/services/background-comparison-service.js';
import { ComparisonDataError, ComparisonService } from '../modules/comparison/services/comparison-service.js';
import type { MapDeletionScope } from '../modules/maps/types/map.js';

const request = workerData as ComparisonWorkerRequest;
const maps = request.operation === 'compare' ? request.maps : [request.map];
const scopedMaps = (scope: MapDeletionScope = 'active') => maps.filter(map =>
  scope === 'withArchived' || (scope === 'archivedOnly' ? map.deletedAt !== null : map.deletedAt === null));
const service = new ComparisonService({
  repository: {
    listMaps: scopedMaps,
    getByIds: (ids, scope = 'active') => new Map(scopedMaps(scope)
      .filter(map => ids.includes(map.id))
      .map(map => [map.id, map])),
  },
  expectedParserVersion: request.expectedParserVersion,
  expectedProfileSchemaVersion: request.expectedProfileSchemaVersion,
});

let response: ComparisonWorkerResponse;
try {
  if (request.operation === 'compare') {
    response = { ok: true, report: await service.compare(request.input) };
  } else {
    await service.assertMapReadyForComparison(request.map);
    response = { ok: true, report: null };
  }
} catch (error) {
  response = {
    ok: false,
    error: {
      message: error instanceof Error ? error.message : String(error),
      ...(error instanceof ComparisonDataError
        ? { code: error.code, mapId: error.mapId, mapVersion: error.mapVersion }
        : {}),
    },
  };
}
parentPort!.postMessage(response);
parentPort!.close();
