import type {MapComparisonReport} from '../types/comparison.js';

/** Preserve displayed rows, verdicts, announcements and their witnesses.
 * Internal matching/catalogue graphs remain in the audit service, instead of
 * being cloned and frozen through Electron again on every page return. */
export function playerComparisonReport(report:MapComparisonReport):MapComparisonReport{
 const {dataCoverageComparison:_coverage,mechanicComparison,sourceReconciliation,...player}=report;
 const source=sourceReconciliation?(({scriptLocators:_locator,...visible})=>visible)(sourceReconciliation):undefined;
 return {...player,...(source?{sourceReconciliation:source}:{}),hasUnresolvedMechanicDifferences:Boolean(mechanicComparison?.events.length)};
}
