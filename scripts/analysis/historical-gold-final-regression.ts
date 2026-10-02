/** Full-result regression over bounded source-verified samples; no DB writes. */
import {readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {MapRepository} from '../../src/modules/maps/repository/map-repository.js';
import {ComparisonService} from '../../src/modules/comparison/services/comparison-service.js';
import {BackgroundComparisonService} from '../../src/modules/comparison/services/background-comparison-service.js';
import {stable, fingerprint} from '../../src/modules/comparison/services/unknown-identity-matcher.js';
import {eventsOf, symmetryDifferences, duplicateAudit} from './comparison-final-accuracy-gate.js';
import type {MapRecord} from '../../src/modules/maps/types/map.js';

const root=process.cwd(), work=path.resolve(process.env.GREEN_CIRCLE_VALIDATION_WORKSPACE!);
if(!work.startsWith(path.join(root,'.packaging/work/managed')+path.sep)) throw Error('Unmanaged audit output');
const read=(n:string)=>JSON.parse(readFileSync(path.join(work,n),'utf8'));
const save=(n:string,v:unknown)=>writeFileSync(path.join(work,n),JSON.stringify(v,null,2));
const normalize=(v:unknown)=>JSON.parse(JSON.stringify(v));
const same=(a:unknown,b:unknown)=>stable(normalize(a))===stable(normalize(b));
const gold=JSON.parse(readFileSync(path.join(root,'config/historical-comparison-gold.json'),'utf8'));
const db=new DatabaseSync(path.join(root,'app_data/database/green-circle.db'),{readOnly:true});
db.exec('PRAGMA query_only=ON');
const issues:string[]=[];
const check=(ok:unknown, reason:string)=>{if(!ok)issues.push(reason);};
let worker:BackgroundComparisonService|undefined;
const repeated=process.argv.includes('--repeat');
try {
  const official=new MapRepository(db), registered=official.listMaps('withArchived');
  const template=registered.find(m=>m.version==='V9.0.1')!;
  const isolated=['v901','v902','v903'].map((name):MapRecord=>{
    const m=read(name+'/artifacts/manifest.json'), directory=path.join(work,name);
    return {...template,id:m.mapId,version:m.detectedMapVersion,name:'Source-verified isolated '+m.detectedMapVersion,
      filePath:path.join(directory,'source',m.sourceFile),dataDirectory:directory,repositoryFilePath:null,fileHash:m.mapSha256,
      fileModifiedAt:name==='v903'?'2026-10-01T15:01:04Z':name==='v902'?'2026-10-01T06:04:06Z':'2026-09-17T07:50:04Z'};
  });
  const maps=[...registered,...isolated];
  const repository={listMaps:()=>maps,getByIds:(ids:string[])=>new Map(maps.filter(m=>ids.includes(m.id)).map(m=>[m.id,m]))};
  const service=new ComparisonService({repository});
  worker=new BackgroundComparisonService({repository,workerUrl:pathToFileURL(path.join(root,'dist/electron/comparison-worker.js')),
    timeoutMs:240000,log:()=>{}});
  const pairs=[{key:'candidate',a:isolated[0],b:isolated[1]}, {key:'fresh',a:isolated[1],b:isolated[2]},
    {key:'known-good',a:registered.find(m=>m.version==='V8.8.2')!,b:template}];
  const results=[];
  const invert=(t:string)=>t==='knowledge_gain'?'coverage_regression':t==='coverage_regression'?'knowledge_gain':t;
  for(const {key,a,b} of pairs){
    const request={baselineMapId:a.id,currentMapId:b.id};
    let t=performance.now(); const forward=await service.compare(request), seconds=(performance.now()-t)/1000;
    t=performance.now(); const transported=await worker.compare(request), workerSeconds=(performance.now()-t)/1000;
    const workerEqual=same(forward,transported); check(workerEqual,key+': full Worker transport differs');
    save(key+(repeated?'-new-process':'-final')+'-report.json',forward);
    save(key+(repeated?'-new-process':'-final')+'-worker.json',transported);
    if(repeated){
      const prior=read(key+'-final-report.json');
      const newProcessEqual=same(forward,prior);check(newProcessEqual,key+': new process/cache differs');
      results.push({key,seconds,workerSeconds,workerEqual,newProcessEqual,fingerprint:fingerprint(normalize(forward))});
      continue;
    }
    t=performance.now(); const reverse=await service.compare({baselineMapId:b.id,currentMapId:a.id}), reverseSeconds=(performance.now()-t)/1000;
    save(key+'-final-reverse.json',reverse);
    const symmetry=symmetryDifferences(eventsOf(forward),eventsOf(reverse));check(!symmetry.length,key+': event/value/direction inverse differs');
    const duplicates=[duplicateAudit(forward),duplicateAudit(reverse)];
    check(duplicates.every(d=>d.missingIdentity===0&&Object.values(d.duplicateCounts).every(n=>n===0)),key+': duplicate/missing identity');
    const dispositions=(r:any,swap=false)=>r.dataCoverageComparison?.identityAudit?.dispositions.map((d:any)=>stable({
      old:swap?d.newFactId:d.oldFactId,current:swap?d.oldFactId:d.newFactId,tier:d.tier})).sort()??[];
    const unknownIdentitySymmetric=same(dispositions(forward,true),dispositions(reverse));check(unknownIdentitySymmetric,key+': unknown identity inverse differs');
    const mechanics=(r:any,swap=false)=>r.mechanicComparison?.events.map((e:any)=>stable({type:swap?invert(e.type):e.type,
      old:swap?e.newMechanicId:e.oldMechanicId,current:swap?e.oldMechanicId:e.newMechanicId,fields:e.changedFields,
      direction:e.direction,confirmed:e.gameplayEffectConfirmed})).sort()??[];
    const mechanicSymmetric=same(mechanics(forward,true),mechanics(reverse));check(mechanicSymmetric,key+': mechanic inverse differs');
    const repeat=await service.compare(request),repeatEqual=same(forward,repeat);check(repeatEqual,key+': same process repeat differs');
    if(key==='candidate'){
      const c=forward.commonFactComparison!;
      check(Object.entries(gold.candidate.expected).every(([k,v])=>(c.summary as any)[k]===v),'Evidence-reviewed candidate Gold differs');
      for(const migration of gold.candidate.migrations){
        const event=c.changes.find(e=>e.factId===migration.factId);
        check(event?.assessment==='needs_review'&&event.certainty==='uncertain'&&event.runtimeEffectState==='unknown',migration.eventId+': migration disappeared/reclassified');
      }
    }
    if(key==='fresh'){
      const reviewed=new Set(gold.candidate.migrations.map((m:any)=>m.factId));
      check(forward.commonFactComparison!.changes.filter(c=>reviewed.has(c.factId)).every(c=>c.assessment==='needs_review'&&c.certainty==='uncertain'),'Fresh known false positive returned');
      check(forward.commonFactComparison!.changes.filter(c=>reviewed.has(c.factId)).length===reviewed.size,'Fresh reviewed event disappeared');
      check(forward.dataCoverageComparison!.events.every(e=>!e.gameplayEffectConfirmed&&e.gameplayDirection==='unknown'),'Unknown promoted to gameplay');
      check(forward.mechanicComparison!.events.every(e=>!e.gameplayEffectConfirmed&&e.direction==='unknown'),'Partial static mechanic promoted to gameplay');
    }
    if(key==='known-good')check(forward.commonFactComparison!.summary.legacySemanticChanges===gold.knownGood.expected,'KNOWN_GOOD_REVIEW_REQUIRED');
    results.push({key,seconds,workerSeconds,reverseSeconds,workerEqual,repeatEqual,symmetry,duplicates,
      unknownIdentitySymmetric,mechanicSymmetric,common:forward.commonFactComparison!.summary,
      unknown:forward.dataCoverageComparison?.summary,mechanic:forward.mechanicComparison?.summary,fingerprint:fingerprint(normalize(forward))});
    console.log(JSON.stringify(results.at(-1)));
  }
  check(!registered.some(m=>['V9.0.2','V9.0.3'].includes(m.version)),'Candidate/fresh formally registered');
  const report={status:issues.length?'FAIL':'PASS',issues,results,mode:repeated?'new-process-after-parser-cache':'direct-worker-reverse-repeat',
    ruleIdentity:gold.ruleIdentity,registeredMapCount:registered.length,peakRssBytes:process.resourceUsage().maxRSS*1024};
  save(repeated?'regression-new-process.json':'regression-final.json',report);
  console.log(JSON.stringify({status:report.status,issues}));if(issues.length)process.exitCode=1;
} finally {await worker?.dispose();db.close();}
