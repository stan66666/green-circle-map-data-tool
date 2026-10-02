# Data Coverage Phase 2 Hardening Report

Hardening Gate = **PASS**。范围仅 H1～H10。完整性、安全分类、候选守恒及业务回归通过；不等于全地图机制已被理解。

## 1. 施工前基线

Phase 2：8,813 个事件；4,036 unknown change、4,508 source unavailable、265 provenance、4 coverage regression；9,200,508 条逻辑候选。V9.0.1/V9.0.2 Unknown Fact 与 Gap 分别为 6,609/6,646。
原报告记录 Comparison 7.67 秒、未接 A3 3.72 秒、Worker 7.86 秒；本轮另用相同隔离输入顺序复测，见第 9 节，不能把不同轮计时混为严格对照。

## 2. 根因分析

- 原 compareDataCoverage 两次 unmatched.filter：同 sourceKey 即列入候选，形成同成员/同类型近笛卡尔积。共享 candidateSets 只缩小序列化，并未消除筛选扫描与临时数组。
- 身份候选与读不到来源共同进入 source_unavailable；4508 条不能理解为文件消失。
- 位置移动/相同 semanticHash 原来可直接技术归类；现在必须复核原始区域、解码完整来源和动态风险。

实际 8,541 个事件来自 war3map.j：4,284 条 binding 身份歧义、223 条函数身份歧义；3,661 条函数正文未知变化、369 条 binding 未知变化，以及 4 条动态/不可校验 binding 的定位变化。并无证据说明这些全部只是函数改名。

## 3. 实际修改文件

以下列出本轮文件，不把施工前已有脏工作区算作本轮修改。受保护源码逐文件 SHA 见 source-integrity.json。

- `src/shared/types/data-coverage.ts`
- `src/modules/maps/services/canonical-coverage-service.ts`
- `src/modules/comparison/services/unknown-identity-matcher.ts`
- `src/modules/comparison/services/data-coverage-comparison-service.ts`
- `src/modules/comparison/utils/data-coverage-presentation.ts`
- `src/modules/comparison/components/DataCoveragePanel.tsx`
- `src/modules/comparison/services/__tests__/unknown-hardening.test.ts`
- `src/modules/comparison/services/__tests__/data-coverage-comparison-service.test.ts`
- `src/modules/maps/services/__tests__/canonical-coverage-service.test.ts`
- `src/modules/comparison/components/__tests__/DataCoveragePanel.test.tsx`
- `scripts/analysis/restore-hardening-samples.py`
- `scripts/analysis/validate-coverage-hardening.py`
- `scripts/analysis/validate-coverage-hardening.ts`
- `scripts/analysis/verify-hardening-recovery.ts`
- `scripts/analysis/report-coverage-hardening.py`
- `docs/data-coverage-phase2-hardening.md`
- `docs/data-coverage-phase2-hardening.json`
- `docs/audits/data-coverage-phase2-hardening/baseline-performance.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-after.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-before.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-worker-after.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-worker-before.json`
- `docs/audits/data-coverage-phase2-hardening/execution-results.json`
- `docs/audits/data-coverage-phase2-hardening/final-build.log`
- `docs/audits/data-coverage-phase2-hardening/final-regression-ts.log`
- `docs/audits/data-coverage-phase2-hardening/final-typescript-tests.json`
- `docs/audits/data-coverage-phase2-hardening/hardening-real-audit.json`
- `docs/audits/data-coverage-phase2-hardening/official-after.json`
- `docs/audits/data-coverage-phase2-hardening/official-before.json`
- `docs/audits/data-coverage-phase2-hardening/phase1-gate.log`
- `docs/audits/data-coverage-phase2-hardening/python-tests.json`
- `docs/audits/data-coverage-phase2-hardening/real-map-clusters.json`
- `docs/audits/data-coverage-phase2-hardening/recovery-read.log`
- `docs/audits/data-coverage-phase2-hardening/recovery-results.json`
- `docs/audits/data-coverage-phase2-hardening/regression-python.log`
- `docs/audits/data-coverage-phase2-hardening/restore-retirement.json`
- `docs/audits/data-coverage-phase2-hardening/source-integrity.json`
- `docs/audits/data-coverage-phase2-hardening/storage-compare.json`
- `docs/audits/data-coverage-phase2-hardening/storage-create.json`
- `docs/audits/data-coverage-phase2-hardening/storage-promote.json`
- `docs/audits/data-coverage-phase2-hardening/storage-restore-errors.log`
- `docs/audits/data-coverage-phase2-hardening/storage-restore-failed.json`
- `docs/audits/data-coverage-phase2-hardening/storage-restore.json`
- `docs/audits/data-coverage-phase2-hardening/storage-results.json`
- `docs/audits/data-coverage-phase2-hardening/unknown-hardening-reconciliation.json`
- `docs/audits/data-coverage-phase2-hardening/v901-hardening-result.json`
- `docs/audits/data-coverage-phase2-hardening/v902-hardening-result.json`
- `docs/audits/data-coverage-phase2-hardening/workspace-retirement.json`

Production 改动：类型契约、只读 evidence 提取、独立身份 matcher、独立 Coverage comparator、候选详情懒展开和原 Unknown Panel 分类说明。既有 ComparisonService、Common Fact reducer、Parser、Worker 源码、玩法统计及正式身份配置未改。

## 4. Identity Matching

Tier 1 使用既有稳定事实 ID，仍保留 rawcode/object/function/binding 和 locale/platform 上下文。Tier 2 必须同时证明唯一双射、包含具体值/类型的正文一致、非空且有序的静态 caller/owner 关系一致；保留旧/新事实和 alias lineage。
Tier 3 为版本化结构索引，仅缩小主动候选，不证明相同机制。Tier 4 保留 ambiguity 和 active/deferred 池。行号、显示名称、临时路径、block offset 和当前值均不成为唯一身份。规则 unknown-identity-h1 / lexical-structure-h1。

## 5. Blocking / Candidate Generation

索引一次构建，主动候选 **1,009,622**，延迟候选 **8,190,886**，合计 **9,200,508**。820 个共享池实际保存 8,533 个 ID；没有生成 920 万个独立关系对象。
施工前已有共享集合：4 池、4,507 个存储 ID；本轮增加结构分组与延迟池后物理 ID 总数增为 8,533。收益来自避免逐事实扫描和主动关系限界，并非声称共享 ID 数比原实现更小。
安全边界是规范事实域与已证明的一对一身份。source family、arity、context、owner shape、binding category 是启发式，排除的假设全部留在 deferred pool。active/deferred 的逻辑重叠通过 excludeActiveFromDeferred 表示；调用详情才取完整并集。没有 Top N、随机抽样或模糊相似度合并。

## 6. SourceUnavailable 分类

4508 条旧 source_unavailable 全部改为 identity_ambiguous；36 条旧 provenance 实为读失败成员的定位变化，改为 source_unavailable / source_read_failed。不能将数量变化理解为修复了读取能力。

实现原因码：source_missing, source_read_failed, source_identity_ambiguous, candidate_unresolved, member_repacked, function_renamed_candidate, owner_unresolved, coverage_artifact_missing, legacy_missing, integrity_failure。同成员基线未读/归档发现不完整时，当前读到内容也不能声称是新机制。

## 7. Equivalence Proof

证明均记录 proofType、ruleVersion、两侧 evidenceIds、constraints 和 result。原字节保持，派生完整特征可由原 evidence 重建并核验目录 SHA。
局部变量改名保留参数/返回/局部类型、字面量、callee、条件和操作顺序；禁止类型名或 callback 目标被误当局部变量擦除。函数改名要求静态 owner 证据，字符串/动态查找/全局 initializer/外部成员引用存在风险时拒绝自动等价。MPQ 重打包必须核验解码完整成员字节；读取失败绝不降为 technical。
真实版本的 225 条 exact_content_relocation：165 个对象行为、60 个可读成员；均有证据/稳定上下文/完整解码来源约束。真实样本没有获得函数改名或局部变量改名证明，相关未知仍保留。

## 8. Event reconciliation

8,813 个旧 Event ID 全部有最终去向：

| 去向 | 数量 |
|---|---:|
| retained | 4,044 |
| identity_ambiguous | 4,508 |
| proven_equivalent | 225 |
| still_source_unavailable | 36 |

0 个事件失踪；9,200,508 条旧候选逐条核对保留，0 条靠启发式永久删去。4 条旧 provenance 因动态/不可核验约束升级为未知变化；4 条既有 coverage regression 保留。多 evidence 同一事实只生成一个事件，全部 evidence 可追溯；相似不同事实不合并。完整 ledger 可按 oldEventId 反查。

## 9. 性能前后对比

| 同输入、独立顺序运行 | 施工前 | 施工后 |
|---|---:|---:|
| Comparison | 10.052 s | 8.149 s |
| Worker | 9.862 s | 8.220 s |
| Comparison OS maxRSS | 2161.46 MiB | 2143.76 MiB |
| Worker OS maxRSS | 2164.88 MiB | 2165.44 MiB |
| 完整 report JSON（紧凑） | 8,435,134 B | 13,264,985 B |
| Unknown Audit JSON（紧凑） | 6,815,343 B | 11,645,194 B |

单次 Comparison 改善 18.9%，Worker 改善 16.7%。OS maxRSS 包含 Worker isolate，不只统计结束时主线程 heap。单次计时不代表统计性能保证。
传输体积未低于原 Phase 2：新完整对账、理由、proof/pool 使 JSON 增长。原型内联 35,551,397 B 完整特征改为可重建 evidence 引用，避免重复跨 Worker 传送；全量特征在验证 CAS 中保留。此项后续仍可优化，不以删除未知换体积。

## 10. 存储前后对比

所有隔离运行、失败日志、旧 Unknown Graph 和验证历史已由现有 CAS 保存。快照 `data-coverage-phase2-hardening-validation-20261002`，里程碑 `data-coverage-phase2-hardening-review-20261002`。
本轮快照：22,725 文件，logical 3,553,023,798 B；引用唯一 object 的物理文件大小 284,886,711 B。旧 Phase 2 快照 logical 3,621,675,049 B、unique physical 458,348,780 B。两个快照保留内容不同，不能直接把总量差当业务增长。
本轮比较归档 14,163,329 B；相同 report 重复发布返回同一内容地址，不追加副本。原样备份、恢复、逐文件 SHA 对照及恢复后 canonical/evidence/feature 读取均通过。运行历史未删除；展开的临时副本可回收，耐久证据已由里程碑保护。

## 11. 真实地图结果

| 隔离样本 | Unknown / Gap | Evidence | Inventory / Processing | 全解析 | 业务缓存 |
|---|---:|---:|---:|---:|---:|
| V9.0.1 | 6609/6609 | 1803 | 1719/580 | 191.81s | 4.73s |
| V9.0.2 | 6646/6646 | 1803 | 1719/580 | 192.58s | 4.80s |

仅重解析两份隔离地图副本。业务 facts、IDs、relations、entities 完全一致，只有两个早已 comparable=false 的 artifact.sha256 因序列化/身份工件更新而不同。Unknown/Gaps 身份全部相同，旧 graph SHA 仍可读取。完整 source/type/reason/identity/event 分组在 real-map-clusters.json。

## 12. Phase 1 / A1 / A2 / A3 回归

TypeScript 324/324，48 文件；Python 定向 130 项，均通过。15 个独立 Hardening Gate 契约全通过，并覆盖动态/字符串、跨 variant、Unicode 定位、目录损坏、基线未读、类型/callback shadow 等额外拒绝路径。真实物理压缩 MPQ 重打包亦经 A1/Canonical 实际读取验证。
Phase 1：17 组相邻、2 组跨版本、38 个方向通过；Known-Good legacySemanticChanges=726。candidate gameplay=75、projection=9、provenance=2、knowledge=5。完整已知 report SHA 前后和 Worker 一致：`acde76269e1578568765d896b28d9d8f0e3fff6981fea0fe615240046e44fd4c`。
Snapshot Identity、knowledgeState、sourcePresence、lineage、coverage regression、formula direction、worker transport、A1 发布/回滚/备份保护均由原测试重新运行。测试阈值未放宽。规则/schema/adapter SHA 按当前源码正常变化；Python Parser Build SHA 未变，无伪装旧身份。build 通过。

## 13. 正式数据完整性

正式 DB/W3X/candidate 共 44 文件前后 SHA 相同。数据库：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。正式数据库仅以只读连接读取；V9.0.2 未登记。before/after 全量清单与 protected source SHA 随报告提供。无批量正式历史重解析。

## 14. 仍然无法解决的问题

- 仅为静态、保守、词法与来源关系加固；不证明全地图机制覆盖或真实运行效果。
- 实际地图未获得函数重命名/局部变量等价证明：动态、字符串及 owner 证据限制使其继续保持未知，不能按示例强行归类。
- 8,190,886 个逻辑候选仍留在延迟池；降低主动生成成本并不消除身份歧义。
- 审计 JSON 和完整 Worker payload 比原 Phase 2 增大；CPU 改善，传输体积进一步优化未完成。
- 当前约 2.1 GiB 进程峰值主要来自原完整 Comparison；本轮未改其 reducer 或历史数据装载。
- 编码等价、跨 locale/platform、动态绑定和完整调用语义不自动证明，留作未来任务。
- 初次并行压力回归出现 Worker 父线程 1 秒响应门禁超时；未放宽阈值，最终空闲串行完整回归通过。
- 早期 Worker 校验器把可选 undefined 键与 JSON 省略键误比为差异；修正验证器进行 JSON 规范化，实际完整往返通过，失败记录保留。
- 首次 CAS 恢复遇到 WinError 206；使用现有工具的 extended-length project root 和较短恢复目录重试，失败诊断单独保留，未修改归档内容或放宽 SHA 门禁。
- 正式分享包和完整 JASS AST/执行器未制作；未进入 Phase 3。

## 15. Hardening Gate

**PASS**。门禁逐项结果见 JSON checks，独立 15 契约和真实对账、备份恢复、业务身份保护均满足。本次 PASS 是保守分类和完整信息守恒的验收；传输体积尚未低于原 Phase 2，不宣称所有性能指标都下降。

完成 Gate 后停止。没有 commit、push、正式分享包；等待下一轮审核，不进入 Phase 3。
