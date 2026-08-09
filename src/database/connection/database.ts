import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  hasPendingMigrations,
  latestMigrationVersion,
  runMigrations,
} from '../migrations/migrate.js';
import { createMigrationBackup } from './migration-backup.js';

export function openDatabase(databasePath: string): DatabaseSync {
  const isFileDatabase = databasePath !== ':memory:';
  const hasExistingDatabase =
    isFileDatabase && existsSync(databasePath) && statSync(databasePath).size > 0;

  if (isFileDatabase) {
    mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const database = new DatabaseSync(databasePath, { timeout: 5_000 });
  try {
    database.exec('PRAGMA foreign_keys = ON;');
    database.exec('PRAGMA busy_timeout = 5000;');
    if (isFileDatabase) {
      database.exec('PRAGMA journal_mode = WAL;');
    }

    if (hasExistingDatabase && hasPendingMigrations(database)) {
      createMigrationBackup(database, databasePath, latestMigrationVersion);
    }

    runMigrations(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
