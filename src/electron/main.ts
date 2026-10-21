import type {} from '../shared/private-build.js';
import {MapReadinessCache} from '../modules/maps/services/map-readiness-cache.js';
import {RuntimeContractService} from '../modules/maps/services/runtime-contract-service.js';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';

import parserConfig from '../../config/map-parser.json' with { type: 'json' };
import type { BeastmasterLockService } from '../modules/beastmaster-skill-lock/services/beastmaster-lock-service.js';

import { openDatabase } from '../database/connection/database.js';
import { MapRepository } from '../modules/maps/repository/map-repository.js';
import { MapFileService } from '../modules/maps/services/map-file-service.js';
import { MapFileTimeBackfillService } from '../modules/maps/services/map-file-time-backfill-service.js';
import { MapVersionBackfillService } from '../modules/maps/services/map-version-backfill-service.js';
import { MapTowerCatalogSyncService } from '../modules/maps/services/map-tower-catalog-sync-service.js';
import { MapService } from '../modules/maps/services/map-service.js';
import { GrowthTowerRepository } from '../modules/growth-towers/repository/growth-tower-repository.js';
import { GrowthTowerService } from '../modules/growth-towers/services/growth-tower-service.js';
import { HeroTowerRepository } from '../modules/hero-towers/repository/hero-tower-repository.js';
import { HeroTowerService } from '../modules/hero-towers/services/hero-tower-service.js';
import {BackgroundProfileReader} from './background-profile-reader.js';
import {createTaskProcess} from './task-process.js';
import {artifactMaintenance} from './artifact-maintenance.js';
import {flushPerformanceEvents,performanceSpan} from '../modules/maps/services/performance-trace.js';
import { MapArtifactService } from '../modules/maps/services/map-artifact-service.js';
import { PythonMapArtifactRunner } from '../modules/maps/services/map-artifact-runner.js';
import { BackgroundComparisonService } from '../modules/comparison/services/background-comparison-service.js';
import { MonsterDataService } from '../modules/monsters/services/monster-data-service.js';
import { PetDataService } from '../modules/pets/services/pet-data-service.js';
import { ClassifiedTowerService } from '../modules/classified-towers/services/classified-tower-service.js';
import { BackupService } from '../modules/backup/services/backup-service.js';
import { registerComparisonIpc } from './ipc/comparison-ipc.js';
import { registerGrowthTowerIpc } from './ipc/growth-towers-ipc.js';
import { registerHeroTowerIpc } from './ipc/hero-towers-ipc.js';
import { registerMapIpc } from './ipc/maps-ipc.js';
import { registerMapArtifactsIpc } from './ipc/map-artifacts-ipc.js';
import { registerTowerPlayerProfilesIpc } from './ipc/tower-player-profiles-ipc.js';
import { registerMonsterIpc } from './ipc/monsters-ipc.js';
import { registerPetsIpc } from './ipc/pets-ipc.js';
import { registerClassifiedTowersIpc } from './ipc/classified-towers-ipc.js';
import { registerWindowControlsIpc } from './ipc/window-controls-ipc.js';
import { registerBackupIpc } from './ipc/backup-ipc.js';
import { DataMaintenance } from './data-maintenance.js';
import { MapDeletionService } from '../modules/maps/services/map-deletion-service.js';
import { drainValidationFingerprintWorkers } from '../modules/maps/services/validation-fingerprint.js';
import { createMapDialog } from './map-dialog.js';
import { createWindowOptions } from './window-options.js';
import { ensureAdministratorStartup } from './administrator-startup.js';
import { createRuntimeJsonlLogger } from './runtime-jsonl-logger.js';
import { prepareScreenshotRuntime } from './screenshot-runtime.js';
import { packagedUserProfile } from './runtime-profile.js';
import {
  captureAppScreenshot,
  parseScreenshotRequest,
  type ScreenshotRequest,
} from './app-screenshot.js';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let backgroundProfileReader:BackgroundProfileReader|null=null;
let database: ReturnType<typeof openDatabase> | null = null;
let parsingService:MapArtifactService|null=null;
let dataMaintenance:DataMaintenance|null=null;
let dataQuitPending=false;let dataQuitReady=false;
let comparisonService: BackgroundComparisonService | null = null;
let beastmasterLockService: BeastmasterLockService | null = null;
let beastmasterQuitPending = false;
let beastmasterQuitReady = false;
let drainBeastmasterLogs = async (): Promise<void> => {};
const screenshotMode = process.argv.includes('--capture-screenshot');
const screenshotProfile = screenshotMode
  ? path.join(os.tmpdir(), `green-circle-screenshot-${process.pid}`)
  : null;
// Opt-in local reader audit: use the existing QA profile before any database
// service starts, including when no main-process Inspector is attached.
const readerAuditProfile=process.argv.includes('--reader-audit')?process.env.GC_READER_AUDIT_PROFILE:undefined;
if(process.argv.includes('--reader-audit')) {
  if(!readerAuditProfile||!path.isAbsolute(readerAuditProfile)||path.basename(readerAuditProfile)!=='green-circle-map-manager-user-v1'
    ||!existsSync(path.join(readerAuditProfile,'app_data/database/green-circle.db')))throw new Error('Reader audit requires an existing isolated QA profile');
  app.setPath('userData',readerAuditProfile);app.setPath('sessionData',readerAuditProfile);
  void app.whenReady().then(()=>console.info('READER_AUDIT_RUNTIME '+JSON.stringify({versions:process.versions,userData:app.getPath('userData'),gpu:app.getGPUFeatureStatus()})));
}

if (screenshotMode) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('in-process-gpu');
}

if (app.isPackaged && !screenshotProfile && !readerAuditProfile) {
  const profile = packagedUserProfile(app.getPath('appData'));
  mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
}

if (screenshotProfile) {
  mkdirSync(screenshotProfile, { recursive: true });
  const screenshotSession = path.join(screenshotProfile, 'session');
  mkdirSync(screenshotSession, { recursive: true });
  app.setPath('userData', screenshotProfile);
  app.setPath('sessionData', screenshotSession);
}

function getRuntimeRoot(): string {
  if (screenshotProfile) return path.join(screenshotProfile, 'app_data');
  return app.isPackaged
    ? path.join(app.getPath('userData'), 'app_data')
    : path.join(process.cwd(), 'app_data');
}

function rebasePackagedMapPaths(repository: MapRepository, runtimeRoot: string): void {
  if (!app.isPackaged) return;
  for (const map of repository.listMaps('withArchived')) {
    const dataDirectory = path.join(runtimeRoot, 'maps', map.id);
    const sourceDirectory = path.join(dataDirectory, 'source');
    const previousName = map.repositoryFilePath
      ? path.basename(map.repositoryFilePath)
      : path.basename(map.filePath);
    let repositoryFilePath = path.join(sourceDirectory, previousName);
    if (!existsSync(repositoryFilePath) && existsSync(sourceDirectory)) {
      const sourceName = readdirSync(sourceDirectory).find((name) => /\.w3x$/i.test(name));
      repositoryFilePath = sourceName
        ? path.join(sourceDirectory, sourceName)
        : repositoryFilePath;
    }
    repository.updateStoragePaths(
      map.id,
      dataDirectory,
      existsSync(repositoryFilePath) ? repositoryFilePath : null,
    );
  }
}

async function createMainWindow(
  screenshotRequest: ScreenshotRequest | null = null,
): Promise<void> {
  mainWindow = new BrowserWindow(
    createWindowOptions(path.join(currentDirectory, 'preload.cjs')),
  );

  if (screenshotRequest?.width || screenshotRequest?.height) {
    const [currentWidth, currentHeight] = mainWindow.getSize();
    mainWindow.setSize(
      screenshotRequest.width ?? currentWidth,
      screenshotRequest.height ?? currentHeight,
    );
  }

  if (screenshotRequest) {
    mainWindow.show();
  } else {
    mainWindow.once('ready-to-show', () => mainWindow?.show());
  }

  const developmentUrl = process.env.VITE_DEV_SERVER_URL;
  if (developmentUrl) {
    const url = new URL(developmentUrl);
    if (screenshotRequest) {
      url.searchParams.set('captureRoute', screenshotRequest.route);
      if (screenshotRequest.theme) url.searchParams.set('captureTheme', screenshotRequest.theme);
    }
    await mainWindow.loadURL(url.toString());
  } else if (screenshotRequest) {
    const rendererPath = path.resolve(currentDirectory, '..', 'renderer', 'index.html');
    const rendererUrl = encodeURI(`file:///${rendererPath.split(path.sep).join('/')}`);
    const parameters = new URLSearchParams({ captureRoute: screenshotRequest.route });
    if (screenshotRequest.theme) parameters.set('captureTheme', screenshotRequest.theme);
    await mainWindow.loadURL(`${rendererUrl}?${parameters.toString()}`);
  } else {
    await mainWindow.loadFile(
      path.join(currentDirectory, '..', 'renderer', 'index.html'),
    );
  }
}

app.whenReady().then(async () => {
  try {
    if (!screenshotMode) {
      if (__GREEN_CIRCLE_PRIVATE_BUILD__ && !await ensureAdministratorStartup(app.isPackaged, app.getAppPath())) { app.quit(); return; }
      if (!app.requestSingleInstanceLock()) { app.quit(); return; }
      app.on('second-instance', () => {
        if (mainWindow?.isMinimized()) mainWindow.restore();
        mainWindow?.show(); mainWindow?.focus();
      });
    }
    const screenshotRequest = parseScreenshotRequest(process.argv, process.cwd());
    const runtimeRoot = getRuntimeRoot();
    if (screenshotProfile && !process.argv.includes('--capture-empty-runtime')) {
      prepareScreenshotRuntime(path.join(process.cwd(), 'app_data'), runtimeRoot);
    }
    database = openDatabase(path.join(runtimeRoot, 'database', 'green-circle.db'));
    const databasePath = path.join(runtimeRoot, 'database', 'green-circle.db');
    const repository = new MapRepository(database);
    rebasePackagedMapPaths(repository, runtimeRoot);
    const mapDeletionService = new MapDeletionService({ repository,
      mapsDirectory: path.join(runtimeRoot, 'maps'),
      comparisonCacheDirectory: path.join(runtimeRoot, 'cache', 'comparisons'),
      journalDirectory: path.join(runtimeRoot, '.map-deletions'),
      log: entry => console.error('[maps-delete]', entry),
    });
    // Resolve interrupted file moves before backfills or catalog sync can write.
    await mapDeletionService.recover();
    const fileService = new MapFileService(path.join(runtimeRoot, 'maps'));
    const fileTimeBackfill = await new MapFileTimeBackfillService({
      repository,
      inspectFile: (filePath) => fileService.inspect(filePath),
    }).run();
    if (fileTimeBackfill.failures.length > 0) {
      console.warn('[map-file-time-backfill]', fileTimeBackfill);
    }
    const mapVersionBackfill = await new MapVersionBackfillService({ repository }).run();
    if (mapVersionBackfill.failures.length > 0 || mapVersionBackfill.unresolved > 0) {
      console.warn('[map-version-backfill]', mapVersionBackfill);
    }
    const growthTowerRepository = new GrowthTowerRepository(database);
    const heroTowerRepository = new HeroTowerRepository(database);
    const towerCatalogSyncService = new MapTowerCatalogSyncService({
      database,
      maps: repository,
      heroes: heroTowerRepository,
      growth: growthTowerRepository,
      createId: randomUUID,
      now: () => new Date().toISOString(),
    });
    const towerCatalogSync = await towerCatalogSyncService.run();
    if (towerCatalogSync.failures.length > 0) {
      console.warn('[map-tower-catalog-sync]', towerCatalogSync);
    }
    const mapService = new MapService({
      repository,
      inspectFile: (filePath) => fileService.inspect(filePath),
      createDataDirectory: (mapId) => fileService.createDataDirectory(mapId),
      storeMapFile: (mapId, file) => fileService.storeMapFile(mapId, file),
      removeDataDirectory: (mapId) => fileService.removeDataDirectory(mapId),
      createId: randomUUID,
      now: () => new Date().toISOString(),
    });
    if (__GREEN_CIRCLE_PRIVATE_BUILD__) {
    const { default: beastmasterProfiles } = await import('../../config/beastmaster-verified-profiles.json', { with: { type: 'json' } });
    const { BeastmasterLockService } = await import('../modules/beastmaster-skill-lock/services/beastmaster-lock-service.js');
    const { registerBeastmasterSkillLockIpc } = await import('./ipc/beastmaster-skill-lock-ipc.js');
    const writeBeastmasterLog = createRuntimeJsonlLogger(
      path.join(runtimeRoot, 'logs', 'beastmaster-skill-lock.jsonl'), 'beastmaster-skill-lock');
    const pendingBeastmasterLogs = new Set<Promise<void>>();
    drainBeastmasterLogs = async () => { await Promise.all([...pendingBeastmasterLogs]); };
    const localTestMap = beastmasterProfiles.maps.find((map) => map.name === 'CURRENT_PLATFORM_TEST')!;
    const supportedMap = repository.listMaps('withArchived').find((map) => beastmasterProfiles.maps.some((profile) => profile.mapSha256 === map.fileHash));
    // Screenshot snapshots intentionally omit map archives and erase their paths.
    // Read the existing source only for version detection; config/logs stay isolated.
    const screenshotSourceDirectory = screenshotMode && supportedMap
      ? path.join(process.cwd(), 'app_data', 'maps', supportedMap.id, 'source') : null;
    const screenshotSourceName = screenshotSourceDirectory && existsSync(screenshotSourceDirectory)
      ? readdirSync(screenshotSourceDirectory).find((name) => /\.(w3x|w3m)$/i.test(name)) : null;
    beastmasterLockService = new BeastmasterLockService({
      runtimeRoot, programVersion: app.getVersion(),
      nativeDirectory: app.isPackaged ? path.join(process.resourcesPath, 'beastmaster') : path.join(process.cwd(), 'dist/native/beastmaster'),
      mapPath: existsSync(localTestMap.mapPath) ? localTestMap.mapPath : screenshotSourceDirectory && screenshotSourceName ? path.join(screenshotSourceDirectory, screenshotSourceName)
        : supportedMap ? supportedMap.repositoryFilePath ?? supportedMap.filePath : null,
      log: (entry) => {
        const pending = writeBeastmasterLog(entry).catch((error: unknown) => console.error('[beastmaster-log]', error));
        pendingBeastmasterLogs.add(pending);
        void pending.finally(() => pendingBeastmasterLogs.delete(pending));
      },
    });
    await beastmasterLockService.initialize();
    registerBeastmasterSkillLockIpc(ipcMain, beastmasterLockService);
    }
    const parserScriptPath = app.isPackaged
      ? undefined
      : path.join(screenshotMode&&process.env.GC_PROJECT_ROOT?process.env.GC_PROJECT_ROOT:process.cwd(), 'tools', 'parse_registered_map.py');
    const parserExecutable = app.isPackaged
      ? path.join(process.resourcesPath, 'parser', 'green-circle-parser.exe')
      : process.env.GREEN_CIRCLE_PYTHON ?? 'python';
    const writeComparisonLog = createRuntimeJsonlLogger(
      path.join(runtimeRoot, 'logs', 'comparison.jsonl'),
      'comparison',
    );
    const logComparison = (entry: Readonly<Record<string, unknown>>) => {
      void writeComparisonLog(entry).catch((error: unknown) => console.error('[comparison-log]', error));
    };
    const backgroundComparison = new BackgroundComparisonService({
      createWorker:createTaskProcess,
      resultCacheDirectory:path.join(runtimeRoot,'cache','comparisons'),
      repository,
      expectedParserVersion: parserConfig.parserVersion,
      expectedProfileSchemaVersion: parserConfig.profileSchemaVersion,
      workerUrl: pathToFileURL(path.join(currentDirectory, 'comparison-worker.js')),
      log: logComparison,
    });
    comparisonService = backgroundComparison;
    const readinessCache=new MapReadinessCache(pathToFileURL(path.join(currentDirectory,'comparison-worker.js')),{parserVersion:parserConfig.parserVersion,profileSchemaVersion:parserConfig.profileSchemaVersion},logComparison);
    const readinessControllers=new Map<string,Set<AbortController>>();
    const writeMapArtifactLog = createRuntimeJsonlLogger(
      path.join(runtimeRoot, 'logs', 'map-artifacts.jsonl'),
      'map-artifacts',
    );
    const logMapArtifact = (entry: unknown) => {
      const record = entry && typeof entry === 'object' && !Array.isArray(entry)
        ? entry as Readonly<Record<string, unknown>>
        : { message: String(entry) };
      console.error('[map-artifacts]', record);
      void writeMapArtifactLog(record).catch((error: unknown) => {
        console.error('[map-artifacts-log]', error);
      });
    };
    const writeBackupLog = createRuntimeJsonlLogger(
      path.join(runtimeRoot, 'logs', 'backup.jsonl'),
      'backup',
    );
    const logBackup = (entry: Readonly<Record<string, unknown>>) => {
      console.error('[backup]', entry);
      void writeBackupLog(entry).catch((error: unknown) => {
        console.error('[backup-log]', error);
      });
    };
    logMapArtifact({
      operation: 'configure',
      packaged: app.isPackaged,
      parserVersion: parserConfig.parserVersion,
      profileSchemaVersion: parserConfig.profileSchemaVersion,
      parserExecutable,
    });
    const runtimeContractService=new RuntimeContractService({createWorker:createTaskProcess,registryRoot:app.isPackaged?path.join(process.resourcesPath,'runtime-contracts'):path.join(screenshotMode&&process.env.GC_PROJECT_ROOT?process.env.GC_PROJECT_ROOT:process.cwd(),'config/runtime-contracts'),workerUrl:pathToFileURL(path.join(currentDirectory,'runtime-contract-worker.js'))});
    const mapArtifactService = new MapArtifactService({
      repository,
      runner: new PythonMapArtifactRunner({
        runMaintenance:(request,signal)=>artifactMaintenance(pathToFileURL(path.join(currentDirectory,'artifact-maintenance-worker.js')),request,signal),
        pythonExecutable: parserExecutable,
        scriptPath: parserScriptPath,
        runtimeRecipe:(sha)=>runtimeContractService.recipe(sha),
      }),
      parserVersion: parserConfig.parserVersion,
      profileSchemaVersion: parserConfig.profileSchemaVersion,
      log: logMapArtifact,
      onArtifactReady: async(map)=>{const endPrepare=performanceSpan('parser.runtime_contract');await runtimeContractService.prepare(map);endPrepare();const endSync=performanceSpan('parser.catalog_sync');await towerCatalogSyncService.syncMap(map);endSync();},
      additionalTaskStatus:(mapId)=>runtimeContractService.getTaskStatus(mapId),
      cancelAdditionalTask:(mapId)=>{const runtime=runtimeContractService.cancel(mapId),controllers=readinessControllers.get(mapId);for(const controller of controllers??[])controller.abort();return runtime||Boolean(controllers?.size);},
      validateReadyArtifact: async(map) => {
        const controller=new AbortController(),controllers=readinessControllers.get(map.id)??new Set<AbortController>();controllers.add(controller);readinessControllers.set(map.id,controllers);
        try{await readinessCache.validate(map,()=>backgroundComparison.assertMapReadyForComparison(map,controller.signal),controller.signal);}
        finally{controllers.delete(controller);if(!controllers.size)readinessControllers.delete(map.id);}
      },
    });
    parsingService=mapArtifactService;
    const monsterDataService = new MonsterDataService(repository);
    const petDataService = new PetDataService(repository);
    const classifiedTowerService = new ClassifiedTowerService(repository);
    const backupService = new BackupService({
      database,
      databasePath,
      mapsDirectory: path.join(runtimeRoot, 'maps'),
      backupsDirectory: path.join(runtimeRoot, 'backups'),
    });
    const growthTowerService = new GrowthTowerService({
      repository: growthTowerRepository,
      createId: randomUUID,
      now: () => new Date().toISOString(),
    });
    const heroTowerService = new HeroTowerService({
      repository: heroTowerRepository,
      createId: randomUUID,
      now: () => new Date().toISOString(),
    });
    dataMaintenance = new DataMaintenance(async () => {
      await mapArtifactService.waitForIdle();
      await backgroundComparison.waitForIdle();
      await drainValidationFingerprintWorkers();
    });
    const dataIpc = dataMaintenance.guardIpc(ipcMain);
    registerMapIpc({
      ipc: dataIpc,
      mapService,
      dialog: createMapDialog(),
      mapArtifactService,
      deletion: {
        ipc: ipcMain, maintenance: dataMaintenance, service: mapDeletionService,
        cancelTarget: mapId => {
          if (repository.getById(mapId, 'withArchived')) mapArtifactService.cancel(mapId);
          backgroundComparison.cancelForMap(mapId);
          for (const controller of readinessControllers.get(mapId) ?? []) controller.abort();
        },
        forgetMap: mapId => mapService.forgetDeletedMap(mapId),
      },
      log: (entry) => logMapArtifact({ source: 'maps', ...entry }),
    });
    registerMapArtifactsIpc({
      ipc: dataIpc,
      service: mapArtifactService,
      log: (entry) => logMapArtifact({ source: 'map-artifacts-ipc', ...entry }),
    });
    registerComparisonIpc({
      ipc: dataIpc,
      service: backgroundComparison,
      log: logComparison,
    });
    registerMonsterIpc({
      ipc: dataIpc,
      service: monsterDataService,
      log: (entry) => console.error('[monsters-ipc]', entry),
    });
    registerPetsIpc({
      ipc: dataIpc,
      service: petDataService,
      log: (entry) => console.error('[pets-ipc]', entry),
    });
    registerClassifiedTowersIpc({
      ipc: dataIpc,
      service: classifiedTowerService,
      log: (entry) => console.error('[classified-towers-ipc]', entry),
    });
    registerBackupIpc({
      ipc: ipcMain,
      service: backupService,
      maintenance: dataMaintenance,
      settleMapDeletions: () => mapDeletionService.recover(),
      closeDatabase: async () => {
        await backgroundComparison.dispose();
        await backgroundProfileReader?.dispose();
        database?.exec('PRAGMA wal_checkpoint(TRUNCATE);');
        database?.close();
        database = null;
      },
      restartApplication: () => {
        setTimeout(() => {
          app.relaunch();
          app.exit(0);
        }, 400);
      },
      log: logBackup,
    });
    registerWindowControlsIpc({
      ipc: ipcMain,
      resolveWindow: (event) =>
        BrowserWindow.fromWebContents((event as IpcMainInvokeEvent).sender),
    });
    registerGrowthTowerIpc({ ipc: dataIpc, service: growthTowerService });
    registerHeroTowerIpc({ ipc: dataIpc, service: heroTowerService });
    registerTowerPlayerProfilesIpc({
      ipc: dataIpc,
      reader: backgroundProfileReader=new BackgroundProfileReader(repository,pathToFileURL(path.join(currentDirectory,'tower-profile-worker.js'))),
      log: (entry) => console.error('[tower-player-profiles]', entry),
    });
    await createMainWindow(screenshotRequest);
    mainWindow?.on('unresponsive', () => logComparison({ event: 'window-unresponsive' }));
    mainWindow?.on('responsive', () => logComparison({ event: 'window-responsive' }));
    mainWindow?.webContents.on('render-process-gone', (_event, details) => {
      logComparison({ event: 'renderer-exited', reason: details.reason, exitCode: details.exitCode });
    });
    if (screenshotRequest && mainWindow) {
      const result = await captureAppScreenshot(mainWindow, screenshotRequest);
      console.log(JSON.stringify({ screenshot: screenshotRequest.outputPath, ...result }));
      if(!process.argv.includes('--capture-keep-open'))app.quit();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (screenshotMode) {
      console.error(`[app-screenshot] ${message}`);
      database?.close();
      database = null;
      app.exit(1);
      return;
    } else {
      dialog.showErrorBox('程序启动失败', message);
    }
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void createMainWindow(null);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', (event) => {
  if (beastmasterLockService && !beastmasterQuitReady) {
    event.preventDefault();
    if (!beastmasterQuitPending) {
      beastmasterQuitPending = true;
      void beastmasterLockService.dispose().then(() => drainBeastmasterLogs()).finally(() => { beastmasterQuitReady = true; app.quit(); });
    }
    return;
  }
  if(!dataQuitReady&&(parsingService||comparisonService)){
    event.preventDefault();
    if(!dataQuitPending){
      dataQuitPending=true;
      const stopTasks=async()=>{await Promise.allSettled([parsingService?.dispose(),comparisonService?.dispose(),backgroundProfileReader?.dispose()]);};
      void (dataMaintenance ? dataMaintenance.shutdown(stopTasks) : stopTasks()).then(async()=>{
        await flushPerformanceEvents();parsingService=null;comparisonService=null;backgroundProfileReader=null;dataQuitReady=true;app.quit();
      }).catch(error=>{dataQuitPending=false;console.error('[data-shutdown]',error);});
    }
    return;
  }
  comparisonService = null;
  database?.close();
  database = null;
});
