# Comparison System Phase 1 Repair

日期：2026-10-02（Asia/Shanghai） · Phase 1 Gate：**PASS**

## 结论与范围

按 Comparison System Audit V2 施工，3 项 P0 的自信误判入口已封闭，8 项 P1 与3项必要 P2 已完成本阶段修复。P3/Phase 2 的 AST、全调用图、全原图解释与完整机制计数未实施。

**PASS 仅表示 Phase 1 的安全边界、身份、知识事件、最小 lineage 与指定回归通过；不表示已经证明全地图数据完整或所有公式玩法真值。**

施工依据仅为 `docs/comparison-system-audit-v2.md/json`。本次从中断位置续接：沿用已完成的修复与历史测试结果，补齐剩余验证，没有重新审计。

## 修复清单

| 审计项 | Phase 1 修复及证据 |
| --- | --- |
| P0-01 CLOSED | 稀疏全局 marker 不再认证完整公式；16项未闭环规则保留原片段并标 unsupported；旧工件在只读解释边界降为未知。 验证：sparse-marker contract; verified damage Python tests。 |
| P0-02 CLOSED | rawcode 人工表降为历史上下文与 pending overlay，不覆盖当前攻击链；用户确认只在明确审核过的源 SHA 上应用，未知等级保持未知。 验证：current-ground-attack contradiction; exact-SHA manual scope; monster Python tests。 |
| P0-03 CLOSED | 阻止将已提取工件完整度当作全图完整度。originalMapCoverageComplete 恒为 false；源 SHA 变化产生未解释源变化事件，并显式列出未知区域。全原图解析仍是 Phase 2。 验证：hidden-original-source contract; 19 historical pairs; candidate Known Coverage。 |
| P1-01 CLOSED | 算术、变量、阈值和等级表达式缺少语义域证明时方向 unknown，不输出百分比；标量、零、负数保留支持。 验证：formula contracts; Giant real candidate /2 to /3。 |
| P1-02 CLOSED | 最小 canonical/projection/aggregate/raw lineage；仅两侧都有绑定证明和父事实才从新统计排除投影，投影与原值仍保留。A9IS 三等级是三事实，聚合不是第四事实；hID1/hID5 独立；巨人字段同机制分组且不删除展示行。 验证：explicit-lineage contract; separate-form raw lineage contract; candidate three Cool fields and two weapon forms。 |
| P1-03 CLOSED | 状态变化独立 knowledge event；confirmed 到 unsupported 即使值相同也报告 PARSER_COVERAGE_REGRESSION。猛犸局部公式白名单失配标覆盖退化，不宣称玩法下降。 验证：status-only contract; Mammoth Python tests and candidate coverage events。 |
| P1-04 CLOSED | 缺失、null、空对象、空数组、空字符串、零、不适用、未知分开。缺侧默认补录或待审；有两侧源存在/不存在证据才认证真新增/删除，有证据的删除不算解析退化。 验证：empty observation contract; zero/missing contract; bidirectional source presence proof。 |
| P1-05 CLOSED | 身份包含原图、parser 代码、配置、fact schema、adapter、人工决策集及全部递归 defaults 的内容 SHA。新快照缺身份/失配 fail closed；旧工件只读展示为 legacy_unverified。 验证：Python/TS cross-language identity; every stale dependency; nested non-JSON defaults; parser/cache readiness。 |
| P1-06 CLOSED | identity 可枚举；保留字段、技能、形态、variant 与机制分组。真实 worker 返回及 JSON 往返不丢身份。 验证：real worker test; JSON roundtrip; all-pair duplicate/identity checks。 |
| P1-07 CLOSED | W3I 18/25 使用 offset12；28/31 使用 offset28；不支持/截断保持未知，登记版本与原源版本分别记录并标冲突。 验证：W3I contract; import Python tests; V901/V902 source_verified manifests。 |
| P1-08 CLOSED | sourceTextChange/evidenceAxis 与 runtimeEffectState 分开；说明/效果变化保留原值并标 runtime unknown，不能从说明范围推断运行时已改变。 验证：formula and common-fact contracts; candidate source/unknown state。 |
| P2-01 CLOSED | technical 与 provenance-only 单列，来源坐标变化退出新 gameplay 统计，保留 raw 和 legacy 口径。 验证：sourceLine-only contract; Known-Good migration ledger。 |
| P2-02 CLOSED | 不再广泛吞掉 ASCII 业务 token；CD12/CD14 保留为冷却12/14；底层变而展示等值仅待审，不伪造 confirmed 玩法行。 验证：tower comparison contracts; actual CorrosionRain 12 to 14 candidate。 |
| P2-03 CLOSED | canonical 名称与别名集合由稳定排序确定，不依赖首个 loader。 验证：actual V901 canonical graph with reversed domain loader order。 |

实现文件与每项测试映射见同名 JSON 的 `findings`；不是重新生成的诊断清单。

## 回归门禁

| 门禁 | 结果 | 执行/续接说明 |
| --- | --- | --- |
| 新增 contract + Comparison targeted + Worker | PASS | 按测试文件最后一次结果合并，23个文件203/203；原9项兼容断言失败已在对应修复后复测通过，不把失败轮计为最终通过。 |
| Map parser/cache/readiness | PASS | 中断前已完成的两文件22项沿用；Python/TS identity 最终3项另已通过。 |
| Python | PASS | 本次剩余75项、收尾2项通过；中断前7项Phase1 contracts、77项player builder、12项common facts、26项parser已通过并沿用。 |
| Build | PASS | 最后源代码修正后 `npm run build` exit0，含typecheck、renderer校验及Electron/Worker/preload构建。 |
| 17 adjacent + 2 cross | PASS | 19对、38方向；中断前实际执行；对称差异0、重复0、身份缺失0、JSON损失0。续接未重跑这些对。 |
| Known-Good | PASS | 中断前重复/干扰读取一致；本次再核对最终726项事实身份、old/new SHA、certainty与assessment账本全部一致。 |
| V901→V902 candidate | PASS | 同规则隔离输出，正反向一致、重复0、身份缺失0、两侧完整Snapshot Identity verified。 |
| Integrity | PASS | 正式DB与两W3X SHA相同；tracked删除0；staged0。 |

续接修复了展开空对象的遗漏和“有源删除证据被当成解析退化”的契约，并补齐递归 defaults 身份与塔 raw/form lineage。这些变化只作用于隔离候选或新增状态；续接逐一确认18份历史图没有sourcePresence，不重解析、不改写历史工件。可枚举身份的收尾元数据已通过真实Worker传输。

## Known-Good V8.8.2 → V9.0.1

- legacy semanticChanges：**726**；期望从现存正式历史验收读取，业务代码没有硬编码726。
- 最终账本：726项，SHA `5c33a453d50f073d70f4ec44d2f271e470255b2b9fcabbcf4f97b3f1e705580d`。身份、字段、旧/新值SHA、certainty、assessment逐项一致。
- 与历史 after-report 的值/身份差分仅允许原审计已记录的 A9IF targets 源证据演进；目标Actual保留、重复Comparison投影消除。完整迁移账本在JSON `realVersionGate.knownGood.migration`。
- 新指标：confirmed canonical字段变化78，provenance-only 2，knowledge events 649。补录与缺侧不再因为旧status写confirmed就被认定为作者新增；这不是为了对齐726而隐藏行。
- 原字节/正式数据库/旧gold报告未改写。旧工件身份状态为legacy_unverified，不把只读兼容视为完整新身份认证。

## V9.0.1 → V9.0.2 candidate

| 源事实/边界 | 实际结果 |
| --- | --- |
| 巨人 A0WJ | 沿原能力绑定定位到模块技能 A0WE；/2→/3 两条伤害/效果记录均unknown、无百分比，共同mechanic分组，保留完整文本。初次门禁失败来自按模块skillId=A0WJ直接找导致空集合，已修正为真实绑定查询，未降低方向标准。 |
| A9IS | Cool1/2/3分别1→5，共3个canonical引擎字段；等级聚合保留为projection/aggregate，不计成第4个。 |
| A9IF | 三个本体Cool字段未变，不误报本体冷却变更。 |
| 冰龙武器 | hID1与hID5两形态分别missile→msplash；两个独立事件，并保留各自raw→semantic lineage。 |
| 幽魂/巨人间隔 | 2→1.6为buff；1.18→1.23为nerf；原源标量事实保留。 |
| 腐蚀之雨 | 冷却12秒→14秒、nerf；不再被ASCII/CD清洗吞掉。 |
| 猛犸 | 已知公式→未知形成明确PARSER_COVERAGE_REGRESSION，未把解释白名单失配认证为玩法削弱。 |
| 版本身份 | W3I实读V9.0.1/V9.0.2，source_verified；候选没有写入正式地图表。 |

候选旁路统计：legacy 88；confirmed canonical字段 75；保留投影 9；provenance 2；knowledge events 5。

未用当前UI整页结果充当expected；验收值来自审计确认的原源事实。IceBreath的说明作用域仅是source-text变化，运行时仍unknown；A06W未审核地图上的成本不推成0。

## 指标与覆盖契约

- `legacySummary/legacyChanges`保留旧口径；`changes`是本阶段canonical字段集合；`projections/rawChanges/provenanceChanges/knowledgeEvents`分开保留。
- `gameplaySemanticChanges`目前是已确认canonical字段变化数，不宣称已完成全机制去重或完整玩法机制计数。不同等级、形态、目标、条件不按数字骨架强合并。
- Known Coverage Summary限定normalized_runtime_artifacts；源覆盖可用不等于全原图解释完整。source SHA变更即使canonical没有变化，也有未解释源变化告警。
- 老snapshot继续legacy_unverified；新参与双方必须同完整规则身份和源SHA。规则升级导致cache失效，不能沿用旧ready认证。

## 完整性与执行边界

- 正式DB：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`，前后一致。
- `qcloud_20196412.w3x`：`6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938`，前后一致。
- `qcloud_20197228.w3x`：`5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417`，前后一致。
- 正式app_data没有作为解析/测试输出目标；只读SQLite。未对app_data全树重新做SHA扫描，因此完整性声明限于已记录的DB/源SHA与未写入调用边界。
- 仅解析两张本轮候选到同一受管TEMP；没有全量重解析历史地图、修改正式W3X/DB、写版本特判、登记V9.0.2、打包、commit或push。
- Git：main，HEAD `2bed62fbc0e5dffd3c60f8dfdc00e6ab6685c1e0`；staged0。工作区保留原有dirty与审计截图，本阶段代码/测试修改未提交，tracked删除0。
- 三主题样式、素材和布局未改；Comparison页面仅新增未知方向/已知覆盖说明，未隐藏行来掩盖根因。

## 后续边界

全原图coverage、AST/调用图、未知机制鲁棒性、人工复核未闭环公式与完整机制计数留在Phase 2。本阶段不刷新正式gold，不批准分享包发布。

本轮TEMP：`comparison-phase1-repair-20261001`；验收证据已汇总入同名JSON；该受管工作区已成功退役（removed=true），历史.packaging未处理。

最终：**PASS（Phase 1 Gate）**。
