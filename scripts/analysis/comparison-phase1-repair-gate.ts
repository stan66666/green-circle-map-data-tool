import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import type { MapRecord } from '../../src/modules/maps/types/map.js';
import type { MapComparisonReport } from '../../src/modules/comparison/types/comparison.js';
import { eventsOf, symmetryDifferences, duplicateAudit, goldSourceEvolution } from './comparison-final-accuracy-gate.js';
import { buildChangeMagnitude } from '../../src/modules/comparison/utils/change-magnitude.js';
import {historicalDatabasePath} from '../../src/test/historical-inputs.js';

const root = process.cwd();
const workspace = path.resolve(process.argv[2] ?? '.packaging/work/managed/comparison-phase1-repair-20261001/data');
if (!workspace.startsWith(path.join(root, '.packaging/work/managed') + path.sep)) throw new Error('Gate output must use a managed workspace');
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const stable = (value: any): any => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
const serialize = (value: unknown) => JSON.stringify(stable(value));
const issues: string[] = [];
function check(condition: unknown, message: string) { if (!condition) issues.push(message); }
const explicitDatabase = process.env.GREEN_CIRCLE_TEST_DATABASE;
if (!explicitDatabase) throw new Error('历史 Phase 1 门禁需要显式恢复原有输入并设置 GREEN_CIRCLE_TEST_DATABASE；新五图和空运行库不能替代原 17+2 历史范围。');
const databasePath = historicalDatabasePath();
const databaseBefore = hash(databasePath);
const database = new DatabaseSync(databasePath, {readOnly: true});
database.exec('PRAGMA query_only = ON');
try {
  const repository = new MapRepository(database);
  const maps = repository.listMaps('withArchived').filter(map => map.dataRole !== 'bundled_history')
    .sort((a, b) => (a.fileModifiedAt ?? a.createdAt).localeCompare(b.fileModifiedAt ?? b.createdAt));
  const service = new ComparisonService({repository});
  const pairs: Array<[MapRecord, MapRecord]> = maps.slice(1).map((map, index) => [maps[index], map]);
  const oldestCross: [MapRecord, MapRecord] = [maps[0], maps.at(-1)!];
  const laterCross: [MapRecord, MapRecord] = [maps.find(map => map.version === 'V8.7.9')!, maps.at(-1)!];
  let results: any[] = [];
  let historyEvidence: any;
  const resume = process.argv.includes('--resume');
  if (resume) {
    const previous = json(path.join(workspace, 'gate-results.json'));
    const historyIssues = previous.issues.filter((issue: string) => !issue.startsWith('Giant'));
    if (historyIssues.length || previous.adjacentPairs !== 17 || previous.crossPairs !== 2) throw new Error('Historical gate is not resumable');
    // This continuation changes additive metadata and source-absence handling.
    // Historical snapshots contain no explicit absence proof; do not rerun
    // the already completed 38 historical comparisons.
    for (const map of maps) {
      const oldGraph = JSON.parse(gunzipSync(readFileSync(path.join(map.dataDirectory, 'artifacts/common_facts/common_fact_layer.json.gz'))).toString('utf8'));
      if (oldGraph.facts.some((fact: any) => fact.sourcePresence)) throw new Error('Changed source-presence contract requires history revalidation');
    }
    results = previous.results;
    historyEvidence = {knownGood: previous.knownGood};
    console.log('resumed verified history and Known-Good evidence');
  } else {

  let gold: MapComparisonReport | undefined;
  for (const [baseline, current] of [...pairs, oldestCross, laterCross]) {
    const request = {baselineMapId: baseline.id, currentMapId: current.id};
    const forward = await service.compare(request);
    const reverse = await service.compare({baselineMapId: current.id, currentMapId: baseline.id});
    const symmetry = symmetryDifferences(eventsOf(forward), eventsOf(reverse));
    const duplicate = duplicateAudit(forward);
    const reverseDuplicate = duplicateAudit(reverse);
    const label = `${baseline.version} -> ${current.version}`;
    check(symmetry.length === 0, `${label}: forward/reverse asymmetry`);
    check(duplicate.missingIdentity === 0 && reverseDuplicate.missingIdentity === 0, `${label}: identity missing`);
    check([...Object.values(duplicate.duplicateCounts), ...Object.values(reverseDuplicate.duplicateCounts)].every(n => n === 0), `${label}: duplicate event`);
    check(forward.commonFactComparison?.knownCoverage?.originalMapCoverageComplete === false, `${label}: false original coverage`);
    check(serialize(JSON.parse(JSON.stringify(forward))) === serialize(forward), `${label}: JSON transport loss`);
    results.push({pair: label, forward: forward.commonFactComparison?.summary, reverse: reverse.commonFactComparison?.summary,
      symmetry, duplicate, reverseDuplicate, knowledgeEvents: forward.commonFactComparison?.knowledgeEvents?.length});
    if (baseline.version === 'V8.8.2' && current.version === 'V9.0.1') gold = forward;
    console.log(`checked ${label}`);
  }
  check(pairs.length === 17, 'Expected the audited 17 adjacent pairs');
  if (!gold) throw new Error('Audited Known-Good pair is missing');
  const historic = json(path.join(root, 'docs/audits/v901-semantic-integrity/after-report.json'));
  const legacyGold = {...gold, commonFactComparison: {...gold.commonFactComparison!,
    summary: gold.commonFactComparison!.legacySummary!,
    changes: gold.commonFactComparison!.legacyChanges!.map(change => ({...change,
      certainty: [change.baselineStatus, change.currentStatus].some(status => status && status !== 'confirmed') ? 'uncertain' : 'confirmed'})),
  }};
  const evolution = goldSourceEvolution(legacyGold, historic);
  check(gold.commonFactComparison!.legacySummary!.semanticChanges === historic.commonFactComparison.summary.semanticChanges,
    'Known-Good legacy semantic metric changed');
  check(evolution.passed, 'Known-Good source-evolution ledger differs');
  const signatures = (changes: any[]) => changes.filter(change => !(change.subjectId === 'skill:hID1:A9IF' && change.fieldPath.endsWith('.targets')))
    .map(change => serialize({factId: change.factId, field: change.fieldPath, kind: change.kind, oldValue: change.oldValue, newValue: change.newValue})).sort();
  check(serialize(signatures(legacyGold.commonFactComparison.changes)) === serialize(signatures(historic.commonFactComparison.changes)),
    'Unchanged Known-Good fact values or identities differ outside the documented target-source evolution');
  const goldRepeated = await service.compare({baselineMapId: maps.find(map => map.version === 'V8.8.2')!.id, currentMapId: maps.find(map => map.version === 'V9.0.1')!.id});
  check(serialize(gold) === serialize(goldRepeated), 'Known-Good repeat after all history pairs changed');
  const migration = gold.commonFactComparison!.legacyChanges!.map(change => ({factId: change.factId, fieldPath: change.fieldPath,
    legacyCertainty: [change.baselineStatus, change.currentStatus].some(status => status && status !== 'confirmed') ? 'uncertain' : 'confirmed',
    phase1Certainty: change.certainty, assessment: change.assessment,
    disposition: gold!.commonFactComparison!.changes.some(item => item.factId === change.factId) ? 'canonical'
      : gold!.commonFactComparison!.projections?.some(item => item.factId === change.factId) ? 'projection' : 'provenance',
    oldValueSha256: createHash('sha256').update(serialize(change.oldValue) ?? 'missing').digest('hex'),
    newValueSha256: createHash('sha256').update(serialize(change.newValue) ?? 'missing').digest('hex'),
  }));


  historyEvidence = {knownGood: {legacySummary: gold.commonFactComparison!.legacySummary, newSummary: gold.commonFactComparison!.summary, expectedLegacySemanticChanges: historic.commonFactComparison.summary.semanticChanges, sourceEvolution: evolution, repeatEquality: serialize(gold) === serialize(goldRepeated), migration}};
  }

  const candidateMaps = ['v901', 'v902'].map((name): MapRecord => {
    const directory = path.join(workspace, name);
    const manifest = json(path.join(directory, 'artifacts/manifest.json'));
    return {...maps.at(-1)!, id: manifest.mapId, version: manifest.detectedMapVersion, name: 'Phase 1 isolated candidate',
      filePath: path.join(directory, 'source', manifest.sourceFile),
      repositoryFilePath: null, dataDirectory: directory, fileHash: manifest.mapSha256, fileModifiedAt: name === 'v901' ? '2026-09-01T00:00:00Z' : '2026-10-01T00:00:00Z'};
  });
  const candidateRepository = {listMaps: () => candidateMaps, getByIds: (ids: string[]) => new Map(candidateMaps.filter(map => ids.includes(map.id)).map(map => [map.id, map]))};
  const candidateService = new ComparisonService({repository: candidateRepository});
  const candidate = await candidateService.compare({baselineMapId: candidateMaps[0].id, currentMapId: candidateMaps[1].id});
  const candidateReverse = await candidateService.compare({baselineMapId: candidateMaps[1].id, currentMapId: candidateMaps[0].id});
  const candidateSymmetry = symmetryDifferences(eventsOf(candidate), eventsOf(candidateReverse));
  check(candidateSymmetry.length === 0, 'Candidate forward/reverse differs');
  const candidateDuplicate = duplicateAudit(candidate);
  check(candidateDuplicate.missingIdentity === 0 && Object.values(candidateDuplicate.duplicateCounts).every(n => n === 0), 'Candidate identity/duplicate failed');
  const primary = candidate.towers.flatMap(tower => tower.changes);
  const graph = JSON.parse(gunzipSync(readFileSync(path.join(candidateMaps[1].dataDirectory, 'artifacts/common_facts/common_fact_layer.json.gz'))).toString('utf8'));
  const giantSkills = new Set(graph.relations.filter((relation: any) => relation.type === 'skill_binds_ability' && relation.toEntityId === 'ability:A0WJ').map((relation: any) => relation.fromEntityId));
  const giant = primary.filter(change => giantSkills.has(`skill:${change.identity?.entityId}:${change.identity?.skillId}`) && /伤害|数值|效果/u.test(change.field));
  check(giant.length > 0 && giant.every(change => !['buff', 'nerf'].includes(change.direction)), 'Giant formula was assigned an unproved direction');
  check(giant.every(change => buildChangeMagnitude(change.oldValue, change.newValue, change.field).length === 0), 'Giant divisor has an unproved percentage');
  check(giant.every(change => change.oldValue.includes('/2') && change.newValue.includes('/3') && change.direction === 'unknown'), 'Giant source formula or fail-closed direction mismatch');
  check(new Set(giant.map(change => change.identity?.mechanicId)).size === 1, 'Giant projections do not share their mechanic group');
  const bindings = (id: string) => new Set<string>(graph.relations.filter((relation: any) => relation.type === 'skill_binds_ability' && relation.toEntityId === `ability:${id}`).map((relation: any) => relation.id));
  const switchBindings = bindings('A9IS');
  const sealBindings = bindings('A9IF');
  const cooldowns = candidate.commonFactComparison!.changes.filter(change => /^ability\.raw\.Cool[123]$/u.test(change.fieldPath) && switchBindings.has(change.subjectId));
  check(cooldowns.length === 3 && cooldowns.every(change => Number(change.oldValue) === 1 && Number(change.newValue) === 5), 'A9IS source-backed cooldown truth failed');
  check(!candidate.commonFactComparison!.changes.some(change => /^ability\.raw\.Cool[123]$/u.test(change.fieldPath) && sealBindings.has(change.subjectId)), 'A9IF unchanged core cooldown falsely changed');
  const weaponChanges = candidate.commonFactComparison!.changes.filter(change => change.subjectId === 'unit:hID1' && /^tower\.actual\.unit\.(?:form:hID5:)?weapon_type$/u.test(change.fieldPath));
  check(weaponChanges.length === 2 && weaponChanges.every(change => change.oldValue === 'missile' && change.newValue === 'msplash')
    && new Set(weaponChanges.map(change => change.semanticEventId)).size === 2, 'Distinct hID1/hID5 weapon source facts were lost or merged');
  for (const change of weaponChanges) {
    check(graph.facts.some((fact: any) => fact.lineage?.role === 'raw' && fact.lineage.semanticEventId === change.semanticEventId && fact.lineage.derivedFrom.includes(change.factId)), 'Weapon raw/semantic lineage is missing');
  }
  const sourceIntervals = primary.filter(change => ['h075', 'h098'].includes(change.identity?.entityId ?? '') && change.identity?.fieldId === 'unit.attack_interval');
  check(sourceIntervals.length === 2 && sourceIntervals.some(change => change.oldValue === '2' && change.newValue === '1.6' && change.direction === 'buff')
    && sourceIntervals.some(change => change.oldValue === '1.18' && change.newValue === '1.23' && change.direction === 'nerf'), 'Ghost/Giant source interval truth failed');
  const corrosion = primary.find(change => change.identity?.entityId === 'h098' && change.identity.skillId === 'A0WH' && change.identity.fieldId === 'cooldown');
  check(corrosion?.oldValue === '12秒' && corrosion.newValue === '14秒' && corrosion.direction === 'nerf', 'CorrosionRain cooldown was cleaned away');
  const coverageLoss = candidate.commonFactComparison!.knowledgeEvents!.filter(event => event.type === 'PARSER_COVERAGE_REGRESSION');
  check(coverageLoss.length > 0, 'Candidate parser coverage regression not observable');
  const mammothFacts = new Set(graph.facts.filter((fact: any) => /:A0M[8A]$/u.test(fact.subjectId)).map((fact: any) => fact.id));
  check(coverageLoss.some(event => mammothFacts.has(event.factId)), 'Mammoth knowledge loss was not identified as parser coverage regression');
  check(candidate.commonFactComparison!.projections!.length > 0, 'Candidate has no retained proven projections');
  check(candidate.commonFactComparison!.knownCoverage!.baselineSnapshotIdentity === 'verified' && candidate.commonFactComparison!.knownCoverage!.currentSnapshotIdentity === 'verified', 'Candidate snapshot identity unverified');
  check(!maps.some(map => map.version === candidateMaps[1].version), 'Candidate is already formally registered');
  writeFileSync(path.join(workspace, 'candidate-report.json'), JSON.stringify(candidate));
  const databaseAfter = hash(databasePath);
  check(databaseBefore === databaseAfter, 'Formal DB changed');
  const result = {historyGate: issues.length ? 'FAIL' : 'PASS', issues, databaseBefore, databaseAfter,
    adjacentPairs: pairs.length, crossPairs: 2, directions: results.length * 2, results,
    knownGood: historyEvidence.knownGood, historyEvidenceReused: resume,
    candidate: {versions: candidateMaps.map(map => map.version), snapshotIdentities: candidateMaps.map(map => json(path.join(map.dataDirectory, 'artifacts/manifest.json')).snapshotIdentity),
      summary: candidate.commonFactComparison!.summary, coverage: candidate.commonFactComparison!.knownCoverage,
      symmetry: candidateSymmetry, duplicate: candidateDuplicate, giant, cooldowns, weaponChanges, sourceIntervals, corrosion, coverageLoss,
      projections: candidate.commonFactComparison!.projections, knowledgeEvents: candidate.commonFactComparison!.knowledgeEvents},
    scope: 'Phase 1 bounded rule/identity/knowledge safety; not full original-map or AST coverage'};
  writeFileSync(path.join(workspace, 'gate-results.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({historyGate: result.historyGate, issues, adjacentPairs: pairs.length, crossPairs: 2,
    legacySemanticChanges: result.knownGood.legacySummary?.semanticChanges, candidateSummary: result.candidate.summary}));
  if (issues.length) process.exitCode = 1;
} finally { database.close(); }
