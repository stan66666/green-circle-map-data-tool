import type { MapRepository } from '../repository/map-repository.js';
import type {
  ConfirmMapInput,
  DashboardSummary,
  MapFileInspection,
  MapPreparation,
  MapRecord,
} from '../types/map.js';

interface MapServiceDependencies {
  repository: MapRepository;
  inspectFile: (filePath: string) => Promise<MapFileInspection>;
  createDataDirectory: (mapId: string) => Promise<string>;
  storeMapFile: (mapId: string, file: MapFileInspection) => Promise<string>;
  removeDataDirectory: (mapId: string) => Promise<void>;
  createId: () => string;
  now: () => string;
}

export class MapService {
  private readonly pendingMaps = new Map<string, MapPreparation>();

  constructor(private readonly dependencies: MapServiceDependencies) {}

  async prepareMap(filePath: string): Promise<MapPreparation> {
    const file = await this.dependencies.inspectFile(filePath);
    const pendingId = this.dependencies.createId();
    const duplicate = this.dependencies.repository.findByHash(
      file.fileHash,
      'withArchived',
    );

    if (duplicate) {
      const preparation: MapPreparation = {
        pendingId,
        status: duplicate.deletedAt === null ? 'duplicate' : 'archived-duplicate',
        file,
        existingMap: duplicate,
      };
      this.pendingMaps.set(pendingId, preparation);
      return preparation;
    }

    const series = this.dependencies.repository.findSeriesByName(file.name);
    const preparation: MapPreparation = series
      ? {
          pendingId,
          status: 'needs-choice',
          file,
          existingSeriesId: series.id,
          existingSeriesName: series.name,
        }
      : { pendingId, status: 'new-map', file };

    this.pendingMaps.set(pendingId, preparation);
    return preparation;
  }

  async confirmMap(input: ConfirmMapInput): Promise<MapRecord> {
    const pending = this.pendingMaps.get(input.pendingId);
    if (!pending) {
      throw new Error('待添加地图已失效，请重新选择地图文件');
    }
    if (
      pending.status === 'duplicate' ||
      pending.status === 'archived-duplicate'
    ) {
      throw new Error('不能添加重复地图：数据库中已存在相同文件哈希');
    }
    if (input.mode === 'new-version' && !pending.existingSeriesId) {
      throw new Error('没有可关联的旧地图，无法添加为新版本');
    }

    const mapId = this.dependencies.createId();
    const seriesId =
      input.mode === 'new-version'
        ? pending.existingSeriesId!
        : this.dependencies.createId();
    let createdDataDirectory = false;
    try {
      const dataDirectory = await this.dependencies.createDataDirectory(mapId);
      createdDataDirectory = true;
      const repositoryFilePath = await this.dependencies.storeMapFile(
        mapId,
        pending.file,
      );
      const timestamp = this.dependencies.now();
      const createInput = {
        seriesId,
        mapId,
        name: pending.file.name,
        version: input.version.trim() || pending.file.name,
        filePath: pending.file.filePath,
        repositoryFilePath,
        fileHash: pending.file.fileHash,
        fileSize: pending.file.fileSize,
        fileModifiedAt: pending.file.fileModifiedAt,
        dataDirectory,
        notes: input.notes?.trim() ?? '',
        timestamp,
      };

      const map =
        input.mode === 'new-version'
          ? this.dependencies.repository.createVersion(createInput)
          : this.dependencies.repository.createNewSeries(createInput);
      this.pendingMaps.delete(input.pendingId);
      return map;
    } catch (error) {
      if (createdDataDirectory) {
        await this.dependencies.removeDataDirectory(mapId).catch(() => undefined);
      }
      throw error;
    }
  }

  listMaps(): MapRecord[] {
    return this.dependencies.repository.listUserMaps();
  }

  listArchivedMaps(): MapRecord[] {
    return this.dependencies.repository.listUserMaps('archivedOnly');
  }

  listDataMaps(): MapRecord[] {
    return this.dependencies.repository.listDataMaps();
  }

  async archiveMap(mapId: string, confirmed: boolean): Promise<MapRecord> {
    if (!confirmed) {
      throw new Error('从地图库移除地图需要确认');
    }
    const map = this.dependencies.repository.getById(mapId, 'withArchived');
    if (!map || (map.dataRole ?? 'user') !== 'user') {
      throw new Error('内置数据基座不能从地图库移除');
    }
    return this.dependencies.repository.archiveMap(mapId, this.dependencies.now());
  }

  async restoreMap(mapId: string): Promise<MapRecord> {
    const map = this.dependencies.repository.getById(mapId, 'withArchived');
    if (!map || (map.dataRole ?? 'user') !== 'user') {
      throw new Error('内置数据基座不能作为用户地图恢复');
    }
    const restored = this.dependencies.repository.restoreMap(
      mapId,
      this.dependencies.now(),
    );
    for (const [pendingId, pending] of this.pendingMaps) {
      if (
        pending.status === 'archived-duplicate' &&
        pending.existingMap?.id === mapId
      ) {
        this.pendingMaps.delete(pendingId);
      }
    }
    return restored;
  }

  forgetDeletedMap(mapId: string): void {
    for (const [pendingId, pending] of this.pendingMaps) {
      if (pending.existingMap?.id === mapId) this.pendingMaps.delete(pendingId);
    }
  }

  getDashboardSummary(): DashboardSummary {
    return this.dependencies.repository.getDashboardSummary();
  }
}
