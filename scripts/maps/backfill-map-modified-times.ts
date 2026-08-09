import path from 'node:path';

import { openDatabase } from '../../src/database/connection/database.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { MapFileService } from '../../src/modules/maps/services/map-file-service.js';
import { MapFileTimeBackfillService } from '../../src/modules/maps/services/map-file-time-backfill-service.js';

const runtimeRoot = path.join(process.cwd(), 'app_data');
const database = openDatabase(path.join(runtimeRoot, 'database', 'green-circle.db'));

try {
  const repository = new MapRepository(database);
  const fileService = new MapFileService(path.join(runtimeRoot, 'maps'));
  const result = await new MapFileTimeBackfillService({
    repository,
    inspectFile: (filePath) => fileService.inspect(filePath),
  }).run();
  console.log(JSON.stringify(result, null, 2));
} finally {
  database.close();
}
