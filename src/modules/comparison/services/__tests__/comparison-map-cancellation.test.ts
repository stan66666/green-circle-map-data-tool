import { EventEmitter } from 'node:events';
import type { Worker } from 'node:worker_threads';
import { BackgroundComparisonService } from '../background-comparison-service.js';
import type { MapRecord } from '@/modules/maps/types/map.js';
class OwnedWorker extends EventEmitter { terminate = vi.fn(async () => 0); }
const result = { summary: { total: 0 }, towers: [] };
function setup() {
  const workers: OwnedWorker[] = [];
  const service = new BackgroundComparisonService({ repository: { listMaps: () => [], getByIds: () => new Map() }, workerUrl: new URL('file:///owned-worker.js'), log() {},
    createWorker: () => { const worker = new OwnedWorker(); workers.push(worker); return worker as unknown as Worker; } });
  return { service, workers };
}
it('cancels a queued pair containing the deleted map and preserves a different running pair', async () => {
  const { service, workers } = setup();
  const kept = service.compare({ baselineMapId: 'other-a', currentMapId: 'other-b' });
  await Promise.resolve();
  const removed = service.compare({ baselineMapId: 'deleted', currentMapId: 'other-c' });
  const rejected = expect(removed).rejects.toMatchObject({ code: 'COMPARISON_CANCELLED' });
  expect(service.cancelForMap('deleted')).toBe(true); await rejected;
  expect(workers[0].terminate).not.toHaveBeenCalled();
  workers[0].emit('message', { ok: true, report: result }); await expect(kept).resolves.toEqual(result);
  await service.waitForIdle(); expect(workers).toHaveLength(1);
});
it('cancels an active matching pair, waits for its actual retirement and lets unrelated verification finish', async () => {
  const { service, workers } = setup();
  const removed = service.compare({ baselineMapId: 'before', currentMapId: 'deleted' });
  const rejected = expect(removed).rejects.toMatchObject({ code: 'COMPARISON_CANCELLED' });
  await Promise.resolve();
  const validation = service.assertMapReadyForComparison({ id: 'other-map' } as MapRecord);
  expect(service.cancelForMap('deleted')).toBe(true); await rejected;
  await vi.waitFor(() => expect(workers).toHaveLength(2));
  workers[1].emit('message', { ok: true, report: null }); await validation; await service.waitForIdle();
  expect(workers[0].terminate).toHaveBeenCalledOnce(); expect(service.cancelForMap('unknown')).toBe(false);
});
