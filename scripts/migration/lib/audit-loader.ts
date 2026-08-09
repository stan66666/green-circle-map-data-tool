import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { LegacyTowerRecord, MigrationPreview } from './types.js';
import type { CsvRow, FinalAuditInput } from './final-audit.js';

export function parseCsv(content: string): CsvRow[] {
  const matrix: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (character === '"') {
      if (quoted && content[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      row.push(value);
      value = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && content[index + 1] === '\n') index += 1;
      row.push(value);
      value = '';
      if (row.some((field) => field.length > 0)) matrix.push(row);
      row = [];
    } else {
      value += character;
    }
  }
  if (value.length > 0 || row.length > 0) {
    row.push(value);
    matrix.push(row);
  }
  const headers = (matrix.shift() ?? []).map((header) => header.replace(/^\uFEFF/, ''));
  return matrix.map((fields) => Object.fromEntries(headers.map((header, index) => [header, fields[index] ?? ''])));
}

function readCsv(filePath: string): CsvRow[] {
  return parseCsv(readFileSync(filePath, 'utf8'));
}

export function loadFinalAuditInput(projectRoot: string): FinalAuditInput {
  const pointer = JSON.parse(readFileSync(path.join(projectRoot, 'app_data', 'migration', 'previews', 'latest.json'), 'utf8')) as { previewFile: string };
  const preview = JSON.parse(readFileSync(pointer.previewFile, 'utf8')) as MigrationPreview;
  const database = new DatabaseSync(path.join(projectRoot, 'app_data', 'database', 'green-circle.db'), { readOnly: true, timeout: 5_000 });
  try {
    const map = database.prepare('SELECT id, file_hash AS fileHash FROM maps WHERE id = ?').get(preview.targetMapId) as { id: string; fileHash: string } | undefined;
    if (!map) throw new Error('dry-run 对应的地图记录不存在');
    const current = path.join(projectRoot, 'data', 'current');
    return {
      preview,
      map,
      growthJson: JSON.parse(readFileSync(path.join(current, 'growth_towers', 'growth_towers.json'), 'utf8')) as LegacyTowerRecord[],
      heroJson: JSON.parse(readFileSync(path.join(current, 'hero_towers', 'hero_towers.json'), 'utf8')) as LegacyTowerRecord[],
      growthSummary: readCsv(path.join(current, 'tables', 'growth_towers.csv')),
      heroSummary: readCsv(path.join(current, 'tables', 'hero_towers.csv')),
      growthSkills: readCsv(path.join(current, 'growth_towers', 'growth_tower_skills.csv')),
      heroSkills: readCsv(path.join(current, 'hero_towers', 'hero_tower_skills.csv')),
      growthRaw: readCsv(path.join(current, 'growth_towers', 'growth_tower_raw.csv')),
      heroRaw: readCsv(path.join(current, 'hero_towers', 'hero_tower_raw.csv')),
    };
  } finally {
    database.close();
  }
}
