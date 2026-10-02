<!-- Final review appended; original FAIL/REVIEW trail retained. -->
**最终重签：FRESH MAP VALIDATION = PASS**

# Post-Phase-3 Fresh Map Failure Repair

**原始修复门禁：FRESH MAP VALIDATION = REVIEW REQUIRED（保留历史）**

日期：2026-10-03。施工、隔离重解析、双向/缓存/Worker、冻结 Parser、备份恢复已执行。源码问题 A/B 已修复，但历史 Gold 仍须人工审核；没有降低门禁或修改 Gold。

## 1. 结论与门禁

旧 21 条 gameplay 均逐条对账并降级为 Unknown / needs_review：semantic_equal 0，provenance/technical 0，unknown 21，confirmed gameplay 0。证据不足以宣称真实玩法相同；不是证明地图没有玩法变化。
36/36 旧失败成员均为结构合法的零字节成员，现为 read_ok_empty。两张新图当前真正 source/member failures 和终止处理失败均为 0；内部仍有 11 个 outcome_unobserved scope，外层成功不代表这些范围已穷尽解析。

| 门禁 | 结果 |
|---|---|
| source identity | PASS |
| empty member failures repaired | PASS |
| genuine failures tested | PASS |
| old 21 reconciled | PASS |
| raw changes fail closed | PASS |
| conservative aliases | PASS |
| formula fail closed | PASS |
| mechanic and unknown audited | PASS |
| bidirectional symmetry | PASS |
| cache and Worker equality | PASS |
| Known-Good 726 | PASS |
| candidate 75/9/2/5 | REVIEW REQUIRED |
| all existing and new tests | REVIEW REQUIRED |
| build | PASS |
| 44 protected files | PASS |
| no map-specific suppression | PASS |
| standalone and backup restore | PASS |

## 2. 样本与规则身份

| 版本 | 文件 | SHA-256 |
|---|---|---|
| V9.0.2 | qcloud_20197228.w3x | 5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417 |
| V9.0.3 | qcloud_20197259.w3x | a08f17b630867d635ed382401246c9640b7fffa8dc43d107777096cfbcf26182 |

只使用用户指定 YY/maps/download 新图及隔离 V9.0.1 小样本，没有全历史重解析。两张新图的 W3I 标题与来源作者沿用已校验的原图证据。V9.0.2、V9.0.3 均未登记。

| 身份 | 最终值 |
|---|---|
| identitySchemaVersion | 1 |
| parserVersion | 52 |
| parserBuildSha256 | c91350275ab64a69e9e646655a192a2b4a3927a52d2fc9069b6cdb823e7f26d3 |
| parserConfigVersion | 4 |
| configSha256 | 0d98ac9901244743fa033693bbb870e45aef717eda5630afbd4f43cf972495d3 |
| factSchemaVersion | 1 |
| factSchemaSha256 | 2cb73793d467546178a686528d7b306b73d08316b7c99f6c3ea2f9680ef2a32f |
| domainAdapterVersion | phase1-1 |
| adapterSha256 | 91f90ce32aec8eb63281d1a4bec32ec13bdc807fd138b0e4c1b7f7df0ebb2471 |
| manualDecisionVersion | source-scoped-1 |
| decisionSetSha256 | ca904e5048cb9ea3b84af9216bef8797bb69ea4a912d83ef5a0dc1d686cbbb9b |
| defaultsSha256 | 2a7bff54f36945de7c52893dfb53ad8776b04bf0d917186187f1ac521c99bccd |

V9.0.1 / V9.0.2 / V9.0.3 均按以上最终身份重新生成；未给旧派生工件改标签。Mechanic Rule 未修改：mechanic-rule:770ffeaf66c10356f256480a53b07cdd6f0db2d47ca56380ddf94c1315181fd4。

## 3. 通用修复与边界

原始 Common Fact value、identity、knowledgeState、sourcePresence、lineage 均保持，新增独立 semanticProof 记录持久 JASS Evidence ID、字节 SHA、源地图 SHA、静态有序 AST 或无法证明的原因。Comparison 先比较可核实的语义，再分类来源变化；不全局忽略 rawCenter/rawFormula。
每张地图只建立一次函数作用域、声明、写入、引用与缓存索引。唯一且类型明确的局部/全局常量可以解别名；多写入、分支、循环、动态调用、未知回调、数组、循环依赖、全局运行时写入、隐式类型转换或不明精度均拒绝。同名别名的绑定变化和证明丢失也会检测。
公式相同有序 AST 可以证明表示等价；不同 AST 只说明表达式变化，不能直接证明实际效果不等或 buff/nerf。未知依赖、交换乘法等无效果证明时保留 review，direction/runtimeEffectState 为 unknown。
攻击类型的旧/新中文说明相同并非唯一绑定证明。真实源内有多个随机分支和写入，故该条仍 Unknown；没有强猜 CHAOS。通用单赋值枚举 CHAOS→MAGIC 测试继续产生 change。
MPQ 空成员只有在 hash/block 关联、EXISTS、完整 header/tables/archive 边界、offset、声明大小均合法时返回空字节。非空零储存、坏 block/hash、截断、越界、解压失败保持错误。空成员仍保留来源、SHA 与证据，不进入扇区表错误路径。
MPQ 原实现依据参考：[StormLib SBaseCommon.cpp](https://github.com/ladislav-zezula/StormLib/blob/master/src/SBaseCommon.cpp)。其 AllocateSectorBuffer 明确处理零尺寸；本实现额外使用严格边界校验，不承诺支持所有受保护或异常 MPQ 布局。
缺失可选 cache manifest 现在记 not_attempted/cache_manifest_absent；其他必需文件读取或 JSON 异常仍失败。Processing Result 按 attempt 保留，成员 final disposition 独立统计。

## 4. 21/21 旧事件对账

| 旧 event / fact ID | 字段 | 最终分类 | 原因 |
|---|---|---|---|
| fact:0d35048a54e2824b82c580ba | captureRules.beastmaster.scriptDamageByAbility.A0U7 | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:10f606992a6510e9b46369cb | captureRules.fumo.scriptDamageByAbility.A0ML | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:17a853328fec31d022091e0e | captureRules.beastmaster.scriptDamageByAbility.A0MW | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:1909e4a15c95a6848e0d9f21 | captureRules.beastmaster.randomSkillPool | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:19aa565bee184c870c703783 | captureRules.beastmaster.scriptDamageByAbility.A0MK | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:4433e29f8f16e9ab622d4f0b | skill.comparison.attack_type | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:477ecf9ffaf8552107636728 | captureRules.fumo.randomSkillPool | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:4c769a8fbeaebc547d3f0a43 | ability.monster.scriptDamageEffects | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:82ccc6471d9060097e766953 | captureRules.fumo.scriptDamageByAbility.A0U7 | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:8af261d41fa78aee1f41259f | ability.monster.scriptDamageEffects | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:a0fd7a3f9963b7ea3ed58c09 | captureRules.fumo.scriptDamageByAbility.A0MM | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:a235bd78f6341e5497fc211e | captureRules.fumo.additionalRandomSkillRolls | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:aab55f7928393212271dc022 | captureRules.beastmaster.scriptDamageByAbility.A0JN | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:b96c9d9e45e9c2d76a7efcfb | captureRules.beastmaster.scriptDamageByAbility.A0MM | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:ca266d76a69527abb9f941d5 | captureRules.beastmaster.scriptDamageByAbility.A0ML | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:d4b2d6711be9a9464b83c134 | captureRules.fumo.scriptDamageByAbility.A0R7 | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:d88614b50055e451525ba263 | captureRules.fumo.scriptDamageByAbility.A0MW | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:d909696cc539256668b0c4ad | captureRules.beastmaster.additionalRandomSkillRolls | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:e0dda2a02776f6163a4f96b4 | captureRules.fumo.scriptDamageByAbility.A0JN | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:f249297c79ee7a63bd9a9c1b | captureRules.fumo.scriptDamageByAbility.A0MK | unknown | 见双边 semanticProof；无法唯一绑定 |
| fact:fd60a0a2de73d7d40b492c26 | captureRules.beastmaster.scriptDamageByAbility.A0R7 | unknown | 见双边 semanticProof；无法唯一绑定 |

20 条涉及复合 rawCenter/rawFormula，另 1 条攻击类型 alias。每条原值、changed paths、原规则、Canonical Fact、来源行/片段/字节 hash 先记录在 root-cause-ledger.json；修复后的双边 proof 和 raw/identity/lineage 保留确认见 false-positive-reconciliation.json 与本报告 JSON。

## 5. 36/36 来源失败对账

1719 是总 inventory 记录数，含派生证据及未分类区域；实际 MPQ archive members 是 103（67 非空、36 空），不能说实际有 1719 个 MPQ 文件。零字节 SHA 为 e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855。

| hash slot | 成员 | block | 旧→新 | 尺寸 |
|---|---|---|---|---|
| 0 | 未知名称（hash locator 留存） | 69 | read_failed → read_ok_empty | 0 / 0 |
| 10 | Units\ItemFunc.txt | 61 | read_failed → read_ok_empty | 0 / 0 |
| 11 | 未知名称（hash locator 留存） | 32 | read_failed → read_ok_empty | 0 / 0 |
| 12 | Units\NeutralAbilityFunc.txt | 74 | read_failed → read_ok_empty | 0 / 0 |
| 13 | Units\HumanAbilityStrings.txt | 79 | read_failed → read_ok_empty | 0 / 0 |
| 14 | Units\NightElfAbilityFunc.txt | 50 | read_failed → read_ok_empty | 0 / 0 |
| 16 | Units\UndeadUnitStrings.txt | 13 | read_failed → read_ok_empty | 0 / 0 |
| 17 | Units\OrcAbilityStrings.txt | 33 | read_failed → read_ok_empty | 0 / 0 |
| 22 | Units\NeutralUnitStrings.txt | 89 | read_failed → read_ok_empty | 0 / 0 |
| 25 | 未知名称（hash locator 留存） | 63 | read_failed → read_ok_empty | 0 / 0 |
| 27 | Units\NeutralUnitFunc.txt | 92 | read_failed → read_ok_empty | 0 / 0 |
| 36 | Units\CampaignUpgradeFunc.txt | 94 | read_failed → read_ok_empty | 0 / 0 |
| 38 | Units\UndeadAbilityStrings.txt | 15 | read_failed → read_ok_empty | 0 / 0 |
| 39 | Units\CampaignAbilityFunc.txt | 21 | read_failed → read_ok_empty | 0 / 0 |
| 48 | 未知名称（hash locator 留存） | 34 | read_failed → read_ok_empty | 0 / 0 |
| 51 | Units\UndeadUnitFunc.txt | 67 | read_failed → read_ok_empty | 0 / 0 |
| 58 | 未知名称（hash locator 留存） | 37 | read_failed → read_ok_empty | 0 / 0 |
| 61 | Units\OrcAbilityFunc.txt | 14 | read_failed → read_ok_empty | 0 / 0 |
| 67 | Units\OrcUnitFunc.txt | 8 | read_failed → read_ok_empty | 0 / 0 |
| 68 | Units\HumanUnitFunc.txt | 40 | read_failed → read_ok_empty | 0 / 0 |
| 69 | Units\CampaignUnitFunc.txt | 4 | read_failed → read_ok_empty | 0 / 0 |
| 72 | Units\HumanUnitStrings.txt | 84 | read_failed → read_ok_empty | 0 / 0 |
| 82 | 未知名称（hash locator 留存） | 83 | read_failed → read_ok_empty | 0 / 0 |
| 88 | Units\OrcUnitStrings.txt | 42 | read_failed → read_ok_empty | 0 / 0 |
| 91 | 未知名称（hash locator 留存） | 65 | read_failed → read_ok_empty | 0 / 0 |
| 92 | Units\UndeadAbilityFunc.txt | 6 | read_failed → read_ok_empty | 0 / 0 |
| 98 | Units\NightElfUnitFunc.txt | 12 | read_failed → read_ok_empty | 0 / 0 |
| 100 | 未知名称（hash locator 留存） | 48 | read_failed → read_ok_empty | 0 / 0 |
| 107 | 未知名称（hash locator 留存） | 43 | read_failed → read_ok_empty | 0 / 0 |
| 111 | 未知名称（hash locator 留存） | 58 | read_failed → read_ok_empty | 0 / 0 |
| 112 | Units\HumanAbilityFunc.txt | 98 | read_failed → read_ok_empty | 0 / 0 |
| 113 | Units\NeutralAbilityStrings.txt | 17 | read_failed → read_ok_empty | 0 / 0 |
| 116 | Units\NightElfAbilityStrings.txt | 44 | read_failed → read_ok_empty | 0 / 0 |
| 117 | Units\NightElfUnitStrings.txt | 52 | read_failed → read_ok_empty | 0 / 0 |
| 118 | 未知名称（hash locator 留存） | 68 | read_failed → read_ok_empty | 0 / 0 |
| 121 | Units\ItemAbilityFunc.txt | 41 | read_failed → read_ok_empty | 0 / 0 |

| 样本 | inventory | archive members | Evidence | 处理结果 | 当前来源失败 |
|---|---|---|---|---|---|
| v902 | 1719 | 103 | 1864 | 605 | 0 |
| v903 | 1719 | 103 | 1864 | 605 | 0 |

两个地图 memberId 都属于自身 snapshot；跨图匹配采用唯一 name/hash/locale/platform，未误用另一地图的 memberId。旧失败运行未删，36 个成员的重复尝试不当成 61 个独立内容丢失。

## 6. Mechanic / Unknown 复核

862 coverage_regression 保留：{'binding_rename_candidate_unproven': 807, 'static_relationship_change': 55}。807 条存在全局 binding 变化候选但未证明等价，55 条静态关系/结构 fingerprint 不同；同名函数不足以证明同一机制，未强行配对。23 mechanic_change 均为 C_identity_or_binding_ambiguous，字段差异是引用/符号，playerEffectState 保留 partial/unknown；没有升格为确认玩法。

Unknown 当前 v902/v903 = 6585 / 6582，原为 6646 / 6644；61 / 62 条被错误读取失败及可选 manifest 缺失制造的当前观察不再生成，旧历史仍保留，36 空成员 opaque unknown 观察仍在。Unknown change = 4497，重复 event ID = 0，分类为 {'coordinate_only_equivalence_unproven': 1429, 'semantic_content_changed': 3068}。

其中 1429 条正文 hash 相同但位置不同，因动态/不支持上下文阻断已有等价证明而继续 Unknown；这是来源观察的审查信号，不是确认机制或玩法改变。3068 条静态语义内容 hash 变化。证明不了全局动态绑定等价时不进行 suppression。Unknown 身份双向 disposition 对称，604 identity ambiguity 保留；mechanic identity ambiguity 471 保留。
完整 Unknown events：{'unknown_mechanic_added': 0, 'unknown_mechanic_change': 4497, 'coverage_regression': 0, 'knowledge_gain': 0, 'source_unavailable': 0, 'provenance_change': 1677, 'technical_change': 96, 'identity_ambiguous': 604}。Mechanic summary：{'mechanicChanges': 23, 'knowledgeGains': 862, 'coverageRegressions': 862, 'unknownDirections': 2218, 'newlyDiscoveredGameplayChanges': 0}。NEWLY_DISCOVERED_GAMEPLAY_CHANGE = 0；该数值不认证全地图没有玩法变化。

## 7. 历史 Gold 与回归

**HISTORICAL_GOLD_REVIEW_REQUIRED**：Known-Good legacySemanticChanges 保持 726；V9.0.1→V9.0.2 从 75/9/2/5 变为 54/9/2/26。75 条旧 gameplay 候选均有对应结果；21 条缺少双边唯一绑定证明，恰好与 fresh 21 个 factId 相同，降级为 review/knowledge，未丢弃，未修改 Gold。
另一个既有 V8.7.9→V8.8.1 断言仍保留旧 92/91/1/1；实际为 94/91/3/3，新增两条不能证明等价的补充 review，不是额外确认玩法。这是 546 个 TypeScript 测试中唯一失败，不能签 PASS。

Python 第一组 184/184 PASS，新增 39/39 PASS（alias 25，MPQ 14），下游补跑 221 条，有 3 条旧技能 manual-decision 断言失败；合计 441/444 PASS。三条失败在原始 HEAD 的源码与测试隔离导出后全部复现，证明施工前已存在，未修改断言。TypeScript 545/546 PASS，1 FAIL，新增 19/19 PASS。新增合计 58 个。全量 TS 覆盖 Phase 1/A1/A2/A3/Hardening/Phase 3、Worker、identity、formula 等；Python 32 个已有 suite 明细见 JSON。

补跑发现的新模块独立加载导入错误已修复，Common Fact builder 12/12 通过；因此按最终 Parser Build Identity 再次生成隔离工件，未沿用修复前派生工件。
三条已有 Python 失败涉及来源决策的 scope/待核实 overlay，原 HEAD 同样失败；不能为了通过旧断言回到缺少源范围核验的行为。本轮未扩大到历史 manual-decision 修复或更新这些期望。

npm run build PASS；独立 Parser build PASS，冻结环境完整 V9.0.3 parse PASS、身份匹配、21 个 semanticProof、原字节 ledger 校验 PASS。正反向、重复运行、完整 Worker report equality、Cache 后新进程/Worker equality 均 PASS；业务 facts/mechanics bytes 不变。

## 8. 性能、存储、备份恢复

| 观察 | 修复前 | 修复后 |
|---|---|---|
| 903 full parse seconds | 267.28742830001283 | 196.9930502000061 |
| 903 cache seconds | 9.782652199995937 | 11.75433019999764 |
| forward seconds | 11.938180000000001 | 12.743962100000001 |
| Worker seconds | 11.813985200000003 | 11.7812566 |
| whole comparison process peak bytes | 4540383232 | 4533993472 |
| 903 active logical bytes | 534713097 | 535138786 |
| 903 mechanic graph bytes | 243049995 | 243034912 |

这些是实测观察，IO 缓存、并发和机器负载不同，不能推断受控提速。解析峰值、三图时间、mechanic builderElapsedSeconds 及存储明细见 JSON。多次开发重跑历史不可覆盖，所以 retainedRunHistoryLogicalBytes 与当前工件体积分开；没有把累积历史体积冒充一次解析增量。
独立 Mechanic comparison（含静态关系投影，排除读文件/JSON 解码）实测 0.089121 秒，完整结果与入口比较一致；修复前没有独立计时，明确记 unavailable。Common Fact 全桶 inverse audit：21 条 changes、96 条 rawChanges 均对称，未仅依赖确认玩法为空的检查。

冻结 Parser 来源、账本和完整 Canonical Graph 经内容寻址备份，恢复后逐文件 SHA、原 Evidence 引用、ledger 与 semanticProof equality 已验证。第一次长命名恢复目标触发 Windows 路径长度限制，失败日志保留；改用短托管目标后通过，没有改系统或正式数据。任意超长路径恢复仍是已知限制。

## 9. 正式数据与 Git

44/44 保护文件 SHA 不变（正式 DB、正式历史地图、candidate）；YY 两张原图均不变。HEAD 保持 06e1b34f5f3baf473ecc3beeaf9285f375078b33，branch=main；staged 为空，没有 tracked deletion，没有 commit/push/release/正式分享包。数据库只读访问，没有登记 V9.0.2/V9.0.3。

下列三项是施工前已有修改，未作为本轮修改、未回滚：docs/audits/version-data-integrity.json, docs/audits/version-data-integrity.md, scripts/analysis/review-latest-five-ui.mjs。

本轮实际修改/新增：

- config/snapshot-rule-identity.json
- scripts/build-map-parser.ps1
- src/modules/comparison/services/__tests__/common-fact-domain-adapter.test.ts
- src/modules/comparison/services/common-fact-comparison-service.ts
- src/modules/comparison/services/common-fact-domain-adapter.ts
- src/modules/comparison/services/comparison-service.ts
- src/modules/comparison/services/tower-comparison-service.ts
- src/modules/comparison/types/map-artifact.ts
- src/modules/comparison/utils/fact-knowledge.ts
- src/shared/types/common-fact-layer.ts
- tools/analyze_w3x.py
- tools/build_common_fact_layer.py
- tools/build_coverage_evidence.py
- tools/build_coverage_facts.py
- tools/build_source_inventory.py
- tools/coverage_ledger.py
- tools/parse_registered_map.py
- tools/script_semantics.py
- tests/test_script_semantics.py
- tests/test_mpq_empty_members.py
- src/modules/comparison/utils/script-semantic-comparison.ts
- src/modules/comparison/utils/__tests__/script-semantic-comparison.test.ts
- scripts/analysis/fresh-map-repair-reconciliation.py
- docs/fresh-map-post-phase3-repair.md
- docs/fresh-map-post-phase3-repair.json

## 10. 持久证据与停止点

完整 root-cause、21/36/862/23/4497 对账、完整正反向与 Worker、测试结果、最终来源账本、失败日志和运行历史保留于本地 CAS snapshot：fresh-map-failure-repair-20261003。索引：.packaging/snapshots/fresh-map-failure-repair-20261003/manifest.json。大工件与原图不进入源码报告。
本报告 JSON 保留每条 21/36 对账、44 文件 SHA、身份和门禁明细；没有将纯本机绝对路径写为长期仓库证据。
**停止点：REVIEW REQUIRED。需要人工审核历史 Gold 的 21 条降级及历史两条新增 review；不能为得到 PASS 回填旧数字。源码修复已留在工作区，未提交，未打包。**


## Historical Gold 最终审核重签

HISTORICAL GOLD REVIEW = PASS；FRESH MAP VALIDATION = PASS。

21 条旧历史 gameplay 候选经双边原图写入/分支/调用闭包审核，全部保留 Unknown / needs_review；正式证据 Gold 为 54 / 9 / 2 / 26，历史 75 / 9 / 2 / 5 仍可追踪。879→881 两条驯兽公共规则保留 review，Gold 94 / 91 / 3 / 3。Known-Good 726 实际不变。

最终 Python 531/531、TypeScript 548/548，build、完整 Worker/cache、新进程、双向全部事件桶、身份、冻结 Parser/备份恢复、44/44 正式 SHA 和新图 SHA 通过。新增 observation-removed / 知识回升双向修复仍不进入玩法。原始失败、旧 REVIEW REQUIRED、旧测试结果不覆盖；当前结论和迁移证据见 [historical-gold-review.md](historical-gold-review.md) 与同名 JSON。
