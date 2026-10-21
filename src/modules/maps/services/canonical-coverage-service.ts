import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { readFile, realpath } from './coverage-storage.js';
import path from 'node:path';
import {performanceSpan} from './performance-trace.js';
import type { CanonicalFactSnapshot, DataCoverageFactDocument } from '@/shared/types/data-coverage.js';
import type { CommonFactLayerDocument } from '@/shared/types/common-fact-layer.js';

const sha = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');
const hashPattern = /^[0-9a-f]{64}$/;
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(v => typeof v === 'string');

/** Optional audit projection. Visibility has no path back into collection/storage. */
export function projectCanonicalAudit(snapshot: CanonicalFactSnapshot, visibility: {unknowns: boolean; gaps: boolean}) {
  const layer=snapshot.unknownLayer;
  return {
    counts:{evidence:layer?.evidenceIds.length ?? null, facts:layer?.unknownFacts.length ?? null, gaps:layer?.coverageGaps.length ?? null},
    unknowns:visibility.unknowns ? layer?.unknownFacts ?? [] : [],
    gaps:visibility.gaps ? layer?.coverageGaps ?? [] : [],
  };
}

async function boundedPath(root: string, relative: string): Promise<string> {
  if (path.isAbsolute(relative) || relative.includes(':') || relative.split(/[\\/]/).includes('..')) throw new Error('unsafe_evidence_path');
  const base = await realpath(root);
  const target = await realpath(path.join(base, relative));
  if (!target.startsWith(base + path.sep)) throw new Error('evidence_path_escape');
  return target;
}

export function validateCoverageDocument(value: unknown, sourceSha: string): asserts value is DataCoverageFactDocument {
  if (!value || typeof value !== 'object') throw new Error('unknown_document_missing');
  const doc = value as DataCoverageFactDocument;
  if (doc.schemaVersion !== 1 || doc.canonicalExtension !== 'unknown_observations' || doc.sourceSha256 !== sourceSha
      || doc.snapshotId !== `map:${sourceSha}` || !Array.isArray(doc.unknownFacts) || !Array.isArray(doc.coverageGaps)
      || !stringArray(doc.evidenceIds) || !['available', 'partial'].includes(doc.sourceStatus)
      || doc.observationScope !== 'static_source_observations_not_gameplay') throw new Error('invalid_unknown_document');
  if (!doc.builderIdentity || !hashPattern.test(doc.builderIdentity.buildSha256)) throw new Error('unknown_builder_identity_missing');
  const ids = new Set<string>(); const gaps = new Set<string>(); const evidence = new Set(doc.evidenceIds);
  for (const gap of doc.coverageGaps) {
    if (!gap || typeof gap.gapId !== 'string' || gaps.has(gap.gapId) || !stringArray(gap.evidenceIds)
      || gap.evidenceIds.some(id => !evidence.has(id)) || !['unread','unsupported','unbound','unexplained','parse_regression'].includes(gap.category)
      || !['open','resolved'].includes(gap.status) || !Array.isArray(gap.resolutionHistory)) throw new Error('invalid_coverage_gap');
    gaps.add(gap.gapId);
  }
  for (const fact of doc.unknownFacts) {
    if (!fact || typeof fact.unknownFactId !== 'string' || ids.has(fact.unknownFactId) || fact.snapshotId !== doc.snapshotId
      || fact.canonicalClass !== 'unknown_observation' || fact.assertions?.gameplayEffect !== 'unknown'
      || !['unknown_script_region','unknown_binding','unknown_object_behavior','opaque_source_member','unsupported_structure'].includes(fact.factType)
      || !['confirmed','partial','unsupported','unknown','coverage_regression'].includes(fact.coverageStatus)
      || !['stable','candidate'].includes(fact.identityStatus) || !fact.identity || !fact.location || !fact.reason
      || !stringArray(fact.sourceEvidenceIds) || fact.sourceEvidenceIds.some(id => !evidence.has(id))
      || !stringArray(fact.relatedGapIds) || fact.relatedGapIds.some(id => !gaps.has(id))
      || !hashPattern.test(fact.contentHash) || !hashPattern.test(fact.semanticHash) || !hashPattern.test(fact.structureHash)
      || !fact.firstSeenSnapshot || !['known','unknown'].includes(fact.knowledgeState)
      || fact.coverageStatus === 'confirmed' && (!fact.resolution || fact.knowledgeState !== 'known')) throw new Error('invalid_unknown_fact');
    ids.add(fact.unknownFactId);
  }
  if (doc.coverageGaps.some(gap => !ids.has(gap.affectedScope))) throw new Error('dangling_gap_scope');
}

/** Unified canonical access; the known collection is returned without alteration. */

/** A1 stores the original archive under its SHA name; the map repository may keep
 * the user's filename instead. Only the same complete SHA can satisfy that ref. */
export async function resolveStoredMapEvidence(directory:string,ref:string,sourceSha:string):Promise<string> {
  try {const file=await boundedPath(directory,ref);if(/^source[/\\].+[.]w3[xm]$/iu.test(ref)&&sha(await readFile(file))!==sourceSha)throw new Error('original_map_hash_mismatch');return file;} catch(error) {
    if((error as NodeJS.ErrnoException).code!=='ENOENT'||!new RegExp('^source/'+sourceSha+'\\.(?:w3x|w3m)$','u').test(ref))throw error;
    const candidates=await readdir(path.join(directory,'source'),{withFileTypes:true});
    for(const candidate of candidates){if(!candidate.isFile()||!/[.]w3[xm]$/iu.test(candidate.name))continue;
      const file=await boundedPath(directory,'source/'+candidate.name);
      if(sha(await readFile(file))===sourceSha)return file;
    }
    throw error;
  }
}
export async function readCanonicalFactSnapshot(
  directory: string,
  sourceSha: string,
  knownLayer: CommonFactLayerDocument | null = null,
): Promise<CanonicalFactSnapshot> {
  const unavailable = (availability: CanonicalFactSnapshot['unknownAvailability'], issue: string): CanonicalFactSnapshot =>
    ({knownLayer, unknownLayer: null, unknownAvailability: availability, issues: [issue]});
  try {
    let serialized: Buffer;
    try { serialized = await readFile(path.join(directory, 'artifacts/coverage/facts/manifest.json')); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return unavailable('legacy_missing', 'legacy_missing: no canonical unknown ledger');
      throw error;
    }
    const manifest = JSON.parse(serialized.toString('utf8'));
    if (manifest.schemaVersion !== 1 || manifest.sourceSha256 !== sourceSha || !hashPattern.test(manifest.sha256)
      || typeof manifest.coverageRunId !== 'string') throw new Error('invalid_unknown_manifest');
    const coverage = path.join(directory, 'artifacts/coverage');
    const facts = path.join(coverage, 'facts');
    const file = await boundedPath(facts, manifest.graphFile);
    const endGraph=performanceSpan('canonical.graph_load',{sourceSha});
    const data = await readFile(file);
    if (data.length > 128*1024*1024 || sha(data) !== manifest.sha256) throw new Error('unknown_graph_integrity_failed');
    const doc: unknown = JSON.parse(data.toString('utf8'));
    validateCoverageDocument(doc, sourceSha);
    endGraph();
    if (doc.coverageRunId !== manifest.coverageRunId) throw new Error('unknown_ledger_run_mismatch');
    const run = await boundedPath(path.join(coverage, 'runs'), manifest.coverageRunId);
    const meta = JSON.parse(await readFile(path.join(run, 'manifest.json'), 'utf8'));
    if (meta.sourceSha256 !== sourceSha || meta.ledgerIntegrity !== 'valid' || JSON.stringify(meta.parserIdentity) !== JSON.stringify(doc.parserIdentity))
      throw new Error('A1_identity_or_integrity_unavailable');
    const bytes = await readFile(path.join(run,'evidence.jsonl'));
    const entry = meta.files?.find((f: {path: string}) => f.path === 'evidence.jsonl');
    if (!entry || sha(bytes) !== entry.sha256) throw new Error('A1_evidence_index_integrity_failed');
    const records = new Map<string, any>(bytes.toString('utf8').trim().split(/\r?\n/).filter(Boolean).map(line => {
      const row=JSON.parse(line);return [row.evidenceId,row];
    }));
    const referenced = new Set(doc.unknownFacts.flatMap(f => f.sourceEvidenceIds));
    const inventoryEntry=meta.files?.find((f:{path:string})=>f.path==='source_inventory.json');
    const inventoryBytes=await readFile(path.join(run,'source_inventory.json'));
    if (!inventoryEntry||sha(inventoryBytes)!==inventoryEntry.sha256) throw new Error('A1_inventory_integrity_failed');
    const root=JSON.parse(inventoryBytes.toString('utf8')).members.find((m:{sourceKind:string})=>m.sourceKind==='map_root');
    const rootEvidence=(root?.evidenceIds ?? []).find((id:string)=>records.get(id)?.evidenceKind==='stored_bytes');
    if (!rootEvidence||records.get(rootEvidence)?.rawHash!==sourceSha) throw new Error('original_source_unavailable');
    referenced.add(rootEvidence);
    const files = new Map<string,Buffer>();
    const bufferMetrics={sourceSha,reads:0,cacheHits:0,retainedBytes:0,peakRetainedBytes:0};
    const endSources=performanceSpan('canonical.evidence_sources',bufferMetrics);
    const resolvedPaths=new Map<string,string>();
    const identityEvidence:NonNullable<CanonicalFactSnapshot['identityEvidence']>={};
    const decodedEvidenceHashes:Record<string,string>={};
    const scriptIds=new Set(doc.unknownFacts.filter(f=>f.factType==='unknown_script_region'||f.factType==='unknown_binding').flatMap(f=>f.sourceEvidenceIds));
    for (const id of referenced) {
      const record=records.get(id);if (!record) throw new Error('raw_evidence_missing');
      const ref=record.rawBytesRef;
      let rawPath:string;
      try {rawPath=resolvedPaths.get(ref.path)??await resolveStoredMapEvidence(directory,ref.path,sourceSha);resolvedPaths.set(ref.path,rawPath);}
      catch(error) {if((error as NodeJS.ErrnoException).code==='ENOENT')throw new Error('source_missing: original raw evidence file absent');throw error;}
      let raw=files.get(rawPath);
      if (!raw) {try {raw=await readFile(rawPath);} catch {throw new Error('source_read_failed: original raw evidence unreadable');}files.set(rawPath,raw);bufferMetrics.reads++;bufferMetrics.retainedBytes+=raw.length;bufferMetrics.peakRetainedBytes=Math.max(bufferMetrics.peakRetainedBytes,bufferMetrics.retainedBytes);}
      else bufferMetrics.cacheHits++;
      if (!Number.isSafeInteger(ref.start) || !Number.isSafeInteger(ref.end) || ref.start<0 || ref.end<ref.start
        || ref.end>raw.length || sha(raw.subarray(ref.start,ref.end))!==record.rawHash) throw new Error('raw_evidence_integrity_failed');
      if(record.evidenceKind==='decoded_bytes')decodedEvidenceHashes[id]=record.rawHash;
      if (scriptIds.has(id) && record.evidenceKind==='decoded_bytes') {
        const bytes=raw.subarray(ref.start,ref.end);let text:string,encoding:string;
        try {text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);encoding='utf-8';}
        catch {text=bytes.toString('latin1');encoding='latin1';}
        identityEvidence[id]={text,encoding,rawHash:record.rawHash};
      }
    }
    endSources();
    if (knownLayer && knownLayer.mapSha256 !== sourceSha) throw new Error('known_unknown_snapshot_mismatch');
    const knownIds=new Set(knownLayer?.facts.filter(f=>f.status==='confirmed').map(f=>f.id));
    for (const fact of doc.unknownFacts.filter(f=>f.coverageStatus==='confirmed')) {
      const resolution=fact.resolution;
      if (!resolution || resolution.sourceSha256!==sourceSha || resolution.snapshotId!==doc.snapshotId
        || !resolution.knownFactIds.length || resolution.knownFactIds.some(id=>!knownIds.has(id))
        || resolution.evidenceIds.some(id=>!fact.sourceEvidenceIds.includes(id))) throw new Error('knowledge_resolution_unverifiable');
    }
    return {knownLayer, unknownLayer: doc, unknownAvailability: 'available', issues: [],identityEvidence,decodedEvidenceHashes};
  } catch (error) {
    return unavailable('source_unavailable', error instanceof Error ? error.message : String(error));
  }
}
