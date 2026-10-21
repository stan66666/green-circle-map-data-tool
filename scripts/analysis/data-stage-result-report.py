"""Summarize existing evidence only. Reads a few ZIP members; no extraction/reparse/formal writes."""
import collections,csv,hashlib,json,sys,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
sys.path.insert(0,str(ROOT/'tools'))
from snapshot_identity import snapshot_identity
def read(name):return json.loads((OUT/name).read_text(encoding='utf-8'))
review=read('review-status.json');archive=read('space/staged-archive.json');prepared=read('publication-prepared.json');baseline=read('baseline.json')
raw=read('original-object-universe.json');matrix=read('coverage-matrix-after.json')
counts=collections.defaultdict(collections.Counter)
for f in matrix['fields']:counts[f['mapId']][f['status']]+=1
del matrix
objects=read('object-universe.json')['objects'];object_counts=collections.Counter(o['mapId'] for o in objects)
classification={'REAL_EXTRACTION_COVERAGE_GAP_LOCALLY_REPAIRED_IN_ISOLATION':'真实提取覆盖缺口；隔离产物局部修复','PARTIAL_SOURCE_CALCULATION_REPAIRED_IN_ISOLATION':'局部调用参数已修复；完整公式仍待核实','EVIDENCE_INSUFFICIENT':'证据不足；保持未知/待核实'}
gaps=[]
for g in review['gaps']:
 refs=[r for r in g['sourceReferences'] if r.get('source_type')=='script_calculation']
 lines=sorted({int(r['source_line']) for r in refs if str(r.get('source_line','')).isdigit()})
 gaps.append({**{k:g[k] for k in ['id','version','mapSha256','towerId','towerName','skillId','skillName','field','screeningKind','classification','reason','productionApplied']},'classificationChinese':classification[g['classification']],'sourceFile':'war3map.j','sourceLines':lines,'functions':g['referencedFunctions'],'sourceReferences':refs,'inOriginal14ScreenedSubset':g['screeningKind']=='confirmed_damage_gap'})
adjacent=[];cross=[]
for folder in ['comparisons-after-all-pairs-1-6','comparisons-after-all-pairs-7-12','comparisons-after-all-pairs-13-19','cross-comparisons']:
 summary=read(folder+'/summary.json');assert not summary.get('errors')
 for p in summary['pairs']:
  pair=p['pair'];filename='-'.join(pair)+'.json'
  report=read(folder+'/'+filename)
  coverage=report['commonFactComparison']['knownCoverage']
  assert coverage['baselineSnapshotIdentity']==coverage['currentSnapshotIdentity']=='verified'
  assert coverage['originalMapCoverageComplete'] is False
  item={**p,'report':folder+'/'+filename,'knownCoverage':coverage,'fieldCoverageComplete':report['sourceReconciliation']['fieldCoverageComplete'],'gameplayCoverageComplete':report['sourceReconciliation']['gameplayCoverageComplete']}
  (cross if folder=='cross-comparisons' else adjacent).append(item)
  del report
assert len(adjacent)==19 and len(cross)==2
map_rows=[];local_modules={}
with zipfile.ZipFile(archive['archive']) as z:
 for b in sorted(baseline['maps'],key=lambda m:[int(x) for x in m['version'][1:].split('.')]):
  member=b['id']+'/artifacts/manifest.json';data=z.read(member)
  assert hashlib.sha256(data).hexdigest()==archive['files'][member]['sha256']
  manifest=json.loads(data);assert manifest['snapshotIdentity']==snapshot_identity(b['file_hash'])
  r=next(r for r in raw['maps'] if r['mapId']==b['id']);c=counts[b['id']]
  map_rows.append({'version':b['version'],'mapId':b['id'],'sourceSha256':b['file_hash'],'snapshotIdentityVerified':True,'parserStatus':manifest['status'],'rawUnitObjects':r['rawUnitObjects'],'projectedObjects':object_counts[b['id']],'explicitSourceFields':r['explicitSourceFieldValues'],'directBindings':len(r['directBindings']),'fieldStatusCounts':dict(c),'originalMapCoverageComplete':False})
 latest=next(m for m in prepared['maps'] if m['version']=='V9.0.4')
 for suffix in ['tower_database/growth_towers/n00W.json','tower_database/hero_towers/h05R.json']:
  member=latest['mapId']+'/artifacts/'+suffix;data=z.read(member)
  assert hashlib.sha256(data).hexdigest()==latest['newFiles'][suffix]
  local_modules[suffix]=json.loads(data)
patches=read('artifact-diff.json')['maps'][-1]['semanticChanges']
formal_plan=[]
for p in patches:
 rel='tower_database/'+p['module'];member=latest['mapId']+'/artifacts/'+rel
 formal_plan.append({'version':'V9.0.4','mapId':latest['mapId'],'path':str(Path(latest['destination'])/rel),'oldSha256':latest['oldFiles'][rel],'newSha256':latest['newFiles'][rel],'archiveMember':member,'memberBytes':archive['files'][member]['bytes'],'changes':p['changes'],'applied':False})
result={'scope':'Evidence closeout only; full-map/gameplay truth and formal deployment remain incomplete. Existing results reused; no full extraction/reparse.','gaps':gaps,'original14AreSubsetOf18':True,'notApplicableConfirmed':0,'falsePositiveConfirmed':0,'maps':map_rows,'adjacentPairs':adjacent,'crossPairs':cross,'unknownEffectiveValues':review['comparisons'][0]['unknownEffectiveFields'],'unresolvedScriptMembers':[{'pair':p['pair'],'members':p['unresolvedMembers']} for p in review['comparisons']],'formalApplicationPlan':formal_plan,'formalApplied':False,'archive':{'path':archive['archive'],'sha256':archive['archiveSha256']}}
(OUT/'result-register.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
with (OUT/'gap-final-register.csv').open('w',encoding='utf-8-sig',newline='') as f:
 keys=['version','mapSha256','towerId','towerName','skillId','skillName','field','inOriginal14ScreenedSubset','classificationChinese','productionApplied','sourceFile','sourceLines','reason'];writer=csv.DictWriter(f,keys,extrasaction='ignore');writer.writeheader();writer.writerows(gaps)
L=['# 数据完整性与版本对比专项结果（2026-10-11）','',
'结论：来源清单、20 图覆盖矩阵、18 项缺口逐项分类、19 组相邻和 2 组关键跨版本真实服务比较已完成；生产代码的局部提取/展示修复及解析发布/备份回退修复已落在工作区。隔离验收通过不等于正式数据已应用。本阶段全目标完成条件尚未满足：正式派生产物未更新，14 项完整语义仍证据不足，15 项旧版有效值仍未知，2 组原脚本整体对账仍未解决；不发布、不声称对比无遗漏。','',
'## 身份与资料范围','',
'最新 V9.0.4 原图 SHA-256：`79e24fd893c8a745b986924be355a05407eb9d57ad1404082787a23bbd66cdbf`；原脚本 `war3map.j` SHA-256：`e9b680e9aa048b37bb8c2d22529e0af3985bb12313da6d746a505fade7d020e4`。下表所有 18 项均为该精确版本，字段均为“伤害/damage”；来源位置均是该原脚本行号。另以对象绑定表、技能字符串和单位名称核实身份。原 14 项提示数值筛选是 18 项未解决集合的子集，不是额外 14 项；没有判定任何一项已证实误报或不适用。','',
'## 18 项最终登记','',
'|对象/中文名称|技能/中文名称|属于原14候选|原脚本定位|最终分类、状态|','|---|---|---|---|---|']
for g in gaps:
 loc=', '.join(f"{f['name']}:{f['firstLine']}–{f['lastLine']}" for f in g['functions'])
 L.append(f"|{g['towerId']} / {g['towerName']}|{g['skillId']} / {g['skillName'].replace('|','/')}|{'是' if g['inOriginal14ScreenedSubset'] else '否'}|{loc}|{g['classificationChinese']}；正式未应用|")
L+=['','原有 `confirmed_damage_gap` 标签过强：提示中带数值并不证明完整调用绑定与缺失公式；本轮只对独立来源已核实的局部内容升级状态。其余每项所缺证据如下：','']
for g in gaps:
 if g['classification']=='EVIDENCE_INSUFFICIENT':L.append(f"- **{g['towerName']} / {g['skillName']}（{g['skillId']}）**：{g['reason']}")
L+=['','机器可复查的每条来源行、文本、函数范围、版本/原图 SHA、筛选标签、分类与正式应用状态见 [完整登记](result-register.json) 和 [18 项表格](gap-final-register.csv)。这两份是上述中文结论的详细凭据。','',
'## 猛犸与天神：核实了什么','',
'猛犸 h05R：精确本体/形态与菜单绑定、雷霆 A0M8、践踏 A0MA 的局部计算已独立核对。雷霆基础值为（基础敏捷＋附加力量）×150×原始塔计数（最多8）＋100；随机为其50%–100%；通常15%分支为基础值×8，远距离元神分支为×3.2，其余远距离分支随机值÷2.5。践踏基础值为（基础智力＋附加力量）×240×另类塔计数（最多8）＋200，随机1至基础值；通常5%分支随机值×20，远距离分支×8，其余远距离分支÷2.5。附加强化值和元神使用缓存的时点仍有上下游边界；没有把原生护甲/目标选择和多人时序宣称为实机认证。','',
'**V9.0.2 与 V9.0.4 的这两项局部表达式一致**。雷霆展示文本哈希 `531218374e39237bbd5d6dcfa8eb5ab6c0d398a72ee987041907e8750f063fb7`，践踏 `61298819c8077d03069bfbe6d8645a4f862e4e6d5d66c4e0d420ac3873547478`，两版相同。整段哈希变化只是先前白名单拒绝新版本的原因，不能推导公式或玩法改变。真实 V9.0.2→V9.0.4 比较中猛犸为未变化。','',
'天神 n00W：天之神力 A0KQ 调用参数为 `I2R(HQ[player]/50*(等级−1)+(等级−1)*120)`，整数除法和转换位置按原脚本保留，范围300；HQ 来自 `OR+R2I(扩展状态21)`，OR 为雷系技能等级×40×（10＋三项状态计数）。扩展状态21的原生含义未知，不能等同当前攻击力；另一路提示文字的除数33不能替代实际调用的50。','',
'雷霆一击 A06W 调用参数为 `I2R(HR[player]*(2*等级+6))`，范围900。HR 是按玩家保存的最近攻击事件魔法值整数缓存，初值0；自动施法指令在该次攻击缓存写入前。文字读取当前魔法值不能证明实际调用使用当前魔法。1–4 随机选择近战/穿刺/魔法/混乱攻击类型，均调用普通伤害类型；原生命中、护甲、减速和完整时序仍未知。两项分别记录在原脚本局部证据清单，见 [独立核对](independent-review.json)、[调用见证](local-proof-witnesses.json)。新界面单列“已核实的局部脚本计算”，保留原提示与未知警示。','',
'## 15 个旧版有效值未知与 2 个脚本成员','',
'V9.0.1→V9.0.2 的冰龙 hID1–hID5，每个对象 Farea1/Harea1/Qarea1 三字段，共15项。已确认“旧版没有显式配置，新版显式400”；没有确认旧版继承/默认后的有效数值，不能填0，也不能把显式400直接解释成完整作用半径变化。','',
'|对象/名称|字段|V9.0.2 来源行|旧有效值|最终状态|','|---|---|---:|---|---|']
for f in result['unknownEffectiveValues']:L.append(f"|{f['objectId']} / {f['objectName']}|{f['field']}|UnitWeapons.slk:{f['current']['line']}|UNKNOWN|显式配置变化已核对；有效旧值未处理为已知|")
L+=['','具体仍需同一 Warcraft 基础对象定义/继承链及相关初始化覆盖证据，必要时匹配版本的运行读数；当前地图缺失的字段不能凭名称补默认值。','']
for p in result['unresolvedScriptMembers']:
 for m in p['members']:L.append(f"- **{p['pair']} / {m['member']}**：旧 SHA `{m['oldHash']}`，新 SHA `{m['newHash']}`。成员字节变化已确认；仍未完成完整脚本调用链、状态写入、目标/分支与新增机制对账。四项局部修复没有解决整份脚本。")
L+=['','## 20 图覆盖矩阵','',
'下表“结构化待复核”指软件有值及定位而完整语义尚未逐项确认；“局部核实”只限经精确来源批准的计算字段。明确原始对象值共 '+str(sum(m['explicitSourceFields'] for m in map_rows))+' 项，直接对象绑定共 '+str(sum(m['directBindings'] for m in map_rows))+' 项；不包括全脚本动态绑定。投影 2057 对象、72240 字段不是全原地图对象/玩法分母。所有20原图身份与当前解析身份核对通过，原地图覆盖完整仍为 false。','',
'|版本|原单位对象|软件投影对象|原显式字段|投影字段|结构化待复核|UNKNOWN|不适用|局部核实|解析状态|','|---|---:|---:|---:|---:|---:|---:|---:|---:|---|']
for m in map_rows:
 c=m['fieldStatusCounts'];L.append(f"|{m['version']}|{m['rawUnitObjects']}|{m['projectedObjects']}|{m['explicitSourceFields']}|{sum(c.values())}|{c.get('STRUCTURED_NEEDS_SOURCE_REVIEW',0)}|{c.get('UNKNOWN',0)}|{c.get('NOT_APPLICABLE',0)}|{c.get('BOUNDED_LOCAL_SOURCE_CALCULATION',0)}|{m['parserStatus']}|")
L+=['','220 个矩阵“不适用”来自字段矩阵原有明确适用性判断，不能转用为18项伤害候选的“不适用”结论。此次8个局部核实字段是4项技能的伤害/类型等局部字段，不能写成8个完整技能。3,148 项提取值更新属于同一原图重新提取规则的差异，不是3,148个地图更新。每图完整SHA、状态计数和原对象统计在 result-register.json。','',
'## 全部真实服务比较','',
'这些结果复用真实 ComparisonService 生成的报告，而不是UI模拟或只看退出码。分别验证两端 snapshotIdentity；所有比较均保持 originalMapCoverageComplete=false。源字段额外确认但未显示的值单列统计，不把UI没显示等同无变化。','',
'|版本对|塔 修改/待核实/未变|源成员 未解决|源字段 确认/待核实|额外确认未显示|有效值未知|覆盖回退记录|','|---|---|---:|---|---:|---:|---:|']
for p in adjacent+cross:
 s=p['summary'];r=p['source'];L.append(f"|{'→'.join(p['pair'])}|{s['modified']}/{s['uncertain']}/{s['unchanged']}|{r['unresolvedMembers']}|{r['confirmedFields']}/{r['pendingFields']}|{r['additionalConfirmed']}|{r['unknownEffectiveValues']}|{p['knownCoverage'].get('coverageRegressions',0)}|")
L+=['','相邻19组全部完成；2关键跨版本为V9.0.1→V9.0.4、V8.8.2→V9.0.4。最后一组仍有1,033待核实字段、18未解决成员，不能写成所有原字段比较完整。V9.0.2→V9.0.4 的3个待核实塔/覆盖回退是旧版未支持、新版局部计算或数据来源覆盖差异；不是3个已确认玩法变动。报告中其他未知和技术等价记录全部保留。','',
'## 代码、隔离验收与正式应用状态','',
'生产代码已修改：精确原图与5成员哈希的局部复核注册/加载、猛犸局部模型、玩家档案分离提示与实算显示、公开解析器带入来源注册；解析发布的占用重试和失败候选保留；备份事务按已移动/已安装状态回退，持续占用不删除仍在原处的源树，成功校验后的清理失败不撤销新数据。没有改变私人功能或原地图。','',
'真实候选两原图导入、独立解析器自动解析、可见开始比较、正反比较、过期身份拒绝、重启两图保留已完成，见 [候选真实验收](package-recovery/import-compare.json)。最新两塔真实界面4截图/无错误见 [界面运行](ui/runtime.json)。备份和恢复补验状态见下方最终验收补充。','',
'## 正式数据应用的具体边界','',
'最新V9.0.4的业务修复仅涉及下述两个模块8个展示字段差异（4个伤害、2个类型、2个作用描述）；另附精确来源行、局部模型、field_origins、formula_coverage和未知注释。统计/形态/单位身份/技能目录没有变更。完整旧新值及文件哈希在 result-register.json 的 formalApplicationPlan。','']
for p in formal_plan:L.append(f"- `{p['path']}`：旧SHA `{p['oldSha256']}`，新SHA `{p['newSha256']}`；压缩档案成员 `{p['archiveMember']}`，{p['memberBytes']}字节。正式未应用。")
L+=['','最小恢复已存在：`.packaging/rollback/data-stage-2026-10-11/before.zip` SHA `4019171ff51410c0689ddce36b5b5c11b7da87d758987a396527a2c3934428a2`，保护9311正式产物及数据库；无需再备份全目录。当前结果ZIP SHA `'+archive['archiveSha256']+'`，逐成员哈希已核对。应用前必须重新核对目标旧SHA和正式数据库SHA；任何并发差异即停止，不覆盖。','',
'**不能仅替换两个模块再把整图身份标成最新。** 旧事实快照、来源覆盖索引和新模块会不一致，真实比较可能拒绝或缺失；必须以一致的产物集合落地。同一原图的旧17版规则52→53提取变化涉及更多模块和原始来源覆盖，不能称为两塔补丁影响全图已验证。当前有效20版展开13,308,159,361字节，旧正式产物2,811,552,210字节，净增10,496,607,151字节（约9.78GiB）。在“空间不反弹”约束下没有执行这种全量展开或全图复制。','',
'因此正式数据尚未应用不是缺原图或需重新解析，而是需要确定运行存储方案：接受上述明确增长的完整一致展开，或先实现可按成员验证/读取的压缩运行存储并完成兼容门禁。现有JSON目录读者不能直接使用ZIP；不绕过身份检查，不将压缩证据伪装成正式可读数据。','',
'## 本阶段完成条件','',
'已满足：逐项报告、全20源身份/矩阵、21组真实比较、4项局部源修复、真实导入/正反比较/重启、可恢复空间退役。未满足：一致正式应用与应用后验收；原脚本全调用链/动态绑定/原生语义认证；14项完整伤害链和15旧有效值缺证。对这些未知，没有需要用户授权来“猜补”的步骤，需要具体来源/运行证据。整体目标仍为部分完成，软件未发布。','']
(OUT/'RESULTS.md').write_text('\n'.join(L),encoding='utf-8')
print(json.dumps({'gaps':len(gaps),'matrixMaps':len(map_rows),'adjacentPairs':len(adjacent),'crossPairs':len(cross),'formalApplied':False,'reportBytes':(OUT/'RESULTS.md').stat().st_size}))
