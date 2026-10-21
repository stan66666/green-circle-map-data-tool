import {decodeReconstructionStorage,jsonSemanticHash} from './reconstruction-storage-codec.js';
import {performanceSpan} from './performance-trace.js';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,rename,mkdir,copyFile,realpath,stat,unlink} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import type {CommonFactLayerDocument} from '@/shared/types/common-fact-layer.js';
import type {MechanicFactDocument} from '@/shared/types/mechanic-fact.js';
import type {ReconstructionInputCase,CorrectionProvenance,ReconstructionMappingEntry} from '@/shared/types/reconstruction.js';
import {validateReconstructionMechanics} from './reconstruction-mechanic-validation.js';
export const ACTIVATION_GATES=['inventory','mapping','sourceLineage','versionIsolation','correctionSeparation','comparison','historicalCompatibility','rollback','runtimeReaders'] as const;
export interface ReconstructionSnapshotManifest {schemaVersion:1;snapshotId:string;originalMapSha256:string;adapterRevision:string;inputManifestSha256:string;activationEligible:boolean;counts:{towers:number;sourceRules:number;commonFacts:number;mechanics:number;corrections:number;sharedDefinitions:number};files:Record<string,{sha256:string;decodedSha256:string;semanticSha256?:string;bytes:number}>;gate:string}
interface ActivePointer {schemaVersion:1;originalMapSha256:string;snapshotDirectory:string;manifestSha256:string;previous:Omit<ActivePointer,'previous'>|null;gates:Record<string,boolean>}
export interface RuntimeReconstruction {manifest:ReconstructionSnapshotManifest;common:CommonFactLayerDocument;mechanics:MechanicFactDocument;mapping:ReconstructionMappingEntry[];corrections:CorrectionProvenance[];structures:{semanticNodeViews?:Array<{rawcode:string;category:string;mapping:ReconstructionMappingEntry;mechanics:unknown[]}>;cases:ReconstructionInputCase[];sharedSourceDefinitions:unknown[];sharedReferencedDefinitions:Record<string,unknown>}}
export type RuntimeComparisonReconstruction=Omit<RuntimeReconstruction,'structures'>;
export type RuntimeTowerReconstruction=Pick<RuntimeReconstruction,'manifest'|'structures'>;
type SnapshotConsumer='all'|'comparison'|'tower';
const snapshotCache=new Map<string,RuntimeReconstruction|RuntimeComparisonReconstruction|RuntimeTowerReconstruction>();
function immutable(value:unknown):void {if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))immutable(child);}}
const digest=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
async function json(file:string){return JSON.parse((await readFile(file)).toString('utf8').replace(/^\uFEFF/u,''));}
async function confined(base:string,file:string){const root=await realpath(base),target=await realpath(file);if(!target.startsWith(root+path.sep))throw new Error('reconstruction_path_escape');return target;}
export function readReconstructionSnapshot(directory:string,sha:string,manifestSha:string|undefined,consumer:'comparison'):Promise<RuntimeComparisonReconstruction>;
export function readReconstructionSnapshot(directory:string,sha:string,manifestSha:string|undefined,consumer:'tower'):Promise<RuntimeTowerReconstruction>;
export function readReconstructionSnapshot(directory:string,sha:string,manifestSha?:string,consumer?:'all'):Promise<RuntimeReconstruction>;
export async function readReconstructionSnapshot(directory:string,expectedMapSha256:string,expectedManifestSha256?:string,consumer:SnapshotConsumer='all'):Promise<RuntimeReconstruction|RuntimeComparisonReconstruction|RuntimeTowerReconstruction>{
 if(process.env.GC_COMPARE_FULL_SNAPSHOT_REFERENCE==='1'&&process.env.GC_COMPARISON_PROFILE_FILE)consumer='all';
 const endLoad=performanceSpan('snapshot.total',{directory,consumer});
 const raw=await readFile(path.join(directory,'snapshot-manifest.json'));
 if(expectedManifestSha256&&digest(raw)!==expectedManifestSha256)throw new Error('reconstruction_manifest_integrity');
 const manifest=JSON.parse(raw.toString('utf8')) as ReconstructionSnapshotManifest;
 if(manifest.schemaVersion!==1||manifest.originalMapSha256!==expectedMapSha256||!/^reconstruction:[a-f0-9]{64}:[a-f0-9]{64}$/u.test(manifest.snapshotId)||!manifest.snapshotId.startsWith('reconstruction:'+expectedMapSha256+':')||manifest.counts.towers!==104||manifest.counts.sourceRules!==1820)throw new Error('reconstruction_snapshot_identity');
 const cacheKey=path.resolve(directory)+':'+expectedMapSha256+':'+digest(raw);const cached=snapshotCache.get(cacheKey+':'+consumer)??(consumer!=='all'?snapshotCache.get(cacheKey+':all'):undefined);
 const payloads:Record<string,unknown>={};
 for(const key of ['common','mechanics','mapping','corrections','structures']){
  const info=manifest.files[key];if(!info||!/^[a-f0-9]{64}$/u.test(info.sha256)||!/^[a-f0-9]{64}$/u.test(info.decodedSha256))throw new Error('reconstruction_snapshot_member_missing');
  const file=await confined(directory,path.join(directory,key+'.json.gz'));if((await stat(file)).size>64*1024*1024)throw new Error('reconstruction_archive_bounds');
  const endRead=performanceSpan('snapshot.read_hash',{key});const bytes=await readFile(file);if(bytes.length!==info.bytes||digest(bytes)!==info.sha256)throw new Error('reconstruction_archive_integrity');endRead();
  if(cached||(consumer==='tower'&&key!=='structures')||(consumer==='comparison'&&key==='structures'))continue;
  const endDecode=performanceSpan('snapshot.decompress',{key});const decoded=gunzipSync(bytes,{maxOutputLength:256*1024*1024});endDecode();if(digest(decoded)!==info.decodedSha256)throw new Error('reconstruction_decoded_integrity');const endParse=performanceSpan('snapshot.parse',{key,decodedBytes:decoded.length});const endJson=performanceSpan('snapshot.json_parse',{key});const encoded=JSON.parse(decoded.toString('utf8'));endJson();const endReferences=performanceSpan('snapshot.references',{key});payloads[key]=decodeReconstructionStorage(encoded);endReferences();const endSemantic=performanceSpan('snapshot.semantic_hash',{key});if(info.semanticSha256&&jsonSemanticHash(payloads[key])!==info.semanticSha256)throw new Error('reconstruction_storage_semantic_integrity');endSemantic();endParse();
 }
 if(cached){endLoad();return cached;}
 const result={manifest,...payloads} as unknown as RuntimeReconstruction;
 const {common,mechanics,structures,mapping,corrections}=result;
 if(consumer!=='comparison'){
  if(structures.cases.length!==104||structures.cases.reduce((n,c)=>n+c.sourceRules.length,0)!==1820)throw new Error('reconstruction_structure_inventory');
  for(const c of structures.cases){if(c.originalMapSha256!==expectedMapSha256)throw new Error('reconstruction_case_cross_map');for(const rule of c.sourceRules)for(const e of rule.evidence)if((e.mapSha256!==undefined&&e.mapSha256!==expectedMapSha256)||(e.originalMapSha256!==undefined&&e.originalMapSha256!==expectedMapSha256))throw new Error('reconstruction_structure_evidence_cross_map');}
 }
 if(consumer!=='tower'){
 if(common.mapSha256!==expectedMapSha256||common.generatedFrom!=='tower_reconstruction'||common.reconstructionSnapshot?.snapshotId!==manifest.snapshotId||common.reconstructionSnapshot.inputManifestSha256!==manifest.inputManifestSha256||common.reconstructionSnapshot.adapterRevision!==manifest.adapterRevision||common.facts.length!==manifest.counts.commonFacts||mechanics.mechanics.length!==manifest.counts.mechanics||corrections.length!==manifest.counts.corrections||mapping.length!==1820)throw new Error('reconstruction_member_identity');
 const ids=new Set(common.facts.map(f=>f.id));const sources=new Set(common.sources.map(s=>s.id));const entityIds=new Set(common.entities.map(e=>e.id));const relationIds=new Set(common.relations.map(r=>r.id));
 if(relationIds.size!==common.relations.length)throw new Error('reconstruction_duplicate_relation');
 for(const r of common.relations)if(!entityIds.has(r.fromEntityId)||!entityIds.has(r.toEntityId)||!r.sourceIds.length||r.sourceIds.some(id=>!sources.has(id)))throw new Error('reconstruction_relation_lineage');
 for(const f of common.facts)if(f.subjectKind==='relation'&&!relationIds.has(f.subjectId))throw new Error('reconstruction_relation_fact_identity');
 if(ids.size!==common.facts.length||sources.size!==common.sources.length||common.entities.filter(e=>e.roles.includes('tower')).length!==104||new Set(common.entities.map(e=>e.id)).size!==common.entities.length)throw new Error('reconstruction_duplicate_identity');
 for(const f of common.facts){if(f.sourceIds.some(id=>!sources.has(id)))throw new Error('reconstruction_dangling_evidence');if(f.reconstructionOrigin&&(f.reconstructionOrigin.originalMapSha256!==expectedMapSha256||f.reconstructionOrigin.snapshotId!==manifest.snapshotId||!f.reconstructionOrigin.evidence.length))throw new Error('reconstruction_fact_cross_map');}
 for(const c of corrections)if(c.originalMapSha256!==expectedMapSha256||c.snapshotId!==manifest.snapshotId||c.newFactIds.some(id=>!ids.has(id))||!c.originalRetained)throw new Error('reconstruction_correction_cross_map');
 for(const m of mapping)if(m.origin.originalMapSha256!==expectedMapSha256||m.commonFactIds.some(id=>!ids.has(id)))throw new Error('reconstruction_mapping_cross_map');
 for(const m of common.reconstructionNodeMappings??[])if(m.origin.originalMapSha256!==expectedMapSha256||m.origin.snapshotId!==manifest.snapshotId||!m.origin.evidence.length||m.commonFactIds.some(id=>!ids.has(id))||m.mechanicIds.some(id=>!mechanics.mechanics.some(k=>k.mechanicId===id)))throw new Error('reconstruction_semantic_node_lineage');
 const endValidation=performanceSpan('snapshot.lineage_validation');validateReconstructionMechanics(mechanics,{knownLayer:common,unknownLayer:null,unknownAvailability:'legacy_missing',issues:[]});
endValidation();}
 const endFreeze=performanceSpan('snapshot.immutable');immutable(result);endFreeze();snapshotCache.clear();snapshotCache.set(cacheKey+':'+consumer,result);endLoad();return result;
}
/** Missing pointer means legacy mode. Corruption is an error, never silent fallback. */
export function readActiveReconstruction(directory:string,sha:string,consumer:'comparison'):Promise<RuntimeComparisonReconstruction|null>;
export function readActiveReconstruction(directory:string,sha:string,consumer:'tower'):Promise<RuntimeTowerReconstruction|null>;
export function readActiveReconstruction(directory:string,sha:string,consumer?:'all'):Promise<RuntimeReconstruction|null>;
export async function readActiveReconstruction(mapDirectory:string,expectedMapSha256:string,consumer:SnapshotConsumer='all'):Promise<RuntimeReconstruction|RuntimeComparisonReconstruction|RuntimeTowerReconstruction|null>{
 const root=path.join(mapDirectory,'fact-snapshots/reconstruction');let pointer:ActivePointer;
 try{pointer=await json(path.join(root,'active.json'));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}
 if(pointer.schemaVersion!==1||pointer.originalMapSha256!==expectedMapSha256||!/^[a-f0-9]{64}$/u.test(pointer.snapshotDirectory)||ACTIVATION_GATES.some(k=>pointer.gates[k]!==true))throw new Error('invalid_reconstruction_active_pointer');
 const directory=await confined(root,path.join(root,'snapshots',pointer.snapshotDirectory));
 const snapshot=consumer==='tower'?await readReconstructionSnapshot(directory,expectedMapSha256,pointer.manifestSha256,'tower'):consumer==='comparison'?await readReconstructionSnapshot(directory,expectedMapSha256,pointer.manifestSha256,'comparison'):await readReconstructionSnapshot(directory,expectedMapSha256,pointer.manifestSha256);
 if(!snapshot.manifest.activationEligible)throw new Error('reconstruction_active_not_eligible');
 return snapshot;
}
async function atomicPointer(root:string,pointer:ActivePointer){const temp=path.join(root,'active-'+randomUUID()+'.tmp');await writeFile(temp,JSON.stringify(pointer));try{await rename(temp,path.join(root,'active.json'));}catch(e){await unlink(temp).catch(()=>undefined);throw e;}}
/** All gates precede the one atomic pointer replacement; legacy files are untouched. */
export async function activateReconstruction(mapDirectory:string,isolatedDirectory:string,sha:string,gates:Record<typeof ACTIVATION_GATES[number],boolean>):Promise<void>{
 if(ACTIVATION_GATES.some(k=>gates[k]!==true))throw new Error('reconstruction_activation_gate_failed');
 const snapshot=await readReconstructionSnapshot(isolatedDirectory,sha);if(!snapshot.manifest.activationEligible)throw new Error('reconstruction_not_eligible');
 const root=path.join(mapDirectory,'fact-snapshots/reconstruction'),manifestBytes=await readFile(path.join(isolatedDirectory,'snapshot-manifest.json')),key=digest(manifestBytes),destination=path.join(root,'snapshots',key);
 await mkdir(destination,{recursive:true});for(const name of ['snapshot-manifest.json',...['common','mechanics','mapping','corrections','structures'].map(k=>k+'.json.gz')])await copyFile(path.join(isolatedDirectory,name),path.join(destination,name));
 await readReconstructionSnapshot(destination,sha,key);
 let previous:ActivePointer|null=null;try{previous=await json(path.join(root,'active.json'));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 if(previous)await readActiveReconstruction(mapDirectory,sha);
 await atomicPointer(root,{schemaVersion:1,originalMapSha256:sha,snapshotDirectory:key,manifestSha256:key,previous:previous?{...previous,previous:undefined} as unknown as Omit<ActivePointer,'previous'>:null,gates});
}
export async function rollbackReconstruction(mapDirectory:string,sha:string):Promise<void>{
 const root=path.join(mapDirectory,'fact-snapshots/reconstruction');const pointer=await json(path.join(root,'active.json')) as ActivePointer;
 await readActiveReconstruction(mapDirectory,sha);
 if(pointer.previous){await readReconstructionSnapshot(path.join(root,'snapshots',pointer.previous.snapshotDirectory),sha,pointer.previous.manifestSha256);await atomicPointer(root,{...pointer.previous,previous:null});}
 else await rename(path.join(root,'active.json'),path.join(root,'deactivated-'+randomUUID()+'.json'));
}
