import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import type { MapDeletionScope, MapRecord } from '../types/map.js';
import type {
  MapArtifactRunner,
  MapParseSummary,
} from '../types/map-artifact.js';

interface MapArtifactRepository {
  listMaps(): MapRecord[];
  getByIds(ids: string[], scope?: MapDeletionScope): Map<string, MapRecord>;
  updateVersion?(mapId: string, version: string): void;
}

interface MapArtifactServiceDependencies {
  repository: MapArtifactRepository;
  runner: MapArtifactRunner;
  parserVersion: string;
  profileSchemaVersion: number;
  log: (entry: unknown) => void;
  onArtifactReady?: (map: MapRecord) => Promise<void>;
  validateReadyArtifact?: (map: MapRecord) => Promise<void>;
}

interface PersistedParseStatus {
  status: 'parsing' | 'failed';
  message: string;
}

async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function manifestMatches(
  manifest: MapArtifactManifest | null,
  map: MapRecord,
  parserVersion: string,
  profileSchemaVersion: number,
): manifest is MapArtifactManifest {
  return Boolean(
    manifest &&
      manifest.mapId === map.id &&
      manifest.mapSha256 === map.fileHash &&
      manifest.parserVersion === parserVersion &&
      manifest.profileSchemaVersion === profileSchemaVersion &&
      (manifest.status === 'ready' || manifest.status === 'needs_review'),
  );
}

function summaryFromManifest(
  map: MapRecord,
  manifest: MapArtifactManifest,
  cacheHit: boolean,
): MapParseSummary {
  return {
    mapId: map.id,
    mapName: map.name,
    mapVersion: map.version,
    mapSha256: map.fileHash,
    status: manifest.status,
    message:
      manifest.status === 'ready' ? '解析完成' : '解析完成，但部分数据需要确认',
    parsedAt: manifest.parsedAt,
    counts: manifest.counts,
    review: manifest.review ?? null,
    cacheHit,
  };
}

export class MapArtifactService {
  private readonly inFlight = new Map<string, Promise<MapParseSummary>>();

  constructor(private readonly dependencies: MapArtifactServiceDependencies) {}

  async listStatuses(): Promise<MapParseSummary[]> {
    return Promise.all(
      this.dependencies.repository.listMaps()
        .filter((map) => (map.dataRole ?? 'user') === 'user')
        .map((map) => this.readStatus(map)),
    );
  }

  async getStatus(mapId: string): Promise<MapParseSummary> {
    return this.readStatus(this.requireMap(mapId));
  }

  async ensureParsed(mapId: string, force = false): Promise<MapParseSummary> {
    const map = this.requireMap(mapId);
    const active = this.inFlight.get(mapId);
    if (active) return active;

    const task = this.ensureMapParsed(map, force).finally(() => {
      this.inFlight.delete(mapId);
    });
    this.inFlight.set(mapId, task);
    return task;
  }

  private requireMap(mapId: string): MapRecord {
    const map = this.dependencies.repository
      .getByIds([mapId], 'withArchived')
      .get(mapId);
    if (!map) throw new Error('地图不存在');
    return map;
  }

  private async readStatus(map: MapRecord): Promise<MapParseSummary> {
    const manifest = await readJson<MapArtifactManifest>(
      path.join(map.dataDirectory, 'artifacts', 'manifest.json'),
    );
    const readyManifest = await this.readyArtifact(manifest, map);
    if (readyManifest) {
      await rm(path.join(map.dataDirectory, 'parse-status.json'), { force: true });
      this.synchronizeMapVersion(map, readyManifest);
      return summaryFromManifest(map, readyManifest, true);
    }
    const persisted = await readJson<PersistedParseStatus>(
      path.join(map.dataDirectory, 'parse-status.json'),
    );
    return {
      mapId: map.id,
      mapName: map.name,
      mapVersion: map.version,
      mapSha256: map.fileHash,
      status: persisted?.status ?? 'not_parsed',
      message: persisted?.message ?? '尚未解析',
      parsedAt: null,
      counts: null,
      cacheHit: false,
    };
  }

  private async ensureMapParsed(
    map: MapRecord,
    force: boolean,
  ): Promise<MapParseSummary> {
    if (!force) {
      const manifest = await readJson<MapArtifactManifest>(
        path.join(map.dataDirectory, 'artifacts', 'manifest.json'),
      );
      const readyManifest = await this.readyArtifact(manifest, map);
      if (readyManifest) {
        await rm(path.join(map.dataDirectory, 'parse-status.json'), { force: true });
        this.synchronizeMapVersion(map, readyManifest);
        await this.dependencies.onArtifactReady?.(map);
        return summaryFromManifest(map, readyManifest, true);
      }
    }

    const statusPath = path.join(map.dataDirectory, 'parse-status.json');
    await writeFile(
      statusPath,
      JSON.stringify({ status: 'parsing', message: '正在解析地图' }),
      'utf8',
    );
    try {
      const manifest = await this.dependencies.runner.run({
        mapId: map.id,
        mapPath: map.repositoryFilePath ?? map.filePath,
        outputDirectory: map.dataDirectory,
        expectedSha256: map.fileHash,
        parserVersion: this.dependencies.parserVersion,
        profileSchemaVersion: this.dependencies.profileSchemaVersion,
        force,
      });
      if (
        !manifestMatches(
          manifest,
          map,
          this.dependencies.parserVersion,
          this.dependencies.profileSchemaVersion,
        )
      ) {
        throw new Error('解析结果与登记地图不一致');
      }
      await this.dependencies.validateReadyArtifact?.(map);
      this.synchronizeMapVersion(map, manifest);
      await this.dependencies.onArtifactReady?.(map);
      await rm(statusPath, { force: true });
      return summaryFromManifest(map, manifest, false);
    } catch (error) {
      const message = '地图解析失败，请重试';
      this.dependencies.log({
        mapId: map.id,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
      });
      await writeFile(
        statusPath,
        JSON.stringify({ status: 'failed', message }),
        'utf8',
      );
      throw new Error(message);
    }
  }

  private async readyArtifact(
    manifest: MapArtifactManifest | null,
    map: MapRecord,
  ): Promise<MapArtifactManifest | null> {
    if (
      !manifestMatches(
        manifest,
        map,
        this.dependencies.parserVersion,
        this.dependencies.profileSchemaVersion,
      )
    ) {
      return null;
    }
    try {
      await this.dependencies.validateReadyArtifact?.(map);
      return manifest;
    } catch (error) {
      this.dependencies.log({
        operation: 'mapArtifacts.validateReadyArtifact',
        mapId: map.id,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  private synchronizeMapVersion(
    map: MapRecord,
    manifest: MapArtifactManifest,
  ): void {
    const version = manifest.mapVersion?.trim();
    if (!version || version === map.version) return;
    this.dependencies.repository.updateVersion?.(map.id, version);
    map.version = version;
  }
}
