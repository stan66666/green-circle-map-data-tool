import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile, writeFile, mkdir, link } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
import {observePerformanceStages} from '../../src/modules/maps/services/performance-trace.js';
const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const prepared=JSON.parse(await readFile(path.join(audit,'compressed-prepared.json'),'utf8'));
assert.equal(prepared.status,'PASS');
const prior=JSON.parse(await readFile(path.join(audit,'comparisons-after-all-pairs-13-19/summary.json'),'utf8'));
// Reuse the existing owned comparison DB. Never VACUUM/copy the formal database again.
const db=new DatabaseSync(prior.database);
const hash=async(file:string)=>createHash('sha256').update(await readFile(file)).digest('hex');
const formal=path.resolve('app_data/database/green-circle.db');const before=await hash(formal);
const repository=new MapRepository(db);
for(const m of prepared.maps){
  const map=repository.getByIds([m.mapId],'withArchived').get(m.mapId)!;
  assert.equal(await hash(map.repositoryFilePath),m.sourceSha256);
  const directory=path.dirname(m.root),source=path.join(directory,'source');await mkdir(source,{recursive:true});
  const alias=path.join(source,m.sourceSha256+path.extname(map.repositoryFilePath));
  try{await link(map.repositoryFilePath,alias);}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  assert.equal(await hash(alias),m.sourceSha256);
  db.prepare('UPDATE maps SET data_directory=? WHERE id=?').run(directory,m.mapId);
}
const maps=repository.listMaps('withArchived');
const out=path.join(audit,'compressed-comparisons.json');
assert(!process.argv.includes('--formal')); // This gate never writes formal data.
const pairs:any[]=[];
observePerformanceStages(event=>console.log(JSON.stringify(event)));
const groups=['comparisons-after-all-pairs-1-6','comparisons-after-all-pairs-7-12','comparisons-after-all-pairs-13-19','cross-comparisons'];
try{
 for(const group of groups){
  const summary=JSON.parse(await readFile(path.join(audit,group,'summary.json'),'utf8'));
  for(const row of summary.pairs){
   const [a,b]=row.pair;const expected=JSON.parse(await readFile(path.join(audit,group,`${a}-${b}.json`),'utf8'));
   const started=Date.now();const report=await new ComparisonService({repository}).compare({baselineMapId:maps.find(m=>m.version===a)!.id,currentMapId:maps.find(m=>m.version===b)!.id});
   // All semantic and evidence objects must be identical, including unresolved facts.
   // Compare the persisted JSON contract, not in-memory undefined properties.
   // Node's assertion diff for a 20 MB report creates another huge diagnostic tree.
   const serializedHash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
   const actualHash=serializedHash(report),expectedHash=serializedHash(expected);
   if(actualHash!==expectedHash){
    const changed=Object.keys(expected).filter(key=>serializedHash((report as any)[key])!==serializedHash(expected[key]));
    throw new Error(`Comparison JSON differs ${a}-${b}: ${changed.join(',')}; ${actualHash} != ${expectedHash}`);
   }
   assert.equal(report.commonFactComparison?.knownCoverage.originalMapCoverageComplete,false);
   pairs.push({pair:row.pair,status:'PASS',wholeReportEqual:true,reportSha256:actualHash,elapsedMs:Date.now()-started,summary:report.summary,source:report.sourceReconciliation?.summary});
   await writeFile(out,JSON.stringify({status:'RUNNING',scope:'Existing 20 results, 21 read-only comparisons; exact whole report equality; no parse or new database copy',database:prior.database,pairs},null,2));
   console.log(JSON.stringify(pairs.at(-1)));
  }
 }
 await writeFile(out,JSON.stringify({status:'PASS',scope:'Compressed runtime storage reproduces every field of all 21 previous comparison reports. Original unknowns and review boundaries preserved.',database:prior.database,pairs,formalDatabaseUnchanged:(await hash(formal))===before},null,2));
}finally{db.close();assert.equal(await hash(formal),before);}
