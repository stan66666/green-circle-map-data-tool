import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { MigrationPreview } from './lib/types.js';

const projectRoot = process.cwd();
const pointer = JSON.parse(readFileSync(path.join(projectRoot, 'app_data', 'migration', 'previews', 'latest.json'), 'utf8')) as { previewFile: string };
const preview = JSON.parse(readFileSync(pointer.previewFile, 'utf8')) as MigrationPreview;
const sourceMapPath = path.join(projectRoot, 'maps_inbox', 'qcloud_20191880.w3x');
const sourceHash = createHash('sha256').update(readFileSync(sourceMapPath)).digest('hex');
const errors: string[] = [];
if (sourceHash !== preview.sourceFileHash) errors.push('源地图哈希与预览不一致');
if (preview.summary.willAdd + preview.items.filter((item) => item.action === 'skip').length !== preview.items.length) {
  errors.push('预览新增和跳过数量无法对齐候选记录');
}
if (errors.length) throw new Error(`迁移预览校验失败：${errors.join('；')}`);
console.log(JSON.stringify({ valid: true, previewFingerprint: preview.previewFingerprint, sourceHash, candidateCount: preview.items.length }, null, 2));
