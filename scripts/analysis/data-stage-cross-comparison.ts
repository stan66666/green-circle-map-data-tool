import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MapRepository } from '../../src/modules/maps/repository/map-repository.js';
import { ComparisonService } from '../../src/modules/comparison/services/comparison-service.js';
const audit=path.resolve('docs/audits/data-stage-2026-10-11');
const receipt=JSON.parse(await readFile(path.join(audit,'comparisons-after-all-pairs-13-19/summary.json'),'utf8'));
const db=new DatabaseSync(receipt.database,{readOnly:true});
const repository=new MapRepository(db);const maps=repository.listMaps('withArchived');
const out=path.join(audit,'cross-comparisons');await mkdir(out,{recursive:true});const results=[];
try {
  for(const [baseline,current] of [['V9.0.1','V9.0.4'],['V8.8.2','V9.0.4']]) {
    const a=maps.find(m=>m.version===baseline)!;const b=maps.find(m=>m.version===current)!;
    const report=await new ComparisonService({repository}).compare({baselineMapId:a.id,currentMapId:b.id});
    assert.equal(report.commonFactComparison?.knownCoverage.baselineSnapshotIdentity,'verified');
    assert.equal(report.commonFactComparison?.knownCoverage.currentSnapshotIdentity,'verified');
    assert.equal(report.commonFactComparison?.knownCoverage.originalMapCoverageComplete,false);
    await writeFile(path.join(out,`${baseline}-${current}.json`),JSON.stringify(report,null,2));
    results.push({pair:[baseline,current],summary:report.summary,source:report.sourceReconciliation?.summary});
    await writeFile(path.join(out,'summary.json'),JSON.stringify({scope:'Two warranted cross-version checks on exact isolated identities, not full gameplay certification',pairs:results},null,2));
    console.log(JSON.stringify(results.at(-1)));
  }
} finally {db.close();}
