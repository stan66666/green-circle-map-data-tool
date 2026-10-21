import {playerSourceFieldLabel} from '@/shared/source-field-context.js';
import type {SourceChangeReconciliation,SourceFieldDifference} from '../services/source-change-reconciliation.js';
const readable=(value:string|null,field:string)=>value===null?'未取得原始字段':value===''?'原图未填写':(['weapTp1','weapTp2'].includes(field)?({missile:'投射配置',msplash:'溅射配置',normal:'近战配置',artillery:'炮击配置'} as Record<string,string>)[value]??value:value).replace(/\|c[0-9a-f]{8}|\|r/giu,'').replace(/\|n/gu,'\n');
const fieldName=(f:SourceFieldDifference)=>playerSourceFieldLabel(f.member,f.field);
// Unmapped columns and unnamed owners remain in the audit report.
const namedObject=(f:SourceFieldDifference)=>f.objectName!==f.objectId&&!/^source-object:|^未命名成员/u.test(f.objectName);
const playerField=(f:SourceFieldDifference)=>fieldName(f)!==null&&namedObject(f);
const unmapped=(f:SourceFieldDifference)=>!f.alreadyDisplayed&&!playerField(f)&&!['technical_change','technical_equivalent'].includes(f.assessment);

function assessmentLabel(field:SourceFieldDifference){
 if(field.assessment==='needs_review')return '待核实';
 return field.explicitPresenceChange?'显式配置变化（继承值未知）':field.member==='war3map.w3i'?'地图信息变化':/[.]txt$/iu.test(field.member)?'原始文本变化':'原始属性变化';
}
function SourceFields({fields}:{fields:SourceFieldDifference[]}){
 return <div className="comparison-table-wrap"><table className="comparison-table source-field-table">
  <thead><tr><th>对象</th><th>变化内容</th><th>旧版本值</th><th>新版本值</th><th>变化类型</th></tr></thead>
  <tbody>{fields.map(f=><tr key={f.id}><td>{f.objectName}</td><td>{fieldName(f)}</td><td>{readable(f.oldValue,f.field)}</td><td>{readable(f.newValue,f.field)}</td><td>{assessmentLabel(f)}
   </td></tr>)}</tbody>
 </table></div>;
}
export function SourceChangeResults({report}:{report:SourceChangeReconciliation}){
 const fields=report.fields.filter(f=>!f.alreadyDisplayed&&f.assessment==='confirmed_change'&&playerField(f));
 return <section aria-label="原图差异完整性核对"><p>{report.inventoryVerified?'已核对双方原图中的对应对象与字段。':'原图读取证据不足，本次结果仍须核实。'}{(!report.fieldCoverageComplete||report.fields.some(unmapped))&&'部分差异尚未对应到具体玩法，不能据此认定所有变化均已列出。'}</p>{fields.length>0&&<details aria-label="结构定位补充"><summary>其他已确认变化（{fields.length}）</summary><p>以下是双方同一对象字段的变化；配置和说明变化不代表最终运行效果已经验证。</p><SourceFields fields={fields}/></details>}</section>;
}
export function SourceChangePending({report}:{report:SourceChangeReconciliation}){
 const fields=report.fields.filter(f=>f.assessment==='needs_review'&&playerField(f));
 const omitted=report.fields.filter(unmapped),objects=[...new Set(omitted.filter(namedObject).map(f=>f.objectName))];
 return <section aria-label="未闭合原图差异">
  {(report.issues.length>0||report.members.some(m=>m.status==='unresolved')||omitted.length>0)&&<p>部分原图差异尚无法对应到具体玩法，暂不推断为技能新增、删除或效果变化。</p>}
  {objects.length>0&&<ul>{objects.map(name=><li key={name}>{name}：部分配置字段的含义待核实。</li>)}</ul>}
  {fields.length>0&&<SourceFields fields={fields}/>}
 </section>;
}
