import path from 'node:path';

import { analyzeLegacyData } from './lib/analysis.js';
import { loadLegacyData } from './lib/legacy-loader.js';
import { writeAnalysisReport } from './lib/report-writer.js';

const projectRoot = process.cwd();
const outputDirectory = path.join(projectRoot, 'app_data', 'migration', 'analysis');
const analysis = analyzeLegacyData(loadLegacyData(path.join(projectRoot, 'data', 'current')), { h02S: 'growth' });
writeAnalysisReport(outputDirectory, analysis);
console.log(JSON.stringify({
  outputDirectory,
  total: analysis.totalSourceRecords,
  growth: analysis.candidates.filter((item) => item.category === 'growth').length,
  hero: analysis.candidates.filter((item) => item.category === 'hero').length,
  duplicates: analysis.duplicates.length,
  unresolved: analysis.unresolved.length,
}, null, 2));
