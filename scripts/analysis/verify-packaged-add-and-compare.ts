import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

import { openDatabase } from '../../src/database/connection/database.js';
import { BackupService } from '../../src/modules/backup/services/backup-service.js';
import { ClassifiedTowerService } from '../../src/modules/classified-towers/services/classified-tower-service.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
import { GrowthTowerRepository } from '../../src/modules/growth-towers/repository/growth-tower-repository.js';
import { HeroTowerRepository } from '../../src/modules/hero-towers/repository/hero-tower-repository.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { MapArtifactService } from '../../src/modules/maps/services/map-artifact-service.js';
import {readFile as readCoverageFile} from '../../src/modules/maps/services/coverage-storage.js';
import { PythonMapArtifactRunner } from '../../src/modules/maps/services/map-artifact-runner.js';
import { refreshPackagedMapArtifacts } from '../../src/modules/maps/services/packaged-artifact-refresh-service.js';
import { MapFileService } from '../../src/modules/maps/services/map-file-service.js';
import { MapService } from '../../src/modules/maps/services/map-service.js';
import { MapTowerCatalogSyncService } from '../../src/modules/maps/services/map-tower-catalog-sync-service.js';
import { synchronizePackagedBaseline } from '../../src/modules/maps/services/packaged-map-role-service.js';

async function verifySourceInventory(map: { dataDirectory: string }): Promise<Record<string, number>> {
  const coverage = path.join(map.dataDirectory, 'artifacts', 'coverage');
  const pointer = JSON.parse(await readCoverageFile(path.join(coverage, 'manifest.json'), 'utf8')) as { coverageRunId: string };
  if (!/^[a-zA-Z0-9_.-]+$/u.test(pointer.coverageRunId) || ['.', '..'].includes(pointer.coverageRunId)) {
    throw new Error('解析来源收据路径无效');
  }
  const inventory = JSON.parse(await readCoverageFile(path.join(coverage, 'runs', pointer.coverageRunId, 'source_inventory.json'), 'utf8')) as { members: Array<{ readStatus: string }> };
  const members = inventory.members;
  if (!Array.isArray(members) || members.length === 0) throw new Error('解析来源清单缺失');
  const sourceFailures = members.filter(m => m.readStatus === 'read_failed').length;
  const legalEmptyMembers = members.filter(m => m.readStatus === 'read_ok_empty').length;
  if (sourceFailures !== 0 || legalEmptyMembers !== 36) throw new Error('真实来源失败或合法空成员收据不符合验收');
  return { members: members.length, sourceFailures, legalEmptyMembers };
}

async function verifyKnownGoodComparison(
  projectRoot: string,
  parserVersion: string,
  profileSchemaVersion: number,
): Promise<Record<string, unknown>> {
  const database = new DatabaseSync(
    path.join(projectRoot, 'app_data', 'database', 'green-circle.db'),
    { readOnly: true },
  );
  try {
    const repository = new MapRepository(database);
    const maps = repository.listUserMaps('withArchived');
    const baseline = maps.filter((map) => map.version === 'V8.8.2');
    const current = maps.filter((map) => map.version === 'V9.0.1');
    if (baseline.length !== 1 || current.length !== 1) {
      throw new Error('正式只读数据中 Known-Good 版本必须各有且仅有一张地图');
    }
    const report = await new ComparisonService({
      repository,
      expectedParserVersion: parserVersion,
      expectedProfileSchemaVersion: profileSchemaVersion,
    }).compare({ baselineMapId: baseline[0]!.id, currentMapId: current[0]!.id });
    const commonFacts = report.commonFactComparison;
    const domains = report.commonFactDomainCoverage;
    // Release validates extracted artifacts; the frozen contract retains unknown original-map regions.
    if (
      !commonFacts
      || commonFacts.availability !== 'complete'
      || !commonFacts.knownCoverage?.runtimeArtifactCoverageComplete
      || commonFacts.knownCoverage.coverageRegressions !== 0
      || commonFacts.summary.unresolvedArtifacts !== 0
      || commonFacts.summary.legacySemanticChanges !== 726
      || !domains
      || domains.availability !== 'complete'
      || domains.summary.unassigned !== 0
    ) {
      throw new Error(
        `打包 Comparison Known-Good 不符合 V8.8.2 → V9.0.1 基线：semanticChanges=${commonFacts?.summary.semanticChanges ?? 'missing'}`,
      );
    }
    return {
      baselineVersion: baseline[0]!.version,
      currentVersion: current[0]!.version,
      semanticChanges: commonFacts.summary.semanticChanges,
      legacySemanticChanges: commonFacts.summary.legacySemanticChanges,
      rawChanges: commonFacts.summary.rawChanges,
      coverageComplete: commonFacts.coverageComplete,
      knownCoverage: commonFacts.knownCoverage,
      reviewIssues: commonFacts.issues,
      unassignedDomains: domains.summary.unassigned,
    };
  } finally {
    database.close();
  }
}

async function findPackagedRoot(projectRoot: string): Promise<string> {
  const configuredRoot = process.env.GREEN_CIRCLE_PACKAGED_ROOT;
  if (configuredRoot) return path.resolve(configuredRoot);
  const releaseRoot = path.join(projectRoot, '.packaging', 'release');
  const candidates = await Promise.all(
    (await readdir(releaseRoot))
      .filter((name) => name.endsWith('Windows-x64'))
      .map(async (name) => ({
        name,
        modifiedAt: (await stat(path.join(releaseRoot, name))).mtimeMs,
      })),
  );
  const latest = candidates.sort((left, right) => right.modifiedAt - left.modifiedAt)[0];
  if (!latest) throw new Error('没有找到打包版目录');
  return path.join(releaseRoot, latest.name);
}

async function main(): Promise<void> {
  const projectRoot = process.cwd();
  const packagedRoot = await findPackagedRoot(projectRoot);
  const seedRoot = path.join(packagedRoot, 'resources', 'seed-app-data');
  const parserExecutable = path.join(packagedRoot, 'resources', 'parser', 'green-circle-parser.exe');
  const externalMapPath = process.env.GREEN_CIRCLE_PACKAGE_VERIFY_MAP;
  if (!externalMapPath) throw new Error('缺少朋友版真实添加验收地图');
  const parserConfig = JSON.parse(
    await readFile(path.join(projectRoot, 'config', 'map-parser.json'), 'utf8'),
  ) as { parserVersion: string; profileSchemaVersion: number };
  const knownGoodComparison = await verifyKnownGoodComparison(
    projectRoot,
    parserConfig.parserVersion,
    parserConfig.profileSchemaVersion,
  );
  const bundledManifest = JSON.parse(
    await readFile(path.join(seedRoot, 'bundled-maps.json'), 'utf8'),
  ) as { baselineMapId: string; baselineHash: string; bundledMapIds: string[] };
  const lifecycleCli = path.join(projectRoot, 'tools', 'storage_lifecycle.py');
  const invokeLifecycle = (args: string[]) => {
    const result = spawnSync('python', [lifecycleCli, '--project-root', projectRoot, ...args], { encoding: 'utf8' });
    if (result.status !== 0) throw new Error(result.stderr || `storage lifecycle exited ${result.status}`);
    return result.stdout ? JSON.parse(result.stdout) as Record<string, string> : null;
  };
  const workspace = invokeLifecycle(['begin', '--id', `pv-${randomUUID().slice(0, 4)}`, '--purpose', 'verify packaged add-map and comparison runtime']);
  if (!workspace?.workspaceId) throw new Error('无法建立朋友版验收 workspace');
  const temporaryRoot = path.join(projectRoot, '.packaging', 'work', 'managed', workspace.workspaceId, 'data');
  const runtimeRoot = path.join(temporaryRoot, 'a');
  const databasePath = path.join(runtimeRoot, 'database', 'green-circle.db');
  const mapsRoot = path.join(runtimeRoot, 'maps');

  let workspaceSucceeded = false;
  try {
    await cp(seedRoot, runtimeRoot, { recursive: true });
    const baselineMapId = bundledManifest.baselineMapId;
    const upgradeManifestPath = path.join(
      runtimeRoot, 'maps', baselineMapId, 'artifacts', 'manifest.json',
    );
    const legacyManifest = JSON.parse(await readFile(upgradeManifestPath, 'utf8')) as {
      parserVersion: string;
    };
    legacyManifest.parserVersion = 'legacy-test';
    await writeFile(upgradeManifestPath, JSON.stringify(legacyManifest), 'utf8');
    const refreshReport = await refreshPackagedMapArtifacts({
      runtimeRoot,
      seedRoot,
      parserVersion: parserConfig.parserVersion,
      profileSchemaVersion: parserConfig.profileSchemaVersion,
    });
    if (!refreshReport.refreshed.includes(baselineMapId) || refreshReport.failed.length > 0) {
      throw new Error('朋友版旧解析缓存自动升级验收失败');
    }

    const legacyRuntimeRoot = path.join(temporaryRoot, 'legacy-app-data');
    const legacyDatabasePath = path.join(legacyRuntimeRoot, 'database', 'green-circle.db');
    const legacySourceDatabase = process.env.GREEN_CIRCLE_PACKAGE_LEGACY_DB ??
      path.join(projectRoot, 'app_data', 'database', 'green-circle.db');
    await mkdir(path.dirname(legacyDatabasePath), { recursive: true });
    await cp(legacySourceDatabase, legacyDatabasePath);
    const legacyDatabase = openDatabase(legacyDatabasePath);
    let legacyUpgradeResult: { visibleMaps: number; internalMaps: number; duplicateReleased: boolean };
    try {
      const legacyRepository = new MapRepository(legacyDatabase);
      await synchronizePackagedBaseline({
        database: legacyDatabase,
        repository: legacyRepository,
        runtimeRoot: legacyRuntimeRoot,
        seedRoot,
      });
      const legacyMapService = new MapService({
        repository: legacyRepository,
        inspectFile: (filePath) => new MapFileService(
          path.join(legacyRuntimeRoot, 'maps'),
        ).inspect(filePath),
        createDataDirectory: async () => '',
        storeMapFile: async () => '',
        removeDataDirectory: async () => undefined,
        createId: randomUUID,
        now: () => new Date().toISOString(),
      });
      const legacyPreview = await legacyMapService.prepareMap(externalMapPath);
      const duplicateReleased = legacyPreview.status !== 'duplicate' &&
        legacyPreview.status !== 'archived-duplicate';
      const remainingBundledHistory = legacyRepository.getByIds(
        bundledManifest.bundledMapIds.filter((mapId) => mapId !== baselineMapId),
        'withArchived',
      ).size;
      const internalMaps = legacyRepository.listInternalMaps().length;
      const equivalentUserBaseline = legacyRepository.findByHash(
        bundledManifest.baselineHash,
      );
      legacyUpgradeResult = {
        visibleMaps: legacyRepository.listUserMaps().length,
        internalMaps,
        duplicateReleased,
      };
      if (
        remainingBundledHistory !== 0 ||
        internalMaps > 1 ||
        (internalMaps === 0 && (equivalentUserBaseline?.dataRole ?? 'user') !== 'user') ||
        !legacyUpgradeResult.duplicateReleased
      ) throw new Error('旧朋友版历史地图清理或同哈希重新添加验收失败');
    } finally {
      legacyDatabase.close();
    }

    let database = openDatabase(databasePath);
    let databaseClosed = false;
    try {
      const repository = new MapRepository(database);
      const baseline = repository.getById(baselineMapId, 'withArchived');
      if (!baseline || baseline.dataRole !== 'baseline') {
        throw new Error('朋友版内置数据基座身份错误');
      }
      repository.updateStoragePaths(
        baseline.id,
        path.join(mapsRoot, baseline.id),
        null,
      );
      const fileService = new MapFileService(mapsRoot);
      const mapService = new MapService({
        repository,
        inspectFile: (filePath) => fileService.inspect(filePath),
        createDataDirectory: (mapId) => fileService.createDataDirectory(mapId),
        storeMapFile: (mapId, file) => fileService.storeMapFile(mapId, file),
        removeDataDirectory: (mapId) => fileService.removeDataDirectory(mapId),
        createId: randomUUID,
        now: () => new Date().toISOString(),
      });
      if (mapService.listMaps().length !== 0 || mapService.listDataMaps()[0]?.id !== baseline.id) {
        throw new Error('朋友版初始地图库不是空库或数据基座不可读');
      }

      const preview = await mapService.prepareMap(externalMapPath);
      const added = await mapService.confirmMap({
        pendingId: preview.pendingId,
        mode: preview.existingSeriesId ? 'new-version' : 'new-map',
        version: preview.file.name,
      });
      const catalogSync = new MapTowerCatalogSyncService({
        database,
        maps: repository,
        heroes: new HeroTowerRepository(database),
        growth: new GrowthTowerRepository(database),
        createId: randomUUID,
        now: () => new Date().toISOString(),
      });
      const comparison = new ComparisonService({
        repository,
        expectedParserVersion: parserConfig.parserVersion,
        expectedProfileSchemaVersion: parserConfig.profileSchemaVersion,
      });
      const artifactService = new MapArtifactService({
        repository,
        runner: new PythonMapArtifactRunner({ pythonExecutable: parserExecutable }),
        parserVersion: parserConfig.parserVersion,
        profileSchemaVersion: parserConfig.profileSchemaVersion,
        log: (entry) => console.error('[artifact]', entry),
        onArtifactReady: (map) => catalogSync.syncMap(map).then(() => undefined),
        validateReadyArtifact: (map) => comparison.assertMapReadyForComparison(map),
      });
      const parseResult = await artifactService.ensureParsed(added.id, true);
      const report = await comparison.compare({
        baselineMapId: baseline.id,
        currentMapId: added.id,
      });
      const commonFacts = report.commonFactComparison;
      const commonDomains = report.commonFactDomainCoverage;
      const parsedSourceReceipts = await Promise.all([{ dataDirectory: path.join(mapsRoot, baseline.id) }, added].map(verifySourceInventory));
      const unexplainedArtifacts = commonFacts?.artifacts.filter(
        (artifact) => artifact.kind !== 'unchanged' && artifact.semanticChangeCount === 0,
      ) ?? [];
      if (
        !commonFacts
        || commonFacts.availability !== 'complete'
        || !commonFacts.knownCoverage?.runtimeArtifactCoverageComplete
        || commonFacts.knowledgeEvents?.some(event => event.gameplayDirection !== 'unknown')
        || commonFacts.summary.unresolvedArtifacts !== 0
        || !commonDomains
        || commonDomains.availability !== 'complete'
        || commonDomains.summary.unassigned !== 0
      ) throw new Error('朋友版公共事实层、变化解释或领域归属验收失败');
      const options = await comparison.listComparableMaps();
      const statuses = await artifactService.listStatuses();
      const classified = await new ClassifiedTowerService(repository).getComparableMapData(added.id);
      if (
        mapService.listMaps().map((map) => map.id).join(',') !== added.id ||
        options.filter((map) => map.isInternalBaseline).length !== 1 ||
        options.filter((map) => !map.isInternalBaseline).length !== 1 ||
        statuses.map((status) => status.mapId).join(',') !== added.id
      ) throw new Error('朋友版基座与用户地图库隔离验收失败');

      const artifactManifestPath = path.join(
        mapsRoot,
        added.id,
        'artifacts',
        'manifest.json',
      );
      const artifactManifestBeforeBackup = await readFile(artifactManifestPath, 'utf8');
      const backupService = new BackupService({
        database,
        databasePath,
        mapsDirectory: mapsRoot,
        backupsDirectory: path.join(runtimeRoot, 'backups'),
      });
      const restoreBackup = await backupService.create();
      const disposableBackup = await backupService.create();
      await backupService.delete(disposableBackup.id);
      const afterDelete = await backupService.list();
      if (
        afterDelete.issues.length > 0 ||
        afterDelete.backups.some((backup) => backup.id === disposableBackup.id) ||
        !afterDelete.backups.some((backup) => backup.id === restoreBackup.id)
      ) throw new Error('朋友版备份删除生命周期验收失败');

      await mapService.archiveMap(added.id, true);
      await writeFile(artifactManifestPath, '{"tampered":true}', 'utf8');
      const stagedRestore = await backupService.stageRestore(restoreBackup.id);
      database.close();
      databaseClosed = true;
      const restoreResult = await backupService.applyStagedRestore(stagedRestore);
      database = openDatabase(databasePath);
      databaseClosed = false;

      const restoredRepository = new MapRepository(database);
      const restoredMap = restoredRepository.getById(added.id);
      const restoredArtifactManifest = await readFile(artifactManifestPath, 'utf8');
      const restoredComparison = new ComparisonService({
        repository: restoredRepository,
        expectedParserVersion: parserConfig.parserVersion,
        expectedProfileSchemaVersion: parserConfig.profileSchemaVersion,
      });
      const restoredReport = await restoredComparison.compare({
        baselineMapId: baseline.id,
        currentMapId: added.id,
      });
      const integrity = database.prepare('PRAGMA integrity_check').get() as {
        integrity_check?: string;
      };
      if (
        !restoredMap ||
        restoredMap.deletedAt !== null ||
        restoredArtifactManifest !== artifactManifestBeforeBackup ||
        JSON.stringify(restoredReport.summary) !== JSON.stringify(report.summary) ||
        JSON.stringify(restoredReport.commonFactComparison?.summary) !==
          JSON.stringify(commonFacts.summary) ||
        JSON.stringify(restoredReport.commonFactDomainCoverage?.summary) !==
          JSON.stringify(commonDomains.summary) ||
        integrity.integrity_check !== 'ok' ||
        database.prepare('PRAGMA foreign_key_check').all().length > 0 ||
        restoreResult.restoredBackupId !== restoreBackup.id ||
        !restoreResult.rescueBackupId
      ) throw new Error('朋友版备份恢复后的数据库、地图工件或对比结果不一致');

      console.log(JSON.stringify({
        workspaceId: workspace.workspaceId,
        workspaceKind: 'TEMP',
        packagedRoot,
        baselineVersion: baseline.version,
        addedMapId: added.id,
        addedMapHash: added.fileHash,
        visibleUserMapCount: restoredRepository.listUserMaps().length,
        internalBaselineCount: options.filter((map) => map.isInternalBaseline).length,
        parseStatus: parseResult.status,
        parseCounts: parseResult.counts,
        classifiedTowerCount: classified.summary.displayTowerCount,
        comparisonSummary: report.summary,
        monsterSummary: report.monsterSummary,
        classifiedTowerSummary: report.classifiedTowerSummary,
        commonFactSummary: commonFacts.summary,
        knownCoverage: commonFacts.knownCoverage,
        originalMapCoverageComplete: commonFacts.coverageComplete,
        reviewIssues: commonFacts.issues,
        parsedSourceReceipts,
        commonFactDomainSummary: commonDomains.summary,
        freshParsedMapUnexplainedArtifactCount: unexplainedArtifacts.length,
        knownGoodComparison,
        packagedArtifactRefresh: refreshReport,
        legacyUpgrade: legacyUpgradeResult,
        backupLifecycle: {
          createdBackupId: restoreBackup.id,
          deletedBackupId: disposableBackup.id,
          restoredBackupId: restoreResult.restoredBackupId,
          rescueBackupId: restoreResult.rescueBackupId,
          restoredMapId: restoredMap.id,
          databaseIntegrity: integrity.integrity_check,
        },
      }, null, 2));
    } finally {
      if (!databaseClosed) database.close();
    }
    workspaceSucceeded = true;
  } catch (error) {
    console.error('[packaged-add-and-compare-failed]', JSON.stringify({
      workspaceId: workspace.workspaceId,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    }));
    process.exitCode = 1;
  } finally {
    invokeLifecycle(['finish', '--id', workspace.workspaceId,
      '--state', workspaceSucceeded ? 'success' : 'failure']);
  }
}

await main();
