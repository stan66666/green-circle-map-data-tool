import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { currentSnapshotRules, snapshotExtractionIdentityMatches } from '@/modules/comparison/services/snapshot-identity.js';

import type {
  MapArtifactManifest,
  MapArtifactStructuralAnomaly,
} from '@/modules/comparison/types/map-artifact.js';
import type { MapDeletionScope, MapRecord } from '../types/map.js';
import type {
  MapArtifactRunner,
  MapParseSummary,
} from '../types/map-artifact.js';

interface MapArtifactRepository {
  listMaps(scope?: MapDeletionScope): MapRecord[];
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
  additionalTaskStatus?:(mapId:string)=>import('../../../shared/types/task-status.js').ComparisonTaskStatus|undefined;
  cancelAdditionalTask?:(mapId:string)=>boolean;
  validateReadyArtifact?: (map: MapRecord) => Promise<void>;
}

interface PersistedParseStatus {
  status: 'parsing' | 'failed';
  failureScope?:'parser'|'post_parse_verification';
  message: string;
}

interface StructuralRule {
  field: keyof MapArtifactManifest['counts'];
  label: string;
  minimumPrevious: number;
  minimumDecrease: number;
  minimumRatio: number;
}

interface IdentityRule {
  field: 'heroTowers' | 'growthTowers' | 'classifiedTowers' | 'monsters';
  inventory: keyof ArtifactIdentityInventory;
  label: string;
  minimumPrevious: number;
  minimumCurrentRatio: number;
  maximumRetainedRatio: number;
}

export interface ArtifactIdentityInventory {
  heroes: string[];
  growth: string[];
  classified: string[];
  monsters: string[];
}

const structuralRules: StructuralRule[] = [
  { field: 'heroTowers', label: '英雄塔', minimumPrevious: 10, minimumDecrease: 5, minimumRatio: 0.35 },
  { field: 'growthTowers', label: '成长塔', minimumPrevious: 8, minimumDecrease: 4, minimumRatio: 0.35 },
  { field: 'classifiedTowers', label: '分类塔', minimumPrevious: 8, minimumDecrease: 4, minimumRatio: 0.35 },
  { field: 'skills', label: '技能', minimumPrevious: 20, minimumDecrease: 10, minimumRatio: 0.4 },
  { field: 'monsters', label: '怪物', minimumPrevious: 20, minimumDecrease: 10, minimumRatio: 0.35 },
  { field: 'waves', label: '波次', minimumPrevious: 10, minimumDecrease: 5, minimumRatio: 0.35 },
];

const identityRules: IdentityRule[] = [
  { field: 'heroTowers', inventory: 'heroes', label: '英雄塔身份清单', minimumPrevious: 10, minimumCurrentRatio: 0.65, maximumRetainedRatio: 0.35 },
  { field: 'growthTowers', inventory: 'growth', label: '成长塔身份清单', minimumPrevious: 8, minimumCurrentRatio: 0.65, maximumRetainedRatio: 0.35 },
  { field: 'classifiedTowers', inventory: 'classified', label: '分类塔身份清单', minimumPrevious: 8, minimumCurrentRatio: 0.65, maximumRetainedRatio: 0.35 },
  { field: 'monsters', inventory: 'monsters', label: '怪物身份清单', minimumPrevious: 20, minimumCurrentRatio: 0.65, maximumRetainedRatio: 0.35 },
];

async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function uniqueIds(rows: unknown, ...fields: string[]): string[] {
  if (!Array.isArray(rows)) return [];
  const ids = rows.flatMap((row) => {
    const record = asRecord(row);
    if (!record) return [];
    const id = fields
      .map((field) => record[field])
      .find((value) => typeof value === 'string' && value.trim().length > 0);
    return typeof id === 'string' ? [id.trim()] : [];
  });
  return [...new Set(ids)].sort();
}

export async function readArtifactIdentityInventory(
  dataDirectory: string,
): Promise<ArtifactIdentityInventory | null> {
  const artifactRoot = path.join(dataDirectory, 'artifacts');
  const profiles = await readJson<Record<string, unknown>>(
    path.join(artifactRoot, 'player_profiles', 'player_profiles.json'),
  );
  const monsterRepository = await readJson<Record<string, unknown>>(
    path.join(artifactRoot, 'monsters', 'monster_repository.json'),
  );
  if (!profiles || !monsterRepository) return null;
  const waves = Array.isArray(monsterRepository.waves) ? monsterRepository.waves : [];
  const monsterRows = waves.flatMap((wave) => {
    const record = asRecord(wave);
    return Array.isArray(record?.candidates) ? record.candidates : [];
  });
  return {
    heroes: uniqueIds(profiles.hero_towers, 'tower_id'),
    growth: uniqueIds(profiles.growth_towers, 'tower_id'),
    classified: uniqueIds(profiles.classified_towers, 'tower_id'),
    monsters: uniqueIds(monsterRows, 'monsterId', 'unitId'),
  };
}

export function detectIdentityReplacementAnomalies(
  previousInventory: ArtifactIdentityInventory,
  currentInventory: ArtifactIdentityInventory,
): MapArtifactStructuralAnomaly[] {
  return identityRules.flatMap((rule) => {
    const previousIds = previousInventory[rule.inventory];
    const currentIds = currentInventory[rule.inventory];
    if (
      previousIds.length < rule.minimumPrevious
      || currentIds.length < previousIds.length * rule.minimumCurrentRatio
    ) return [];
    const previousSet = new Set(previousIds);
    const currentSet = new Set(currentIds);
    const retained = previousIds.filter((id) => currentSet.has(id));
    const retainedRatio = retained.length / previousIds.length;
    if (retainedRatio > rule.maximumRetainedRatio) return [];
    const removed = previousIds.filter((id) => !currentSet.has(id));
    const added = currentIds.filter((id) => !previousSet.has(id));
    return [{
      kind: 'identity_replacement',
      field: rule.field,
      label: rule.label,
      previousCount: previousIds.length,
      currentCount: currentIds.length,
      retainedCount: retained.length,
      retainedPercent: Math.round(retainedRatio * 100),
      removedCount: removed.length,
      addedCount: added.length,
      removedIdentitySample: removed.slice(0, 10),
      addedIdentitySample: added.slice(0, 10),
    } satisfies MapArtifactStructuralAnomaly];
  });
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
      // Stored facts retain their original full identity. Consumer-only adapter changes
      // are revalidated by the current comparison reader, as in readReadyArtifact;
      // every extraction input still has to match exactly.
      snapshotExtractionIdentityMatches(manifest.snapshotIdentity, map.fileHash, {
        ...currentSnapshotRules(), parserVersion, parserConfigVersion: String(profileSchemaVersion),
      }) &&
      (manifest.status === 'ready' || manifest.status === 'needs_review'),
  );
}

function summaryFromManifest(
  map: MapRecord,
  manifest: MapArtifactManifest,
  cacheHit: boolean,
): MapParseSummary {
  const structuralAnomalyCount = manifest.review?.structuralAnomalyCount ?? 0;
  return {
    mapId: map.id,
    mapName: map.name,
    mapVersion: map.version,
    mapSha256: map.fileHash,
    status: manifest.status,
    message:
      manifest.status === 'ready'
        ? '解析完成'
        : structuralAnomalyCount > 0
          ? '解析完成，但数据结构变化较大，需要确认'
          : '解析完成，但部分数据需要确认',
    parsedAt: manifest.parsedAt,
    counts: manifest.counts,
    review: manifest.review ?? null,
    cacheHit,
  };
}

function backgroundParsingSummary(map: MapRecord): MapParseSummary {
  return {
    mapId: map.id,
    mapName: map.name,
    mapVersion: map.version,
    mapSha256: map.fileHash,
    status: 'parsing',
    message: '已转入后台解析',
    parsedAt: null,
    counts: null,
    review: null,
    cacheHit: false,
  };
}

export class MapArtifactService {
  private disposed=false;
  private progress=new Map<string,{started:number;ended?:number;phase:string;state:'running'|'completed'|'cancelled'|'failed'}>();
  private cancelled=new Set<string>();
  private readonly inFlight = new Map<string, Promise<MapParseSummary>>();
  private statusListInFlight?: Promise<MapParseSummary[]>;

  constructor(private readonly dependencies: MapArtifactServiceDependencies) {}

  /** Called only after admission is closed; retain ownership through status writes,
   * publication, worker termination, contract preparation and catalog synchronization. */
  async waitForIdle(): Promise<void> {
    while (this.inFlight.size || this.statusListInFlight) {
      await Promise.allSettled([
        ...this.inFlight.values(),
        ...(this.statusListInFlight ? [this.statusListInFlight] : []),
      ]);
    }
  }

  /** Session task metadata only; never invokes artifact validation or reads facts. */
  listTasks():import('../../../shared/workbench-api.js').MapTaskStatus[]{
    const ids=[...this.progress.keys()].slice(-32),maps=this.dependencies.repository.getByIds(ids,'withArchived');
    return ids.flatMap(mapId=>{const map=maps.get(mapId),progress=this.progress.get(mapId);return map&&progress?[{mapId,mapVersion:map.version,startedAt:progress.started,status:this.getTaskStatus(mapId)}]:[];});
  }

  cancel(mapId:string):boolean {this.requireMap(mapId);const runner=this.dependencies.runner.cancel?.(mapId)??false,additional=this.dependencies.cancelAdditionalTask?.(mapId)??false;if(runner||additional)this.cancelled.add(mapId);return runner||additional;}
  getTaskStatus(mapId:string){this.requireMap(mapId);const additional=this.dependencies.additionalTaskStatus?.(mapId),runner=this.dependencies.runner.getTaskStatus?.(mapId),p=this.progress.get(mapId);if(additional)return additional;if(p&&(!this.inFlight.has(mapId)||runner?.state!=='running'))return {state:p.state,phase:p.phase,elapsedMs:(p.ended??Date.now())-p.started,timeoutMs:runner?.timeoutMs??0,noProgressTimeoutMs:runner?.noProgressTimeoutMs??0,pending:this.inFlight.has(mapId)?1:0};return runner??{state:'idle' as const,phase:'等待解析',elapsedMs:0,timeoutMs:0,noProgressTimeoutMs:0,pending:0};}
  private finishProgress(mapId:string){const p=this.progress.get(mapId);if(p){p.ended=Date.now();if(p.state==='running'){p.state='completed';p.phase='解析完成';}}this.cancelled.delete(mapId);}
  async dispose():Promise<void>{
    this.disposed=true;
    while(this.inFlight.size){for(const id of this.inFlight.keys())this.cancel(id);await Promise.race([Promise.allSettled([...this.inFlight.values()]),new Promise(resolve=>setTimeout(resolve,50))]);}
  }
  async listStatuses(): Promise<MapParseSummary[]> {
    if (this.statusListInFlight) return this.statusListInFlight;
    const task = (async () => {
      const results: MapParseSummary[] = [];
      for (const map of this.dependencies.repository.listMaps()
        .filter((map) => (map.dataRole ?? 'user') === 'user')) {
        results.push(await this.readStatus(map));
      }
      return results;
    })();
    this.statusListInFlight = task;
    try { return await task; }
    finally { if (this.statusListInFlight === task) this.statusListInFlight = undefined; }
  }

  async getStatus(mapId: string): Promise<MapParseSummary> {
    return this.readStatus(this.requireMap(mapId));
  }

  async startParsing(mapId: string, force = false): Promise<MapParseSummary> {
    if(this.disposed)throw new Error('地图解析服务已停止');
    const map = this.requireMap(mapId);
    if (!this.inFlight.has(mapId)) {
      const statusReady = this.writeParsingStatus(map);
      const task = statusReady.then(() => this.ensureMapParsed(map, force, true)).finally(() => {
        this.inFlight.delete(mapId);
        this.finishProgress(mapId);
      });
      this.inFlight.set(mapId, task);
      void task.catch(() => undefined);
      await statusReady;
    }
    return backgroundParsingSummary(map);
  }

  async ensureParsed(mapId: string, force = false): Promise<MapParseSummary> {
    if(this.disposed)throw new Error('地图解析服务已停止');
    const map = this.requireMap(mapId);
    const active = this.inFlight.get(mapId);
    if (active) return active;

    const task = this.ensureMapParsed(map, force).finally(() => {
      this.inFlight.delete(mapId);
      this.finishProgress(mapId);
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
    if (this.inFlight.has(map.id)) return backgroundParsingSummary(map);
    const manifest = await readJson<MapArtifactManifest>(
      path.join(map.dataDirectory, 'artifacts', 'manifest.json'),
    );
    const readyManifest = await this.readyArtifact(manifest, map);
    const persistedFailure=await readJson<PersistedParseStatus>(path.join(map.dataDirectory,'parse-status.json'));
    if (readyManifest&&!(persistedFailure?.status==='failed'&&persistedFailure.failureScope==='post_parse_verification')) {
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
    statusPersisted = false,
  ): Promise<MapParseSummary> {
    this.progress.set(map.id,{started:Date.now(),phase:'核对解析资料',state:'running'});
    const statusPath = path.join(map.dataDirectory, 'parse-status.json');
    let postParseVerification=false;
    const assertActive=()=>{if(this.disposed||this.cancelled.has(map.id))throw Object.assign(new Error('解析已停止'),{code:'MAP_PARSE_CANCELLED'});};
    try {
    if (!force) {
      const manifest = await readJson<MapArtifactManifest>(
        path.join(map.dataDirectory, 'artifacts', 'manifest.json'),
      );
      const readyManifest = await this.readyArtifact(manifest, map);
      assertActive();
      if (readyManifest) {
        await this.dependencies.runner.ensureCoverage?.({
          mapId: map.id, mapVersion: map.version, mapPath: map.repositoryFilePath ?? map.filePath,
          outputDirectory: map.dataDirectory, expectedSha256: map.fileHash,
          parserVersion: this.dependencies.parserVersion, profileSchemaVersion: this.dependencies.profileSchemaVersion, force: false,
        });
        await rm(path.join(map.dataDirectory, 'parse-status.json'), { force: true });
        this.synchronizeMapVersion(map, readyManifest);
        assertActive();
      this.progress.get(map.id)!.phase='同步塔目录与资料';
      await this.dependencies.onArtifactReady?.(map);
        return summaryFromManifest(map, readyManifest, true);
      }
    }

    if (!statusPersisted) await this.writeParsingStatus(map);
      const manifest = await this.dependencies.runner.run({
        mapId: map.id,
        mapVersion: map.version,
        mapPath: map.repositoryFilePath ?? map.filePath,
        outputDirectory: map.dataDirectory,
        expectedSha256: map.fileHash,
        parserVersion: this.dependencies.parserVersion,
        profileSchemaVersion: this.dependencies.profileSchemaVersion,
        force,
      });
      assertActive();
      const guardedManifest = await this.applyStructuralGuard(map, manifest);
      if (
        !manifestMatches(
          guardedManifest,
          map,
          this.dependencies.parserVersion,
          this.dependencies.profileSchemaVersion,
        )
      ) {
        throw new Error('解析结果与登记地图不一致');
      }
      postParseVerification=true;
      this.progress.get(map.id)!.phase='核对完整来源与解析结果';
      await this.dependencies.validateReadyArtifact?.(map);
      this.synchronizeMapVersion(map, guardedManifest);
      assertActive();
      this.progress.get(map.id)!.phase='同步塔目录与资料';
      await this.dependencies.onArtifactReady?.(map);
      await rm(statusPath, { force: true });
      return summaryFromManifest(map, guardedManifest, false);
    } catch (error) {
      const code=this.cancelled.has(map.id)?'MAP_PARSE_CANCELLED':(error as {code?:string}).code;
      const progress=this.progress.get(map.id);if(progress){progress.state=code==='MAP_PARSE_CANCELLED'?'cancelled':'failed';progress.phase=code==='MAP_PARSE_CANCELLED'?'解析已取消':'解析失败';}
      const message=code==='MAP_PARSE_NO_PROGRESS'?'解析持续无进展，后台任务已停止；已有数据与快照保留':code==='MAP_PARSE_CANCELLED'?'地图解析已取消，已有数据与快照保留':code==='MAP_PARSE_TIMEOUT'?'地图解析超时，已有数据与快照保留；可以重试':'地图解析失败，请重试';
      this.dependencies.log({
        mapId: map.id,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
      });
      await writeFile(
        statusPath,
        JSON.stringify({ status: 'failed', message,...(postParseVerification?{failureScope:'post_parse_verification'}:{}) }),
        'utf8',
      );
      throw new Error(message);
    }
  }

  private async writeParsingStatus(map: MapRecord): Promise<void> {
    await writeFile(
      path.join(map.dataDirectory, 'parse-status.json'),
      JSON.stringify({ status: 'parsing', message: '正在解析地图' }),
      'utf8',
    );
  }

  private async applyStructuralGuard(
    map: MapRecord,
    manifest: MapArtifactManifest,
  ): Promise<MapArtifactManifest> {
    const reference = await this.findPreviousReadyManifest(map);
    if (!reference) return manifest;
    const countAnomalies = structuralRules.flatMap((rule) => {
      const previousCount = reference.manifest.counts[rule.field];
      const currentCount = manifest.counts[rule.field];
      if (typeof previousCount !== 'number' || typeof currentCount !== 'number') return [];
      const decrease = previousCount - currentCount;
      if (decrease <= 0) return [];
      const ratio = previousCount > 0 ? decrease / previousCount : 0;
      const completeLoss = previousCount > 0 && currentCount === 0;
      if (
        !completeLoss
        && (
          previousCount < rule.minimumPrevious
          || decrease < rule.minimumDecrease
          || ratio < rule.minimumRatio
        )
      ) return [];
      return [{
        kind: 'count_drop',
        field: rule.field,
        label: rule.label,
        previousCount,
        currentCount,
        decrease,
        decreasePercent: Math.round(ratio * 100),
      } satisfies MapArtifactStructuralAnomaly];
    });
    const [previousInventory, currentInventory] = await Promise.all([
      readArtifactIdentityInventory(reference.map.dataDirectory),
      readArtifactIdentityInventory(map.dataDirectory),
    ]);
    const identityAnomalies = previousInventory && currentInventory
      ? detectIdentityReplacementAnomalies(previousInventory, currentInventory)
      : [];
    const anomalies = [...countAnomalies, ...identityAnomalies];
    if (anomalies.length === 0) return manifest;

    const guarded: MapArtifactManifest = {
      ...manifest,
      status: 'needs_review',
      review: {
        potentialTowerCount: manifest.review?.potentialTowerCount ?? 0,
        unresolvedMonsterCount: manifest.review?.unresolvedMonsterCount ?? 0,
        unresolvedAbilityCount: manifest.review?.unresolvedAbilityCount ?? 0,
        structuralAnomalyCount: anomalies.length,
        structuralAnomalies: anomalies,
      },
    };
    const artifactRoot = path.join(map.dataDirectory, 'artifacts');
    await mkdir(path.join(artifactRoot, 'audit'), { recursive: true });
    const serialized = JSON.stringify(guarded);
    await writeFile(path.join(artifactRoot, 'manifest.json'), serialized, 'utf8');
    await writeFile(path.join(artifactRoot, 'version_info.json'), serialized, 'utf8');
    await writeFile(
      path.join(artifactRoot, 'audit', 'structure_anomaly.json'),
      JSON.stringify({
        schemaVersion: 1,
        mapId: map.id,
        referenceMapId: reference.map.id,
        referenceVersion: reference.map.version,
        currentVersion: map.version,
        anomalies,
      }),
      'utf8',
    );
    this.dependencies.log({
      operation: 'mapArtifacts.structureGuard',
      mapId: map.id,
      referenceMapId: reference.map.id,
      anomalies,
    });
    return guarded;
  }

  private async findPreviousReadyManifest(
    map: MapRecord,
  ): Promise<{ map: MapRecord; manifest: MapArtifactManifest } | null> {
    const currentTime = Date.parse(map.fileModifiedAt ?? map.createdAt);
    const candidates = this.dependencies.repository
      .listMaps('withArchived')
      .filter((candidate) => {
        if (candidate.id === map.id) return false;
        const sameSeries = candidate.seriesId === map.seriesId;
        const packagedBaseline = candidate.dataRole === 'baseline';
        if (!sameSeries && !packagedBaseline) return false;
        const candidateTime = Date.parse(candidate.fileModifiedAt ?? candidate.createdAt);
        return !Number.isFinite(currentTime)
          || !Number.isFinite(candidateTime)
          || candidateTime <= currentTime;
      })
      .sort((left, right) => {
        const leftSameSeries = left.seriesId === map.seriesId ? 1 : 0;
        const rightSameSeries = right.seriesId === map.seriesId ? 1 : 0;
        if (leftSameSeries !== rightSameSeries) return rightSameSeries - leftSameSeries;
        const leftTime = Date.parse(left.fileModifiedAt ?? left.createdAt);
        const rightTime = Date.parse(right.fileModifiedAt ?? right.createdAt);
        return (Number.isFinite(rightTime) ? rightTime : 0)
          - (Number.isFinite(leftTime) ? leftTime : 0);
      });
    for (const candidate of candidates) {
      const manifest = await readJson<MapArtifactManifest>(
        path.join(candidate.dataDirectory, 'artifacts', 'manifest.json'),
      );
      if (
        manifest
        && manifest.status === 'ready'
        && manifest.mapId === candidate.id
        && manifest.mapSha256 === candidate.fileHash
        && manifest.profileSchemaVersion === this.dependencies.profileSchemaVersion
      ) return { map: candidate, manifest };
    }
    return null;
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
