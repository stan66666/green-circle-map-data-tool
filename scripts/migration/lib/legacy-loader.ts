import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import type {
  LegacyFileInfo,
  LegacyTowerRecord,
  LegacyVersionInfo,
  LoadedLegacyData,
} from './types.js';

const relevantFiles = [
  ['version_info.json', '地图版本和来源哈希'],
  ['growth_towers/growth_towers.json', '成长塔迁移主数据'],
  ['growth_towers/growth_towers.csv', '成长塔扁平索引'],
  ['growth_towers/growth_tower_skills.csv', '成长塔技能明细'],
  ['growth_towers/growth_tower_raw.csv', '成长塔原始证据'],
  ['hero_towers/hero_towers.json', '英雄塔迁移主数据'],
  ['hero_towers/hero_towers.csv', '英雄塔扁平索引'],
  ['hero_towers/hero_tower_skills.csv', '英雄塔技能明细'],
  ['hero_towers/hero_tower_raw.csv', '英雄塔原始证据'],
  ['tables/growth_towers.csv', '旧版中文成长塔汇总表'],
  ['tables/hero_towers.csv', '旧版中文英雄塔汇总表'],
] as const;

function sha256(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

function parseCsvHeader(line: string): string[] {
  const fields: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && line[index + 1] === '"' && quoted) {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      fields.push(value);
      value = '';
    } else {
      value += character;
    }
  }
  fields.push(value.replace(/^\uFEFF/, ''));
  return fields;
}

function inspectFile(absolutePath: string, relativePath: string, role: string): LegacyFileInfo {
  const content = readFileSync(absolutePath);
  const extension = path.extname(relativePath).slice(1).toLowerCase();
  const format = extension === 'py' ? 'python' : extension === 'md' ? 'markdown' : extension === 'htm' ? 'html' :
    extension === 'json' || extension === 'csv' || extension === 'html' ? extension : 'other';
  let recordCount: number | null = null;
  let fields: string[] = [];
  if (format === 'json') {
    const parsed = JSON.parse(content.toString('utf8')) as unknown;
    recordCount = Array.isArray(parsed) ? parsed.length : 1;
    fields = Array.isArray(parsed) && parsed[0] && typeof parsed[0] === 'object'
      ? Object.keys(parsed[0] as object)
      : parsed && typeof parsed === 'object' ? Object.keys(parsed as object) : [];
  } else if (format === 'csv') {
    const lines = content.toString('utf8').split(/\r?\n/).filter((line) => line.length > 0);
    recordCount = Math.max(0, lines.length - 1);
    fields = lines[0] ? parseCsvHeader(lines[0]) : [];
  }
  return { path: relativePath.replace(/\\/g, '/'), format, size: statSync(absolutePath).size, sha256: sha256(content), recordCount, fields, role };
}

export function loadLegacyData(dataCurrentDirectory: string): LoadedLegacyData {
  const files = relevantFiles.map(([relativePath, role]) =>
    inspectFile(path.join(dataCurrentDirectory, relativePath), relativePath, role));
  const versionInfo = JSON.parse(readFileSync(path.join(dataCurrentDirectory, 'version_info.json'), 'utf8')) as LegacyVersionInfo;
  const growthTowers = JSON.parse(readFileSync(path.join(dataCurrentDirectory, 'growth_towers/growth_towers.json'), 'utf8')) as LegacyTowerRecord[];
  const heroTowers = JSON.parse(readFileSync(path.join(dataCurrentDirectory, 'hero_towers/hero_towers.json'), 'utf8')) as LegacyTowerRecord[];
  return { versionInfo, growthTowers, heroTowers, files };
}
