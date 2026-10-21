import {useState,type ReactNode} from 'react';
import type {ReconstructionTowerView} from '@/shared/types/reconstruction-tower-view.js';
function Material({value,definitions,label='结构'}:{value:unknown;definitions:Record<string,unknown>;label?:string}){
 const [open,setOpen]=useState(false),[limit,setLimit]=useState(40);
 if(value===undefined)return <span>未提供，保留未知</span>;
 if(value===null||typeof value!=='object')return <span>{value===null?'空值':String(value)}</span>;
 const record=value as Record<string,unknown>,ref=typeof record.runtimeDefinitionId==='string'?record.runtimeDefinitionId:null;
 const entries=Object.entries(ref&&definitions[ref]&&typeof definitions[ref]==='object'?definitions[ref] as Record<string,unknown>:record);
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{label}（{entries.length} 项{ref?'，共享引用':''}）</summary>{open&&<dl>{entries.slice(0,limit).map(([key,v])=><div key={key}><dt>{key}</dt><dd><Material value={v} definitions={definitions} label={key}/></dd></div>)}{limit<entries.length&&<button type="button" onClick={()=>setLimit(limit+40)}>显示后续 {Math.min(40,entries.length-limit)} 项</button>}</dl>}</details>;
}
/** Displays each independent structure; no skill slots or private shared effects are invented. */
export function ReconstructionStructureView({value}:{value:ReconstructionTowerView}){
 const [loaded,setLoaded]=useState<ReconstructionTowerView|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 if(loaded)return <ReconstructionStructureView value={loaded}/>;
 if(value.detailRequest)return <section aria-label="已重建的有效塔结构" data-reconstruction-snapshot={value.snapshotId} data-reconstruction-map={value.originalMapSha256}><h3>当前原图的有效塔结构</h3><p>已确认 {value.sourceRuleCount} 组来源规则；保留 {value.issueCount} 组未决材料。</p><button type="button" disabled={loading} onClick={async()=>{setLoading(true);setError('');try{const ref=value.detailRequest!;const result=await window.desktopApi.classifiedTowers.getReconstruction(ref.mapId,ref.towerId);if(!result.ok)throw new Error(result.error.message);if(!result.data||result.data.snapshotId!==value.snapshotId||result.data.originalMapSha256!==value.originalMapSha256)throw new Error('版本已变化，请重新读取页面');setLoaded(result.data);}catch(e){setError(e instanceof Error?e.message:'读取失败');}finally{setLoading(false);}}}>{loading?'正在读取结构':'读取完整结构与来源'}</button>{error&&<p role="alert">{error}</p>}</section>;
 return <section style={{overflowWrap:'anywhere'}} aria-label="已重建的有效塔结构" data-reconstruction-snapshot={value.snapshotId} data-reconstruction-map={value.originalMapSha256}>
  <h3>当前原图的有效塔结构</h3><p>已确认 {value.sourceRules.length} 组来源规则；保留 {value.issues.length} 组未决材料。来源确认不代表最终运行效果已验证。</p>
  <details><summary>版本与来源归属</summary><dl><dt>原图哈希</dt><dd>{value.originalMapSha256}</dd><dt>快照</dt><dd>{value.snapshotId}</dd><dt>结构修订</dt><dd>{value.reconstructionRevision}</dd><dt>接入修订</dt><dd>{value.adapterRevision}</dd></dl></details>
  {value.sourceRules.map(rule=><details key={rule.id}><summary>{rule.id} · 来源已确认{rule.factScope==='CONDITIONAL_SOURCE_DEFINITION'?' · 共享定义，不能视为本塔独立效果':''}</summary><Material value={rule.value} definitions={value.definitions} label="规则内容"/><Material value={rule.ownership??rule.relationshipTrail} definitions={value.definitions} label="真实归属路径"/><Material value={rule.sourceOperations} definitions={value.definitions} label="条件、公式与控制顺序"/><Material value={rule.evidence} definitions={value.definitions} label="原图定位"/></details>)}
  <Material value={value.semanticNodes} definitions={value.definitions} label="已接入的机制、条件与公式"/>
  <Material value={value.relationships} definitions={value.definitions} label="独立关系"/><Material value={value.supplementaryNodes} definitions={value.definitions} label="其他结构节点"/><Material value={value.issues} definitions={value.definitions} label="UNKNOWN / NEEDS_REVIEW 及原因"/>
 </section>;
}

export function ReconstructionLegacyArchive({active,children}:{active:boolean;children:ReactNode}){return active?<details><summary>旧解析资料（仅审计参考，不代表当前有效结构）</summary>{children}</details>:<>{children}</>;}
