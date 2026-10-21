import {heroSourceBindings} from '../../src/modules/maps/services/source-field-witness.js';
import {reconcileSourceChanges} from '../../src/modules/comparison/services/source-change-reconciliation.js';
// Replay one accepted domain/announcement result without graph/map parsing or copies.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import type {MapComparisonReport,PlayerFieldIdentity} from '../../src/modules/comparison/types/comparison.js';
import {reconcileCommonFactSourceValidation} from '../../src/modules/comparison/services/common-fact-domain-adapter.js';
import {buildAnnouncementAudit} from '../../src/modules/comparison/services/announcement-audit-service.js';
const audit=path.resolve('docs/audits/data-stage-2026-10-11');
if(process.argv.includes('--declared-consumer')||process.argv.includes('--binding-consumer')){
 const proof=JSON.parse(await readFile(path.join(audit,'giant-binding-source.json'),'utf8'));
 const inventories=[];
 for(const row of proof.records){
  const bytes=await readFile(path.join('app_data/maps',row.mapId,'artifacts/raw/war3map.j'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),row.memberSha);
  inventories.push({mapSha256:row.mapSha,members:[{key:'verified-script-member',name:'war3map.j',decodedHash:row.memberSha,storedHash:null,readStatus:'read_ok',bytes}]});
 }
 if(process.argv.includes('--binding-consumer')){
  const records=inventories.map((inventory,index)=>{
   const bindings=heroSourceBindings(inventory.members[0].bytes.toString('utf8')),item=bindings.get('h098');assert(item);assert.equal(item.unitId,null);assert.equal(item.scope,'declared_construction_not_runtime_binding');
   assert.deepEqual(new Set(item.units),new Set(['H09D','H099']));assert.equal(item.directUnits.length,0);assert.deepEqual(item.startupPath,proof.records[index].construct.declaredStartupPath);
   return {version:proof.records[index].version,mapSha256:inventory.mapSha256,scriptSha256:inventory.members[0].decodedHash,declaredRoots:bindings.size,sample:{root:'h098',scope:item.scope,unitId:item.unitId,forms:item.units,unprovedNativeOrBJ:true,startupPath:item.startupPath}};
  });
  const filename=path.join(audit,'reader-maintenance.json'),receipt=JSON.parse(await readFile(filename,'utf8'));receipt.fieldContextReview.bindingConsumer={status:'REAL_DECLARATION_CONSUMER_PASS',consumer:'readSourceFieldIndex/ownershipIndex -> heroSourceBindings -> declaredScriptCalls; gate construction declarations and reject guessed default',scope:'Reuses two existing verified script bytes and accepted initializer paths only. No new Giant chain research, runtime dispatch, BJ semantics or instance certification.',records};
  await writeFile(filename,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({status:'REAL_DECLARATION_CONSUMER_PASS',records:records.map(r=>({version:r.version,roots:r.declaredRoots,defaultUnit:r.sample.unitId,forms:r.sample.forms}))}));process.exit(0);
 }
 const result=reconcileSourceChanges(inventories[0],inventories[1]);
 const locators=result.scriptLocators!;assert(locators.declaredCalls);
 const accepted=JSON.parse(await readFile(path.join(audit,'comparisons-after-all-pairs-13-19/V9.0.2-V9.0.4.json'),'utf8'));
 const normalized=structuredClone(locators);delete normalized.declaredCalls;
 assert.deepEqual(normalized,accepted.sourceReconciliation.scriptLocators,'Existing locator verdicts must remain unchanged');
 const paths=[];
 for(const [index,side] of ['baseline','current'].entries()){
  const catalog=locators.declaredCalls[side as 'baseline'|'current'];
  for(const section of Object.keys(proof.records[index])){
   // Existing accepted case supplies only the expected edges, not new binding verdicts.
   const expected=proof.records[index][section]?.declaredStartupPath;
   if(!expected)continue;
   for(const edge of expected)assert(catalog.edges.some(e=>JSON.stringify(e)===JSON.stringify(edge)));
   paths.push({side,section,edges:expected});
  }
 }
 assert(paths.length>=4);
 const output={status:'PRODUCTION_RECONCILIATION_DECLARATION_METADATA_PASS',outputPath:'MapComparisonReport.sourceReconciliation.scriptLocators.declaredCalls',consumer:'ComparisonService -> reconcileSourceChanges -> locateScriptChanges; serialized in normal report',rulesConsumingCatalog:[],auditOnly:true,scope:'Declared direct/literal targets only. No native execution, owner lifetime or full skill binding proof.',paths,counts:{baseline:locators.declaredCalls.baseline.edges.length,current:locators.declaredCalls.current.edges.length},oldLocatorVerdictsUnchanged:true};
 await writeFile(path.join(audit,'declared-consumer-proof.json'),JSON.stringify(output,null,2)+'\n');
 console.log(JSON.stringify({status:output.status,paths:paths.length,counts:output.counts}));process.exit(0);
}

const source=path.join(audit,'comparisons-after-all-pairs-13-19/V9.0.2-V9.0.4.json');
const bytes=await readFile(source),report=JSON.parse(bytes.toString('utf8')) as MapComparisonReport;
const facts=report.commonFactDomainCoverage!,validation=report.sourceValidation!,sources=report.sourceReconciliation!;
assert(sources.inventoryVerified);assert.equal(sources.baselineSha256,'5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417');
assert.equal(sources.currentSha256,'79e24fd893c8a745b986924be355a05407eb9d57ad1404082787a23bbd66cdbf');
const changes=facts.groups.flatMap(g=>g.changes),before=structuredClone(changes);
// Old reports omitted correction identity. Enrich only the uniquely bound
// unchanged raw Tip/Ubertip whose paired witnesses are already accepted.
let legacyIdentitiesEnriched=0;
for(const correction of validation.corrections){
  if(correction.identity)continue;
  const candidates=changes.flatMap(c=>{
    if(!c.stableBinding||c.ownerName!==correction.towerName||c.oldValue!==correction.oldValue||c.newValue!==correction.newValue)return [];
    const ids=JSON.parse(c.stableBinding);if(!Array.isArray(ids)||ids.length!==3||!['name','description'].includes(ids[2])||c.ownerId!=='unit:'+ids[0])return [];
    const column=ids[2]==='name'?'Tip':'Ubertip';
    if(!correction.baseline.length||correction.baseline.length!==correction.current.length)return [];
    const same=correction.baseline.every((a,n)=>{const b=correction.current[n];
      const member=sources.members.filter(m=>m.member.replace(/\\/gu,'/')===a.member.replace(/\\/gu,'/'));
      return member.length===1&&member[0].oldHash===a.memberSha256&&member[0].newHash===b.memberSha256
        &&a.mapSha256===sources.baselineSha256&&b.mapSha256===sources.currentSha256&&a.objectId===ids[1]&&b.objectId===ids[1]&&a.field===column&&b.field===column&&a.level===b.level&&a.value===b.value;
    });
    return same?[{entityId:ids[0],skillId:ids[1],fieldId:ids[2]} as PlayerFieldIdentity]:[];
  });
  assert.equal(candidates.length,1,'legacy identity enrichment must have unique paired native text witnesses');
  correction.identity=candidates[0];legacyIdentitiesEnriched++;
}
reconcileCommonFactSourceValidation(changes,{towerReport:report,classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},sourceValidation:validation});
assert.equal(changes.length,before.length);
for(let n=0;n<changes.length;n++)for(const key of ['id','oldValue','newValue','stableBinding','sourceFieldPath'] as const)assert.equal(changes[n][key],before[n][key]);
const oldAudit=report.announcementAudit!;
const baselineAnnouncement=JSON.parse(await readFile('app_data/maps/bb149c38-0111-4c17-bb39-a6108a6d3708/artifacts/announcements/update_announcement.json','utf8'));
const announcement=JSON.parse(await readFile('app_data/maps/63daf711-7a7d-432e-8934-1bd22793c980/artifacts/announcements/update_announcement.json','utf8'));
assert.equal(baselineAnnouncement.mapSha256,sources.baselineSha256);assert.equal(announcement.mapSha256,sources.currentSha256);
const auditAfter=buildAnnouncementAudit({announcement,baselineAnnouncement,towerReport:report,classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},commonFactDomainCoverage:facts,isLikelyAdjacentVersion:oldAudit.isLikelyAdjacentVersion});
assert.equal(auditAfter.checks.find(c=>c.index===2)!.actualChanges.length,0);
assert.equal(auditAfter.checks.find(c=>c.index===3)!.actualChanges.length,0);
assert(auditAfter.checks.find(c=>c.index===2)!.mentionedEntities.includes('冰龙塔'));
assert(auditAfter.checks.find(c=>c.index===3)!.mentionedEntities.includes('巨人'));
assert((await readFile(source)).equals(bytes));
const result={status:'PASS',scope:'Accepted single-pair pre-dedup domain/announcement replay only. Does not repeat graph extraction, full compare, startup or UI checks.',sourceReportSha256:createHash('sha256').update(bytes).digest('hex'),legacyIdentitiesEnriched,physicalDomainRecords:changes.length,confirmedBefore:before.filter(c=>c.assessment==='confirmed_change').length,confirmedAfter:changes.filter(c=>c.assessment==='confirmed_change').length,records:changes.map((c,n)=>({id:c.id,ownerName:c.ownerName,subjectName:c.subjectName,field:c.field,stableBinding:c.stableBinding,originalAssessment:before[n].assessment,currentAssessment:c.assessment,sourceValidation:c.sourceValidation})),announcementBefore:oldAudit.checks.map(c=>({index:c.index,status:c.status,actualCount:c.actualChanges.length})),announcementAfter:auditAfter.checks.map(c=>({index:c.index,status:c.status,actualCount:c.actualChanges.length})),originalAcceptedReportUntouched:true};
await writeFile(path.join(audit,'supplement-source-gate-replay.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({status:result.status,physicalRecords:changes.length,confirmedBefore:result.confirmedBefore,confirmedAfter:result.confirmedAfter,announcementAfter:result.announcementAfter}));
