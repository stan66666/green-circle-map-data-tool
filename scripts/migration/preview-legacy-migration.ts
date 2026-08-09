import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { analyzeLegacyData } from './lib/analysis.js';
import { createMigrationPreview } from './lib/dry-run.js';
import { loadLegacyData } from './lib/legacy-loader.js';
import { writeAnalysisReport, writePreviewReport } from './lib/report-writer.js';

const projectRoot = process.cwd();
const analysis = analyzeLegacyData(loadLegacyData(path.join(projectRoot, 'data', 'current')), { h02S: 'growth' });
const preview = createMigrationPreview(path.join(projectRoot, 'app_data', 'database', 'green-circle.db'), analysis);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outputDirectory = path.join(projectRoot, 'app_data', 'migration', 'previews', stamp);
writeAnalysisReport(outputDirectory, analysis);
writePreviewReport(outputDirectory, preview);
const pointerDirectory = path.join(projectRoot, 'app_data', 'migration', 'previews');
mkdirSync(pointerDirectory, { recursive: true });
writeFileSync(path.join(pointerDirectory, 'latest.json'), `${JSON.stringify({
  outputDirectory,
  previewFile: path.join(outputDirectory, 'legacy_migration_preview.json'),
  previewFingerprint: preview.previewFingerprint,
}, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ outputDirectory, ...preview.summary, targetMapId: preview.targetMapId, databaseModified: false }, null, 2));
