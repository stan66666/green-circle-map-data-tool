import { fireEvent,render,screen } from '@testing-library/react';
import type { DataCoverageComparisonReport,DataCoverageEvent } from '@/shared/types/data-coverage.js';
import { DataCoveragePanel } from '../DataCoveragePanel.js';

describe('unknown audit presentation is independent of facts and gameplay totals',()=>{
  it('hides technical/provenance by default and can reveal them without mutating the report',()=>{
    const event=(type:string,title:string):DataCoverageEvent=>({eventId:type,type:type as any,
      changeClass:type==='unknown_mechanic_change'?'unknown_change':type as any,gameplayDirection:'unknown',gameplayEffectConfirmed:false,
      factId:type,baselineFactId:null,currentFactId:type,candidateRelation:[],sourceEvidenceIds:['raw'],relatedGapIds:[],reason:'需要核实',title});
    const report={schemaVersion:1,baselineSnapshot:'a',currentSnapshot:'b',availability:'available',events:[event('unknown_mechanic_change','未知内容变化'),event('technical_change','局部变量更名'),event('provenance_change','来源位置变化')],
      summary:{total:3,gameplayChanges:0,byType:{unknown_mechanic_change:1,unknown_mechanic_added:0,unknown_observation_removed:0,coverage_regression:0,
        knowledge_gain:0,source_unavailable:0,identity_ambiguous:0,technical_change:1,provenance_change:1}},comparisonGaps:[],issues:[]} as DataCoverageComparisonReport;
    const before=JSON.stringify(report);render(<DataCoveragePanel report={report}/>);
    expect(screen.queryByText('未知内容变化')).not.toBeInTheDocument();expect(screen.queryByText('局部变量更名')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'查看来源与技术记录'}));expect(screen.getByText('局部变量更名')).toBeInTheDocument();
    expect(screen.getByText('来源位置变化')).toBeInTheDocument();expect(JSON.stringify(report)).toBe(before);
  });
});
