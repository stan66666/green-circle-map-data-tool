import {applyLocatedFormulaChanges} from './structure-formula-comparison.js';
import {readSourceInventory,buildSourceChangeReconciliation} from './source-change-reconciliation.js';
import {performanceSpan} from '../../maps/services/performance-trace.js';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { isReadableParserVersion } from '@/modules/maps/utils/parser-compatibility.js';

import type { MapDeletionScope, MapRecord } from '@/modules/maps/types/map.js';
import { ClassifiedTowerService } from '@/modules/classified-towers/services/classified-tower-service.js';
import type { CommonFactLayerDocument } from '@/shared/types/common-fact-layer.js';
import type {
  ActualMapEvidenceDocument,
  ActualTowerEvidence,
  InternalPlayerProfileDocument,
  MapArtifactManifest,
  TowerDatabaseIndexDocument,
  TowerDatabaseIndexEntry,
  TowerDatabaseModuleDocument,
  UpdateAnnouncementDocument,
} from '../types/map-artifact.js';
import type {
  ComparableMapOption,
  ComparisonRequest,
  MapComparisonReport,
} from '../types/comparison.js';
import { buildMonsterComparisonReport } from './monster-comparison-service.js';
import { buildTowerComparisonReport } from './tower-comparison-service.js';
import { buildAnnouncementAudit } from './announcement-audit-service.js';
import { buildClassifiedTowerComparisonReport } from './classified-tower-comparison-service.js';
import {
  buildCommonFactComparisonReport,
  createCommonFactLayerReader,
} from './common-fact-comparison-service.js';
import { buildCommonFactDomainCoverage } from './common-fact-domain-adapter.js';
import { currentSnapshotRules, snapshotExtractionIdentityMatches, historicalSourceProjectionReadable } from './snapshot-identity.js';
import { constrainLegacyEvidence, constrainLegacyFacts } from './legacy-proof-boundary.js';
import {readSourceFieldIndex} from '@/modules/maps/services/source-field-witness.js';
import {applySourceFieldValidation,applyMonsterSourceFieldValidation,sourceValidatedTowerStatus} from './source-field-change-classifier.js';
import { readCanonicalFactSnapshot } from '@/modules/maps/services/canonical-coverage-service.js';
import { buildDataCoverageComparison } from './data-coverage-comparison-service.js';
import { readMechanicComparisonSnapshot } from '@/modules/maps/services/mechanic-fact-service.js';
import { compareMechanicNamespaces,attachMechanicSourceEvidence,reconcileNativeMechanicSourceEquivalence } from './mechanic-comparison-service.js';

interface FreshMonsterRepositoryDocument {
  schemaVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  mapSha256: string;
  generatedFrom: 'fresh_map_unpack';
  waves: unknown[];
}

export interface ComparisonRepository {
  listMaps(scope?: MapDeletionScope): MapRecord[];
  getByIds(
    ids: string[],
    scope?: MapDeletionScope,
  ): Map<string, MapRecord>;
}

export interface ComparisonServiceDependencies {
  repository: ComparisonRepository;
  expectedParserVersion?: string;
  expectedProfileSchemaVersion?: number;
}

export class ComparisonDataError extends Error {
  readonly code = 'COMPARISON_DATA_NOT_READY';
  readonly safeMessage: string;

  constructor(
    readonly mapId: string,
    readonly mapVersion: string,
    internalMessage: string,
  ) {
    super(internalMessage);
    this.safeMessage = `地图 ${mapVersion} 的解析数据不完整，请重新解析后再对比`;
  }
}

async function readJson(filePath: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

function persistedParseState(value: unknown): 'parsing' | 'failed' | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const status = (value as { status?: unknown }).status;
  return status === 'parsing' || status === 'failed' ? status : null;
}

function asManifest(value: unknown): MapArtifactManifest | null {
  if (!value || typeof value !== 'object') return null;
  const manifest = value as Partial<MapArtifactManifest>;
  if (
    typeof manifest.mapId !== 'string' ||
    typeof manifest.mapSha256 !== 'string' ||
    (manifest.status !== 'ready' && manifest.status !== 'needs_review') ||
    !manifest.counts ||
    !manifest.completeness
  ) {
    return null;
  }
  return manifest as MapArtifactManifest;
}

function asProfiles(value: unknown): InternalPlayerProfileDocument | null {
  if (!value || typeof value !== 'object') return null;
  const profiles = value as Partial<InternalPlayerProfileDocument>;
  if (
    typeof profiles.map_sha256 !== 'string' ||
    !Array.isArray(profiles.hero_towers) ||
    !Array.isArray(profiles.growth_towers)
  ) {
    return null;
  }
  return profiles as InternalPlayerProfileDocument;
}

function asTowerDatabaseIndex(value: unknown): TowerDatabaseIndexDocument | null {
  if (!value || typeof value !== 'object') return null;
  const index = value as Partial<TowerDatabaseIndexDocument>;
  if (
    index.schema_version !== 2 ||
    typeof index.map_sha256 !== 'string' ||
    !Array.isArray(index.hero_towers) ||
    !Array.isArray(index.growth_towers)
  ) return null;
  return index as TowerDatabaseIndexDocument;
}

function asTowerDatabaseModule(value: unknown): TowerDatabaseModuleDocument | null {
  if (!value || typeof value !== 'object') return null;
  const module = value as Partial<TowerDatabaseModuleDocument>;
  if (
    module.schema_version !== 2 ||
    typeof module.map_sha256 !== 'string' ||
    (module.category !== 'hero' && module.category !== 'growth') ||
    !module.tower ||
    typeof module.tower.tower_id !== 'string' ||
    !Array.isArray(module.skills) ||
    module.skills.some(
      (skill) =>
        !skill ||
        typeof skill !== 'object' ||
        typeof skill.skill_id !== 'string' ||
        typeof skill.name !== 'string' ||
        !skill.comparison_fields ||
        typeof skill.comparison_fields !== 'object',
    )
  ) return null;
  return module as TowerDatabaseModuleDocument;
}

function asMonsterRepository(value: unknown): FreshMonsterRepositoryDocument | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const repository = value as Partial<FreshMonsterRepositoryDocument>;
  if (
    (repository.schemaVersion !== 1 &&
      repository.schemaVersion !== 2 &&
      repository.schemaVersion !== 3 &&
      repository.schemaVersion !== 4 &&
      repository.schemaVersion !== 5 &&
      repository.schemaVersion !== 6 &&
      repository.schemaVersion !== 7 &&
      repository.schemaVersion !== 8 &&
      repository.schemaVersion !== 9 &&
      repository.schemaVersion !== 10) ||
    typeof repository.mapSha256 !== 'string' ||
    repository.generatedFrom !== 'fresh_map_unpack' ||
    !Array.isArray(repository.waves)
  ) {
    return null;
  }
  return repository as FreshMonsterRepositoryDocument;
}

function asAnnouncement(value: unknown): UpdateAnnouncementDocument | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const announcement = value as Partial<UpdateAnnouncementDocument>;
  if (
    announcement.schemaVersion !== 1 ||
    typeof announcement.mapSha256 !== 'string' ||
    announcement.sourceFile !== 'war3map.w3i' ||
    announcement.sourceField !== 'loadingScreenText' ||
    typeof announcement.sourceFileSha256 !== 'string' ||
    typeof announcement.w3iFormatVersion !== 'number' ||
    typeof announcement.noticeFound !== 'boolean' ||
    !Array.isArray(announcement.entries) ||
    announcement.entries.some(
      (entry) =>
        !entry ||
        typeof entry !== 'object' ||
        !Number.isInteger(entry.index) ||
        typeof entry.text !== 'string' ||
        entry.text.trim().length === 0,
    )
  ) {
    return null;
  }
  return announcement as UpdateAnnouncementDocument;
}

function isLikelyAdjacentVersion(
  maps: MapRecord[],
  baselineMapId: string,
  currentMapId: string,
): boolean {
  const chronological = maps
    .filter((map) => map.fileModifiedAt !== null)
    .sort((left, right) =>
      left.fileModifiedAt!.localeCompare(right.fileModifiedAt!),
    );
  const currentIndex = chronological.findIndex((map) => map.id === currentMapId);
  return currentIndex > 0 && chronological[currentIndex - 1]?.id === baselineMapId;
}

function artifactPath(map: MapRecord, ...segments: string[]): string {
  return path.join(map.dataDirectory, 'artifacts', ...segments);
}

export class ComparisonService {
  private readonly readCommonFacts = createCommonFactLayerReader();

  constructor(private readonly dependencies: ComparisonServiceDependencies) {}

  async listComparableMaps(): Promise<ComparableMapOption[]> {
    const maps = [
      ...this.dependencies.repository.listMaps('withArchived'),
    ].filter((map) => (map.dataRole ?? 'user') !== 'bundled_history')
      .sort((left, right) => {
      if (!left.fileModifiedAt) return right.fileModifiedAt ? 1 : 0;
      if (!right.fileModifiedAt) return -1;
      return right.fileModifiedAt.localeCompare(left.fileModifiedAt);
    });
    const latestActiveMapId = maps.find(
      (map) => map.deletedAt === null && (map.dataRole ?? 'user') === 'user',
    )?.id ?? null;
    const options: ComparableMapOption[] = [];
    // Listing must not deserialize every version's fact graph in the Electron main process.
    for (const map of maps) {
      const manifest = asManifest(
        await readJson(artifactPath(map, 'manifest.json')),
      );
      const matches =
        manifest?.mapId === map.id && manifest.mapSha256 === map.fileHash;
      let status: ComparableMapOption['status'] = 'not_parsed';
      let parsedAt: string | null = null;
      if (matches) {
        try {
          if (await this.hasPublishedArtifacts(map, manifest)) {
            status = manifest.status;
            parsedAt = manifest.parsedAt;
          }
        } catch {
          status = 'not_parsed';
        }
      }
      if (status === 'not_parsed') {
        status = persistedParseState(
          await readJson(path.join(map.dataDirectory, 'parse-status.json')),
        ) ?? status;
      }
      options.push({
        mapId: map.id,
        mapName: map.dataRole === 'baseline' ? '内置数据基座' : map.name,
        version: map.version,
        fileModifiedAt: map.fileModifiedAt,
        isLatest: map.id === latestActiveMapId && map.fileModifiedAt !== null,
        isArchived: map.deletedAt !== null,
        status,
        parsedAt,
        isInternalBaseline: map.dataRole === 'baseline',
      });
    }
    return options;
  }

  private async hasPublishedArtifacts(map: MapRecord, manifest: MapArtifactManifest): Promise<boolean> {
    if (
      !isReadableParserVersion(manifest.parserVersion, this.dependencies.expectedParserVersion)
      || (this.dependencies.expectedProfileSchemaVersion !== undefined
        && manifest.profileSchemaVersion !== this.dependencies.expectedProfileSchemaVersion)
      || manifest.completeness.towerInventory !== true
      || (manifest.snapshotIdentity && !snapshotExtractionIdentityMatches(manifest.snapshotIdentity, map.fileHash, currentSnapshotRules())&&!historicalSourceProjectionReadable(manifest.snapshotIdentity,map.fileHash,currentSnapshotRules()))
    ) return false;

    const databaseRoot = artifactPath(map, 'tower_database');
    const index = asTowerDatabaseIndex(await readJson(path.join(databaseRoot, 'index.json')));
    if (!index || index.map_sha256 !== map.fileHash) return false;
    const requiredFiles = [
      artifactPath(map, 'player_profiles', 'player_profiles.json'),
      artifactPath(map, 'monsters', 'monster_repository.json'),
    ];
    for (const entry of [...index.hero_towers, ...index.growth_towers]) {
      if (typeof entry?.path !== 'string') return false;
      const modulePath = path.resolve(databaseRoot, entry.path);
      if (!modulePath.startsWith(`${path.resolve(databaseRoot)}${path.sep}`)) return false;
      requiredFiles.push(modulePath);
    }
    if (manifest.completeness.factCoverage) {
      requiredFiles.push(
        artifactPath(map, 'common_facts', 'manifest.json'),
        artifactPath(map, 'common_facts', 'common_fact_layer.json.gz'),
      );
    }
    // These are availability checks only. compare() retains full identity, hash and data validation.
    for (const filePath of requiredFiles) {
      const info = await stat(filePath);
      if (!info.isFile() || info.size === 0) return false;
    }
    return true;
  }

  async assertMapReadyForComparison(map: MapRecord): Promise<void> {
    await this.readComparableData(map);
  }

  private async readComparableData(map: MapRecord) {
    try {
      const artifact = await this.readReadyArtifact(map);
      const classifiedTowers = await new ClassifiedTowerService(this.dependencies.repository)
        .getComparableMapData(map.id);
      return { artifact, classifiedTowers };
    } catch (error) {
      if (error instanceof ComparisonDataError) throw error;
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  async compare(input: ComparisonRequest): Promise<MapComparisonReport> {
    if (input.baselineMapId === input.currentMapId) {
      throw new Error('请选择两张不同的地图进行对比');
    }
    const maps = this.dependencies.repository.getByIds(
      [input.baselineMapId, input.currentMapId],
      'withArchived',
    );
    const baselineMap = maps.get(input.baselineMapId);
    const currentMap = maps.get(input.currentMapId);
    if (!baselineMap || !currentMap) {
      throw new Error('选择的地图不存在');
    }

    const endStage0=performanceSpan('compare.load_artifacts');
    const [baselineData, currentData] = await Promise.all([
      this.readComparableData(baselineMap),
      this.readComparableData(currentMap),
    ]);
    endStage0();
    const baselineArtifact = baselineData.artifact;
    const currentArtifact = currentData.artifact;
    const rules = currentSnapshotRules();
    const sourceUnavailableBaselines: MapRecord[] = [];
    for (const [map, artifact] of [[baselineMap, baselineArtifact], [currentMap, currentArtifact]] as const) {
      if (artifact.manifest.snapshotIdentity && !snapshotExtractionIdentityMatches(artifact.manifest.snapshotIdentity, map.fileHash, rules)&&!historicalSourceProjectionReadable(artifact.manifest.snapshotIdentity,map.fileHash,rules)) {
        throw new ComparisonDataError(map.id, map.version || map.name, 'Snapshot Identity 已失效：请在隔离环境按当前规则重提取参与比较的一侧');
      }
      if (artifact.manifest.snapshotIdentity) {
        // Privacy-sanitized bundled baselines intentionally have no original map.
        // Their source hash and rule identity are still pinned by the ready snapshot.
        if (map.dataRole === 'baseline' && map.repositoryFilePath === null && map.filePath === '内置数据基座') {
          sourceUnavailableBaselines.push(map);
          continue;
        }
        const sourcePath = map.repositoryFilePath || map.filePath;
        const actualHash = createHash('sha256').update(await readFile(sourcePath)).digest('hex');
        if (actualHash !== map.fileHash) throw new ComparisonDataError(map.id, map.version || map.name, '当前源地图与 Snapshot Identity 不一致');
      }
    }
    // A missing legacy identity cannot certify facts or defaults. Permit only
    // the source-reader path; both original ledgers are required below.
    const mixedIdentity=Boolean(baselineArtifact.manifest.snapshotIdentity)!==Boolean(currentArtifact.manifest.snapshotIdentity);
    const sourceOnly=mixedIdentity||historicalSourceProjectionReadable(baselineArtifact.manifest.snapshotIdentity,baselineMap.fileHash,rules)||historicalSourceProjectionReadable(currentArtifact.manifest.snapshotIdentity,currentMap.fileHash,rules);
    if (!sourceOnly&&baselineArtifact.manifest.parserVersion !== currentArtifact.manifest.parserVersion) {
      throw new ComparisonDataError(baselineMap.id, baselineMap.version || baselineMap.name,
        '两张地图使用的解析规则不同，请按相同规则重新解析后再对比');
    }
    const endStage1=performanceSpan('compare.traditional_towers');
    const towerReport = buildTowerComparisonReport({
      baselineLabel: `${baselineMap.name} ${baselineMap.version}`.trim(),
      currentLabel: `${currentMap.name} ${currentMap.version}`.trim(),
      baselineManifest: baselineArtifact.manifest,
      currentManifest: currentArtifact.manifest,
      baselineProfiles: baselineArtifact.profiles,
      currentProfiles: currentArtifact.profiles,
      baselineEvidence: baselineArtifact.evidence,
      currentEvidence: currentArtifact.evidence,
    });
    endStage1();
    const endStage2=performanceSpan('compare.monsters');
    const monsterReport = buildMonsterComparisonReport(
      baselineArtifact.monsters,
      currentArtifact.monsters,
    );
    endStage2();
    const endStage3=performanceSpan('compare.classified');
    const classifiedTowerReport = buildClassifiedTowerComparisonReport(
      baselineData.classifiedTowers,
      currentData.classifiedTowers,
    );
    endStage3();
    const endStage4=performanceSpan('compare.common');
    const commonFactComparison = buildCommonFactComparisonReport(
      sourceOnly?null:baselineArtifact.commonFacts,
      sourceOnly?null:currentArtifact.commonFacts,
    );
    endStage4();
    if(sourceOnly)commonFactComparison.issues.push('历史提取修订不同；派生事实/默认值比较已关闭。双方字段及脚本均由同一当前原图读取规则重新核对，历史材料保留。');
    for (const map of sourceUnavailableBaselines) {
      commonFactComparison.issues.push(`${map.version || map.name} 内置基座不含原图；已核验快照身份，原始地图运行时覆盖仍未证明。`);
    }
    if (commonFactComparison.knownCoverage) {
      commonFactComparison.knownCoverage.baselineSnapshotIdentity = baselineArtifact.manifest.snapshotIdentity ? 'verified' : 'legacy_unverified';
      commonFactComparison.knownCoverage.currentSnapshotIdentity = currentArtifact.manifest.snapshotIdentity ? 'verified' : 'legacy_unverified';
    }
    const oldInterpretation=baselineArtifact.commonFacts?.reconstructionSnapshot,newInterpretation=currentArtifact.commonFacts?.reconstructionSnapshot;
    const [baselineCanonical,currentCanonical]=await Promise.all([
      readCanonicalFactSnapshot(baselineMap.dataDirectory,baselineMap.fileHash,sourceOnly?baselineArtifact.sourceKnownFacts:baselineArtifact.commonFacts),
      readCanonicalFactSnapshot(currentMap.dataDirectory,currentMap.fileHash,sourceOnly?currentArtifact.sourceKnownFacts:currentArtifact.commonFacts),
    ]);
    if(sourceOnly&&(baselineCanonical.unknownAvailability!=='available'||currentCanonical.unknownAvailability!=='available'))throw new ComparisonDataError(currentMap.id,currentMap.version||currentMap.name,'历史材料仅能在双方原始地图与来源账本可独立核验时比较，当前证据缺失');
    // Source buffers are scoped to this phase, not retained by the later mechanic phase.
    const {sourceValidation,sourceReconciliation}=await (async()=>{
    const [baselineSourceContext,currentSourceContext]=await Promise.all([
      readSourceInventory(baselineMap.dataDirectory,baselineMap.fileHash,baselineCanonical),
      readSourceInventory(currentMap.dataDirectory,currentMap.fileHash,currentCanonical),
    ]);
    // All comparisons pass through the same source gate. Missing bilateral
    // ledgers produce visible limits and pending candidates, not certified
    // projection changes or an unqualified no-change result.
    const oldFields=await readSourceFieldIndex(baselineMap.dataDirectory,baselineMap.fileHash,baselineCanonical,baselineSourceContext),newFields=await readSourceFieldIndex(currentMap.dataDirectory,currentMap.fileHash,currentCanonical,currentSourceContext);
    const sourceValidation=applySourceFieldValidation([towerReport,classifiedTowerReport],oldFields,newFields);
    applyMonsterSourceFieldValidation(monsterReport,oldFields,newFields,sourceValidation);
    const sourceReconciliation=await buildSourceChangeReconciliation(baselineMap.dataDirectory,currentMap.dataDirectory,baselineMap.fileHash,currentMap.fileHash,baselineCanonical,currentCanonical,{towers:towerReport.towers,classifiedTowers:classifiedTowerReport.towers,monsters:monsterReport.monsters},{baseline:baselineArtifact.evidence,current:currentArtifact.evidence},{baseline:baselineSourceContext,current:currentSourceContext});
      return {sourceValidation,sourceReconciliation};
    })();
    if(sourceOnly&&!sourceReconciliation?.inventoryVerified)throw new ComparisonDataError(currentMap.id,currentMap.version||currentMap.name,'历史版本原图证据核验失败；未使用旧默认值或派生事实');
    if(sourceReconciliation){applyLocatedFormulaChanges(towerReport.towers,sourceReconciliation,sourceValidation);for(const tower of towerReport.towers)tower.status=sourceValidatedTowerStatus(tower.changes);for(const key of ['added','removed','modified','uncertain','unchanged'] as const)towerReport.summary[key]=towerReport.towers.filter(t=>t.status===key).length;}
    const endStage5=performanceSpan('compare.domain_adapter');
    const commonFactDomainCoverage = buildCommonFactDomainCoverage({
      sourceValidation,
      baseline: baselineArtifact.commonFacts,
      current: currentArtifact.commonFacts,
      commonReport: commonFactComparison,
      towerReport,
      classifiedTowerReport,
      monsterReport,
    });
    endStage5();
    const announcementAudit = buildAnnouncementAudit({
      announcement: currentArtifact.announcement,
      baselineAnnouncement: baselineArtifact.announcement,
      towerReport,
      monsterReport,
      classifiedTowerReport,
      commonFactDomainCoverage,
      isLikelyAdjacentVersion: isLikelyAdjacentVersion(
        this.dependencies.repository.listMaps('withArchived')
          .filter((map) => (map.dataRole ?? 'user') !== 'bundled_history'),
        baselineMap.id,
        currentMap.id,
      ),
    });
    const dataCoverageComparison=buildDataCoverageComparison(baselineCanonical,currentCanonical,
      baselineMap.fileHash,currentMap.fileHash,commonFactComparison.knowledgeEvents);
    const endStage7=performanceSpan('compare.mechanic_load');
    const mechanicsGate={availability:'source_unavailable' as const,document:null,projection:'comparison_facts_only' as const,issues:['历史提取/默认值契约不兼容；仅当前双侧原图定位器可确认源计算变化，旧派生机制未混比。']};
    const baselineMechanics=sourceOnly?mechanicsGate:await readMechanicComparisonSnapshot(baselineMap.dataDirectory,baselineCanonical);
    const currentMechanics=sourceOnly?mechanicsGate:await readMechanicComparisonSnapshot(currentMap.dataDirectory,currentCanonical);
    // Native source interpretation and independent tower reconstruction are different namespaces.
    // A newly reconstructed tower does not imply removal of the existing native source graph.
    const reconstructed=Boolean(oldInterpretation||newInterpretation);
    const baselineNative=!sourceOnly&&reconstructed&&oldInterpretation?await readMechanicComparisonSnapshot(baselineMap.dataDirectory,baselineCanonical,'native'):baselineMechanics;
    const currentNative=!sourceOnly&&reconstructed&&newInterpretation?await readMechanicComparisonSnapshot(currentMap.dataDirectory,currentCanonical,'native'):currentMechanics;
    endStage7();
    const endStage8=performanceSpan('compare.mechanics');
    const mechanicComparison=sourceOnly?compareMechanicNamespaces(mechanicsGate,mechanicsGate,mechanicsGate,mechanicsGate,{oldReconstructed:false,currentReconstructed:false}):compareMechanicNamespaces(baselineMechanics,currentMechanics,baselineNative,currentNative,{oldReconstructed:Boolean(oldInterpretation),currentReconstructed:Boolean(newInterpretation)});
    if(!sourceOnly)reconcileNativeMechanicSourceEquivalence(mechanicComparison.nativeSourceComparison??mechanicComparison,baselineNative,currentNative,sourceReconciliation,baselineCanonical,currentCanonical);
    attachMechanicSourceEvidence(mechanicComparison,baselineCanonical,currentCanonical,sourceReconciliation);
    if(mechanicComparison.nativeSourceComparison)attachMechanicSourceEvidence(mechanicComparison.nativeSourceComparison,baselineCanonical,currentCanonical,sourceReconciliation);
    endStage8();
    return {
      ...towerReport,
      ...(sourceReconciliation?{sourceReconciliation}:{}),
      ...(sourceOnly?{sourceComparisonMode:{reader:'original-source-1' as const,baselineParser:baselineArtifact.manifest.parserVersion,currentParser:currentArtifact.manifest.parserVersion,derivedFactsDisabled:true as const,historyPreserved:true as const}}:{}),
      ...(sourceValidation?{sourceValidation}:{}),
      ...(baselineMechanics.availability==='legacy_missing'&&currentMechanics.availability==='legacy_missing'?{}:{mechanicComparison}),
      ...(baselineCanonical.unknownAvailability==='legacy_missing'&&currentCanonical.unknownAvailability==='legacy_missing'
        ? {} : {dataCoverageComparison}),
      monsterSummary: monsterReport.summary,
      monsters: monsterReport.monsters,
      classifiedTowerSummary: classifiedTowerReport.summary,
      classifiedTowers: classifiedTowerReport.towers,
      announcementAudit,
      commonFactComparison,
      commonFactDomainCoverage,
    };
  }

  private async readReadyArtifact(map: MapRecord): Promise<{
    manifest: MapArtifactManifest;
    profiles: InternalPlayerProfileDocument;
    evidence: ActualMapEvidenceDocument;
    monsters: FreshMonsterRepositoryDocument;
    announcement: UpdateAnnouncementDocument | null;
    commonFacts: CommonFactLayerDocument | null;
    sourceKnownFacts: CommonFactLayerDocument | null;
  }> {
    const manifest = asManifest(
      await readJson(artifactPath(map, 'manifest.json')),
    );
    const profiles = asProfiles(
      await readJson(
        artifactPath(map, 'player_profiles', 'player_profiles.json'),
      ),
    );
    const evidence = await this.readTowerDatabase(map);
    const monsters = asMonsterRepository(
      await readJson(
        artifactPath(map, 'monsters', 'monster_repository.json'),
      ),
    );
    const announcementValue = await readJson(
      artifactPath(map, 'announcements', 'update_announcement.json'),
    );
    const announcement = asAnnouncement(announcementValue);
    if (!manifest || !profiles || !monsters) {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        '地图尚未完成解析，不能进行正式对比',
      );
    }
    if (
      !isReadableParserVersion(manifest.parserVersion, this.dependencies.expectedParserVersion)
      || (this.dependencies.expectedProfileSchemaVersion !== undefined
        && manifest.profileSchemaVersion !== this.dependencies.expectedProfileSchemaVersion)
    ) {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        '解析工件版本已过期，请重新解析地图',
      );
    }
    if (!evidence) {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        '塔数据仓库缺失或校验失败，不能进行正式对比',
      );
    }
    if (
      manifest.mapId !== map.id ||
      manifest.mapSha256 !== map.fileHash ||
      profiles.map_sha256 !== map.fileHash ||
      evidence.map_sha256 !== map.fileHash ||
      monsters.mapSha256 !== map.fileHash ||
      (announcement !== null && announcement.mapSha256 !== map.fileHash)
    ) {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        '解析工件与登记地图不一致',
      );
    }
    if (manifest.snapshotIdentity && !snapshotExtractionIdentityMatches(manifest.snapshotIdentity, map.fileHash, currentSnapshotRules())&&!historicalSourceProjectionReadable(manifest.snapshotIdentity,map.fileHash,currentSnapshotRules())) {
      throw new ComparisonDataError(map.id, map.version || map.name, '解析规则已更新，请重新解析地图');
    }
    if (manifest.status !== 'ready' && manifest.status !== 'needs_review') {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        '地图解析数据尚不完整，暂时不能进行正式对比',
      );
    }
    if (manifest.completeness.towerInventory !== true) {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        '塔清单完整性检查未通过，不能将缺失对象作为正式变化进行对比',
      );
    }
    let commonFacts: CommonFactLayerDocument | null;
    try {
      commonFacts = await this.readCommonFacts(
        artifactPath(map),
        map.fileHash,
      );
    } catch (error) {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        `公共事实差异层校验失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (manifest.completeness.factCoverage && !commonFacts) {
      throw new ComparisonDataError(
        map.id,
        map.version || map.name,
        '地图声明具备公共事实差异层，但对应工件缺失',
      );
    }
    // Preserve historical reference integrity separately from the conservative
    // current interpretation. Source-only validation does not certify old facts.
    const sourceKnownFacts=commonFacts;
    if (!manifest.snapshotIdentity) {
      constrainLegacyEvidence(evidence);
      if (commonFacts) commonFacts = constrainLegacyFacts(commonFacts);
    }
    if (commonFacts) {
      const proofFacts = new Map(commonFacts.facts.filter(f => f.semanticProof
        && f.semanticProof.sourceSha256 === map.fileHash && f.semanticProof.evidenceId && f.semanticProof.scriptHash)
        .map(f => [`${f.subjectId}:${f.fieldPath}`, f]));
      for (const tower of [...evidence.hero_towers, ...evidence.growth_towers]) {
        for (const skill of tower.skills) {
          const proofs: NonNullable<typeof skill.semanticProofs> = {};
          for (const key of Object.keys(skill.fields)) {
            const fact = proofFacts.get(`skill:${tower.tower_key}:${skill.skill_key}:skill.comparison.${key}`);
            const proof = fact?.semanticProof?.operands['$'];
            if (proof) proofs[key] = proof;
          }
          skill.semanticProofs = proofs;
        }
      }
    }
    return { manifest, profiles, evidence, monsters, announcement, commonFacts, sourceKnownFacts };
  }

  private async readTowerDatabase(
    map: MapRecord,
  ): Promise<ActualMapEvidenceDocument | null> {
    const databaseRoot = artifactPath(map, 'tower_database');
    const index = asTowerDatabaseIndex(
      await readJson(path.join(databaseRoot, 'index.json')),
    );
    if (!index || index.map_sha256 !== map.fileHash) return null;

    const loadCategory = async (
      entries: TowerDatabaseIndexEntry[],
      category: 'hero' | 'growth',
    ) => {
      const towers: ActualTowerEvidence[] = [];
      const root = path.resolve(databaseRoot);
      for (const entry of entries) {
        if (
          typeof entry.tower_id !== 'string' ||
          typeof entry.path !== 'string' ||
          typeof entry.sha256 !== 'string'
        ) return null;
        const modulePath = path.resolve(databaseRoot, entry.path);
        if (!modulePath.startsWith(`${root}${path.sep}`)) return null;
        let serialized: string;
        try {
          serialized = await readFile(modulePath, 'utf8');
        } catch {
          return null;
        }
        const digest = createHash('sha256').update(serialized).digest('hex');
        if (digest !== entry.sha256) return null;
        let parsed: unknown;
        try {
          parsed = JSON.parse(serialized) as unknown;
        } catch {
          return null;
        }
        const module = asTowerDatabaseModule(parsed);
        if (
          !module ||
          module.map_sha256 !== map.fileHash ||
          module.category !== category ||
          module.tower.tower_id !== entry.tower_id
        ) return null;
        towers.push({
          tower_key: module.tower.tower_id,
          tower_name: module.tower.tower_name,
          fields: module.tower.actual_fields ?? {},
          skills: module.skills.map((skill) => ({
            skill_key: skill.skill_id,
            name: skill.name,
            fields: skill.comparison_fields,
            field_origins: skill.field_origins,
            field_lineage: skill.field_lineage,
            sources: skill.sources,
          })),
        });
      }
      return towers;
    };

    const heroTowers = await loadCategory(index.hero_towers, 'hero');
    const growthTowers = await loadCategory(index.growth_towers, 'growth');
    if (!heroTowers || !growthTowers) return null;
    return {
      schema_version: 1,
      map_sha256: index.map_sha256,
      hero_towers: heroTowers,
      growth_towers: growthTowers,
    };
  }
}
