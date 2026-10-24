import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

// This audit reads native archives directly. Do not substitute the effective
// reader: it intentionally overlays a reconstruction for one of these maps.
const pair = [
  '6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938',
  '5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417',
];
const digest = value => createHash('sha256').update(value).digest('hex');
const valueDigest = value => digest(JSON.stringify(value));
const isSha = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const json = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, ''));
const maxGraphBytes = 256 * 1024 * 1024;

export const EXPECTED_NATIVE_AUDIT_METRICS = Object.freeze({
  rawCandidates: 476, semanticChanges: 37, gameplaySemanticChanges: 11,
  needsReview: 20, explanationDowngrades: 0, descriptionChanges: 6,
  projectionChanges: 47, rawChanges: 380, provenanceChanges: 4,
});

export function validateNativeAuditMetrics(summary) {
  assert(summary && typeof summary === 'object' && !Array.isArray(summary), 'native summary required');
  for (const [key, expected] of Object.entries(EXPECTED_NATIVE_AUDIT_METRICS)) {
    assert.equal(summary[key], expected, `native ${key}`);
  }
  return { ...EXPECTED_NATIVE_AUDIT_METRICS };
}

// Sorted fact-ID hashes were read from the retained original parser-53 report
// whose decoded SHA is below. This preserves the old 468 epoch without storing
// its large report or silently replacing its gold with parser-55 counts.
const historical = Object.freeze({
  epoch: 'original-pair-parser53',
  reportContentSha256: '66749ac36c169a75101c25c9832da25e5faab9ff1f1b0e02fcaa70855c75774c',
  rawCandidates: 468,
  buckets: {
    changes: [31, '3e17ec0d671b293272c7a838b63002745d6dbec0810599ace6db38082eb7ddfc'],
    descriptionChanges: [6, '98f0b579af2e9d708a8dc1dc3f5c843acc109bf3ffd9502cc65de1fdf6f3097f'],
    projections: [47, 'd077dee47a812b18a14ad52cc1d858e6e6f0a32c355ca3a3dd0d8193827be9dd'],
    rawChanges: [374, '0dc695fba6bd8e758f9693227d5a6bb2dfaa6b63ac19a8128aa4920ed69097d1'],
    provenanceChanges: [2, '88cfe17b1ee0cbf1fd92ced464b45f48df1d2bdbbb4c1a9c801d1f774184863e'],
  },
});
const rawSubject = 'artifact:monsters_monster_repository.json-205683df7c';
const metadataFacts = [
  ['fact:084e81509bd560b79afe856f', 'beastmaster/actionFunction', 'BOn', 'BP5'],
  ['fact:9e3d0aeb548ef318f63e536b', 'beastmaster/conditionFunction', 'BOm', 'BP4'],
  ['fact:e353cfa1c83dbe1a69fcb389', 'beastmaster/actionSourceLine', 28498, 29604],
  ['fact:82a6a7ac89306675d902a511', 'fumo/actionFunction', 'BO6', 'BQP'],
  ['fact:21ffaf4156493a0af1da3deb', 'fumo/conditionFunction', 'BO5', 'BQO'],
  ['fact:a6c97082db2ce7ba713e39d3', 'fumo/actionSourceLine', 29118, 30224],
].map(([factId, field, oldValue, newValue]) => {
  const [owner, name] = field.split('/');
  return { factId, bucket: 'rawChanges', subjectId: rawSubject,
    fieldPath: `artifact.raw/captureRules/${owner}/actionBinding/${name}`,
    lineageRole: 'raw', oldValue, newValue };
});
const provenanceFacts = [
  ['fact:827ab63a39a650c9f32ff653', 'fumo', [29340, 29344, 29352, 29356], [30446, 30450, 30458, 30462]],
  ['fact:947c1d60c11fe4782bc54221', 'beastmaster', [28748, 28753, 28760, 28765], [29854, 29859, 29866, 29871]],
].map(([factId, owner, oldLines, newLines]) => ({
  factId, bucket: 'provenanceChanges', subjectId: 'repository:monsters',
  fieldPath: `captureRules.${owner}.randomTalents`, lineageRole: 'canonical',
  differences: oldLines.map((oldValue, index) => ({ path: `/${index}/sourceLine`, oldValue, newValue: newLines[index] })),
}));
const extraFacts = [...metadataFacts, ...provenanceFacts];

function differingLeaves(oldValue, newValue, pointer = '') {
  if (Object.is(oldValue, newValue)) return [];
  if (oldValue && newValue && typeof oldValue === 'object' && typeof newValue === 'object'
    && Array.isArray(oldValue) === Array.isArray(newValue)) {
    assert.deepEqual(Object.keys(oldValue).sort(), Object.keys(newValue).sort(), 'provenance object keys unchanged');
    return Object.keys(oldValue).flatMap(key => differingLeaves(oldValue[key], newValue[key], `${pointer}/${key.replace(/~/gu, '~0').replace(/\//gu, '~1')}`));
  }
  return [{ path: pointer, oldValue, newValue }];
}

function uniqueIds(records, label) {
  assert(Array.isArray(records), `${label} array`);
  const ids = records.map(record => record?.id);
  assert(ids.every(id => typeof id === 'string' && id.length > 0), `${label} IDs`);
  assert.equal(new Set(ids).size, ids.length, `${label} unique IDs`);
  return new Set(ids);
}

function validateNativeDocument(document, manifest, mapSha256) {
  assert.equal(document.schemaVersion, 1); assert.equal(document.identityVersion, 1);
  assert.equal(document.builderVersion, '9'); assert.equal(document.mapSha256, mapSha256);
  assert.equal(document.generatedFrom, 'normalized_runtime_artifacts', 'native generation layer required');
  assert(!Object.hasOwn(document, 'reconstructionSnapshot'), 'reconstructionSnapshot forbidden, including null');
  assert(!Object.hasOwn(manifest, 'reconstructionSnapshot'), 'native manifest cannot declare a reconstruction');
  const entities = uniqueIds(document.entities, 'entities'), relations = uniqueIds(document.relations, 'relations');
  const sources = uniqueIds(document.sources, 'sources'), artifacts = uniqueIds(document.sourceArtifacts, 'sourceArtifacts');
  const facts = uniqueIds(document.facts, 'facts');
  const counts = { sourceArtifacts: artifacts.size, entities: entities.size, relations: relations.size,
    facts: facts.size, comparableFacts: document.facts.filter(f => f.comparable).length,
    rawCoverageFacts: document.facts.filter(f => f.fieldPath.startsWith('artifact.raw/')).length };
  assert.deepEqual(manifest.counts, counts, 'manifest counts equal native graph');
  assert.deepEqual(counts, {sourceArtifacts:107, entities:2844, relations:3516, facts:333230, comparableFacts:322958, rawCoverageFacts:237948}, 'reviewed native generation counts');
  const coverage = document.coverage;
  assert.equal(coverage.sourceCoverageComplete, true); assert.equal(coverage.semanticCoverageStatus, 'diff_ready');
  assert.equal(coverage.sourceArtifactCount, artifacts.size); assert.equal(coverage.rawCoverageArtifactCount, artifacts.size);
  assert.equal(coverage.entityCount, entities.size); assert.equal(coverage.relationCount, relations.size);
  assert.equal(coverage.factCount, facts.size); assert.equal(coverage.comparableFactCount, counts.comparableFacts);
  assert.equal(coverage.rawCoverageFactCount, counts.rawCoverageFacts);
  assert.equal(coverage.originalMapCoverageComplete, false, 'native artifact coverage is not full-map coverage');
  for (const relation of document.relations) assert(entities.has(relation.fromEntityId) && entities.has(relation.toEntityId), 'native relation endpoints');
  const statuses = {confirmed:0, inferred:0, conflicting:0, unresolved:0, unsupported:0};
  for (const fact of document.facts) {
    assert(Object.hasOwn(statuses, fact.status), 'known fact status'); statuses[fact.status]++;
    assert(['entity','relation'].includes(fact.subjectKind), 'native fact subject kind');
    assert((fact.subjectKind === 'entity' ? entities : relations).has(fact.subjectId), 'native fact subject');
    assert(Array.isArray(fact.sourceIds) && fact.sourceIds.every(id => sources.has(id)), 'native fact source IDs');
    if (fact.lineage) {
      assert(facts.has(fact.lineage.semanticEventId) && fact.lineage.derivedFrom.every(id => facts.has(id)), 'native fact lineage references');
      assert(['canonical','projection','aggregate','raw'].includes(fact.lineage.role) && fact.lineage.proof, 'native fact lineage proof');
    }
  }
  assert.deepEqual(manifest.factStatusCounts, statuses, 'manifest fact status counts');
  assert.deepEqual(coverage.factStatusCounts, statuses, 'coverage fact status counts');
  assert(document.sourceArtifacts.every(a => isSha(a.sha256) && sources.has(a.sourceId) && Number.isInteger(a.rawFactCount) && a.rawFactCount > 0), 'source artifact identities and raw coverage');
  return counts;
}

async function readNative(map) {
  assert(typeof map.id === 'string' && map.id.length > 0 && pair.includes(map.fileHash), 'exact map identity');
  assert(typeof map.dataDirectory === 'string' && path.isAbsolute(map.dataDirectory), 'absolute imported map data directory');
  const dataDirectory = await realpath(map.dataDirectory);
  const confined = async relative => {
    const filename = await realpath(path.join(dataDirectory, relative));
    assert(filename.startsWith(dataDirectory + path.sep), 'native file stays inside imported map directory');
    return filename;
  };
  const inputManifestPath = await confined('artifacts/manifest.json');
  const manifestPath = await confined('artifacts/common_facts/manifest.json');
  const archivePath = await confined('artifacts/common_facts/common_fact_layer.json.gz');
  const [inputBytes, manifestBytes, archive] = await Promise.all([readFile(inputManifestPath), readFile(manifestPath), readFile(archivePath)]);
  const input = json(inputBytes), manifest = json(manifestBytes);
  assert.equal(input.mapId, map.id); assert.equal(input.mapSha256, map.fileHash);
  assert.equal(input.schemaVersion, 1); assert.equal(input.profileSchemaVersion, 4);
  assert.equal(input.parserVersion, '55'); assert.equal(input.commonFactBuilderVersion, '9');
  assert(['ready','needs_review'].includes(input.status), 'native parse completed');
  const {sourceSha256, ...rules} = input.snapshotIdentity ?? {};
  assert.equal(sourceSha256, map.fileHash, 'snapshot source SHA');
  assert.deepEqual(Object.keys(rules).sort(), ['identitySchemaVersion','parserVersion','parserBuildSha256','parserConfigVersion','configSha256','factSchemaVersion','factSchemaSha256','domainAdapterVersion','adapterSha256','manualDecisionVersion','decisionSetSha256','defaultsSha256'].sort(), 'complete snapshot rule identity');
  for (const [key, value] of Object.entries(rules)) if (key.endsWith('Sha256')) assert(isSha(value), key);
  assert.equal(rules.identitySchemaVersion, 1); assert.equal(rules.parserVersion, '55');
  assert.equal(rules.parserConfigVersion, '4'); assert.equal(rules.factSchemaVersion, '1');
  assert.equal(rules.domainAdapterVersion, 'phase1-1'); assert.equal(rules.manualDecisionVersion, 'source-scoped-1');
  assert.equal(manifest.schemaVersion, 1); assert.equal(manifest.identityVersion, 1);
  assert.equal(manifest.builderVersion, '9'); assert.equal(manifest.interpretationVersion, 'phase1-1');
  assert.equal(manifest.mapSha256, map.fileHash); assert.equal(manifest.graphFile, 'common_fact_layer.json.gz');
  assert.equal(manifest.graphEncoding, 'gzip+json'); assert.equal(manifest.sourceCoverageComplete, true);
  assert.equal(manifest.semanticCoverageStatus, 'diff_ready');
  assert(isSha(manifest.archiveSha256) && isSha(manifest.graphSha256), 'both native content hashes required');
  assert.equal(digest(archive), manifest.archiveSha256, 'native archive SHA');
  const decoded = gunzipSync(archive, {maxOutputLength:maxGraphBytes});
  assert.equal(digest(decoded), manifest.graphSha256, 'native decoded graph SHA');
  const document = json(decoded), counts = validateNativeDocument(document, manifest, map.fileHash);
  assert.equal(input.counts?.commonFactEntities, counts.entities, 'input/native entity generation counts');
  assert.equal(input.counts?.commonFactRelations, counts.relations, 'input/native relation generation counts');
  assert.equal(input.counts?.commonFacts, counts.facts, 'input/native fact generation counts');
  return { document, rules, proof: {id:map.id, fileHash:map.fileHash, dataDirectory,
    inputManifestPath, inputManifestSha256:digest(inputBytes), snapshotIdentity:input.snapshotIdentity,
    nativeManifestPath:manifestPath, nativeManifestSha256:digest(manifestBytes), nativeArchivePath:archivePath,
    nativeArchiveSha256:manifest.archiveSha256, nativeArchiveBytes:archive.length,
    nativeDecodedGraphSha256:manifest.graphSha256, nativeDecodedGraphBytes:decoded.length,
    generatedFrom:document.generatedFrom, reconstructionSnapshotPresent:false, counts} };
}

function validateBuckets(report) {
  assert.equal(report.availability, 'complete', 'pure native comparison available');
  validateNativeAuditMetrics(report.summary);
  for (const [bucket, summaryKey] of [['descriptionChanges','descriptionChanges'],['projections','projectionChanges'],['rawChanges','rawChanges'],['provenanceChanges','provenanceChanges']]) {
    assert.equal(report[bucket].length, report.summary[summaryKey], `${bucket} actual length`);
  }
  assert.equal(report.changes.length + report.descriptionChanges.length, report.summary.semanticChanges);
  assert.equal(report.changes.filter(c => c.assessment === 'needs_review').length, 20);
  assert.equal(report.changes.filter(c => c.assessment === 'confirmed_change').length, 11);
  assert.equal(report.structureChanges.length, 0);
  const identities = {};
  for (const [bucket, [count, expectedSha]] of Object.entries(historical.buckets)) {
    const rows = report[bucket], ids = rows.map(c => c.factId);
    assert.equal(new Set(ids).size, ids.length, `unique ${bucket} facts`);
    const excluded = new Set(extraFacts.filter(f => f.bucket === bucket).map(f => f.factId));
    const retained = ids.filter(id => !excluded.has(id)).sort();
    assert.equal(ids.length - retained.length, excluded.size, `all expected additional ${bucket} facts present`);
    assert.equal(retained.length, count, `historical ${bucket} candidate count retained`);
    assert.equal(valueDigest(retained), expectedSha, `historical ${bucket} candidate identities retained`);
    identities[bucket] = {count:ids.length, factIdsSha256:valueDigest([...ids].sort()), historicalRetainedFactIdsSha256:expectedSha};
  }
  return identities;
}

function proveMetadataDelta(forward, reverse, documents) {
  const sourceIndexes = documents.map(d => new Map(d.sources.map(s => [s.id,s])));
  const factIndexes = documents.map(d => new Map(d.facts.map(f => [f.id,f])));
  return extraFacts.map(expected => {
    const row = forward[expected.bucket].find(c => c.factId === expected.factId);
    const swapped = reverse[expected.bucket].find(c => c.factId === expected.factId);
    for (const change of [row, swapped]) {
      assert(change, `native delta ${expected.factId}`);
      assert.equal(change.subjectId, expected.subjectId); assert.equal(change.fieldPath, expected.fieldPath);
      assert.equal(change.lineageRole, expected.lineageRole); assert.equal(change.kind, 'modified');
      assert.equal(change.assessment, 'confirmed_change');
    }
    assert.deepEqual(swapped.oldValue, row.newValue, 'reverse delta old value');
    assert.deepEqual(swapped.newValue, row.oldValue, 'reverse delta new value');
    const differences = differingLeaves(row.oldValue, row.newValue);
    if (expected.bucket === 'rawChanges') {
      assert.deepEqual(row.oldValue, expected.oldValue); assert.deepEqual(row.newValue, expected.newValue);
    } else {
      assert(Array.isArray(row.oldValue) && row.oldValue.length === 4 && Array.isArray(row.newValue) && row.newValue.length === 4, 'four talent source records');
      assert.deepEqual(differences, expected.differences, 'talent changes are exclusively original source-line provenance');
    }
    const sources = documents.map((document, side) => {
      const fact = factIndexes[side].get(expected.factId);
      assert(fact && fact.comparable, 'bilateral native fact retained');
      assert.equal(fact.subjectId, expected.subjectId); assert.equal(fact.fieldPath, expected.fieldPath);
      assert.deepEqual(Object.hasOwn(fact, 'values') ? fact.values : fact.value, side === 0 ? row.oldValue : row.newValue, 'reported value equals native input');
      assert(fact.sourceIds.length > 0, 'native delta source references retained');
      return fact.sourceIds.map(id => {
        const source = sourceIndexes[side].get(id); assert(source, 'delta source exists');
        if (source.originalMapSha256 !== undefined) assert.equal(source.originalMapSha256, document.mapSha256, 'delta source original map');
        return source;
      });
    });
    return {factId:expected.factId, bucket:expected.bucket, subjectId:expected.subjectId, fieldPath:expected.fieldPath,
      classification:expected.bucket === 'rawChanges' ? 'raw_action_binding_metadata' : 'source_line_provenance',
      gameplayChangeClaimed:false, differences, oldValueSha256:valueDigest(row.oldValue), newValueSha256:valueDigest(row.newValue), sources};
  });
}

export async function runNativeSourceAudit(input) {
  assert(input && Array.isArray(input.maps) && input.maps.length === 2, 'exactly two native map inputs');
  assert.deepEqual(input.maps.map(m => m.fileHash).sort(), [...pair].sort(), 'exact reviewed original map pair');
  assert.notEqual(input.maps[0].id, input.maps[1].id, 'distinct imported map IDs');
  const maps = pair.map(hash => input.maps.find(map => map.fileHash === hash));
  // Decode sequentially to bound peak archive/string memory. Both graphs must
  // remain available for the pure forward/reverse comparisons.
  const baseline = await readNative(maps[0]), current = await readNative(maps[1]);
  assert.deepEqual(baseline.rules, current.rules, 'same current rule identity on both native parses');
  const {buildCommonFactComparisonReport} = await import('../../src/modules/comparison/services/common-fact-comparison-service.ts');
  const forward = buildCommonFactComparisonReport(baseline.document, current.document);
  const reverse = buildCommonFactComparisonReport(current.document, baseline.document);
  const bucketIdentities = validateBuckets(forward); validateBuckets(reverse);
  assert.deepEqual(reverse.summary, forward.summary, 'forward/reverse native summary');
  const facts = proveMetadataDelta(forward, reverse, [baseline.document,current.document]);
  for (const bucket of Object.keys(historical.buckets)) {
    const reversed = new Map(reverse[bucket].map(c => [c.factId,c]));
    for (const change of forward[bucket]) {
      const swapped = reversed.get(change.factId); assert(swapped, `reverse ${bucket} identity`);
      assert.deepEqual(swapped.oldValue, change.newValue, `reverse ${bucket} values`);
      assert.deepEqual(swapped.newValue, change.oldValue, `reverse ${bucket} values`);
    }
  }
  return {schemaVersion:1, status:'VERIFIED', scope:'bounded_current55_native_fact_audit',
    runtimeCertified:false, uiCertified:false, fullMapCoverageComplete:false,
    method:'Direct hash-verified native archives and pure buildCommonFactComparisonReport; no effective reader, reconstruction overlay, parser or UI run.',
    ruleIdentityBoundary:'Complete input snapshot identities agree; shipped frozen-rule binding is separately verified by the main current input gate. No repository fallback identity is used.',
    inputs:[baseline.proof,current.proof], metrics:{...forward.summary}, reverseMetrics:{...reverse.summary}, bucketIdentities,
    historical:{...historical, candidateDelta:8, rawMetadataDelta:6, sourceLineProvenanceDelta:2,
      boundary:'Candidate identities retained; existing value representations may differ. Historical 468 gold is unchanged. No runtime or gameplay inference follows from the eight metadata/provenance facts.'}, facts};
}

async function main() {
  const [inputArg, outputArg, ...extra] = process.argv.slice(2);
  assert(inputArg && outputArg && extra.length === 0, 'requires input JSON and small output JSON');
  const inputPath = path.resolve(inputArg), outputPath = path.resolve(outputArg);
  assert.notEqual(inputPath, outputPath, 'audit output must not overwrite its input');
  const result = await runNativeSourceAudit(json(await readFile(inputPath)));
  // Only the bounded receipt is persisted; large input graphs/reports stay in memory.
  await writeFile(outputPath, JSON.stringify(result, null, 2) + '\n', {flag:'wx'});
  console.log(JSON.stringify({status:result.status, scope:result.scope, runtimeCertified:false, output:outputPath, metrics:result.metrics}));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch(error => {console.error(error.stack ?? String(error)); process.exitCode = 1;});
}
