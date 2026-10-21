import {observePerformanceStages} from '../modules/maps/services/performance-trace.js';
import {performanceSpan,flushPerformanceEvents} from '../modules/maps/services/performance-trace.js';
import {coverageReadMetrics} from '../modules/maps/services/coverage-storage.js';
import {createHash} from 'node:crypto';
import {playerComparisonReport} from '../modules/comparison/services/player-comparison-report.js';
import { parentPort, workerData } from 'node:worker_threads';

import type { ComparisonWorkerRequest, ComparisonWorkerResponse } from '../modules/comparison/services/background-comparison-service.js';
import { ComparisonDataError, ComparisonService } from '../modules/comparison/services/comparison-service.js';
import type { MapDeletionScope } from '../modules/maps/types/map.js';
import type {MechanicComparisonReport} from '../shared/types/mechanic-fact.js';
import type {ReviewableMechanicEvent} from '../modules/comparison/services/mechanic-comparison-service.js';

const port=parentPort??process.parentPort;
if(!port)throw new Error('Comparison requires its owned background host');
const request = (workerData??await new Promise<ComparisonWorkerRequest>(resolve=>process.parentPort.once('message',event=>resolve(event.data)))) as ComparisonWorkerRequest;
const maps = request.operation === 'compare' ? request.maps : [request.map];
const scopedMaps = (scope: MapDeletionScope = 'active') => maps.filter(map =>
  scope === 'withArchived' || (scope === 'archivedOnly' ? map.deletedAt !== null : map.deletedAt === null));
const service = new ComparisonService({
  repository: {
    listMaps: scopedMaps,
    getByIds: (ids, scope = 'active') => new Map(scopedMaps(scope)
      .filter(map => ids.includes(map.id))
      .map(map => [map.id, map])),
  },
  expectedParserVersion: request.expectedParserVersion,
  expectedProfileSchemaVersion: request.expectedProfileSchemaVersion,
});

observePerformanceStages(e=>{if(e.stage.startsWith('compare.')||['snapshot.parse','snapshot.decompress','snapshot.lineage_validation'].includes(e.stage))port.postMessage({kind:'progress',stage:e.stage});});
let response: ComparisonWorkerResponse;
try {
  if (request.operation === 'compare') {
    response = { ok: true, report: await service.compare(request.input) };
  } else {
    await service.assertMapReadyForComparison(request.map);
    response = { ok: true, report: null };
  }
} catch (error) {
  response = {
    ok: false,
    error: {
      message: error instanceof Error ? error.message : String(error),
      ...(error instanceof ComparisonDataError
        ? { code: error.code, mapId: error.mapId, mapVersion: error.mapVersion }
        : {}),
    },
  };
}
performanceSpan('worker.read_totals', { operation: request.operation, ...coverageReadMetrics() })();
if(process.env.GC_COMPARISON_PROFILE_FILE&&response.ok&&response.report){
  const end=performanceSpan('worker.report_hash');
  const serialized=JSON.stringify(response.report);
  const sourceGateProof:Record<string,unknown>={};
  if(process.env.GC_MONSTER_SOURCE_PROOF==='1')sourceGateProof.monsterSource={summary:response.report.monsterSummary,monsters:response.report.monsters.filter(m=>m.changes.length),validation:response.report.sourceValidation,inventoryVerified:response.report.sourceReconciliation?.inventoryVerified};
  if(process.env.GC_SOURCE_GATE_PROOF==='1'){
    const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const plain=JSON.parse(serialized) as typeof response.report;
    const normalize=(r?:MechanicComparisonReport&{nativeSourceComparison?:MechanicComparisonReport})=>{
      if(!r)return;let restored=false;
      for(const e of r.events as ReviewableMechanicEvent[]){delete e.sourceContext;if(e.sourceEquivalence){e.type=e.sourceEquivalence.originalType;e.reason=e.sourceEquivalence.originalReason;delete e.sourceEquivalence;restored=true;}}
      if(restored)r.summary={...r.summary,mechanicChanges:r.events.filter(e=>e.type==='mechanic_change').length,knowledgeGains:r.events.filter(e=>e.type==='knowledge_gain').length,coverageRegressions:r.events.filter(e=>e.type==='coverage_regression').length};
      normalize(r.nativeSourceComparison);
    };
    normalize(plain.mechanicComparison);
    for(const c of plain.sourceValidation?.corrections??[])delete c.identity;
    // Added declaration metadata has no verdict effect; compare all older
    // source fields and classifications against the accepted report unchanged.
    if(plain.sourceReconciliation?.scriptLocators)delete plain.sourceReconciliation.scriptLocators.declaredCalls;
    sourceGateProof.unchangedBlockHashes=Object.fromEntries(Object.entries(plain).filter(([key])=>!['commonFactDomainCoverage','announcementAudit'].includes(key)).map(([key,value])=>[key,hash(value)]));
    sourceGateProof.domainRecords=response.report.commonFactDomainCoverage?.groups.flatMap(g=>g.changes).map(c=>({id:c.id,valuesSha256:hash([c.id,c.stableBinding,c.sourceFieldPath,c.oldValue,c.newValue]),assessment:c.assessment,certainty:c.certainty,sourceValidation:c.sourceValidation}));
    sourceGateProof.announcement=response.report.announcementAudit?.checks.map(c=>({index:c.index,status:c.status,mentionedEntities:c.mentionedEntities,actualCount:c.actualChanges.length}));
    if(process.env.GC_FIELD_CONTEXT_PROOF==='1')sourceGateProof.fieldContext={source:response.report.sourceReconciliation&&{inventoryVerified:response.report.sourceReconciliation.inventoryVerified,fieldCoverageComplete:response.report.sourceReconciliation.fieldCoverageComplete,gameplayCoverageComplete:response.report.sourceReconciliation.gameplayCoverageComplete,baselineSha256:response.report.sourceReconciliation.baselineSha256,currentSha256:response.report.sourceReconciliation.currentSha256,summary:response.report.sourceReconciliation.summary,fields:response.report.sourceReconciliation.fields.map(f=>({id:f.id,objectName:f.objectName,field:f.field,oldValue:f.oldValue,newValue:f.newValue,assessment:f.assessment,alreadyDisplayed:f.alreadyDisplayed}))},confirmed:response.report.towers.flatMap(t=>t.changes).filter(c=>c.assessment==='confirmed_change').length,pending:response.report.towers.flatMap(t=>t.changes).filter(c=>c.assessment==='needs_review').length};
  }
  performanceSpan('worker.report_integrity',{sha256:createHash('sha256').update(serialized).digest('hex'),bytes:Buffer.byteLength(serialized),...sourceGateProof})();
  end();
}
if(response.ok&&response.report){
 const report=playerComparisonReport(response.report);
 if(process.env.GC_COMPARISON_PROFILE_FILE){const serialized=JSON.stringify(report);performanceSpan('worker.player_payload',{bytes:Buffer.byteLength(serialized),sha256:createHash('sha256').update(serialized).digest('hex'),scope:'visible_rows_verdicts_and_witnesses_preserved'})();}
 response={ok:true,report};
}
const endTransport=performanceSpan('worker.post_message');await flushPerformanceEvents();port.postMessage(response);endTransport();
parentPort?.close();
