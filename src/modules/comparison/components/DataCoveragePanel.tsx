import { useState } from 'react';
import type { DataCoverageComparisonReport } from '@/shared/types/data-coverage.js';
// Presentation imports a pure selector, never collection or filesystem services.
import { visibleCoverageEvents,coverageCandidateIds } from '../utils/data-coverage-presentation.js';

const reasonLabels:Record<string,string>={source_missing:'原始文件缺失',source_read_failed:'成员读取失败',source_identity_ambiguous:'来源身份待核实',candidate_unresolved:'候选对应关系未确定',member_repacked:'相同内容重新打包',function_renamed_candidate:'函数名称对应关系',owner_unresolved:'所属对象尚未确定',coverage_artifact_missing:'覆盖审计工件不可用',legacy_missing:'历史版本没有覆盖账本',integrity_failure:'证据完整性校验失败'};

export function DataCoveragePanel({report}:{report:DataCoverageComparisonReport}) {
  const [expanded,setExpanded]=useState(false);
  const [limit,setLimit]=useState(20);
  const [opened,setOpened]=useState<Set<string>>(()=>new Set());
  const events=visibleCoverageEvents(report,expanded);
  if (!report.events.length) return null;
  return <section className="common-fact-coverage has-issues" aria-label="未知变化与解释覆盖">
    <h2>来源核对记录</h2>
    <p>部分地图脚本尚不能对应到具体玩法，未计入已确认的数据改动。原始记录保留在核对依据中。</p>
    <button type="button" onClick={()=>{setExpanded(!expanded);setLimit(20);}}>{expanded?'收起来源与技术记录':'查看来源与技术记录'}</button>
    {expanded && <><p>以下数量是底层来源记录数，并非玩法改动数。相同机制可能对应多条记录。</p>
    <ul>{events.slice(0,limit).map(event=><li key={event.eventId}>
      <strong>{event.title}</strong>：{event.reason}
      <details onToggle={e=>{if(e.currentTarget.open)setOpened(previous=>new Set([...previous,event.eventId]));}}><summary>查看来源依据</summary><p>记录：{event.factId}</p><p>证据：{event.sourceEvidenceIds.join('；')||'来源暂不可用'}</p>
        {opened.has(event.eventId)&&<>
          {event.reasonCode&&<p>核对状态：{reasonLabels[event.reasonCode]??'核对规则不同'}</p>}
          {event.equivalenceProof&&<p>等价依据：{event.equivalenceProof.proofType}（{event.equivalenceProof.ruleVersion}）</p>}
          {coverageCandidateIds(report,event).length>0&&<p>待核实候选（含完整延迟假设）：{coverageCandidateIds(report,event).join('；')}</p>}
        </>}</details>
    </li>)}</ul>
    {events.length>limit&&<button type="button" onClick={()=>setLimit(limit+20)}>继续查看来源记录</button>}</>}
  </section>;
}
