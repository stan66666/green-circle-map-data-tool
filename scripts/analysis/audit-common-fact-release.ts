import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
import {
  buildCommonFactReleaseAudit,
  commonFactReleaseMapSignature,
  type CommonFactReleaseMap,
} from '../../src/modules/comparison/services/common-fact-release-audit-service.js';
import type { MapArtifactManifest } from '../../src/modules/comparison/types/map-artifact.js';
import {
  buildVersionAuditPlan,
  parseVersionAuditMode,
  validateVersionAuditPolicy,
  type VersionAuditPolicy,
} from './version-audit-policy.js';

interface AuditBaseline {
  schemaVersion: 2;
  requiredBuilderVersion: string;
  expectedMaps: Array<{ version: string; fileHash: string }>;
  expectedUncertaintyByMode: {
    rolling: { versions: string[]; count: number; digest: string };
    fullHistory: { versions: string[]; count: number; digest: string };
  };
}

function argument(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const inline = process.argv.find((value) => value.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

async function readJson<T>(filePath: string): Promise<T> {
  return JSON.parse(await readFile(filePath, 'utf8')) as T;
}

function validateBaseline(value: AuditBaseline): void {
  const uncertaintyScopes = value?.expectedUncertaintyByMode;
  if (!value || value.schemaVersion !== 2
    || !value.requiredBuilderVersion
    || !Array.isArray(value.expectedMaps)
    || value.expectedMaps.length < 2
    || !uncertaintyScopes) {
    throw new Error('公共事实发布基线结构无效');
  }
  if (value.expectedMaps.some((map) => !map || !map.version || !/^[0-9a-f]{64}$/i.test(map.fileHash))
    || new Set(value.expectedMaps.map(commonFactReleaseMapSignature)).size !== value.expectedMaps.length) {
    throw new Error('公共事实发布基线包含无效地图身份');
  }
  for (const scope of [uncertaintyScopes.rolling, uncertaintyScopes.fullHistory]) {
    if (!scope || !Array.isArray(scope.versions) || scope.versions.length < 2
      || new Set(scope.versions).size !== scope.versions.length
      || !Number.isInteger(scope.count) || scope.count < 0
      || !/^[0-9a-f]{64}$/i.test(scope.digest)) {
      throw new Error('公共事实发布基线包含无效不确定记录范围');
    }
  }
}

async function main(): Promise<void> {
  const projectRoot = process.cwd();
  const databasePath = path.resolve(
    projectRoot,
    argument('database', 'app_data/database/green-circle.db'),
  );
  const baselinePath = path.resolve(
    projectRoot,
    argument('baseline', 'config/common-fact-release-baseline.json'),
  );
  const outputPath = path.resolve(
    projectRoot,
    argument('output', 'docs/audits/common-fact-release.json'),
  );
  let database: DatabaseSync | undefined;
  try {
    const baseline = await readJson<AuditBaseline>(baselinePath);
    validateBaseline(baseline);
    const policyPath = path.resolve(
      projectRoot,
      argument('policy', 'config/version-audit-policy.json'),
    );
    const policy = validateVersionAuditPolicy(await readJson<VersionAuditPolicy>(policyPath));
    const mode = parseVersionAuditMode(argument('mode', policy.defaultMode));
    database = new DatabaseSync(databasePath, { readOnly: true });
    database.exec('PRAGMA foreign_keys = ON;');
    const repository = new MapRepository(database);
    const comparison = new ComparisonService({ repository });
    const maps: CommonFactReleaseMap[] = [];
    for (const map of repository.listMaps('withArchived')) {
      if ((map.dataRole ?? 'user') === 'bundled_history') continue;
      let manifest: MapArtifactManifest | undefined;
      let artifactReadError: string | undefined;
      try {
        manifest = await readJson<MapArtifactManifest>(
          path.join(map.dataDirectory, 'artifacts', 'manifest.json'),
        );
        if (manifest.mapId !== map.id || manifest.mapSha256 !== map.fileHash) {
          throw new Error('解析清单与登记地图身份不一致');
        }
      } catch (error) {
        artifactReadError = error instanceof Error ? error.message : String(error);
        manifest = undefined;
      }
      maps.push({
        ...map,
        factCoverageDeclared: manifest?.completeness?.factCoverage === true,
        commonFactBuilderVersion: manifest?.commonFactBuilderVersion ?? null,
        ...(artifactReadError ? { artifactReadError } : {}),
      });
    }

    const plan = buildVersionAuditPlan(maps, policy, mode);
    const comparisonMaps = mode === 'full-history' ? plan.orderedMaps : plan.rollingWindow;
    const uncertaintyBaseline = mode === 'full-history'
      ? baseline.expectedUncertaintyByMode.fullHistory
      : baseline.expectedUncertaintyByMode.rolling;
    const comparisonVersions = comparisonMaps.map((map) => map.version);
    if (JSON.stringify(comparisonVersions) !== JSON.stringify(uncertaintyBaseline.versions)) {
      throw new Error(
        `公共事实不确定记录基线版本范围过期：实际 ${comparisonVersions.join('、')}，`
        + `基线 ${uncertaintyBaseline.versions.join('、')}`,
      );
    }

    const report = await buildCommonFactReleaseAudit({
      maps,
      comparisonMaps,
      requiredBuilderVersion: baseline.requiredBuilderVersion,
      expectedMapSignatures: new Set(
        baseline.expectedMaps.map(commonFactReleaseMapSignature),
      ),
      expectedUncertainty: uncertaintyBaseline,
      compare: (baselineMapId, currentMapId) => comparison.compare({
        baselineMapId,
        currentMapId,
      }),
    });
    const output = {
      ...report,
      generatedAt: new Date().toISOString(),
      databasePath,
      baselinePath,
      auditPolicy: {
        mode,
        policyPath,
        dateBasis: policy.dateBasis,
        rollingWindowSize: policy.rollingWindowSize,
      },
    };
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({
      passed: report.passed,
      outputPath,
      summary: report.summary,
      failures: report.failures,
    }, null, 2));
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    const failure = {
      schemaVersion: 1,
      passed: false,
      generatedAt: new Date().toISOString(),
      databasePath,
      baselinePath,
      failures: [error instanceof Error ? error.message : String(error)],
    };
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(failure, null, 2)}\n`, 'utf8');
    console.error(JSON.stringify({ ...failure, outputPath }, null, 2));
    process.exitCode = 1;
  } finally {
    database?.close();
  }
}

await main();
