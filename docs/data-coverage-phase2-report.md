# Data Coverage Phase 2 Report

总门禁：**PASS**。A2：**PASS**；A3：**PASS**；Comparison Phase 1：**PASS**。

## 1. A2 完成内容

从 A1 持久来源和证据生成正式 Unknown Fact / Coverage Gap，通过统一 Canonical 读取入口同时提供已知与未知集合。已知集合原样返回，未知不写入旧 confirmed 事实、不参与既有玩法 reducer。A2 初始门禁在 A3 开始前通过，原始门禁记录保留；最终重新回归。

每条未知保留稳定身份、候选状态、来源证据、位置、原因、覆盖状态、首次观察和关联缺口。函数身份用来源关系和函数 ID，对象用原生 rawcode，MPQ 用名称哈希/locale/platform；行号、值、物理偏移不单独作为身份。定位改变只进入来源变化。无法稳定对应时保留候选。

未知观察只确认存在，不推断伤害或运行效果。Gap 覆盖 unread / unsupported / unbound / unexplained；parse_regression 必须有前后证据。确认解释必须有明确的已知事实和原始证据关联，追加不可变知识升级归档及 resolutionHistory，原未知和旧归档仍保留。

工件：`artifacts/coverage/facts/manifest.json` 指向 `runs/<A1RunId>-<hash>.json`。原始字节继续引用 A1，不重新清洗或复制。校验图 SHA、A1 索引、来源 SHA、原字节范围与哈希；损坏变 source_unavailable，旧缺失为 legacy_missing，均不变成空或删除。业务 Cache 和未知 Builder Cache 独立。

## 2. A3 完成内容

独立事件：unknown_mechanic_added / unknown_mechanic_change / coverage_regression / knowledge_gain / source_unavailable / provenance_change / technical_change。

报告在全部原有业务统计结束后追加；未知方向固定 unknown，玩法计数固定 0。confirmed gameplay 沿用现有展示；小型审计面板默认展示未知及覆盖问题，技术/来源/知识记录默认隐藏且可展开。关闭展示不改变采集、统计、审计或持久记录。

候选集合以共享引用无损保存。大集合用 candidateSetId 引用 candidateSets，所有候选仍存在；没有截断或移除证据。事件可归档于 `artifacts/coverage/comparisons/<hash>.json`，重复归档返回同一文件。历史双 legacy_missing 报告不添加新字段。

## 3. 验收结果

- TypeScript：47 文件、297 项通过；Python：130 项定向通过；构建通过。
- A2 五个门禁案例通过：新函数的证据/事实/缺口、跨版本身份、失败非删除、知识升级历史、关闭展示数量不变。
- A3 六个门禁案例通过：新未知触发、内容变化、公式覆盖下降、同源新版 Parser 知识增益、受限局部变量等价证明、不赋 buff/nerf。含真实人工 MPQ 端到端故障/新增样本。
- A1 读取失败、无 listfile、未知名称、异常、合法空、超大声明、路径/范围保护、中断、JSONL 截断、缓存、发布/回滚回归保持。
- 独立 Parser 生成 5,421 条未知、5,421 条 Gap；字节和当前身份校验通过。真实 A1+A2+事件备份恢复测试通过。
- 真实候选的 Worker 整份报告与主线程一致；JSON 往返无损。删除新增审计字段后，与施工前 Comparison 实现的**完整报告相等**：True。

## 4. 真实地图与性能

只使用 V8.8.2、V9.0.1、V9.0.2 candidate 的隔离复制品；候选共享引用契约变更后诚实重验身份。没有全历史地图重解析。以下为最终验收运行，不是机制总数：

| 地图 | Unknown | Gap | 全流程 | A2 重建 / 命中 | 最新未知图 |
|---|---:|---:|---:|---:|---:|
| V8.8.2 | 5,456 | 5,456 | 149.86s | 6.87s / 1.19s | 14.91 MiB |
| V9.0.1 | 6,609 | 6,609 | 182.17s | 7.21s / 1.19s | 16.38 MiB |
| V9.0.2 | 6,646 | 6,646 | 185.22s | 7.25s / 1.30s | 16.46 MiB |

已知身份、knowledgeState、sourcePresence、lineage、实体及关系未改写。每张仅两项原本不可比较的 artifact.sha256 因序列化顺序变化；所有可比较事实一致。缓存命中后已知文件和未知指针均未改写。

真实 Canonical 读取约 0.197–0.206s。完整比较 7.67s；施工前实现同输入 3.72s；实际 Worker 7.86s。这是顺序实测，含缓存/顺序噪声，不能视为严格性能基准。A2 增量单独测量包含 A1 完整性校验，未用不同轮次总时差冒充精确增量。

## 5. Comparison Phase 1 与 Known-Good

17 个相邻对、2 个跨版对，共 38 个方向 PASS；Known-Good **726**、来源演进及重复比较均通过。V9.0.1 → V9.0.2 仍为 **75 玩法 / 9 投影 / 2 来源 / 5 知识**，旧语义口径 88。公式 fail-closed、身份严格契约、lineage、coverage_regression、Worker 传输通过。

新增审计 8,813 个事件，分布：`{"unknown_mechanic_added": 0, "unknown_mechanic_change": 4036, "coverage_regression": 4, "knowledge_gain": 0, "source_unavailable": 4508, "provenance_change": 265, "technical_change": 0}`。其中 4 个已知公式解释下降转为独立 Gap；不增加既有玩法数量。由于混淆函数对应不确定，未知新增未强行判定；完整保留 9,200,508 条候选关系。

## 6. 存储与正式数据完整性

正式数据库增量 **0 字节**，无迁移。44 个正式 DB/W3X/外部 candidate 文件前后 SHA 全部相同；数据库 SHA：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。

最新未知图约 15–17 MiB/地图，原字节引用 A1。首轮重复候选事件工件 463.46 MiB；最终无损共享引用后 7.83 MiB，4 个共享集合。旧运行、失败记录、早期大工件均留存，不删除以美化存储增量。每张全部未知归档占用详见 JSON；验证快照保留原始工件、运行与样本。

## 7. 实际修改模块

- `tools/build_coverage_facts.py`：A2 静态未知观察、稳定身份、缺口和不可变知识升级记录。
- `tools/build_coverage_evidence.py`：来源专用缓存只补 A2，不强制业务重解析。
- `tools/parse_registered_map.py`：既有 A1 完成/失败后追加 A2；业务 Parser 函数不变。
- `scripts/build-map-parser.ps1`：独立 Parser 纳入新的旁路模块。
- `src/shared/types/data-coverage.ts`：统一未知事实/缺口/独立事件及共享候选引用契约。
- `src/modules/maps/services/canonical-coverage-service.ts`：统一已知/未知读取，验证原字节、索引和身份。
- `src/modules/maps/services/__tests__/canonical-coverage-service.test.ts`：完整性、旧工件、展示与已知数据隔离。
- `src/modules/comparison/services/data-coverage-comparison-service.ts`：独立审计比较、候选保留、事件归档，不调用玩法 reducer。
- `src/modules/comparison/services/__tests__/data-coverage-comparison-service.test.ts`：A3 门禁、真实 MPQ 端到端和共享候选无损测试。
- `src/modules/comparison/services/comparison-service.ts`：既有业务报告完成后仅追加可选审计字段。
- `src/modules/comparison/types/comparison.ts`：增加可选 dataCoverageComparison；双 legacy_missing 时不添加字段。
- `src/modules/comparison/utils/data-coverage-presentation.ts`：纯展示筛选，与采集、持久化及统计隔离。
- `src/modules/comparison/components/DataCoveragePanel.tsx`：现有样式下的小型审计面板；无布局/主题重做。
- `src/modules/comparison/components/__tests__/DataCoveragePanel.test.tsx`：默认隐藏技术/来源变化及展开后保留统计。
- `src/modules/comparison/pages/ComparisonPage.tsx`：仅接入独立面板，已有资料和玩法统计不变。
- `src/modules/backup/services/__tests__/coverage-fact-retention.test.ts`：真实 A1/A2 字节及事件的备份恢复。
- `tests/test_data_coverage_a2.py`：A2 身份、失败闭环、原始证据、历史升级与非有限值。
- `tests/test_coverage_ledger.py`：仅增加可选脚本故障样本及显式 analyzer 注入，原验收断言不变。
- `scripts/analysis/validate-data-coverage-phase2.py`：仅三个隔离地图的已知事实/缓存/性能/存储验证。
- `scripts/analysis/validate-data-coverage-phase2.ts`：真实比较、施工前完整报告对照、Worker/JSON及事件归档。

交付新增 `docs/data-coverage-phase2-report.md/.json` 及 `docs/audits/data-coverage-phase2/` 验收证据。修改文件 SHA 和可用施工前 SHA 在 JSON；保护模块逐项与施工前备份比对，未改写身份算法、业务提取或 Comparison 核心 reducer。

## 8. 剩余风险与停止边界

- 只确认静态来源/函数/对象存在，不证明游戏运行效果；originalMapCoverageComplete 仍为 false。
- 混淆/函数更名只保存候选，不强制新增或删除；本次 candidate 有大量 source_unavailable，需后续人工审查。
- 不同函数、绑定与成员记录可能指向同一实际机制；未知观察数量不是独立机制数量。
- 局部变量等价证明仅限词法作用域内的有限规则；不进行完整 AST 或 JASS 执行模拟。
- knowledge_gain 需要已确认 Canonical Fact、同源原证据和明确关联；没有自动猜测游戏效果的解释器。
- 同地图跨 Parser 的知识审计由独立通道支持；现有 Comparison 主入口继续要求严格完整身份，不放宽 Phase 1。
- 旧工件无未知账本仍是 legacy_missing；双旧工件的历史业务报告保持原形状，不虚构未知为空。
- 事件提供不可变归档接口；常规 Comparison 返回完整审计报告，本轮真实验证显式归档。没有数据库事件表迁移。
- 首轮候选重复产生的大工件及早期运行也保留于验证快照；当前格式采用共享候选集合，不删除任何候选。
- A1 已记录的全 Python 套件存在范围外问题；本轮只声明实际执行的 130 项定向 Python 回归通过。
- 界面验证是组件实际 DOM 测试，未启动使用正式数据库的 Electron 窗口，也未进行主题视觉改造。

未做全 JASS/游戏执行模拟、Buff/物品/经济解释器、历史批量重解析、主题/UI 重做、正式数据库迁移、正式发布包、commit 或 push。完成本轮 A2/A3 后停止，后续机制解释属于未来 Phase 3。

原始验收日志、门禁和样本位于 `docs/audits/data-coverage-phase2/`。完整验证快照：`data-coverage-phase2-validation-20261002`；审核里程碑：`data-coverage-phase2-review-20261002`。归档验证完成状态与统计见 JSON retention。

归档已完整校验：21421 个文件，逻辑体积 3.37 GiB，所引用内容寻址对象占 437.12 MiB（含复用历史对象，不等于新增磁盘量）。验收工作区已安全退休，完整工件可按快照恢复。
