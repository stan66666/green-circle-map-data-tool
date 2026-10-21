import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {adaptWithSemanticSupplement} from './reconstruction-semantic-supplement.js';
import {attachReconstructionConfigurations} from './reconstruction-configuration-facts.js';
import {attachReconstructionObjectRelations} from './reconstruction-object-relations.js';
import {validateReconstructionMechanics} from './reconstruction-mechanic-validation.js';
import {encodeReconstructionStorage,decodeReconstructionStorage,jsonSemanticHash} from './reconstruction-storage-codec.js';
import {currentSnapshotRules} from '../../comparison/services/snapshot-identity.js';
import type {MapRecord} from '../types/map.js';
import type {ReconstructionInputCase} from '../../../shared/types/reconstruction.js';
import type {SemanticSupplement} from './reconstruction-semantic-supplement.js';
export const CONTRACT_SEMANTIC_FIELDS=['trigger','conditions','target','operations','executionOrder','formula','parameters','dependencyFactIds','dependencyMechanicIds'] as const;
export function runtimeSemanticProof(common:ReturnType<typeof adaptWithSemanticSupplement>['common'],mechanics:ReturnType<typeof adaptWithSemanticSupplement>['mechanics'],cases:ReconstructionInputCase[]){return {
 comparableCommon:jsonSemanticHash(common.facts.filter(f=>f.comparable).map(({reconstructionOrigin,...f})=>f)),
 mechanics:jsonSemanticHash(mechanics.mechanics.map(m=>({comparisonAnchor:m.comparisonAnchor,subjectId:m.subjectId,...Object.fromEntries(CONTRACT_SEMANTIC_FIELDS.map(k=>[k,m[k]]))}))),
 independentStructures:jsonSemanticHash(cases.map(({corrections,...c})=>c)),issues:jsonSemanticHash(cases.map(c=>({rawcode:c.rawcode,issues:c.issues})))
};}
export interface RuntimeContractEntry {approval?:{file:string;sha256:string};originalMapSha256:string;archive:string;archiveSha256:string;semanticProof:ReturnType<typeof runtimeSemanticProof>;counts:{towers:104;sourceRules:1820;mechanics:823;issues:622;corrections:26}}
/** Preparation only. This function never activates or replaces an active snapshot. */
export async function compileRuntimeContract(map:MapRecord,entry:RuntimeContractEntry,directory:string,progress:(stage:string)=>void){
 const raw=await readFile(path.join(map.dataDirectory,'artifacts','runtime_contract_input.json'));
 const materialized=JSON.parse(raw.toString('utf8')) as {base:{originalMapSha256:string;cases:ReconstructionInputCase[];sharedReferencedDefinitions:Record<string,unknown>;sharedSourceDefinitions:unknown[]};supplement:SemanticSupplement;materialization:{originalMapSha256:string;source:'own_imported_map_artifacts'}};
 if(entry.originalMapSha256!==map.fileHash||materialized.base.originalMapSha256!==map.fileHash||materialized.materialization.originalMapSha256!==map.fileHash||materialized.materialization.source!=='own_imported_map_artifacts')throw new Error('runtime_contract_cross_map');
 progress('生成独立事实与机制');const identity=currentSnapshotRules();
 const inputSha=createHash('sha256').update(entry.archiveSha256).update(raw).digest('hex');
 const out=adaptWithSemanticSupplement(materialized.base.cases,materialized.supplement,{originalMapSha256:map.fileHash,parserRevision:identity.parserVersion+':'+identity.parserBuildSha256,inputManifestSha256:inputSha});
 attachReconstructionConfigurations(out.common,materialized.base.sharedReferencedDefinitions);attachReconstructionObjectRelations(out.common,out.cases);
 progress('核对来源与完整语义');validateReconstructionMechanics(out.mechanics,{knownLayer:out.common,unknownLayer:null,unknownAvailability:'legacy_missing',issues:[]});
 const proof=runtimeSemanticProof(out.common,out.mechanics,out.cases);if(JSON.stringify(proof)!==JSON.stringify(entry.semanticProof)||out.mechanics.mechanics.length!==entry.counts.mechanics||out.corrections.length!==entry.counts.corrections||out.cases.reduce((n,c)=>n+c.issues.length,0)!==entry.counts.issues)throw new Error('runtime_contract_semantic_replay_mismatch');
 await mkdir(directory,{recursive:true});const files:Record<string,{sha256:string;decodedSha256:string;semanticSha256:string;bytes:number}>={};
 const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
 async function save(name:string,value:unknown){progress('保存并校验运行产物：'+name);const semanticSha256=jsonSemanticHash(value),encoded=encodeReconstructionStorage(value);if(jsonSemanticHash(decodeReconstructionStorage(encoded))!==semanticSha256)throw new Error('runtime_contract_storage_semantic_loss');const decoded=Buffer.from(JSON.stringify(encoded)),archive=gzipSync(decoded);await writeFile(path.join(directory,name+'.json.gz'),archive);files[name]={sha256:sha(archive),decodedSha256:sha(decoded),semanticSha256,bytes:archive.length};}
 await save('common',out.common);await save('mechanics',out.mechanics);await save('mapping',out.mapping);await save('corrections',out.corrections);
 await save('structures',{cases:out.cases,sharedSourceDefinitions:[...materialized.base.sharedSourceDefinitions,...materialized.supplement.additionalSourceDefinitions],sharedReferencedDefinitions:materialized.base.sharedReferencedDefinitions,semanticNodeViews:(out.common.reconstructionNodeMappings??[]).map(mapping=>({rawcode:mapping.rawcode,category:mapping.category,mapping,mechanics:out.mechanics.mechanics.filter(m=>mapping.mechanicIds.includes(m.mechanicId)).map(m=>({mechanicId:m.mechanicId,formula:m.formula,conditions:m.conditions,operations:m.operations,parameters:m.parameters,sourceEvidenceIds:m.sourceEvidenceIds,applicability:m.applicability}))}))});
 const manifest={schemaVersion:1,snapshotId:out.snapshotId,originalMapSha256:map.fileHash,adapterRevision:out.adapterRevision,inputManifestSha256:inputSha,files,activationEligible:false,counts:{towers:104,sourceRules:1820,commonFacts:out.common.facts.length,mechanics:out.mechanics.mechanics.length,corrections:out.corrections.length,sharedDefinitions:out.mapping.filter(m=>m.disposition==='shared_definition').length},gate:'OWN_MAP_REPLAY_CANDIDATE_NOT_ACTIVATED'};
 await writeFile(path.join(directory,'snapshot-manifest.json'),JSON.stringify(manifest));return {snapshotId:out.snapshotId,proof};
}
