import {reconcileSourceChanges,type SourceInventory} from '../../services/source-change-reconciliation.js';
import type {ActualMapEvidenceDocument} from '../../types/map-artifact.js';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {readCanonicalFactSnapshot} from '@/modules/maps/services/canonical-coverage-service.js';
import {buildSourceChangeReconciliation} from '../../services/source-change-reconciliation.js';
import type {PlayerFieldChange} from '../../types/comparison.js';
import type {DataCoverageFactDocument} from '@/shared/types/data-coverage.js';
export async function sourceHintFixture(root:string,side:string,columns:Record<string,string>,named=true,memberName='Units\\AbilityData.slk',options:{objectId?:string;idColumn?:'alias'|'unitID';abilityName?:string;additionalRows?:Array<{objectId:string;columns:Record<string,string>}>;members?:Array<{name:string;bytes:Buffer}>}={}){
 const directory=path.join(root,side),run='hint-contract',coverage=path.join(directory,'artifacts/coverage');
 await mkdir(path.join(directory,'source'),{recursive:true});await mkdir(path.join(coverage,'runs',run),{recursive:true});await mkdir(path.join(coverage,'facts'),{recursive:true});
 const digest=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
 const original=Buffer.from(side+JSON.stringify(columns)),mapSha=digest(original),snapshotId='map:'+mapSha;
 await writeFile(path.join(directory,'source/original.w3x'),original);
 const records:Array<Record<string,unknown>>=[],members:Array<Record<string,unknown>>=[];
 const record=(id:string,kind:string,file:string,bytes:Buffer,memberId?:string,name?:string)=>{
  records.push({evidenceId:id,evidenceKind:kind,snapshotId,parserIdentity:{sourceSha256:mapSha},rawHash:digest(bytes),rawBytesRef:{path:file,start:0,end:bytes.length},source:{memberId,sourceName:name}});
 };
 record('root','stored_bytes','source/original.w3x',original);members.push({sourceKind:'map_root',evidenceIds:['root']});
 const entries=Object.entries(columns),table=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"'+(options.idColumn??'alias')+'"\n'+entries.map(([k],i)=>`C;X${i+2};K"${k}"`).join('\n')+'\nC;X1;Y2;K"'+(options.objectId??'A001')+'"\n'+entries.map(([,v],i)=>`C;X${i+2};K"${v}"`).join('\n')+(options.additionalRows??[]).map((row,i)=>`\nC;X1;Y${i+3};K"${row.objectId}"\n`+entries.map(([key],k)=>`C;X${k+2};K"${row.columns[key]??'_'}"`).join('\n')).join('')+'\nE');
 const add=async(id:number,name:string,bytes:Buffer)=>{
  const file='source/member-'+id+'.bin';await writeFile(path.join(directory,file),bytes);
  record('stored-'+id,'stored_bytes',file,bytes,String(id),name);record('decoded-'+id,'decoded_bytes',file,bytes,String(id),name);
  members.push({sourceKind:'archive_member',memberId:String(id),sourceName:name,archiveLocator:{nameHashA:id,nameHashB:2,locale:0,platform:0},hash:{stored:digest(bytes),decoded:digest(bytes)},readStatus:'read_ok',evidenceIds:['stored-'+id,'decoded-'+id]});
 };
 await add(1,memberName,table);if(named)await add(2,'Units\\CampaignAbilityStrings.txt',Buffer.from('[A001]\nTip='+(options.abilityName??'测试技能')));
 for(const [i,m] of (options.members??[]).entries())await add(3+i,m.name,m.bytes);
 const inventory=Buffer.from(JSON.stringify({snapshotId,members})),evidence=Buffer.from(records.map(r=>JSON.stringify(r)).join('\n'));
 const base=path.join(coverage,'runs',run);await writeFile(path.join(base,'source_inventory.json'),inventory);await writeFile(path.join(base,'evidence.jsonl'),evidence);
 await writeFile(path.join(base,'manifest.json'),JSON.stringify({sourceSha256:mapSha,ledgerIntegrity:'valid',parserIdentity:null,files:[{path:'source_inventory.json',sha256:digest(inventory)},{path:'evidence.jsonl',sha256:digest(evidence)}]}));
 const doc:DataCoverageFactDocument={schemaVersion:1,builderVersion:'hint-contract',builderIdentity:{version:'hint-contract',buildSha256:digest(Buffer.from('fixture')),policy:'consumer_contract_only'},canonicalExtension:'unknown_observations',snapshotId,sourceSha256:mapSha,parserIdentity:null,coverageRunId:run,sourceStatus:'available',unknownFacts:[],coverageGaps:[],evidenceIds:records.map(r=>r.evidenceId as string),observationScope:'static_source_observations_not_gameplay',generatedAt:'2026-10-13T00:00:00Z'};
 const graph=Buffer.from(JSON.stringify(doc));await writeFile(path.join(coverage,'facts/graph.json'),graph);await writeFile(path.join(coverage,'facts/manifest.json'),JSON.stringify({schemaVersion:1,sourceSha256:mapSha,sha256:digest(graph),coverageRunId:run,graphFile:'graph.json'}));
 return {directory,mapSha};
}
export async function withHintSources(work:(root:string)=>Promise<void>){
 const root=await mkdtemp(path.join(os.tmpdir(),'reader-hints-'));
 try{await work(root);}finally{if(!path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep)||!path.basename(root).startsWith('reader-hints-'))throw new Error('unsafe fixture cleanup');await rm(root,{recursive:true,force:true});}
}
export async function readHintReport(a:Awaited<ReturnType<typeof sourceHintFixture>>,b:Awaited<ReturnType<typeof sourceHintFixture>>,displayed:PlayerFieldChange[]=[]){
 const [old,current]=await Promise.all([readCanonicalFactSnapshot(a.directory,a.mapSha),readCanonicalFactSnapshot(b.directory,b.mapSha)]);
 return buildSourceChangeReconciliation(a.directory,b.directory,a.mapSha,b.mapSha,old,current,{towers:[{towerName:'测试塔',category:'英雄塔',status:'modified',changes:displayed}],classifiedTowers:[]});
}

// Review collision: same raw ID in distinct native file families, not MPQ proof.
export function ownerFamilyCollision(reverse=false,binding:'all'|'key'|'source'|'lineage'='all',unitUpgrade=false){
 const make=(value:string,sourceSha:string):SourceInventory=>{
  const table=(header:string,column:string)=>Buffer.from(`ID;PWXL;N;E\nC;X1;Y1;K"${header}"\nC;X2;K"${column}"\nC;X1;Y2;K"A001"\nC;X2;K"${value}"\nE`);
  const files=[['unit','Units\\UnitWeapons.slk',table('unitID','cool1')],['ability','Units\\AbilityData.slk',table('alias','Cool1')],['unit-name','Units\\CampaignUnitStrings.txt',Buffer.from('[A001]\nName=独立单位'+(unitUpgrade?'\n[h001]\nUpgrade=A001':''))],['ability-name','Units\\CampaignAbilityStrings.txt',Buffer.from('[A001]\nTip=塔甲技能')],['unknown','Custom\\Unknown.slk',table('alias','Cool1')]] as const;
  return {mapSha256:sourceSha,members:files.map(([key,name,bytes])=>({key,name,bytes,readStatus:'read_ok',storedHash:createHash('sha256').update(bytes).digest('hex'),decodedHash:createHash('sha256').update(bytes).digest('hex')}))};
 };
 const a=make('8','a'.repeat(64)),b=make('6','b'.repeat(64));
 const evidence=(side:SourceInventory):ActualMapEvidenceDocument=>({schema_version:1,map_sha256:side.mapSha256,hero_towers:[{tower_key:'h001',tower_name:'塔甲',fields:{},skills:[{skill_key:binding==='all'||binding==='key'?'A001':'logical-skill',name:'塔甲技能',fields:{},sources:binding==='all'||binding==='source'?[{ability_id:'A001',source_file:'Units\\AbilityData.slk',source_line:'5',source_type:'engine_field',raw_field:'Cool1'}]:[],field_lineage:binding==='all'||binding==='lineage'?{cooldown:{abilityId:'A001',engineFields:['Cool1'],proof:'fixture'}}:{} }]}],growth_towers:[]});
 const old=reverse?b:a,now=reverse?a:b,ownership=[{baseline:evidence(old),current:evidence(now)}];
 return {report:reconcileSourceChanges(old,now,[],[],ownership),withoutOwner:reconcileSourceChanges(old,now),oldValue:reverse?'6':'8',newValue:reverse?'8':'6'};
}
