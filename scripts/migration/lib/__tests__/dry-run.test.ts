import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { openDatabase } from '../../../../src/database/connection/database.js';
import { createMigrationPreview } from '../dry-run.js';
import type { LegacyAnalysis } from '../types.js';

describe('旧数据迁移 dry-run', () => {
  it('只读取数据库并正确计算新增与跳过数量', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'green-circle-dry-run-'));
    const databasePath = path.join(directory, 'test.db');
    const database = openDatabase(databasePath);
    database.prepare('INSERT INTO map_series VALUES (?, ?, ?, ?)').run('series-1', '地图', 'now', 'now');
    database.prepare(`
      INSERT INTO maps (
        id, series_id, name, version, file_path, file_hash, file_size,
        data_directory, created_at, updated_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'map-1', 'series-1', '地图', 'v1', 'map.w3x', 'hash-1', 1, 'data', 'now', 'now', '',
    );
    database.close();

    const analysis: LegacyAnalysis = {
      sourceVersion: 'v1',
      sourceFileHash: 'hash-1',
      sourceMap: 'map.w3x',
      files: [],
      candidates: [
        {
          category: 'growth', sourceFile: 'growth.json', sourceIndex: 0, sourceValues: {}, fieldIssues: [],
          needsManualReview: true,
          input: { mapId: '', internalId: 'h001', legacyId: null, towerName: '塔', towerType: 'growth_tower', level: 1, attack: 50, attackMin: 50, attackMax: 50, attackSpeed: null, attackInterval: 0.8, range: 700, skillData: {}, cost: 500, tags: [] },
        },
      ],
      duplicates: [], unresolved: [], missingFields: [], fieldMapping: [], totalSourceRecords: 1,
    };

    const preview = createMigrationPreview(databasePath, analysis);
    expect(preview.summary).toMatchObject({ willAdd: 1, willSkip: 0, growthRecognized: 1 });

    const check = openDatabase(databasePath);
    expect(check.prepare('SELECT COUNT(*) AS count FROM growth_towers').get()).toEqual({ count: 0 });
    check.close();
    rmSync(directory, { recursive: true, force: true });
  });
});
