/** Isolated real-map benchmark/reconciliation; official SQLite is read-only. */
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {MapRepository} from '../../src/modules/maps/repository/map-repository.js';
import {ComparisonService} from '../../src/modules/comparison/services/comparison-service.js';
import {BackgroundComparisonService} from '../../src/modules/comparison/services/background-comparison-service.js';
import {readCanonicalFactSnapshot} from '../../src/modules/maps/services/canonical-coverage-service.js';
import {readFile as readCoverageFile} from '../../src/modules/maps/services/coverage-storage.js';
import {persistDataCoverageComparison,selectDataCoverageEvents} from '../../src/modules/comparison/services/data-coverage-comparison-service.js';
import {expandIdentityFeatures,candidateIds,stable,fingerprint} from '../../src/modules/comparison/services/unknown-identity-matcher.js';
import type {DataCoverageComparisonReport} from '../../src/shared/types/data-coverage.js';
import type {MapRecord} from '../../src/modules/maps/types/map.js';

const root=process.cwd(),work=path.join(root,'.packaging/work/managed/coverage-hardening/data');
const json=(file:string)=>JSON.parse(readFileSync(file,'utf8'));
const save=(name:string,data:unknown)=>{
  const target=path.join(work,name);
  if(existsSync(target)) {const previous=readFileSync(target),digest=createHash('sha256').update(previous).digest('hex'),history=path.join(work,'validation-history',name);mkdirSync(history,{recursive:true});writeFileSync(path.join(history,digest+'.json'),previous);}
  writeFileSync(target,JSON.stringify(data,null,2));
};
const checks:string[]=[];
const check=(condition:unknown,message:string)=>{if(!condition)checks.push(message);};
const db=new DatabaseSync(path.join(root,'app_data/database/green-circle.db'),{readOnly:true});
const mode=process.argv[2]??'audit';
let background:BackgroundComparisonService|undefined;
try {
  db.exec('PRAGMA query_only=ON');const official=new MapRepository(db).listMaps('withArchived');
  const original=official.find(m=>m.version==='V9.0.1')!;
  const maps=['v901','v902'].map((name):MapRecord=>{
    const directory=path.join(work,name),manifest=json(path.join(directory,'artifacts/manifest.json'));
    return {...original,name:'Phase 1 isolated candidate',id:manifest.mapId,version:manifest.detectedMapVersion,dataDirectory:directory,
      filePath:path.join(directory,'source',manifest.sourceFile),repositoryFilePath:null,fileHash:manifest.mapSha256,
      fileModifiedAt:name==='v901'?'2026-09-01T00:00:00Z':'2026-10-01T00:00:00Z'};
  });
  const repository={listMaps:()=>maps,getByIds:(ids:string[])=>new Map(maps.filter(m=>ids.includes(m.id)).map(m=>[m.id,m]))};
  const dependencies={repository,expectedParserVersion:'52',expectedProfileSchemaVersion:4};
  const input={baselineMapId:maps[0].id,currentMapId:maps[1].id};
  if(mode==='bundle-before') {
    const runtime=path.join(work,'baseline-runtime');mkdirSync(path.join(runtime,'source'),{recursive:true});
    const worker=readFileSync(path.join(root,'src/electron/comparison-worker.ts'),'utf8').replace('../modules/comparison/services/comparison-service.js','../../before/src/modules/comparison/services/comparison-service.ts');
    writeFileSync(path.join(runtime,'source/comparison-worker.ts'),worker);
    const options={absWorkingDir:root,bundle:true,format:'esm' as const,platform:'node' as const,target:'node24',tsconfig:path.join(root,'tsconfig.electron.json'),
      alias:{'@/modules/maps/services/canonical-coverage-service.js':path.join(work,'before/src/modules/maps/services/canonical-coverage-service.ts'),'@':path.join(root,'src')}};
    await build({...options,entryPoints:[path.join(work,'before/src/modules/comparison/services/comparison-service.ts')],outfile:path.join(runtime,'comparison-service.js')});
    await build({...options,entryPoints:[path.join(runtime,'source/comparison-worker.ts')],outfile:path.join(runtime,'comparison-worker.js')});
    console.log('isolated unchanged baseline comparator/worker bundled');
  } else if(['before','after','worker-before','worker-after'].includes(mode)) {
    const started=performance.now();let report;
    if(mode.startsWith('worker')) {
      const url=mode==='worker-before'?path.join(work,'baseline-runtime/comparison-worker.js'):path.join(root,'dist/electron/comparison-worker.js');
      background=new BackgroundComparisonService({...dependencies,workerUrl:pathToFileURL(url),log:()=>{},timeoutMs:120000});report=await background.compare(input);
    } else if(mode==='before') {
      const previous=await import(pathToFileURL(path.join(work,'baseline-runtime/comparison-service.js')).href);report=await new previous.ComparisonService(dependencies).compare(input);
    } else report=await new ComparisonService(dependencies).compare(input);
    const seconds=(performance.now()-started)/1000;
    const {dataCoverageComparison:audit,...known}=report;
    const {dataCoverageComparison:_,...baselineKnown}=json(path.join(work,'baseline-report.json'));
    check(stable(known)===stable(baselineKnown),'original Phase 2 complete known report changed');
    if(mode==='after')check(stable(known)===stable((({dataCoverageComparison:_,...rest})=>rest)(json(path.join(work,'benchmark-before-report.json')))),'live pre-hardening complete known report changed');
    if(mode.startsWith('worker'))check(stable(JSON.parse(JSON.stringify(report)))===stable(json(path.join(work,mode==='worker-before'?'benchmark-before-report.json':'after-report.json'))),'real worker full equality failed');
    check(!official.some(m=>m.version===maps[1].version),'candidate formally registered');
    const result={mode,gate:checks.length?'FAIL':'PASS',issues:checks,seconds,peakRssBytes:process.resourceUsage().maxRSS*1024,rssAfterBytes:process.memoryUsage().rss,
      peakMethod:'OS process.resourceUsage maxRSS including worker isolate',reportBytes:Buffer.byteLength(JSON.stringify(report)),auditBytes:Buffer.byteLength(JSON.stringify(audit)),
      knownReportSha256:fingerprint(known),summary:audit.summary,candidateGameplaySummary:report.commonFactComparison!.summary};
    if(mode.startsWith('worker'))save(mode+'-report.json',report);
    if(mode==='before')save('benchmark-before-report.json',report);
    if(mode==='after')save('after-report.json',report);
    save('benchmark-'+mode+'.json',result);console.log(JSON.stringify(result));
  } else {
    const before=json(path.join(work,'baseline-report.json')).dataCoverageComparison as DataCoverageComparisonReport;
    const after=json(path.join(work,'after-report.json')).dataCoverageComparison as DataCoverageComparisonReport;
    const snapshots=[];
    for(const map of maps) snapshots.push(await readCanonicalFactSnapshot(map.dataDirectory,map.fileHash!));
    check(snapshots.every(s=>s.unknownAvailability==='available'),'canonical real-map raw evidence unavailable');
    const audit=after.identityAudit!;
    const expanded=expandIdentityFeatures(audit,snapshots[0],snapshots[1]);
    const catalogue=stable(expanded),featureSha=createHash('sha256').update(catalogue).digest('hex');
    check(featureSha===audit.featureCatalogue!.sha256,'derived feature catalogue cannot reconstruct');
    const featureDir=path.join(work,'identity-features');mkdirSync(featureDir,{recursive:true});
    writeFileSync(path.join(featureDir,featureSha+'.json'),catalogue);
    const archive=await persistDataCoverageComparison(maps[1].dataDirectory,after);
    check(stable(json(archive))===stable(after),'durable audit archive differs');
    check(await persistDataCoverageComparison(maps[1].dataDirectory,after)===archive,'repeat archive allocated another object');
    const original=stable(after);selectDataCoverageEvents(after,{enabled:false});check(stable(after)===original,'visibility changed audit');
    const oldFacts=new Map(snapshots[0].unknownLayer!.unknownFacts.map(f=>[f.unknownFactId,f]));
    const newFacts=new Map(snapshots[1].unknownLayer!.unknownFacts.map(f=>[f.unknownFactId,f]));
    const eventIndex=new Map<string,Set<string>>();const newById=new Map(after.events.map(e=>[e.eventId,e]));
    for(const e of after.events)for(const id of [e.factId,e.baselineFactId,e.currentFactId,...e.lineage?.oldFactIds??[],...e.lineage?.newFactIds??[]].filter(Boolean) as string[]) {
      const list=eventIndex.get(id)??new Set<string>();list.add(e.eventId);eventIndex.set(id,list);
    }
    const dispositionIndex=new Map<string,typeof audit.dispositions[number]>();
    for(const d of audit.dispositions)for(const id of [d.oldFactId,d.newFactId].filter(Boolean) as string[])dispositionIndex.set(id,d);
    let oldCandidates=0,preservedCandidates=0,safelyExcluded=0;const reconciliation=[];
    for(const e of before.events) {
      const ids=[e.factId,e.baselineFactId,e.currentFactId].filter(Boolean) as string[];
      const nextIds=[...new Set(ids.flatMap(id=>[...eventIndex.get(id)??[]]))].sort(),next=nextIds.map(id=>newById.get(id)!);
      const match=ids.map(id=>dispositionIndex.get(id)).find(Boolean);
      const oldPool=e.candidateSetId?before.candidateSets![e.candidateSetId]:e.candidateRelation;
      const retained=match?new Set(candidateIds(audit,match)):new Set<string>();
      for(const candidate of oldPool){oldCandidates++;if(retained.has(candidate))preservedCandidates++;else {
        const matched=dispositionIndex.get(candidate);
        if(match?.proof||matched?.tier==='exact'||matched?.proof)safelyExcluded++;else check(false,`candidate silently lost ${e.eventId}: ${candidate}`);
      }}
      const disposition=next.some(n=>n.type==='identity_ambiguous')?'identity_ambiguous':next.some(n=>n.type==='source_unavailable')?'still_source_unavailable':next.some(n=>n.equivalenceProof&&['technical_change','provenance_change'].includes(n.type))?'proven_equivalent':next.length?'retained':match?.proof?'matched_same_unknown_identity':'unreconciled';
      check(next.length>0||Boolean(match?.proof),`old event vanished ${e.eventId}`);
      reconciliation.push({oldEventId:e.eventId,oldType:e.type,oldFactId:e.factId,disposition,newEventIds:nextIds,matchedIdentity:match?.matchedIdentity??null,
        activePoolId:match?.activePoolId??null,deferredPoolId:match?.deferredPoolId??null,equivalenceProofs:next.flatMap(n=>n.equivalenceProof?[n.equivalenceProof]:[]),
        oldEvidenceIds:e.sourceEvidenceIds,newEvidenceIds:[...new Set(next.flatMap(n=>n.sourceEvidenceIds))].sort(),oldCandidateCount:oldPool.length});
    }
    const sourceLabels:Record<string,string>={};
    for(let i=0;i<maps.length;i++) {
      const inventory=JSON.parse(await readCoverageFile(path.join(maps[i].dataDirectory,'artifacts/coverage/runs',snapshots[i].unknownLayer!.coverageRunId,'source_inventory.json'),'utf8'));
      for(const member of inventory.members)if(member.sourceKind==='archive_member') {
        const l=member.archiveLocator,key='mpq:'+['nameHashA','nameHashB','locale','platform'].map(k=>l[k]).join(':');sourceLabels[key]=member.sourceName??'unknown-name member';
      }
    }
    const group=(report:DataCoverageComparisonReport)=>{
      const groups:Record<string,Record<string,number>>={sourceMember:{},factType:{},reason:{},identityStatus:{},eventType:{},combined:{}};
      for(const e of report.events) {
        const fact=(e.currentFactId?newFacts.get(e.currentFactId):null)??(e.baselineFactId?oldFacts.get(e.baselineFactId):null);
        const values={sourceMember:String(fact?.identity.sourceKey??'known_phase1'),factType:fact?.factType??'known_phase1',reason:e.reasonCode??e.reason,identityStatus:fact?.identityStatus??'known_phase1',eventType:e.type};
        for(const [key,value] of Object.entries(values))groups[key][value]=(groups[key][value]??0)+1;
        const key=stable(values);groups.combined[key]=(groups.combined[key]??0)+1;
      }
      return groups;
    };
    save('unknown-hardening-reconciliation.json',{schemaVersion:1,title:'Unknown Hardening Reconciliation Ledger',beforeEvents:before.events.length,afterEvents:after.events.length,
      oldCandidateRelations:oldCandidates,preservedCandidates,safelyExcludedCandidates:safelyExcluded,unreconciled:reconciliation.filter(r=>r.disposition==='unreconciled').length,events:reconciliation});
    save('real-map-clusters.json',{sourceLabels,before:group(before),after:group(after)});
    const result={gate:checks.length?'FAIL':'PASS',issues:checks,real:snapshots.map((s,i)=>({name:['v901','v902'][i],unknownFacts:s.unknownLayer!.unknownFacts.length,coverageGaps:s.unknownLayer!.coverageGaps.length,evidence:s.unknownLayer!.evidenceIds.length})),
      beforeSummary:before.summary,afterSummary:after.summary,oldCandidates,preservedCandidates,safelyExcluded,logicalCandidates:audit.logicalCandidateRelations,activeCandidates:audit.activeCandidateRelations,
      deferredCandidates:audit.deferredCandidateRelations,physicalCandidateIds:audit.physicalCandidateIds,candidatePools:Object.keys(audit.pools).length,
      featureCatalogue:{sha256:featureSha,bytes:Buffer.byteLength(catalogue),reference:audit.featureCatalogue},reconciliationCount:reconciliation.length,
      proofTypes:after.events.reduce((m,e)=>{if(e.equivalenceProof)m[e.equivalenceProof.proofType]=(m[e.equivalenceProof.proofType]??0)+1;return m;},{} as Record<string,number>),
      priorities:after.events.reduce((m,e)=>{m[e.attentionPriority??'unspecified']=(m[e.attentionPriority??'unspecified']??0)+1;return m;},{} as Record<string,number>),
      archive:path.relative(work,archive),archiveBytes:readFileSync(archive).length,archiveSha256:createHash('sha256').update(readFileSync(archive)).digest('hex')};
    save('hardening-real-audit.json',result);console.log(JSON.stringify(result));
  }
  if(checks.length)process.exitCode=1;
} finally {await background?.dispose();db.close();}
