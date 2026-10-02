/** Real isolated sidecar/worker acceptance. Official DB is queried read-only. */
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {MapRepository} from '../../src/modules/maps/repository/map-repository.js';
import {ComparisonService} from '../../src/modules/comparison/services/comparison-service.js';
import {BackgroundComparisonService} from '../../src/modules/comparison/services/background-comparison-service.js';
import {readCanonicalFactSnapshot,projectCanonicalAudit} from '../../src/modules/maps/services/canonical-coverage-service.js';
import {persistDataCoverageComparison,selectDataCoverageEvents} from '../../src/modules/comparison/services/data-coverage-comparison-service.js';
import type {MapRecord} from '../../src/modules/maps/types/map.js';

const root=process.cwd();const work=path.join(root,'.packaging/work/managed/coverage-phase2/data');
const json=(file:string)=>JSON.parse(readFileSync(file,'utf8'));
const stable=(v:any):any=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const serial=(v:any)=>JSON.stringify(stable(v));
const db=new DatabaseSync(path.join(root,'app_data/database/green-circle.db'),{readOnly:true});
const issues:string[]=[];const checks=(yes:unknown,message:string)=>{if(!yes)issues.push(message);};
let worker:BackgroundComparisonService|undefined;
try {
  db.exec('PRAGMA query_only = ON');const original=new MapRepository(db).listMaps('withArchived').find(m=>m.version==='V9.0.1')!;
  const real=[];
  for (const name of ['known-normal','v901','v902']) {
    const directory=path.join(work,name);const manifest=json(path.join(directory,'artifacts/manifest.json'));
    const known=JSON.parse(gunzipSync(readFileSync(path.join(directory,'artifacts/common_facts/common_fact_layer.json.gz'))).toString());
    const started=performance.now();const snapshot=await readCanonicalFactSnapshot(directory,manifest.mapSha256,known);
    const seconds=(performance.now()-started)/1000;
    checks(snapshot.unknownAvailability==='available',`${name}: canonical read failed ${snapshot.issues}`);
    checks(snapshot.knownLayer===known,`${name}: known facts rewritten`);
    const shown=projectCanonicalAudit(snapshot,{unknowns:true,gaps:true});const hidden=projectCanonicalAudit(snapshot,{unknowns:false,gaps:false});
    checks(serial(shown.counts)===serial(hidden.counts),`${name}: hiding modified counts`);
    real.push({name,availability:snapshot.unknownAvailability,counts:shown.counts,readSeconds:seconds,issues:snapshot.issues});
  }
  const maps=['v901','v902'].map((name):MapRecord=>{
    const directory=path.join(work,name),manifest=json(path.join(directory,'artifacts/manifest.json'));
    return {...original,id:manifest.mapId,version:manifest.detectedMapVersion,dataDirectory:directory,
      filePath:path.join(directory,'source',manifest.sourceFile),repositoryFilePath:null,fileHash:manifest.mapSha256,
      fileModifiedAt:name==='v901'?'2026-09-01T00:00:00Z':'2026-10-01T00:00:00Z'};
  });
  const repository={listMaps:()=>maps,getByIds:(ids:string[])=>new Map(maps.filter(m=>ids.includes(m.id)).map(m=>[m.id,m]))};
  const dependencies={repository,expectedParserVersion:'52',expectedProfileSchemaVersion:4};
  const input={baselineMapId:maps[0].id,currentMapId:maps[1].id};
  const started=performance.now();const expected=await new ComparisonService(dependencies).compare(input);const comparisonSeconds=(performance.now()-started)/1000;
  const previous=await import(pathToFileURL(path.join(work,'before/src/modules/comparison/services/comparison-service.ts')).href);
  const baselineStarted=performance.now();const baselineReport=await new previous.ComparisonService(dependencies).compare(input);
  const comparisonBeforeSeconds=(performance.now()-baselineStarted)/1000;
  const {dataCoverageComparison:_audit,...knownReport}=expected;
  checks(serial(knownReport)===serial(baselineReport),'Phase 2 changed the original complete report');
  const report=expected.dataCoverageComparison;checks(!!report,'new audit report missing');
  if (!report)throw new Error('audit missing');
  checks(report.availability==='available','audit source unavailable');checks(report.summary.gameplayChanges===0,'audit altered gameplay totals');
  checks(report.events.every(e=>e.gameplayDirection==='unknown'&&!e.gameplayEffectConfirmed),'unknown event asserted effect');
  checks(selectDataCoverageEvents(report,{enabled:false}).length===0,'display switch failed');
  checks(report.events.length===report.summary.total,'display changed summary');
  checks(report.events.some(e=>e.type==='coverage_regression'),'known formula regression not transported');
  const archive=await persistDataCoverageComparison(maps[1].dataDirectory,report);
  checks(serial(json(archive))===serial(report),'durable event archive changed');
  checks(await persistDataCoverageComparison(maps[1].dataDirectory,report)===archive,'repeated archive not stable');
  worker=new BackgroundComparisonService({...dependencies,workerUrl:pathToFileURL(path.join(root,'dist/electron/comparison-worker.js')),log:()=>{},timeoutMs:120000});
  const workerStarted=performance.now();const actual=await worker.compare(input);const workerSeconds=(performance.now()-workerStarted)/1000;
  checks(serial(actual)===serial(expected),'worker full report differs');checks(serial(JSON.parse(JSON.stringify(actual)))===serial(actual),'JSON roundtrip lost audit');
  const result={gate:issues.length?'FAIL':'PASS',issues,real,comparisonSeconds,comparisonBeforeSeconds,
    originalCompleteReportEquality:serial(knownReport)===serial(baselineReport),workerSeconds,
    workerFullEquality:serial(actual)===serial(expected),jsonRoundtripEquality:serial(JSON.parse(JSON.stringify(actual)))===serial(actual),
    candidateGameplaySummary:expected.commonFactComparison?.summary,auditSummary:report.summary,auditGapCount:report.comparisonGaps.length,
    defaultShown:selectDataCoverageEvents(report).length,retained:report.events.length,
    candidateSets:Object.keys(report.candidateSets??{}).length,
    candidateRelationsRetained:report.events.reduce((n,e)=>n+(e.candidateSetId?report.candidateSets![e.candidateSetId].length:e.candidateRelation.length),0),
    eventArchive:path.relative(work,archive),eventArchiveBytes:readFileSync(archive).length,
    eventArchiveSha256:createHash('sha256').update(readFileSync(archive)).digest('hex')};
  writeFileSync(path.join(work,'real-ts-result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));if(issues.length)process.exitCode=1;
} finally {await worker?.dispose();db.close();}
