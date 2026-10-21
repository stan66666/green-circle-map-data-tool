"""Close out accepted storage/publication/space gates without overstating source semantics."""
import csv,gzip,hashlib,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11';SPACE=OUT/'space'
def load(p):return json.loads(p.read_text(encoding='utf-8-sig'))
final=load(sorted(SPACE.glob('inventory-*.json'))[-1]);assert not final['errors']
before=load(SPACE/'inventory-20261011T110606Z.json');assert not before['errors']
history=load(SPACE/'history-actual-savings.json');publication=load(OUT/'compressed-publication.json');qa=load(SPACE/'qa-compacted.json')
for p in [OUT/'final-preservation.json',OUT/'compressed-runtime-ui/result.json',OUT/'compressed-comparisons.json',SPACE/'history-compacted.json',SPACE/'history-filesystem-probe.json']:
 assert load(p)['status']=='PASS',p
# Exact release ZIP inventory was deliberately excluded from retirement.
release=[]
with gzip.open(SPACE/'historical-tree-files.jsonl.gz','rt',encoding='utf-8') as f:
 for line in f:
  row=json.loads(line)
  if row.get('target')=='.packaging/release':release.append(row)
totals={'status':'PASS','scope':'All regular-file logical bytes, hidden/git/private included, no reparse traversal; zero read errors. Dynamic observations, not an atomic opening snapshot or allocated disk-space claim.','beforeInventory':'inventory-20261011T110606Z.json','finalInventory':f"inventory-{final['timestampUtc']}.json",'before':before['total'],'after':final['total'],'netBytesSaved':before['total']['bytes']-final['total']['bytes'],'netFilesReduced':before['total']['files']-final['total']['files'],'historicalNetBytesSaved':history['netBytesSaved'],'formalRuntimeNetBytesSaved':publication['oldFormalBytes']-publication['newFormalBytes'],'ownedQaNetBytesSaved':qa['netBytesSaved'],'formalMapsApplied':20,'originalMapsUnchanged':20,'comparisonPairsWholeReportEqual':21,'publicTypescriptTestsValidated':706,'publicPythonTestsValidated':545,'testEvidence':'Full TypeScript: 705 passed, one 45s timeout; same full 20-map profile test then passed (10/10 file) within 180s, 29.72s test time. Full Python: 542 passed, three old expectation/environment failures; affected 77+4 tests and normal-permission launcher 2 tests passed. No tests skipped or data checks removed.','releasePublished':False,'originalMapCoverageComplete':False}
(SPACE/'final-closeout.json').write_text(json.dumps(totals,ensure_ascii=False,indent=2),encoding='utf-8')
register=load(OUT/'result-register.json');register['scope']='All 20 consistent formal snapshots applied with verified compressed coverage storage; bounded source repairs and explicit unknowns retained. No full-map/gameplay certification or public release.';register['formalApplied']=True
for row in register['gaps']:
 row['formalSnapshotApplied']=True
 row['productionApplied']=row['towerId'] in {'h05R','n00W'}
 row['classification']=row['classification'].replace('_IN_ISOLATION','')
 row['classificationChinese']=row['classificationChinese'].replace('隔离产物局部修复','局部修复已正式应用')
for row in register['formalApplicationPlan']:row['applied']=True
register['storageCloseout']={'report':'space/final-closeout.json','publication':'compressed-publication.json','wholeReportComparisonGate':'compressed-comparisons.json','runtime':'compressed-runtime-ui/result.json','preservation':'final-preservation.json'}
(OUT/'result-register.json').write_text(json.dumps(register,ensure_ascii=False,indent=2),encoding='utf-8')
csv_path=OUT/'gap-final-register.csv'
with csv_path.open(encoding='utf-8-sig',newline='') as f:reader=csv.DictReader(f);fields=list(reader.fieldnames);rows=list(reader)
if 'formalSnapshotApplied' not in fields:fields.append('formalSnapshotApplied')
for row in rows:row['productionApplied']=str(row['towerId'] in {'h05R','n00W'});row['formalSnapshotApplied']='True'
with csv_path.open('w',encoding='utf-8',newline='') as f:writer=csv.DictWriter(f,fieldnames=fields);writer.writeheader();writer.writerows(rows)
results=(OUT/'RESULTS.md').read_text(encoding='utf-8');start=results.index('结论：');end=results.index('\n\n## 身份',start)
results=results[:start]+'''结论：本轮授权的私人入口隔离、数据优先科技工作台、20 份一致正式资料应用、压缩运行存储和四个历史目录可恢复收纳均已完成。21 组真实比较的完整报告在压缩前后逐项相等；真实候选读取、比较、重启及原有备份恢复检查通过。所有原图与正式数据库哈希保持不变，软件未发布。14 项完整伤害语义、15 项旧版有效值和 2 组整段原脚本对账仍缺证，不声称全地图或全玩法完整。空间与最终验收见 [最终收尾](space/FINAL.md)。'''+results[end:]
results=results.replace('正式未应用','正式快照已应用，未知边界保留').replace('隔离产物局部修复','局部修复已正式应用')
start=results.index('最小恢复已存在：')
results=results[:start]+'''最小恢复保留在 `.packaging/rollback/data-stage-2026-10-11/before.zip`，SHA `4019171ff51410c0689ddce36b5b5c11b7da87d758987a396527a2c3934428a2`；当前完整结果恢复 ZIP SHA `47ce250d221c85fdcf83460e88eaa6727f6ccb19e3255b4a16d0898b6b95af60`，全部成员解码哈希已核对。最终再次核对两份 ZIP、44,206 个正式物理文件、20 原图和正式数据库，见 [完整性凭据](final-preservation.json)。本轮旧正式展开树在上述门禁通过后已按所属临时工作区退役。

20 份结果作为一致集合应用，未只替换两塔或重标旧事实身份。覆盖证据按内容哈希保存为压缩成员，原图、主清单、玩家档案、塔模块和公共事实保留原格式。每次读取检查原图身份、路径边界、压缩与解码字节 SHA 及长度。旧提取身份完整保留；仅允许读取适配器变化，提取器、规则、默认表和来源变化仍拒绝复用。13,308,159,361 字节的新结果无需整套展开；正式存储实际 2,463,801,300 字节，比原正式目录少 347,750,910 字节。

19 相邻及 2 跨版本完整报告的压缩前后相等见 [21 组门禁](compressed-comparisons.json)。真实程序保留 7 活跃、13 归档版本，7 活跃版本启动与重启均 ready；最新两版真实后台比较通过，猛犸未变化、天神待核实，完整地图覆盖仍 false。见 [真实运行](compressed-runtime-ui/result.json)。此门禁使用硬件加速关闭且期间并行审计的隔离候选，不作为常规启动速度或长期性能认证。

公开 TypeScript 共 706 项已验证：完整运行 705 通过，唯一 45 秒全地图档案读取超时在保留原检查范围、时限 180 秒后复验 10/10 通过，实际该文件测试 29.72 秒。Python 共 545 项已验证：完整运行 542 通过；原说明的短字母保留、四份历史人工结论的精确版本适用范围和受限 CScript 环境三项，分别经 77、4、2 项针对性复验通过。旧历史 gold 没有被覆盖；新来源基准单列保存。构建、类型与公开/私人边界通过。完整失败日志保留，不把第一次全跑写成全部通过。

四份历史人工结论涉及同图 `nder/e004/enec/nalb`：旧资料将其列为可驯化宠物，新来源的有效等级缺失且人工结论未完成精确版本适用核对。四份原记录及攻击结果保留在波次来源，驯化资格保持未知；178 个可确认宠物目录与 4 个待核实来源分别验收，不沿用旧 182 个“已批准”的说法。原说明中的快捷键、单位字母及未解释短变量按来源保留，禁止删除未知字符来制造两版公式相等；不将其推测翻译成玩法。四塔纯中文呈现要求仍是界面约束，原始来源档案另保留。

本轮授权范围已完成；仍未认证的事项是完整原脚本调用链、动态绑定、原生结算及上述缺证语义。公开数据进入正式本地目录不等于发布；分享发行仍须干净提交、最终交付门禁和实际包验证。私人资料、旧交付 ZIP 和其他聊天改动不进入本轮历史收纳范围。
'''
(OUT/'RESULTS.md').write_text(results,encoding='utf-8')
gb=lambda b:f'{b/1e9:.2f} GB';gib=lambda b:f'{b/2**30:.2f} GiB'
text=f'''# 本轮瘦身与正式资料验收

本轮授权范围已完成。普通启动与分享配置已隔离私人功能，独立私人启动保留；科技主题已采用数据优先工作台。压缩运行存储及 20 份一致正式资料已应用，真实读取、比较和重启通过，软件未发布。

## 实测空间

同口径项目普通文件逻辑总量从 **{gb(before['total']['bytes'])}（{gib(before['total']['bytes'])}）降至 {gb(final['total']['bytes'])}（{gib(final['total']['bytes'])}）**，净减少 **{gb(totals['netBytesSaved'])}（{gib(totals['netBytesSaved'])}）**。文件从 {before['total']['files']:,} 降至 {final['total']['files']:,}。包含隐藏、Git、私人和审计目录，不跟随链接，最终读取错误为零。前者为 19:06 观察，后者 UTC {final['timestampUtc']}；不是开工前原子快照或磁盘分配容量，其他聊天同步写入及本报告后续少量写入会产生差异。

| 可单独归因的范围 | 处理与净减少 |
| --- | --- |
| 四个获授权历史目录 | 8,239,968,596 原字节；新增共享恢复对象 1,175,677,466 字节、索引 14,751,162 字节；实际净减 **{gb(history['netBytesSaved'])}**。 |
| 20 份正式运行资料 | 原 2,811,552,210，新 2,463,801,300 字节；净减 **347,750,910 字节**。没有展开 13.31 GB 的新结果。 |
| 本轮两个已完成的隔离导入资料 | 3,896 个文件的逻辑哈希全部保留，原 1,081,083,244，新 188,890,278 字节；净减 **{gb(qa['netBytesSaved'])}**。 |
| 过期 Electron 生成文件 | 120 个不可达文件，首批恢复基线保留；净减 27,017,812 字节。后续构建只保留当前可达输出，覆盖更新一份回执，不无限追加恢复副本。 |

前段本轮 10 个托管临时目录退役已有 [19:13 回执](closeout.json)；一致正式应用成功后，本轮旧正式展开树所属 `dscompact` 也成功退役，见 [回执](held-before-retired.json)。总量净差不能与各行再次相加，亦不能全部归因于历史四目录。

## 恢复与验证

四个历史目录为 `comparison-data-repair-20261004`、`gate-reports`、`hotfix-20261004`、`final-closeout-20261004`，共 27,459 文件。每个原文件在现有恢复库中独立解码核对 SHA 和长度，保留目录结构及时间、报告与独有内容，之后再次核对原树再移除展开副本。[收纳凭据](history-compacted.json)、[实际占用](history-actual-savings.json)、[正常恢复写入抽验](history-filesystem-probe.json)保留。抽验为 12 个小文件、1,012,385 字节，并含长路径，不曾另造 8.24 GB 恢复展开副本。恢复库 35 快照、14 里程碑、127,911 对象；无孤儿对象，没有执行全局对象删除。

需要恢复时，使用项目内 `scripts/analysis/data-stage-history-restore.py --id <凭据中的 snapshotId>`，只会写入新的所属临时目录，不覆盖正式、私人或其他聊天文件。它按所选快照完整恢复，先确认有相应空间；审阅结束再按该工作区生命周期退役。

20 原图、正式数据库及两份正式恢复 ZIP 哈希不变；44,206 个应用后物理文件再校验一致。私人材料与旧交付 ZIP 未纳入处理。当前工作区很多改动早已存在，本轮没有整体回退、暂存、提交或发布。[正式完整性](../final-preservation.json)及[应用记录](../compressed-publication.json)可复查。

21 组完整比较报告在压缩前后逐字段相等。706 项公开 TypeScript 与 545 项公开 Python 检查按完整运行加失败项针对性复验全部覆盖；不是宣称第一次全跑零失败。真实候选科技档案、后台比较和重启成功，原有最小备份恢复及小型压缩格式备份恢复检查通过。[数据结论](../RESULTS.md)列出逐项证据和剩余未知。全原图/全玩法覆盖仍 false，不把局部修复写成全图认证。

## 后续减负规则

正常解析在事务发布前压缩来源覆盖；旧提取身份不重标。既有结果在精确来源和规则匹配时复用；打开界面和瘦身不触发全版本解析。日常校验先选受影响地图与明确比较组合，提取规则改变才做跨版本门禁。候选沿用同一隔离资料库和程序，只增量更新相关代码，不重复复制整套数据库、地图或运行环境。

比较前仍验证来源与当前物理材料；状态列表共享一轮查询，逐图校验，不因后台队列拥挤把可读资料误标成未解析。首次大量资料校验仍可能较慢，本轮没有长期性能认证。

压缩读取已覆盖桌面 TypeScript 的覆盖/来源/机制校验与比较路径。直接按原生路径读取 coverage 文件的旧 Python 命令尚不能直接读取虚拟成员；需要改用兼容读取入口，或只将选定检查所需成员恢复至新临时目录。不得为此将所有版本长期全量展开，不宣称所有命令行工具已认证。
'''
(SPACE/'FINAL.md').write_text(text,encoding='utf-8')
old=(SPACE/'REPORT.md').read_text(encoding='utf-8');old=old.replace('本轮临时目录收尾已完成','历史观察与后续闭环')
(SPACE/'REPORT.md').write_text('# 最终状态入口\n\n最终一致正式应用、真实验收和空间复测已完成，以 [最终报告](FINAL.md) 与 [机器回执](final-closeout.json) 为准。下文保留 19:06/19:13 当时观察，尚未应用或待确认的文字描述已被最终报告替代。\n\n'+old,encoding='utf-8')
print(json.dumps(totals,ensure_ascii=False))
