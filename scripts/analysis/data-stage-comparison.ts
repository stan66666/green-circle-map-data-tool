import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readCanonicalFactSnapshot} from '../../src/modules/maps/services/canonical-coverage-service.js';
import {nativeAbilitySourceLabel,readSourceFieldIndex} from '../../src/modules/maps/services/source-field-witness.js';
import {buildMonsterComparisonReport} from '../../src/modules/comparison/services/monster-comparison-service.js';
import {applyMonsterSourceFieldValidation} from '../../src/modules/comparison/services/source-field-change-classifier.js';
import type {SourceValidationSummary,MonsterComparisonReport} from '../../src/modules/comparison/types/comparison.js';
import {isMonsterGameplayAbility} from '../../src/modules/monsters/services/monster-ability-visibility.js';

const root = process.cwd();
const out = path.join(root, 'docs/audits/data-stage-2026-10-11/comparisons-before');
const db = new DatabaseSync(path.join(root, 'app_data/database/green-circle.db'), { readOnly: true });
const repository = new MapRepository(db);
const maps = repository.listMaps('withArchived');
if(process.argv[2]==='--capture-entry'){
 const receiptPath=path.join(root,'docs/audits/data-stage-2026-10-11/reader-maintenance.json'),receipt=JSON.parse(await readFile(receiptPath,'utf8')),databasePath=path.join(root,'app_data/database/green-circle.db'),before=createHash('sha256').update(await readFile(databasePath)).digest('hex'),models=maps.filter(m=>['V8.8.2','V9.0.4'].includes(m.version)),rows=[];
 assert.equal(models.length,2);const old=models.find(m=>m.version==='V8.8.2')!,now=models.find(m=>m.version==='V9.0.4')!;
 const {readdir}=await import('node:fs/promises'),{pathToFileURL}=await import('node:url'),chunks=(await readdir('dist/electron')).filter(name=>/^comparison-service-.*\.js$/u.test(name));assert.equal(chunks.length,1);const module=await import(pathToFileURL(path.resolve('dist/electron',chunks[0])).href),Service=Object.values(module).find(value=>typeof value==='function'&&value.name==='ComparisonService') as typeof ComparisonService;assert(Service);
 try{for(const [a,b]of [[old,now],[now,old]]){
  const report=await new Service({repository}).compare({baselineMapId:a.id,currentMapId:b.id}),capture=report.monsters.flatMap(m=>m.changes.filter(c=>/^unit\.capture:/.test(c.identity?.fieldId??'')).map(c=>({monsterName:m.monsterName,...c})));
  assert.equal(capture.length,6);assert(capture.every(c=>c.assessment==='confirmed_change'&&c.sourceProof?.runtimeEffect==='unknown'&&c.sourceProof.scope==='script_declaration'&&c.sourceProof.captureDeclaration?.runtimeCertified===false&&c.sourceProof.captureDeclaration.exclusiveSpellGateCertified===false));
  assert.deepEqual(new Set(capture.map(c=>c.identity!.entityId)),new Set(['h07X','unec','e007']));assert(capture.every(c=>c.oldValue===`随机整数范围1至${a===old?3:4}，命中值1`&&c.newValue===`随机整数范围1至${a===old?4:3}，命中值1`));
  const confirmed=report.monsters.flatMap(m=>m.changes.filter(c=>c.assessment==='confirmed_change').map(c=>({monsterName:m.monsterName,field:c.field,oldValue:c.oldValue,newValue:c.newValue}))),row={pair:[a.version,b.version],inputs:[a,b].map(m=>({mapId:m.id,version:m.version,sourceSha256:m.fileHash})),capture,fullConfirmedObjects:report.monsters.filter(m=>m.changes.some(c=>c.assessment==='confirmed_change')).length,fullConfirmedFields:confirmed.length,runtimePending:report.monsters.flatMap(m=>m.changes.filter(c=>c.field.startsWith('驯化额外技能'))).map(c=>({field:c.field,assessment:c.assessment})),supplementPendingCandidates:report.commonFactDomainCoverage?.groups.flatMap(group=>group.changes).filter(c=>c.sourceValidation?.classification==='needs_review').length??null,announcementSourcePresent:!!report.announcementAudit};rows.push(row);
  console.log(JSON.stringify({pair:row.pair,captureFields:capture.length,fullConfirmedObjects:row.fullConfirmedObjects,fullConfirmedFields:row.fullConfirmedFields,runtimePending:row.runtimePending.length}));
 }
 const normalize=(r:typeof rows[number],invert=false)=>r.capture.map(c=>({identity:c.identity,oldValue:invert?c.newValue:c.oldValue,newValue:invert?c.oldValue:c.newValue,baseline:invert?c.sourceProof!.current:c.sourceProof!.baseline,current:invert?c.sourceProof!.baseline:c.sourceProof!.current})).sort((a,b)=>JSON.stringify(a.identity).localeCompare(JSON.stringify(b.identity)));assert.deepEqual(normalize(rows[0]),normalize(rows[1],true));assert.equal(createHash('sha256').update(await readFile(databasePath)).digest('hex'),before);
 receipt.sevenItemAcceptance.monsterVerdict.captureDeclaration.realEntries={status:'PASS_BOUNDED_TWO_DIRECT_ENDPOINTS_NORMAL_COMPILED_ENTRY',checkedAt:new Date().toISOString(),rows,fullComparisonAccepted:false,formalDatabaseUnchanged:true};receipt.sevenItemAcceptance.monsterVerdict.captureDeclaration.runtimeExpected={pair:rows[0].pair,confirmedObjects:3,confirmed:rows[0].capture.map(c=>({monsterName:c.monsterName,field:c.field,oldValue:c.oldValue,newValue:c.newValue})),fullConfirmedObjects:rows[0].fullConfirmedObjects,fullConfirmedFields:rows[0].fullConfirmedFields};await writeFile(receiptPath,JSON.stringify(receipt,null,2)+'\n');
 }finally{db.close();}process.exit(0);
}
if(process.argv[2]==='--native-membership-matrix'||process.argv[2]==='--graded-field-matrix'){
 const graded=process.argv[2]==='--graded-field-matrix';
 const receiptPath=path.join(root,'docs/audits/data-stage-2026-10-11/reader-maintenance.json'),receipt=JSON.parse(await readFile(receiptPath,'utf8')),databaseBefore=createHash('sha256').update(await readFile(path.join(root,'app_data/database/green-circle.db'))).digest('hex');
 try{
  assert.equal(maps.length,20);const models=[];
  for(const map of maps){const bytes=await readFile(path.join(map.dataDirectory,'artifacts/monsters/monster_repository.json')),document=JSON.parse(bytes.toString('utf8'));assert.equal(document.mapSha256,map.fileHash);const canonical=await readCanonicalFactSnapshot(map.dataDirectory,map.fileHash),fields=await readSourceFieldIndex(map.dataDirectory,map.fileHash,canonical);assert(!fields.issue);models.push({map,document,fields,repositorySha256:createHash('sha256').update(bytes).digest('hex')});}
  const listRows=(report:MonsterComparisonReport,invert=false)=>report.monsters.flatMap(m=>m.changes.filter(c=>graded?/^unit\.ability:.{4}:(range|area|duration)$/u.test(c.identity?.fieldId??''):c.identity?.fieldId==='unit.ability_list').map(c=>{const proof=c.sourceProof,member=proof?.configuredMembership,ability=proof?.configuredAbility;return {entityId:c.identity!.entityId,...(graded?{fieldId:c.identity!.fieldId}:{}),assessment:c.assessment,oldValue:invert?c.newValue:c.oldValue,newValue:invert?c.oldValue:c.newValue,...(proof?{baseline:invert?proof.current:proof.baseline,current:invert?proof.baseline:proof.current}:{}),...(member?{membership:invert?{...member,added:member.removed,removed:member.added,baselineNames:member.currentNames,currentNames:member.baselineNames}:member}:{}),...(ability?{ability:invert?{...ability,baselineMembership:ability.currentMembership,currentMembership:ability.baselineMembership,baselineLevelCount:ability.currentLevelCount,currentLevelCount:ability.baselineLevelCount,baselineNames:ability.currentNames,currentNames:ability.baselineNames}:ability}:{})};})).sort((a,b)=>(a.entityId+('fieldId' in a?a.fieldId:'')).localeCompare(b.entityId+('fieldId' in b?b.fieldId:'')));
  const rows=[];let pairs=0,sample:unknown=null;
  for(let i=0;i<models.length;i++)for(let j=i+1;j<models.length;j++){const directions=[];for(const [a,b] of [[models[i],models[j]],[models[j],models[i]]]){const report=buildMonsterComparisonReport(a.document,b.document),validation:SourceValidationSummary={confirmed:0,pending:0,parserCorrections:0,blockedCandidates:0,corrections:[]};applyMonsterSourceFieldValidation(report,a.fields,b.fields,validation);const claims=listRows(report);directions.push(report);rows.push({pair:[a.map.version,b.map.version],confirmed:claims.filter(c=>c.assessment==='confirmed_change').length,pending:claims.filter(c=>c.assessment==='needs_review').length,claimsSha256:createHash('sha256').update(JSON.stringify(claims)).digest('hex')});if(!sample&&claims.some(c=>c.assessment==='confirmed_change'))sample={pair:[a.map.version,b.map.version],claims};}assert.deepEqual(listRows(directions[0]),listRows(directions[1],true));pairs++;}
  assert.equal(rows.length,380);assert.equal(pairs,190);assert.equal(createHash('sha256').update(await readFile(path.join(root,'app_data/database/green-circle.db'))).digest('hex'),databaseBefore);
  receipt.sevenItemAcceptance.monsterVerdict[graded?'gradedNativeFields':'nativeMembershipList'].realMatrix={status:graded?'PASS_BOUNDED_GRADED_FIELD_SLICE':'PASS_BOUNDED_EXPLICIT_MEMBERSHIP_SLICE',scope:graded?'Only newly supported ordinary-unit range/area/duration configuration. Historical scalar380 and GUI remain frozen; no full comparison/gameplay certification.':'Only the newly introduced explicit ordinary-unit abilList membership slice. Historical scalar380 and GUI kept as their prior evidence; no full comparison/gameplay certification.',checkedAt:new Date().toISOString(),directed:380,reversePairs:pairs,inputs:models.map(m=>({mapId:m.map.id,version:m.map.version,sourceSha256:m.map.fileHash,repositorySha256:m.repositorySha256})),rows,sample,formalDatabaseUnchanged:true};await writeFile(receiptPath,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({slice:graded?'new graded fields':'membership',directed:380,reversePairs:pairs,confirmedCombinations:rows.filter(r=>r.confirmed).length,pendingCombinations:rows.filter(r=>r.pending).length,realPositiveSample:Boolean(sample),fullComparisonAccepted:false}));
 }finally{db.close();}process.exit(0);
}
if(process.argv[2]==='--monster-source-runtime'){
 const receiptPath=path.join(root,'docs/audits/data-stage-2026-10-11/reader-maintenance.json'),receipt=JSON.parse(await readFile(receiptPath,'utf8')),skill=process.argv.includes('--skill'),samples=receipt.sevenItemAcceptance.monsterVerdict.nativeMatrix.extendedSamples,sample=skill?(samples.abilityCooldown??samples.abilityLevels):samples.damage;assert(sample,'A real positive source sample is required; do not manufacture a UI pair.');
 const [a,b]=sample.pair.map((version:string)=>maps.find(m=>m.version===version));assert(a&&b);
 try{
  const models=await Promise.all([a,b].map(async map=>{const document=JSON.parse(await readFile(path.join(map.dataDirectory,'artifacts/monsters/monster_repository.json'),'utf8')),canonical=await readCanonicalFactSnapshot(map.dataDirectory,map.fileHash),fields=await readSourceFieldIndex(map.dataDirectory,map.fileHash,canonical);assert(!fields.issue);return {map,document,fields};}));
  const report=buildMonsterComparisonReport(models[0].document,models[1].document),validation:SourceValidationSummary={confirmed:0,pending:0,parserCorrections:0,blockedCandidates:0,corrections:[]};applyMonsterSourceFieldValidation(report,models[0].fields,models[1].fields,validation);
  receipt.sevenItemAcceptance.monsterVerdict.nativeMatrix[skill?'skillRuntimeContract':'extendedRuntimeContract']={pair:sample.pair,summary:report.summary,confirmedObjects:report.monsters.filter(m=>m.changes.some(c=>c.assessment==='confirmed_change')).length,pendingObjects:report.monsters.filter(m=>m.changes.some(c=>c.assessment==='needs_review')).length,confirmed:report.monsters.flatMap(m=>m.changes.filter(c=>c.assessment==='confirmed_change').map(c=>({monsterName:m.monsterName,...c}))),pending:report.monsters.flatMap(m=>m.changes.filter(c=>c.assessment==='needs_review').map(c=>({monsterName:m.monsterName,field:c.field})))};
  await writeFile(receiptPath,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({pair:sample.pair,confirmed:validation.confirmed,pending:validation.pending,scope:'One new configured damage representative; does not repeat the completed matrix.'}));
 }finally{db.close();}process.exit(0);
}
if(process.argv[2]==='--monster-source-matrix'){
 const receiptPath=path.join(root,'docs/audits/data-stage-2026-10-11/reader-maintenance.json');
 const receipt=JSON.parse(await readFile(receiptPath,'utf8'));
 const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const databaseBefore=createHash('sha256').update(await readFile(path.join(root,'app_data/database/green-circle.db'))).digest('hex');
 const models=[];
 try{
  assert.equal(maps.length,20);
  for(const map of maps){
   const filename=path.join(map.dataDirectory,'artifacts/monsters/monster_repository.json'),bytes=await readFile(filename),document=JSON.parse(bytes.toString('utf8'));
   assert.equal(document.mapSha256,map.fileHash);
   const canonical=await readCanonicalFactSnapshot(map.dataDirectory,map.fileHash),fields=await readSourceFieldIndex(map.dataDirectory,map.fileHash,canonical);
   models.push({map,document,fields,repositorySha256:createHash('sha256').update(bytes).digest('hex')});
  }
  const nativeAbilityApplicability=models.map(({map,document,fields})=>{
   const records=new Map<string,{unitId:string;abilityId:string;levelCountSource:string;cooldownSource:string;levelCountProjection:string}>(),sourceMembers=new Map<string,Set<string>>();
   const remember=(w:ReturnType<typeof fields.ability>)=>{if(w){const values=sourceMembers.get(w.member)??new Set<string>();values.add(w.memberSha256);sourceMembers.set(w.member,values);}};
   for(const wave of document.waves)for(const monster of wave.candidates??[])for(const ability of monster.retainedAbilities??[]){
    if(!isMonsterGameplayAbility(ability))continue;const unitId=monster.monsterId??monster.unitId,abilityId=ability.abilityId,key=unitId+':'+abilityId;
    if(records.has(key))continue;
    const binding=typeof unitId==='string'&&typeof abilityId==='string'&&/^[\x20-\x7e]{4}$/u.test(unitId)&&(!monster.unitId||monster.unitId===unitId)?fields.unitAbilityBinding?.(unitId,abilityId):null,levels=fields.nativeAbilityField?.(abilityId,'levels');remember(binding??null);remember(levels??null);
    let state=fields.issue?'SOURCE_UNAVAILABLE':!binding?'NO_EXPLICIT_UNIT_ABIL_LIST_BINDING':!levels?'LEVEL_COUNT_SOURCE_MISSING_OR_AMBIGUOUS':!/^[-+]?\d+(?:\.0+)?$/u.test(levels.value.trim())||!Number.isSafeInteger(Number(levels.value))||Number(levels.value)<1?'LEVEL_COUNT_SOURCE_INVALID':'NATIVE_INPUTS_AVAILABLE';
    const names=fields.texts(abilityId,'Tip'),labels=names.map(w=>nativeAbilitySourceLabel(w,Number(levels?.value))),nameSet=new Set(labels.filter(Boolean));for(const name of names)remember(name);
    if(state==='NATIVE_INPUTS_AVAILABLE'&&(nameSet.size!==1||labels.some(label=>!label)||names.some(w=>w.member==='war3map.w3a'&&w.valueType!==3)))state='SOURCE_NAME_LABEL_MISSING_OR_AMBIGUOUS';
    let cooldown=state;
    if(state==='NATIVE_INPUTS_AVAILABLE'){const count=Number(levels!.value);if(count>1024)cooldown='CONSUMER_CHECK_BOUND_EXCEEDED';else for(let i=1;i<=count;i++){const w=fields.nativeAbilityField?.(abilityId,'Cool'+i);remember(w??null);if(!w||w.level!==i||w.objectId!==abilityId||w.member==='war3map.w3a'&&w.valueType!==1&&w.valueType!==2||!/^[-+]?\d+(?:\.\d+)?$/u.test(w.value)||!Number.isFinite(Number(w.value))||Number(w.value)<0){cooldown='LEVEL_FIELD_MISSING_AMBIGUOUS_OR_INVALID';break;}}}
    records.set(key,{unitId,abilityId,levelCountSource:state,cooldownSource:cooldown,levelCountProjection:levels&&typeof ability.levelCount==='number'&&Number.isInteger(ability.levelCount)&&ability.levelCount===Number(levels.value)?'MATCHES_NATIVE_COUNT':'MISSING_OR_DIFFERENT'});
   }
   return {mapId:map.id,version:map.version,scope:'Ordinary-wave retained ability fields and explicit native prerequisites; source availability, not gameplay or all-data certification.',records:[...records.values()].sort((a,b)=>(a.unitId+':'+a.abilityId).localeCompare(b.unitId+':'+b.abilityId)),sourceMembers:Object.fromEntries([...sourceMembers].map(([name,values])=>[name,[...values].sort()]))};
  });
  const claims=(report:MonsterComparisonReport,invert=false)=>report.monsters.flatMap(m=>m.changes.filter(c=>c.assessment==='confirmed_change').map(c=>{
   assert(c.identity&&c.sourceProof&&c.sourceProof.runtimeEffect==='unknown');
   const binding=c.sourceProof.configuredAbility;
   return {identity:c.identity,oldValue:invert?c.newValue:c.oldValue,newValue:invert?c.oldValue:c.newValue,baseline:invert?c.sourceProof.current:c.sourceProof.baseline,current:invert?c.sourceProof.baseline:c.sourceProof.current,...(binding?{configuredAbility:invert?{...binding,baselineMembership:binding.currentMembership,currentMembership:binding.baselineMembership,baselineLevelCount:binding.currentLevelCount,currentLevelCount:binding.baselineLevelCount,baselineNames:binding.currentNames,currentNames:binding.baselineNames}:binding}:{})};
  })).sort((a,b)=>JSON.stringify(a.identity).localeCompare(JSON.stringify(b.identity),'en'));
  const rows=[],selected=[];let symmetricPairs=0;const extendedSamples:Record<string,unknown>={};
  for(let i=0;i<models.length;i++)for(let k=i+1;k<models.length;k++){
   const a=models[i],b=models[k],directions=[];
   for(const [old,now] of [[a,b],[b,a]]){
    const report=buildMonsterComparisonReport(old.document,now.document),validation:SourceValidationSummary={confirmed:0,pending:0,parserCorrections:0,blockedCandidates:0,corrections:[]};
    applyMonsterSourceFieldValidation(report,old.fields,now.fields,validation);
    const row={baseline:old.map.version,current:now.map.version,scope:'native monster scalar/configuration slice only',sourceIssue:[old.fields.issue,now.fields.issue].filter(Boolean),summary:report.summary,confirmedFields:validation.confirmed,pendingFields:validation.pending,parserCorrections:validation.parserCorrections,claimsSha256:hash(claims(report))};
    rows.push(row);directions.push(report);
    const extended=report.monsters.flatMap(m=>m.changes.filter(c=>c.assessment==='confirmed_change'&&c.identity&&(['unit.level','unit.armor_type'].includes(c.identity.fieldId)||c.sourceProof?.calculation||c.sourceProof?.configuredAbility)).map(c=>({monsterName:m.monsterName,...c})));
    for(const claim of extended){const key=claim.sourceProof?.configuredAbility?(claim.identity!.fieldId.endsWith(':cooldown')?'abilityCooldown':'abilityLevels'):claim.identity!.fieldId==='unit.level'?'level':claim.identity!.fieldId==='unit.armor_type'?'armor':'damage';if(!extendedSamples[key])extendedSamples[key]={pair:[old.map.version,now.map.version],claim};}
    if(old.map.version==='V8.5.4'&&now.map.version==='V8.5.8')selected.push({pair:[old.map.version,now.map.version],summary:report.summary,confirmedObjects:report.monsters.filter(m=>m.changes.some(c=>c.assessment==='confirmed_change')).length,pendingObjects:report.monsters.filter(m=>m.changes.some(c=>c.assessment==='needs_review')).length,confirmed:report.monsters.flatMap(m=>m.changes.filter(c=>c.assessment==='confirmed_change').map(c=>({monsterName:m.monsterName,...c}))),pending:report.monsters.flatMap(m=>m.changes.filter(c=>c.assessment==='needs_review').map(c=>({monsterName:m.monsterName,field:c.field}))) });
   }
   assert.deepEqual(claims(directions[0]),claims(directions[1],true),`${a.map.version}/${b.map.version}: native witness/value symmetry`);
   assert.equal(directions[0].summary.added,directions[1].summary.removed);assert.equal(directions[0].summary.removed,directions[1].summary.added);symmetricPairs++;
  }
  assert.equal(rows.length,380);assert.equal(symmetricPairs,190);
  const databaseAfter=createHash('sha256').update(await readFile(path.join(root,'app_data/database/green-circle.db'))).digest('hex');assert.equal(databaseAfter,databaseBefore);
  const sourceFiles=['monster-comparison-service.ts','source-field-change-classifier.ts','source-change-reconciliation.ts','comparison-service.ts','common-fact-domain-adapter.ts'];
  receipt.sevenItemAcceptance.monsterVerdict.nativeMatrix={status:'PASS_BOUNDED_NATIVE_MONSTER_SLICE',checkedAt:new Date().toISOString(),scope:'Direct endpoint monster repositories and current paired native-field rules. Excludes full comparison/mechanic/announcement/UI matrix and gameplay certification.',directedCombinations:380,symmetricPairs,fullComparisonAccepted:false,originalMapCoverageComplete:false,formalDatabaseUnchanged:true,inputs:models.map(m=>({mapId:m.map.id,version:m.map.version,sourceSha256:m.map.fileHash,repositorySha256:m.repositorySha256,sourceIssue:m.fields.issue??null})),sourceFiles:Object.fromEntries(await Promise.all(sourceFiles.map(async name=>[name,createHash('sha256').update(await readFile(path.join(root,'src/modules/comparison/services',name))).digest('hex')]))),sourceDependencies:Object.fromEntries(await Promise.all(['src/modules/maps/services/source-field-witness.ts','src/modules/maps/services/coverage-storage.ts','src/modules/maps/services/canonical-coverage-service.ts','src/modules/comparison/types/comparison.ts'].map(async name=>[name,createHash('sha256').update(await readFile(path.join(root,name))).digest('hex')]))),rows,selectedRuntimeContract:selected,extendedSamples,nativeAbilityApplicability};
  await writeFile(receiptPath,JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify({status:'PASS_BOUNDED_NATIVE_MONSTER_SLICE',directed:380,symmetricPairs,sourceIssues:models.filter(m=>m.fields.issue).length,runtimeSample:selected.map(s=>({pair:s.pair,confirmedObjects:s.confirmedObjects,confirmedFields:s.confirmed.length,pendingObjects:s.pendingObjects})),fullComparisonAccepted:false}));
 }finally{db.close();}
 process.exit(0);
}
const legacy = JSON.parse(await readFile(path.join(root, 'docs/audits/project-maintenance-2026-10-11/data/project_data_completeness.json'), 'utf8'));
const versions: string[] = legacy.versions.map((v: { version: string }) => v.version);
await mkdir(out, { recursive: true });
const summary = [];
try {
  for (let i = 1; i < versions.length; i++) {
    const a = maps.find(m => m.version === versions[i - 1])!;
    const b = maps.find(m => m.version === versions[i])!;
    const started = Date.now();
    try {
      const report = await new ComparisonService({ repository }).compare({ baselineMapId: a.id, currentMapId: b.id });
      const row = { baseline: { id: a.id, version: a.version, sha256: a.fileHash }, current: { id: b.id, version: b.version, sha256: b.fileHash }, elapsedMs: Date.now() - started, towerSummary: report.summary, monsterSummary: report.monsterSummary, sourceReconciliation: report.sourceReconciliation, scope: 'Actual read-only adjacent-pair comparison before parser changes; not gameplay certification' };
      await writeFile(path.join(out, `${a.version}-${b.version}.json`), JSON.stringify(row, null, 2));
      summary.push({ pair: [a.version, b.version], elapsedMs: row.elapsedMs, summary: row.towerSummary, source: row.sourceReconciliation?.summary });
      console.log(JSON.stringify(summary.at(-1)));
    } catch (error) {
      const failure = { pair: [a.version, b.version], error: String(error) };
      summary.push(failure); console.log(JSON.stringify(failure));
    }
    await writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  }
} finally { db.close(); }
