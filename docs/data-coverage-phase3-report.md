# Data Coverage Phase 3 Report

Phase 3 Gate = **PASS**。这是静态证据与独立比较能力的有界验收，不是全地图运行正确性认证。未提交、推送、登记 candidate 或制作正式分享包。

## 1. 施工前状态

沿用已验收的 Phase 1、A1、A2、A3、Hardening；从中断工作区继续，没有回滚已完成代码。此前 GitHub Preflight 仍为 NOT READY，本轮没有代替后续上传前审核。

## 2. Phase 3A：静态结构

新增 Function、直接调用/函数引用/Trigger condition/action、计时器和枚举 callback、同作用域 Trigger 注册关系、局部/全局读写、常量/数组依赖。跨版本以唯一结构及调用关系作为候选依据；动态 dispatch、ExecuteFunc、lookup、动态 rawcode、未知 target 和循环关系均保留记录。执行顺序、alias/lifetime 不作运行确认。

## 3. Phase 3B：Mechanic Fact

正式旁路模型包含 snapshot/subject、trigger/conditions/target/operations、顺序/公式/参数、Fact/Mechanic 依赖、evidence、lineage、coverage、rule identity/version、applicability、resolution refs。参数变化与主体/条件/形态/变体隔离有测试。算术 AST 不执行；复杂公式 direction=unknown。

## 4. Phase 3C：领域解释器

五类均有正例、反例、partial 和 unknown 回退测试。Status 记录 apply/remove 及未知 duration/stack/refresh/override/immunity/dispel；Economy 记录明确资源 API/赋值依赖；Item 记录 grant/remove/create 关系；Global 记录写入、公式及依赖 scope；Spawn/Random 保留生成、随机界限及未证明的池、权重、顺序。文本不确认机制、变量名不确认奖励或波次。

## 5. Phase 3D：Resolution 与 Comparison

原 A2 Unknown/Gap 工件不可变，新解释只新增 resolution 和知识关系。机制比较独立附加，旧 reducer/玩法统计不动。只在双边运行效果证据充分时使用 NEWLY_DISCOVERED_GAMEPLAY_CHANGE；本轮实际工件全部 partial/unknown，因此没有经证明的新增玩法变化。

最终抽查修复：纯 lineage 身份变动不参与语义比较；Trigger 比較使用静态注册结构和唯一回调证明，原始引用仍留在完整图。改名不制造机制变化，计时参数变化仍能被发现。适配器 SHA 正常更新，没有冒用旧身份。

## 6. 新增 Mechanic Fact 与规则

Python Parser Build SHA：`e2d855971243f77dfb6b8fe1c07f888e2686841c75fdb9eec9f670dbcdcad6d6`；Adapter SHA：`ded97d41d2f84cae3151ed1812363495621d8898b74cce3c11732f870732f369`。

Mechanic Rule：`mechanic-rule:770ffeaf66c10356f256480a53b07cdd6f0db2d47ca56380ddf94c1315181fd4`。规则、来源与不适用/未证明边界随工件保存。完整图/operation catalogue/condition pool 留存，比较只使用经过完整校验的轻量投影。

## 7. 新增解释器实际规模

| 样本 | Status | Economy | Item | Global | Spawn/Random |
|---|---:|---:|---:|---:|---:|
| V8.8.2 | 56 | 9 | 36 | 795 | 1382 |
| V9.0.1 | 80 | 11 | 36 | 813 | 1406 |
| V9.0.2 | 83 | 11 | 36 | 814 | 1406 |

领域条目可以重叠；条目数不等于已确认玩家效果数。

## 8. Unknown Resolution 与对账

三个样本共保留 18,676 条原 Unknown；1,297 条获得 partial mechanic，完全 resolved 为 0。Hardening 的 8,813 条旧事件对应事实全部保留。每条 Resolution 有 oldUnknown/newMechanic、evidence、rule、coverage 和精确 call-site proof，完整逐行账本进入 CAS。

| 样本 | retained_unknown | partial_mechanic | identity_ambiguous |
|---|---:|---:|---:|
| V8.8.2 | 5001 | 419 | 1 |
| V9.0.1 | 6169 | 439 | 1 |
| V9.0.2 | 6206 | 439 | 1 |

## 9. 三张真实地图与专项验证

| 样本 | 原 Known Fact | Unknown 前 → 后 | Gap 前 → 后 | Mechanic | partial玩家效果 |
|---|---:|---|---|---:|---:|
| V8.8.2 | 268822 | legacy_missing → 5421 | legacy_missing → 5421 | 1487 | 212 |
| V9.0.1 | 283839 | 6609 → 6609 | 6609 → 6609 | 1538 | 219 |
| V9.0.2 | 283841 | 6646 → 6646 | 6646 → 6646 | 1541 | 221 |

V8.8.2 只补 source_only 观察与旁路机制，未重解析业务事实；legacy_missing 不等于旧版本没有未知内容。V9.0.1/candidate 仅对隔离副本解析并按当前身份验证。三个样本 Known identity 不变；两张新图仅两个不可比较的 artifact.sha256 元数据值不同，其余业务事实一致。

| 样本 | 专项 | 对象候选 | 静态函数候选 | 相关机制候选 |
|---|---|---|---:|---:|
| V8.8.2 | 冰龙 | owar | 2 | 24 |
| V8.8.2 | 巨人 | h098, emtg, n082, nsgn | 8 | 26 |
| V8.8.2 | 猛犸 | h05R | 13 | 69 |
| V8.8.2 | 幽魂 | n081, nsgh | 3 | 44 |
| V8.8.2 | 腐蚀之雨 | h098 | 6 | 22 |
| V9.0.1 | 冰龙 | hID1, owar | 31 | 56 |
| V9.0.1 | 巨人 | h098, emtg, n082, nsgn | 8 | 26 |
| V9.0.1 | 猛犸 | h05R | 13 | 69 |
| V9.0.1 | 幽魂 | n081, nsgh | 3 | 44 |
| V9.0.1 | 腐蚀之雨 | h098 | 6 | 22 |
| V9.0.2 | 冰龙 | hID1, owar | 32 | 56 |
| V9.0.2 | 巨人 | h098, emtg, n082, nsgn | 8 | 26 |
| V9.0.2 | 猛犸 | h05R | 13 | 69 |
| V9.0.2 | 幽魂 | n081, nsgh | 3 | 26 |
| V9.0.2 | 腐蚀之雨 | h098 | 6 | 22 |

以上仅对象/技能 literal（含数值 rawcode）检索候选，可包含公用创建/移除逻辑；没有根据候选认定归属或实际效果。未绑定结果仍是 Unknown。Unknown 高密度区域、证据 ID/内容 hash 与类别见小型 audit 摘要，完整图见 CAS。

## 10. 新发现的真实玩法变化

NEWLY_DISCOVERED_GAMEPLAY_CHANGE = 0。没有为了维持 726/75 隐藏已证明变化；没有双边完整运行效果证据的差异保留在独立机制/未知通道。未修改 gold。

## 11. Comparison Phase 1 回归

Known-Good legacySemanticChanges = **726**；candidate gameplay/projection/provenance/knowledge = **75 / 9 / 2 / 5**。剥离新独立通道后的完整旧报告 SHA 与 Hardening 相同：`acde76269e1578568765d896b28d9d8f0e3fff6981fea0fe615240046e44fd4c`。

新机制独立指标：mechanic_change=44，knowledge_gain=907，coverage_regression=905。另有 provenance_change=119、identity_ambiguous=933；全部 direction=unknown。未配对解释的覆盖下降不宣称真实删除；静态关系差异不等于已确认玩法效果。完整 Worker 往返结果与直接比较一致。

## 12. A1/A2/A3/Hardening 与构建

最终 TypeScript：**339 PASS、0 FAIL**；Python：**184 PASS、0 FAIL**。含新阶段 45 项 Python + 15 项 TS、25 项 Unknown Hardening TS，以及 Phase 1/Snapshot Identity/Canonical identity/Unknown identity/lineage/sourcePresence/coverage regression/knowledge gain/formula fail-closed/Worker/IPC/Backup/Storage Lifecycle。npm run build PASS。

构建清单包含新 Python 模块；本轮未制作独立冻结二进制或正式分享包，未把源码清单验证冒称为正式包发布验收。

## 13. 性能前后测量

| 项目 | Hardening 已保存测量 | 本轮最终测量 |
|---|---:|---:|
| V9.0.1 完整隔离解析（s） | 191.814 | 255.596 |
| V9.0.2 完整隔离解析（s） | 192.585 | 337.580 |
| Comparison（s） | 8.149 | 12.429 |
| Worker（s） | 8.220 | 12.626 |
| 直接比较进程峰值（MiB） | 2143.8 | 2157.4 |
| Worker 进程峰值（MiB） | 2165.4 | 2180.9 |

| 样本 | Mechanic builder（s） | Cache（s） | 图（MiB） | Unknown 图（MiB） | 构建/观察进程峰值（MiB） |
|---|---:|---:|---:|---:|---:|
| V8.8.2 | 15.282 | 4.050 | 332.44 | 14.71 | 3063.3 |
| V9.0.1 | 23.614 | 8.298 | 231.43 | 16.38 | 2395.7 |
| V9.0.2 | 22.901 | 8.424 | 231.72 | 16.46 | 2395.9 |

纯 Mechanic 比较计算 0.0794s；逻辑候选 9,200,508。完整报告 15,843,265 bytes，机制通道 2,578,258 bytes。三样本及 Worker 累计验证进程峰值 4996.6 MiB，与新鲜独立进程测量分开报告。

旧/新基线构建与后台负载不同，不能把所有时间差归因于新解释器。完整图读取有明确内存成本，未用删除证据或 Unknown 达到指标。

## 14. 存储、CAS 与恢复

活动 Mechanic 图共 834,247,749 bytes；完整验证档案逻辑 9,004,853,884 bytes，去重 CAS 实物 569,758,523 bytes，相对于本轮开始新增实物 511,452,623 bytes。14,547 文件均被 SHA/size 校验。

CAS manifest：`.packaging/snapshots/data-coverage-phase3-final-validation-20261002/manifest.json`；保留 milestone：`data-coverage-phase3-final-validation-20261002`。原始字节复用 A1/source 引用；派生图不替代原始证据。逻辑总量含失败的 2.88/1.99 GB 原型、历史 run 和测试记录，不能当作单地图正常成本。

按当前 manifest 选择恢复 4,138 文件、1,511,020,317 bytes；逐字节 SHA/size 一致。恢复后三个来源图可用，完整候选 Comparison 与原验证结果一致。备份/恢复不重新运行业务 Parser。审核摘要另保留小型 review milestone。

修正前诊断也保留为 `data-coverage-phase3-before-reference-repair-20261002`，不标记为最终通过。两个验证 snapshot 合计引用的去重实物 599,280,155 bytes；这是保留全部修复历史后的总量。17 个本轮源码文件 SHA 与最终 source-code 档案完全一致。

## 15. 正式数据与 Git 完整性

正式 DB、历史 W3X、备份及 candidate 共 44 个保护文件 SHA 全部前后一致。正式 DB SHA：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。V9.0.2 未登记。

Git HEAD：`2bed62fbc0e5dffd3c60f8dfdc00e6ab6685c1e0`；无 staged、无 tracked 删除/重命名；diff --check PASS。没有 commit/push/rebase/history rewrite。新增报告均采用相对来源名，大型实体只在 .packaging/CAS。

## 16. 剩余 Unknown 与实施风险

- 所有真实 Mechanic 的 coverage/playerEffectState 均为 partial 或 unknown；未执行脚本，无法认证完整运行效果。
- 状态持续时间、叠层、刷新、覆盖、免疫/驱散及伤害增幅保留未知；中文描述不升级运行事实。
- 经济解释只证明明确的资源 API 赋值/增减；奖励、补贴、退款或购买目的没有充分触发证据时不推断。
- 物品 grant/remove/create 有条件解释；解锁、装备、合成树、复杂掉落和 owner 运行绑定保留未知。
- 全局读写和条件依赖不自动等于全局难度、波次、玩家数量加成的确认。
- 随机调用界限和生成关系可以解释；池权重、成员顺序语义及调度/执行顺序证据不足时保留未知。
- 跨版本函数/绑定匹配仍可能歧义；未配对解释保守记录 knowledge_gain/coverage_regression，不宣称真实新增/删除。
- 保护脚本以 $十六进制 rawcode 为主；专项检索仅提供对象/技能数值引用候选，不证明实际 owner。
- 完整图读取和 Python/JSON 对象展开有明显内存、存储成本；有限 512 MiB 档案上限仍存在，超限 fail closed。
- V8.8.2 原 A1/A2 缺失为 legacy_missing；本次新观察不伪造旧 Parser 成功记录。
- 此前 GitHub Preflight 的本机路径/ignore/audit治理仍未处理；Phase 3 PASS 不代表 READY FOR COMMIT。

发生过的失败和修复均见 JSON/audit，不以最后一次通过覆盖原失败运行。

- 最初缓存 tuple/list 序列化不一致已修，原结果保留。
- 验证助手导入、Windows 内存计数 HANDLE 类型和旧 manifest 版本字段问题已修；观察失败记录保留，没有以空结果替代。
- 早期机制图重复载荷导致 2.88/1.99 GB 原型；改用完整 operation catalogue、条件池和 A1 body 引用，原失败图保留在 CAS，未删除未知信息。
- V8.8.2 完整图超过原 256 MiB 读取限额；上调至有限 512 MiB，并用完整历史图验证，超限仍拒绝。
- 首次真实 TS 启动缺少 electron tsconfig；正确参数后运行，原失败日志保留。
- 完整旧报告标题不一致；统一隔离输入名称后完整 SHA 与 Hardening 一致。
- 最终抽查发现 lineage/trigger ID 改名误记机制变化；比较投影剔除纯 canonical lineage 身份，保留原图，比较静态注册结构/唯一回调证明，新增计时参数反例，正常更新 adapter 身份并刷新隔离工件。
- 临时源码归档副本被 Vitest 子串选择；本轮命令显式排除 .packaging，生产源 339 项均通过，不把归档副本当工程测试。
- V8.8.2 旧来源账本缓存保留旧身份导致 current-identity 门禁拒绝；建立新 source_only 观察 run，旧 run 未改名或覆写。
- CAS 增量统计的路径分隔符不一致已更正，原测量值与更正结果均保留。
- 专项验证遇到宠物合法缺少 skills 字段；仅修观察助手的可选字段处理，没有重新解析业务数据。
- 独立性能观察最初把内存可选 undefined 属性与 JSON 中已省略属性直接比较而报错；完整 JSON 逐字段无差异，直接测量从实际已保存报告恢复验证，Worker 重新验证 JSON 边界通过；原失败结果/日志保留，实际 Gate 的结构克隆对账仍为严格全量一致。

## 17. 未来 Phase 4 候选

- 领域依赖和绑定的证明规则，保留候选/歧义
- 对象表与脚本间明确的状态/经济/物品关系解释
- 流式图校验与按需索引，降低大 JSON 峰值内存
- 受控场景式随机权重和触发关系证据；不扩展 VM

## 18. Phase 3 Final Gate

| 条件 | 结果 |
|---|---|
| 静态 Function/Call/Trigger 图 | PASS |
| 动态调用保留 Unknown | PASS |
| Mechanic evidence/lineage/coverage 完整 | PASS |
| 五类高价值领域的有条件解释/未知回退 | PASS |
| Resolution 可追溯且旧 Unknown 留存 | PASS |
| 知识与玩法严格隔离 | PASS |
| Known-Good 不改写 | PASS |
| A1/A2/A3/Hardening 回归 | PASS |
| 真实地图/Worker/恢复验证 | PASS |
| 正式数据 SHA 不变 | PASS |
| build PASS | PASS |
| 性能/CAS/存储有真实测量 | PASS |
| 未删除 Unknown 造指标 | PASS |
| 未使用 VM/eval/动态执行 | PASS |

最终：**Phase 3 Gate = PASS**。按本轮边界停止，等待审核；不自动进入后续阶段。

## 实际文件与复现

| 文件 | 本轮动作 | 作用 |
|---|---|---|
| `tools/jass_static_graph.py` | 新增 | Function/Call/Trigger、作用域依赖和动态风险静态图 |
| `tools/build_mechanic_facts.py` | 新增 | 解释规则、Mechanic/领域实体、Resolution、不可变工件和处理中断 |
| `tools/parse_registered_map.py` | 修改 | 业务解析成功后旁路生成机制层，保留失败诊断 |
| `src/shared/types/mechanic-fact.ts` | 新增 | 正式机制、领域载荷、Resolution和独立事件类型 |
| `src/modules/maps/services/mechanic-fact-service.ts` | 新增 | 证据与lineage校验、来源不可用状态、比较专用投影 |
| `src/modules/comparison/services/mechanic-comparison-service.ts` | 新增 | 独立机制通道和保守关系投影，不改旧 reducer |
| `src/modules/comparison/services/comparison-service.ts` | 修改 | 顺序读取旁路机制并附加独立结果 |
| `src/modules/comparison/types/comparison.ts` | 修改 | 可选 mechanicComparison 字段 |
| `scripts/build-map-parser.ps1` | 修改 | 独立 Parser 源文件清单包含两个新 Python 模块 |
| `scripts/analysis/validate-phase3.py` | 新增 | 隔离样本、失败观察恢复、真实性能和 Python 回归 |
| `scripts/analysis/validate-phase3.ts` | 新增 | 实际 Known-Good/完整报告/Worker/Unknown 对账 |
| `tests/test_jass_static_graph.py` | 新增 | 9 项静态关系测试 |
| `tests/test_mechanic_facts.py` | 新增 | 8 项结构/身份/公式/lineage测试 |
| `tests/test_mechanic_domains.py` | 新增 | 23 项领域正反例和未知回退 |
| `tests/test_mechanic_persistence.py` | 新增 | 5 项缓存/失败/中断/不可变历史测试 |
| `src/modules/comparison/services/__tests__/mechanic-comparison-service.test.ts` | 新增 | 12 项知识隔离、机制比较和引用改名测试 |
| `src/modules/maps/services/__tests__/mechanic-fact-service.test.ts` | 新增 | 3 项证据、遍历、lineage和伪造确认拒绝测试 |

完整结构化报告：`docs/data-coverage-phase3-report.json`；小型摘要：`docs/audits/data-coverage-phase3/`。完整测试输出、真实图、候选/Worker 报告、逐行 Resolution、失败运行和源码副本在所列 CAS manifest。

复现使用现有测试命令及 electron tsconfig。真实样本先由 Storage Lifecycle 新建隔离目录，再按 CAS manifest 恢复并逐文件验 SHA/长度。不能把恢复目标指向 app_data，也不要登记 candidate。
