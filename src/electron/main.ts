import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';

import parserConfig from '../../config/map-parser.json' with { type: 'json' };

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
import { TowerPlayerProfileReader } from '../modules/tower-player-profiles/services/tower-player-profile-reader.js';
import { MapArtifactService } from '../modules/maps/services/map-artifact-service.js';
import { PythonMapArtifactRunner } from '../modules/maps/services/map-artifact-runner.js';
import { refreshPackagedMapArtifacts } from '../modules/maps/services/packaged-artifact-refresh-service.js';
import { synchronizePackagedBaseline } from '../modules/maps/services/packaged-map-role-service.js';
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
import { createMapDialog } from './map-dialog.js';
import { createWindowOptions } from './window-options.js';
import { createRuntimeJsonlLogger } from './runtime-jsonl-logger.js';
import { prepareScreenshotRuntime } from './screenshot-runtime.js';
import {
  captureAppScreenshot,
  parseScreenshotRequest,
  type ScreenshotRequest,
} from './app-screenshot.js';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let database: ReturnType<typeof openDatabase> | null = null;
let comparisonService: BackgroundComparisonService | null = null;
const screenshotMode = process.argv.includes('--capture-screenshot');
const screenshotProfile = screenshotMode
  ? path.join(os.tmpdir(), `green-circle-screenshot-${process.pid}`)
  : null;

if (screenshotMode) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('in-process-gpu');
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

function initializePackagedData(runtimeRoot: string): void {
  if (!app.isPackaged) return;
  const databasePath = path.join(runtimeRoot, 'database', 'green-circle.db');
  if (existsSync(databasePath)) return;

  const seedRoot = path.join(process.resourcesPath, 'seed-app-data');
  if (!existsSync(seedRoot)) return;
  mkdirSync(runtimeRoot, { recursive: true });
  cpSync(seedRoot, runtimeRoot, { recursive: true, errorOnExist: false });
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
    const screenshotRequest = parseScreenshotRequest(process.argv, process.cwd());
    const runtimeRoot = getRuntimeRoot();
    if (screenshotProfile) {
      prepareScreenshotRuntime(path.join(process.cwd(), 'app_data'), runtimeRoot);
    } else {
      initializePackagedData(runtimeRoot);
    }
    database = openDatabase(path.join(runtimeRoot, 'database', 'green-circle.db'));
    const databasePath = path.join(runtimeRoot, 'database', 'green-circle.db');
    const repository = new MapRepository(database);
    if (app.isPackaged) {
      const seedRoot = path.join(
        process.resourcesPath,
        'seed-app-data',
      );
      if (existsSync(path.join(seedRoot, 'bundled-maps.json'))) {
        await synchronizePackagedBaseline({
          database,
          repository,
          runtimeRoot,
          seedRoot,
        });
        const packagedArtifactRefresh = await refreshPackagedMapArtifacts({
          runtimeRoot,
          seedRoot,
          parserVersion: parserConfig.parserVersion,
          profileSchemaVersion: parserConfig.profileSchemaVersion,
          log: (entry) => console.info('[packaged-artifact-refresh]', entry),
        });
        if (packagedArtifactRefresh.failed.length > 0) {
          console.warn('[packaged-artifact-refresh]', packagedArtifactRefresh);
        }
      }
    }
    rebasePackagedMapPaths(repository, runtimeRoot);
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
    const parserScriptPath = app.isPackaged
      ? undefined
      : path.join(process.cwd(), 'tools', 'parse_registered_map.py');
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
      repository,
      expectedParserVersion: parserConfig.parserVersion,
      expectedProfileSchemaVersion: parserConfig.profileSchemaVersion,
      workerUrl: pathToFileURL(path.join(currentDirectory, 'comparison-worker.js')),
      log: logComparison,
    });
    comparisonService = backgroundComparison;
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
    const mapArtifactService = new MapArtifactService({
      repository,
      runner: new PythonMapArtifactRunner({
        pythonExecutable: parserExecutable,
        scriptPath: parserScriptPath,
      }),
      parserVersion: parserConfig.parserVersion,
      profileSchemaVersion: parserConfig.profileSchemaVersion,
      log: logMapArtifact,
      onArtifactReady: (map) => towerCatalogSyncService.syncMap(map).then(() => undefined),
      validateReadyArtifact: (map) =>
        backgroundComparison.assertMapReadyForComparison(map),
    });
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
    registerMapIpc({
      ipc: ipcMain,
      mapService,
      dialog: createMapDialog(),
      mapArtifactService,
      log: (entry) => logMapArtifact({ source: 'maps', ...entry }),
    });
    registerMapArtifactsIpc({
      ipc: ipcMain,
      service: mapArtifactService,
      log: (entry) => logMapArtifact({ source: 'map-artifacts-ipc', ...entry }),
    });
    registerComparisonIpc({
      ipc: ipcMain,
      service: backgroundComparison,
      log: logComparison,
    });
    registerMonsterIpc({
      ipc: ipcMain,
      service: monsterDataService,
      log: (entry) => console.error('[monsters-ipc]', entry),
    });
    registerPetsIpc({
      ipc: ipcMain,
      service: petDataService,
      log: (entry) => console.error('[pets-ipc]', entry),
    });
    registerClassifiedTowersIpc({
      ipc: ipcMain,
      service: classifiedTowerService,
      log: (entry) => console.error('[classified-towers-ipc]', entry),
    });
    registerBackupIpc({
      ipc: ipcMain,
      service: backupService,
      closeDatabase: async () => {
        await backgroundComparison.dispose();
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
    registerGrowthTowerIpc({ ipc: ipcMain, service: growthTowerService });
    registerHeroTowerIpc({ ipc: ipcMain, service: heroTowerService });
    registerTowerPlayerProfilesIpc({
      ipc: ipcMain,
      reader: new TowerPlayerProfileReader(repository),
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
      app.quit();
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

app.on('before-quit', () => {
  void comparisonService?.dispose();
  comparisonService = null;
  database?.close();
  database = null;
});
