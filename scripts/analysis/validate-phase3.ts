/** Independent Phase 3 metrics; reviewed Gold migrations retain event history. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {MapRepository} from '../../src/modules/maps/repository/map-repository.js';
import {ComparisonService} from '../../src/modules/comparison/services/comparison-service.js';
import {BackgroundComparisonService} from '../../src/modules/comparison/services/background-comparison-service.js';
import {readCanonicalFactSnapshot} from '../../src/modules/maps/services/canonical-coverage-service.js';
import {readMechanicSnapshot,readMechanicComparisonSnapshot} from '../../src/modules/maps/services/mechanic-fact-service.js';
import {compareMechanics} from '../../src/modules/comparison/services/mechanic-comparison-service.js';
import {readFile as readCoverageFile} from '../../src/modules/maps/services/coverage-storage.js';
import {stable,fingerprint} from '../../src/modules/comparison/services/unknown-identity-matcher.js';
import type {MapRecord} from '../../src/modules/maps/types/map.js';

const root=process.cwd(),work=path.resolve(process.env.GREEN_CIRCLE_VALIDATION_WORKSPACE??path.join(root,'.packaging/work/managed/data-coverage-phase3/data'));
const reviewedGold=JSON.parse(readFileSync(path.join(root,'config/historical-comparison-gold.json'),'utf8'));
if(!work.startsWith(path.join(root,'.packaging/work/managed')+path.sep))throw new Error('Validation output must use a managed workspace');
const json=(name:string)=>JSON.parse(readFileSync(path.join(work,name),'utf8'));
const save=(name:string,value:unknown)=>writeFileSync(path.join(work,name),JSON.stringify(value,null,2));
const issues:string[]=[];const check=(v:unknown,message:string)=>{if(!v)issues.push(message);};
const db=new DatabaseSync(path.join(root,'app_data/database/green-circle.db'),{readOnly:true});db.exec('PRAGMA query_only=ON');
let background:BackgroundComparisonService|undefined;
try {
  const official=new MapRepository(db),original=official.listMaps('withArchived').find(m=>m.version==='V9.0.1')!;
  const names=['v882','v901','v902'],maps=names.map((name):MapRecord=>{
    const manifest=json(name+'/artifacts/manifest.json'),directory=path.join(work,name);
    return {...original,id:manifest.mapId,version:manifest.detectedMapVersion??official.listMaps('withArchived').find(m=>m.id===manifest.mapId)!.version,name:'Phase 1 isolated candidate',filePath:path.join(directory,'source',manifest.sourceFile),
      dataDirectory:directory,repositoryFilePath:null,fileHash:manifest.mapSha256,fileModifiedAt:name==='v902'?'2026-10-01T00:00:00Z':'2026-09-01T00:00:00Z'};
  });
  const repository={listMaps:()=>maps,getByIds:(ids:string[])=>new Map(maps.filter(m=>ids.includes(m.id)).map(m=>[m.id,m]))};
  const service=new ComparisonService({repository});
  const historic=new ComparisonService({repository:official});
  const goldMaps=official.listMaps('withArchived');const goldStarted=performance.now();
  const gold=await historic.compare({baselineMapId:goldMaps.find(m=>m.version==='V8.8.2')!.id,currentMapId:original.id});
  check(gold.commonFactComparison!.summary.legacySemanticChanges===726,'Formal Known-Good 726 changed');
  save('gold-result.json',{legacySemanticChanges:gold.commonFactComparison!.summary.legacySemanticChanges,seconds:(performance.now()-goldStarted)/1000});
  const samples=[];
  const retainedUnknownIds=new Set<string>();
  for(let i=0;i<maps.length;i++){
    const canonical=await readCanonicalFactSnapshot(maps[i].dataDirectory,maps[i].fileHash);
    if(names[i]==='v901'||names[i]==='v902')for(const fact of canonical.unknownLayer?.unknownFacts??[])retainedUnknownIds.add(fact.unknownFactId);
    const started=performance.now(),mechanics=await readMechanicSnapshot(maps[i].dataDirectory,canonical),readSeconds=(performance.now()-started)/1000;
    check(mechanics.availability==='available',`${names[i]} mechanic source unavailable: ${mechanics.issues.join(',')}`);
    if(mechanics.document){
      const doc=mechanics.document;const targets=['冰龙','巨人','猛犸','幽魂','腐蚀之雨'];
      const profiles=json(names[i]+'/artifacts/player_profiles/player_profiles.json');
      const pets=json(names[i]+'/artifacts/monsters/fumo_pets.json');
      const towers=[...profiles.hero_towers,...profiles.growth_towers,...profiles.classified_towers??[],
        ...pets.map((p:any)=>({...p,tower_id:p.monsterId,tower_name:p.name}))];
      const coverage=json(names[i]+'/artifacts/coverage/manifest.json');
      const evidence=(await readCoverageFile(path.join(maps[i].dataDirectory,'artifacts/coverage/runs',coverage.coverageRunId,'evidence.jsonl'),'utf8')).trim().split('\n').map(s=>JSON.parse(s));
      const scriptTexts=new Map<string,string>();
      for(const e of evidence.filter(e=>e.evidenceKind==='decoded_bytes'&&String(e.source.sourceName).toLowerCase().endsWith('.j'))){
        const bytes=(await readCoverageFile(path.join(maps[i].dataDirectory,e.rawBytesRef.path))).subarray(e.rawBytesRef.start,e.rawBytesRef.end);
        check(createHash('sha256').update(bytes).digest('hex')===e.rawHash,'Focused script evidence integrity');
        let text:string;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=bytes.toString('latin1');}
        scriptTexts.set(e.evidenceId,text);
      }
      const focused=targets.map(name=>{
        const selected=towers.filter((t:any)=>String(t.tower_name).includes(name)||JSON.stringify(t.skills??[]).includes(name));
        const ownerIds=selected.map((t:any)=>t.tower_id);
        const relatedIds=new Set<string>(ownerIds);
        const collect=(value:any):void=>{if(!value||typeof value!=='object')return;for(const [key,v] of Object.entries(value)){if(['skill_key','abilityId'].includes(key)&&typeof v==='string'&&v.length===4)relatedIds.add(v);else if(v&&typeof v==='object')collect(v);}};
        for(const t of selected)collect(t);
        // Decimal rawcodes in protected JASS are candidates, never inferred owner bindings.
        const numeric=[...relatedIds].filter(id=>id.length===4).flatMap(id=>{const n=Buffer.from(id,'latin1').readUInt32BE(0);return [n.toString(),'\\$'+n.toString(16),'0x'+n.toString(16)];});
        const functions=doc.staticGraph.functions.filter(f=>{
          if(((f.objectReferences??[]) as string[]).some(id=>relatedIds.has(id)))return true;
          const source=scriptTexts.get(f.sourceEvidenceIds[0]);if(!source)return false;
          const body=source.slice(f.location.characterStart,f.location.characterEnd);
          return numeric.some(n=>new RegExp('(?<![A-Za-z0-9_])'+n+'(?![A-Za-z0-9_])','i').test(body));
        });
        const functionIds=new Set(functions.map(f=>f.functionId));
        const related=doc.mechanics.filter(m=>m.lineage.functionIds.some(id=>functionIds.has(id)));
        return {name,ownerCandidates:ownerIds,lookupStatus:ownerIds.length?'candidates_found':'unknown_unbound',relatedObjectCandidates:[...relatedIds],staticFunctions:functions.length,mechanicFacts:related.length,
          partial:related.filter(m=>m.coverageStatus==='partial').length,unknown:related.filter(m=>m.coverageStatus==='unknown').length,
          confirmedPlayerEffects:related.filter(m=>m.playerEffectState==='confirmed').length,mechanicIds:related.slice(0,20).map(m=>m.mechanicId),
          sourceEvidenceIds:[...new Set(functions.flatMap(f=>f.sourceEvidenceIds))],
          scope:'object/ability literals including decimal rawcode candidates; runtime owner binding remains unproven'};
      });
      samples.push({name:names[i],version:maps[i].version,readSeconds,unknown:canonical.unknownLayer!.unknownFacts.length,
        gap:canonical.unknownLayer!.coverageGaps.length,metrics:doc.metrics,focus:focused});
      save(names[i]+'-resolution-reconciliation.json',{snapshotId:doc.snapshotId,ruleIdentity:doc.ruleIdentity,
        resolutions:doc.resolutions,reconciliation:doc.reconciliation});
    }
  }
  const started=performance.now(),request={baselineMapId:maps[1].id,currentMapId:maps[2].id};
  const report=await service.compare(request),seconds=(performance.now()-started)/1000;
  const {mechanicComparison,dataCoverageComparison,...known}=report;
  const {dataCoverageComparison:oldUnknown,...oldKnown}=json('hardening-report.json');
  check(stable(known)===stable(oldKnown),'Complete Phase 1 known report differs from Hardening');
  const summary=report.commonFactComparison!.summary;
  check(Object.entries(reviewedGold.candidate.expected).every(([k,v])=>(summary as any)[k]===v),'Candidate differs from source-reviewed Gold');
  check(mechanicComparison?.legacyGameplayProjection==='unchanged','Mechanic channel affects legacy projection');
  check(!mechanicComparison!.summary.newlyDiscoveredGameplayChanges,'Newly discovered certified gameplay requires review');
  check(!official.listMaps('withArchived').some(m=>m.version==='V9.0.2'),'Candidate formally registered');
  save('candidate-report.json',report);
  const m0=await readMechanicComparisonSnapshot(maps[1].dataDirectory,await readCanonicalFactSnapshot(maps[1].dataDirectory,maps[1].fileHash));
  const m1=await readMechanicComparisonSnapshot(maps[2].dataDirectory,await readCanonicalFactSnapshot(maps[2].dataDirectory,maps[2].fileHash));
  const comparisonStarted=performance.now();const own=compareMechanics(m0,m1);const mechanicComparisonSeconds=(performance.now()-comparisonStarted)/1000;
  check(stable(own)===stable(mechanicComparison),'Standalone mechanic comparison differs');
  background=new BackgroundComparisonService({repository,workerUrl:pathToFileURL(path.join(root,'dist/electron/comparison-worker.js')),timeoutMs:240000,log:()=>{}});
  const workerStarted=performance.now();const transported=await background.compare(request);const workerSeconds=(performance.now()-workerStarted)/1000;
  check(stable(transported)===stable(report),'Full real Worker transport differs');
  save('worker-report.json',transported);
  const oldEvents=oldUnknown.events as Array<{eventId:string;baselineFactId:string|null;currentFactId:string|null}>;
  const eventReconciliation=oldEvents.map(e=>({oldEventId:e.eventId,oldFactIds:[e.baselineFactId,e.currentFactId].filter(Boolean),
    retained:[e.baselineFactId,e.currentFactId].filter(Boolean).every(id=>retainedUnknownIds.has(id!))}));
  check(eventReconciliation.every(e=>e.retained),'Hardening Unknown event fact vanished');
  save('hardening-event-reconciliation.json',{beforeEvents:oldEvents.length,events:eventReconciliation});
  const result={gate:issues.length?'FAIL':'PASS',issues,samples,knownGood:726,candidate:summary,
    knownReportSha256:fingerprint(known),completeKnownReportUnchanged:stable(known)===stable(oldKnown),
    unknownSummary:dataCoverageComparison!.summary,previousUnknownSummary:oldUnknown.summary,
    hardeningEventsAccounted:eventReconciliation.length,mechanicSummary:mechanicComparison!.summary,
    comparisonSeconds:seconds,mechanicComparisonSeconds,workerSeconds,workerEqual:stable(transported)===stable(report),
    peakRssBytes:process.resourceUsage().maxRSS*1024,reportBytes:Buffer.byteLength(JSON.stringify(report)),mechanicEventBytes:Buffer.byteLength(JSON.stringify(mechanicComparison)),
    candidateRelations:dataCoverageComparison!.identityAudit?.logicalCandidateRelations};
  save('real-results.json',result);console.log(JSON.stringify(result));if(issues.length)process.exitCode=1;
} finally {await background?.dispose();db.close();}
