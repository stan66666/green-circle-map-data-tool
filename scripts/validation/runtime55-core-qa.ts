// Current-source core QA for an already imported, inactive runtime candidate.
// All mutations are confined to a fresh child of a lifecycle TEMP workspace.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,readFile,readdir,realpath,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const [sourceArg,mapArg,candidateArg,tempArg,outArg]=process.argv.slice(2);
assert(sourceArg&&mapArg&&candidateArg&&tempArg&&outArg,'sourceRoot importedMapDirectory candidateDirectory freshManagedTempChild outputDirectory required');
const root=path.resolve(sourceArg),sourceMap=path.resolve(mapArg),candidate=path.resolve(candidateArg),temp=path.resolve(tempArg),out=path.resolve(outArg);
assert.equal(path.resolve(process.cwd()),root,'run from the exact source checkout whose parser bytes are being approved');
const markerRoot=path.dirname(path.dirname(temp)),marker=JSON.parse(await readFile(path.join(markerRoot,'.lifecycle.json'),'utf8'));
assert.equal(path.basename(path.dirname(temp)),'data');assert.equal(marker.schemaVersion,1);assert.equal(marker.kind,'TEMP');assert.equal(marker.payloadDirectory,'data');assert(['running','ready'].includes(marker.state));assert.equal(marker.workspaceId,path.basename(markerRoot));
await assert.rejects(stat(temp),{code:'ENOENT'});await mkdir(temp);await mkdir(out,{recursive:true});
const sha=(v:Uint8Array|string)=>createHash('sha256').update(v).digest('hex');
const readJson=async(file:string)=>JSON.parse(await readFile(file,'utf8'));
const fromRoot=(name:string)=>import(pathToFileURL(path.join(root,'src',name)).href);
const store=await fromRoot('modules/maps/services/reconstruction-snapshot-store.ts');
const {runtimeSemanticProof}=await fromRoot('modules/maps/services/runtime-contract-compiler.ts');
const {currentSnapshotRules}=await fromRoot('modules/comparison/services/snapshot-identity.ts');
const {TowerPlayerProfileReader}=await fromRoot('modules/tower-player-profiles/services/tower-player-profile-reader.ts');
const {ClassifiedTowerService}=await fromRoot('modules/classified-towers/services/classified-tower-service.ts');
const {ComparisonService}=await fromRoot('modules/comparison/services/comparison-service.ts');
const {readCommonFactLayer}=await fromRoot('modules/comparison/services/common-fact-comparison-service.ts');
const {readCanonicalFactSnapshot}=await fromRoot('modules/maps/services/canonical-coverage-service.ts');
const {readMechanicSnapshot}=await fromRoot('modules/maps/services/mechanic-fact-service.ts');
const report:any={schemaVersion:1,status:'FAIL',scope:'CURRENT_SOURCE_CORE_QA_OF_OWN_IMPORTED_CANDIDATE; same-original native/reconstructed comparison is correction separation only, not a second historical map',sourceRoot:root,sourceMap,candidate,temp,formalActivation:false,checks:{},startedAt:new Date().toISOString()};
let current:any;
try{
 const manifest=await readJson(path.join(sourceMap,'artifacts/manifest.json')),rules=currentSnapshotRules(root),mapHash=manifest.mapSha256;
 assert.equal(rules.parserVersion,'55');assert.equal(manifest.snapshotIdentity.parserBuildSha256,rules.parserBuildSha256);assert.equal(manifest.snapshotIdentity.sourceSha256,mapHash);assert(['ready','needs_review'].includes(manifest.status));
 report.currentRules=rules;report.mapHash=mapHash;report.importManifestSha256=sha(await readFile(path.join(sourceMap,'artifacts/manifest.json')));
 const registry=await readJson(path.join(root,'config/runtime-contracts/registry.json')),entry=registry.entries.find((e:any)=>e.originalMapSha256===mapHash);assert(entry);
 const archive=await readFile(path.join(root,'config/runtime-contracts',entry.archive));assert.equal(sha(archive),entry.archiveSha256);
 const originalManifest=await readFile(path.join(candidate,'snapshot-manifest.json'));report.sourceCandidateManifestSha256=sha(originalManifest);assert.equal(JSON.parse(originalManifest.toString()).activationEligible,false);
 const loaded=await store.readReconstructionSnapshot(candidate,mapHash);report.checks.fullLineageReload='PASS';
 assert.deepEqual(runtimeSemanticProof(loaded.common,loaded.mechanics,loaded.structures.cases),entry.semanticProof);report.semanticProof=entry.semanticProof;
 assert.deepEqual({towers:loaded.structures.cases.length,sourceRules:loaded.mapping.length,mechanics:loaded.mechanics.mechanics.length,corrections:loaded.corrections.length,issues:loaded.structures.cases.reduce((n:number,c:any)=>n+c.issues.length,0)},{towers:104,sourceRules:1820,mechanics:823,corrections:26,issues:622});report.counts=loaded.manifest.counts;
 const raw=await readFile(path.join(sourceMap,'artifacts/runtime_contract_input.json')),materialized=JSON.parse(raw.toString('utf8'));
 assert.equal(loaded.manifest.inputManifestSha256,createHash('sha256').update(entry.archiveSha256).update(raw).digest('hex'));assert.equal(materialized.base.originalMapSha256,mapHash);assert.equal(materialized.materialization.originalMapSha256,mapHash);assert.equal(materialized.materialization.source,'own_imported_map_artifacts');assert.equal(materialized.materialization.membersVerified,16);assert(materialized.materialization.sourceNodesVerified>0);
 report.cleanOwnMapImport={status:'PASS',materializationSha256:sha(raw),materialization:materialized.materialization,parserBuildSha256:rules.parserBuildSha256,activePointerCreated:false};
 await assert.rejects(stat(path.join(sourceMap,'fact-snapshots/reconstruction/active.json')),{code:'ENOENT'});
 await writeFile(path.join(out,'clean-own-import.json'),JSON.stringify({...report.cleanOwnMapImport,sourceMap,importManifestSha256:report.importManifestSha256,sourceCandidateManifestSha256:report.sourceCandidateManifestSha256},null,2));
 await assert.rejects(store.readReconstructionSnapshot(candidate,'b'.repeat(64)),/reconstruction_snapshot_identity/u);report.checks.crossMapRejection='PASS';
 const nodes=loaded.common.reconstructionNodeMappings??[];assert.equal(nodes.length,175);assert(nodes.every((n:any)=>n.origin.originalMapSha256===mapHash&&n.disposition&&n.reason));
 await writeFile(path.join(out,'semantic-node-dispositions.json'),JSON.stringify({status:'PASS',mapHash,total:nodes.length,records:nodes},null,2));report.checks.semanticNodeMapping={status:'PASS',count:nodes.length};
 const sources=(await readdir(path.join(sourceMap,'source'))).filter((name:string)=>/\.w3[xm]$/iu.test(name));assert(sources.length>0);let sourceFile='';for(const name of sources){const file=path.join(sourceMap,'source',name);if(sha(await readFile(file))===mapHash){sourceFile=file;break;}}assert(sourceFile,'hash-verified own imported source required');
 const artifactNames=['manifest.json','version_info.json','announcements','audit','common_facts','coverage','monsters','pets','player_profiles','raw','tower_database'];
 const clone=async(label:string)=>{const dataDirectory=path.join(temp,label);await mkdir(path.join(dataDirectory,'artifacts'),{recursive:true});for(const name of artifactNames){try{await cp(path.join(sourceMap,'artifacts',name),path.join(dataDirectory,'artifacts',name),{recursive:true});}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}}
 const id=manifest.mapId+'-'+label;await writeFile(path.join(dataDirectory,'artifacts/manifest.json'),JSON.stringify({...manifest,mapId:id}));
 await mkdir(path.join(dataDirectory,'source'));const original=path.join(dataDirectory,'source',mapHash+'.w3x');await cp(sourceFile,original);return {id,seriesId:'runtime55-core-qa',name:'Own imported map core QA',version:manifest.mapVersion??'V9.0.1',filePath:original,repositoryFilePath:original,fileHash:mapHash,fileSize:(await stat(original)).size,fileModifiedAt:null,dataDirectory,createdAt:manifest.parsedAt,updatedAt:manifest.parsedAt,notes:'Owned one-original QA view; only copied registration manifest mapId rebound; all native evidence and snapshot identities retained',deletedAt:null,dataRole:'user'};};
 const native=await clone('native');current=await clone('reconstructed');
 const snapshot=path.join(temp,'snapshot');await mkdir(snapshot);for(const name of ['snapshot-manifest.json','common.json.gz','mechanics.json.gz','mapping.json.gz','corrections.json.gz','structures.json.gz'])await cp(path.join(candidate,name),path.join(snapshot,name));
 const gates=Object.fromEntries(store.ACTIVATION_GATES.map((g:string)=>[g,true]));await assert.rejects(store.activateReconstruction(current.dataDirectory,snapshot,mapHash,gates),/reconstruction_not_eligible/u);report.checks.ineligibleRejection='PASS';
 const staged=await readJson(path.join(snapshot,'snapshot-manifest.json'));staged.activationEligible=true;staged.gate='ISOLATED_CORE_QA_ONLY';await writeFile(path.join(snapshot,'snapshot-manifest.json'),JSON.stringify(staged));await store.activateReconstruction(current.dataDirectory,snapshot,mapHash,gates);report.checks.isolatedActivation='PASS';
 const pointer=path.join(current.dataDirectory,'fact-snapshots/reconstruction/active.json'),before=await readFile(pointer);await assert.rejects(store.activateReconstruction(current.dataDirectory,snapshot,mapHash,{...gates,comparison:false}),/reconstruction_activation_gate_failed/u);assert.deepEqual(await readFile(pointer),before);report.checks.failedGateAtomicity='PASS';
 const repo={listMaps:()=>[current],getByIds:()=>new Map([[current.id,current]])},profiles=new TowerPlayerProfileReader(repo),counts={growth:0,hero:0,classified:0};
 for(const c of loaded.structures.cases.filter((c:any)=>c.category!=='classified')){const v=await profiles.get({mapHash,category:c.category,towerId:c.rawcode});assert.equal(v?.reconstruction?.originalMapSha256,mapHash,c.rawcode);assert.equal(v.reconstruction.sourceRules.length,c.sourceRules.length,c.rawcode);counts[c.category as 'growth'|'hero']++;}
 const classified=await new ClassifiedTowerService(repo).getMapData(current.id),towers=classified.categories.flatMap((c:any)=>c.towers);for(const c of loaded.structures.cases.filter((c:any)=>c.category==='classified')){const tower=towers.find((t:any)=>t.internalId===c.rawcode);assert.equal(tower?.reconstruction?.originalMapSha256,mapHash,c.rawcode);counts.classified++;}assert.deepEqual(counts,{growth:18,hero:35,classified:51});report.checks.normalServices={status:'PASS',counts,missing:[]};
 const common=await readCommonFactLayer(path.join(current.dataDirectory,'artifacts'),mapHash);assert(common?.reconstructionSnapshot);const canonical=await readCanonicalFactSnapshot(current.dataDirectory,mapHash,common),mechanics=await readMechanicSnapshot(current.dataDirectory,canonical);assert.equal(mechanics.availability,'available');assert.equal(mechanics.document.mechanics.length,823);report.checks.effectiveCommonAndMechanicReaders='PASS';
 await writeFile(path.join(out,'core-progress.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({stage:'core-store-readers',status:'PASS',counts}));
 // Two views of ONE original import rebind only copied registration mapId.
 // This proves correction separation and cannot certify a second historical map.
 const comparisonRepo={listMaps:()=>[native,current],getByIds:()=>new Map([[native.id,native],[current.id,current]])};
 const comparison=await new ComparisonService({repository:comparisonRepo}).compare({baselineMapId:native.id,currentMapId:current.id});
 await writeFile(path.join(out,'same-original-correction-comparison.json'),JSON.stringify(comparison));const m=comparison.mechanicComparison;assert(m);assert.equal(m.events.length,823);assert.equal(m.summary.knowledgeGains,823);assert.equal(m.summary.coverageRegressions,0);assert.equal(m.summary.mechanicChanges,0);assert.equal(m.summary.newlyDiscoveredGameplayChanges,0);assert(m.events.every((e:any)=>e.sourceChanged===false&&e.gameplayEffectConfirmed===false));assert(m.nativeInputCounts.baseline>0&&m.nativeInputCounts.current>0);assert.equal(m.nativeSourceComparison.issues.length,0);report.checks.comparisonCorrectionSeparation={status:'PASS',scope:'SAME_ORIGINAL_NATIVE_VS_RECONSTRUCTED',events:m.events.length,summary:m.summary,nativeInputCounts:m.nativeInputCounts,nativeSummary:m.nativeSourceComparison.summary};
 const plain=await new TowerPlayerProfileReader({listMaps:()=>[native]}).get({mapHash,category:'hero',towerId:loaded.structures.cases.find((c:any)=>c.category==='hero').rawcode});assert(!plain?.reconstruction);report.checks.nativePathNoReconstructionLeak='PASS';
 await store.rollbackReconstruction(current.dataDirectory,mapHash);assert.equal(await store.readActiveReconstruction(current.dataDirectory,mapHash),null);report.checks.rollback='PASS';
 assert.equal(sha(await readFile(path.join(candidate,'snapshot-manifest.json'))),report.sourceCandidateManifestSha256);assert.equal(sha(await readFile(path.join(sourceMap,'artifacts/manifest.json'))),report.importManifestSha256);report.originalCandidateUnchanged=true;report.status='PASS';
 await writeFile(path.join(out,'tower-cases.json'),JSON.stringify(loaded.structures.cases.map((c:any)=>({category:c.category,rawcode:c.rawcode}))));
}catch(error){report.error=error instanceof Error?error.stack:String(error);process.exitCode=1;}finally{report.finishedAt=new Date().toISOString();await writeFile(path.join(out,'core-qa.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,checks:report.checks,error:report.error}));}
