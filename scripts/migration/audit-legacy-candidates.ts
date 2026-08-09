import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { loadFinalAuditInput } from './lib/audit-loader.js';
import { auditMigrationCandidates } from './lib/final-audit.js';
import { writeFinalAuditReports } from './lib/audit-report-writer.js';

const projectRoot = process.cwd();
const input = loadFinalAuditInput(projectRoot);
const result = auditMigrationCandidates(input);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const root = path.join(projectRoot, 'app_data', 'migration', 'audits');
const outputDirectory = path.join(root, stamp);
writeFinalAuditReports(outputDirectory, input, result);
mkdirSync(root, { recursive: true });
writeFileSync(path.join(root, 'latest.json'), `${JSON.stringify({ outputDirectory, auditedAt: result.auditedAt, previewFingerprint: input.preview.previewFingerprint, summary: result.summary }, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ outputDirectory, duplicateChecks: result.duplicateChecks, summary: result.summary, formalMigrationExecuted: false }, null, 2));
if (result.summary.fail > 0) process.exitCode = 2;
