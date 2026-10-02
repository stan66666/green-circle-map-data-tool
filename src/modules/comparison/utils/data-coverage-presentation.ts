import type { DataCoverageComparisonReport, DataCoverageEvent } from '@/shared/types/data-coverage.js';

/** Expand only at explicit inspection time; never truncate the saved pools. */
export function coverageCandidateIds(report:DataCoverageComparisonReport,event:DataCoverageEvent) {
  return [...new Set([
    ...(event.candidateSetId?report.candidateSets?.[event.candidateSetId]??[]:event.candidateRelation),
    ...(event.activePoolId?report.identityAudit?.pools[event.activePoolId]?.factIds??[]:[]),
    ...(event.deferredPoolId?report.identityAudit?.pools[event.deferredPoolId]?.factIds??[]:[]),
  ])].sort();
}

/** Pure UI projection: the report, totals and persisted evidence are never mutated. */
export function visibleCoverageEvents(report: DataCoverageComparisonReport, includeAudit=false) {
  return report.events.filter(event=>includeAudit||!['technical_change','provenance_change','knowledge_change'].includes(event.changeClass));
}
