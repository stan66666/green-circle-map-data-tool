# Historical Gold Evidence Review & Final Regression Closure

**HISTORICAL GOLD REVIEW = PASS**
**FRESH MAP VALIDATION = PASS**
**READY FOR FINAL CHECKPOINT = true**

本轮沿用未提交 Fresh Map Repair，逐项核对原 W3X/JASS，不恢复旧 Gold，不隐藏未知。结论只涵盖来源证据、分类与回归；不证明完整地图运行行为。

## 1. 最终结果

| 项目 | 最终结果 |
|---|---|
| 历史 21 条 | confirmed 0；semantic equal 0；provenance 0；knowledge gain 0；Unknown / review 21 |
| V9.0.1→V9.0.2 | **54 / 9 / 2 / 26**；旧 Gold 75 / 9 / 2 / 5 保留；legacySemanticChanges 88 不变 |
| V8.7.9→V8.8.1 | **94 / 91 / 3 / 3**；旧 92 / 91 / 1 / 1 保留，2 条新增 review 未进入 confirmed gameplay |
| Known-Good | 实际正反向、Worker、重复比较：legacySemanticChanges **726** |
| Fresh V9.0.2→V9.0.3 | confirmed gameplay **0**；旧 21 条仍 needs_review；未证明地图没有玩法变化 |
| empty / genuine failures | 36 / 36 read_ok_empty；source/member 和终止 processing failures 均 0；11 outcome_unobserved 保留 |
| Python / TypeScript | **531/531**（51 suites） / **548/548**；0 FAIL / ERROR / skip / pending |
| build / Worker / cache / reverse / backup | 当前身份下完整结果校验通过，含事件 ID、通道、值、身份、证据和 semanticProof 引用 |
| 正式数据 | 44/44 SHA 不变；V9.0.2、V9.0.3 原图 SHA 不变；正式版本仍 18，未登记两张候选图 |

## 2. 为什么旧 75 需要迁移

旧比较允许 rawCenter/rawFormula 等引用差异通过对象/数组路径成为 confirmed gameplay，缺少双边绑定证明。本轮核验原 W3X 与持久 Raw JASS 的字节 SHA，再记录别名依赖、所有索引到的写入、分支、静态调用/回调候选和动态风险。多写全局、条件、数组、未知参数/调用或运行时绑定未闭合，因此无法证明效果不同，也无法证明相等。相同中文或相似变量名均未用于等价证明。

21 条逐项保留旧分类、当前分类、最终 E 类 Unknown disposition 和迁移原因。54 不是预设目标；75 中 21 条不满足 confirmed 门槛后自然得到 54。26 是知识/review 通道统计，不表示 26 条已确认玩法。

## 3. 逐事件审核与迁移

完整双边值、semanticProof、原图/JASS SHA、原始位置片段及 alias/write/call/branch 索引引用保存在同名 JSON 的 historical21/historical2 中。scope index 原始全文索引在证据快照内，按 SHA 引用；静态可达不当作运行时可达。

| factId | 字段 | 最终 disposition | 双边未闭合原因 |
|---|---|---|---|
| fact:0d35048a54e2824b82c580ba | captureRules.beastmaster.scriptDamageByAbility.A0U7 | unknown_needs_review | multiple_or_missing_writes |
| fact:10f606992a6510e9b46369cb | captureRules.fumo.scriptDamageByAbility.A0ML | unknown_needs_review | multiple_or_missing_writes |
| fact:17a853328fec31d022091e0e | captureRules.beastmaster.scriptDamageByAbility.A0MW | unknown_needs_review | multiple_or_missing_writes |
| fact:1909e4a15c95a6848e0d9f21 | captureRules.beastmaster.randomSkillPool | unknown_needs_review | multiple_or_missing_writes |
| fact:19aa565bee184c870c703783 | captureRules.beastmaster.scriptDamageByAbility.A0MK | unknown_needs_review | multiple_or_missing_writes |
| fact:4433e29f8f16e9ab622d4f0b | skill.comparison.attack_type | unknown_needs_review | multiple_or_missing_writes |
| fact:477ecf9ffaf8552107636728 | captureRules.fumo.randomSkillPool | unknown_needs_review | multiple_or_missing_writes |
| fact:4c769a8fbeaebc547d3f0a43 | ability.monster.scriptDamageEffects | unknown_needs_review | multiple_or_missing_writes |
| fact:82ccc6471d9060097e766953 | captureRules.fumo.scriptDamageByAbility.A0U7 | unknown_needs_review | multiple_or_missing_writes |
| fact:8af261d41fa78aee1f41259f | ability.monster.scriptDamageEffects | unknown_needs_review | multiple_or_missing_writes |
| fact:a0fd7a3f9963b7ea3ed58c09 | captureRules.fumo.scriptDamageByAbility.A0MM | unknown_needs_review | multiple_or_missing_writes |
| fact:a235bd78f6341e5497fc211e | captureRules.fumo.additionalRandomSkillRolls | unknown_needs_review | multiple_or_missing_writes |
| fact:aab55f7928393212271dc022 | captureRules.beastmaster.scriptDamageByAbility.A0JN | unknown_needs_review | multiple_or_missing_writes |
| fact:b96c9d9e45e9c2d76a7efcfb | captureRules.beastmaster.scriptDamageByAbility.A0MM | unknown_needs_review | multiple_or_missing_writes |
| fact:ca266d76a69527abb9f941d5 | captureRules.beastmaster.scriptDamageByAbility.A0ML | unknown_needs_review | multiple_or_missing_writes |
| fact:d4b2d6711be9a9464b83c134 | captureRules.fumo.scriptDamageByAbility.A0R7 | unknown_needs_review | multiple_or_missing_writes |
| fact:d88614b50055e451525ba263 | captureRules.fumo.scriptDamageByAbility.A0MW | unknown_needs_review | multiple_or_missing_writes |
| fact:d909696cc539256668b0c4ad | captureRules.beastmaster.additionalRandomSkillRolls | unknown_needs_review | multiple_or_missing_writes |
| fact:e0dda2a02776f6163a4f96b4 | captureRules.fumo.scriptDamageByAbility.A0JN | unknown_needs_review | multiple_or_missing_writes |
| fact:f249297c79ee7a63bd9a9c1b | captureRules.fumo.scriptDamageByAbility.A0MK | unknown_needs_review | multiple_or_missing_writes |
| fact:fd60a0a2de73d7d40b492c26 | captureRules.beastmaster.scriptDamageByAbility.A0R7 | unknown_needs_review | multiple_or_missing_writes |

新增 2 条分别是：

- fact:0d35048a54e2824b82c580ba：captureRules.beastmaster.scriptDamageByAbility.A0U7；旧 adapter 将未证明的 raw 引用变化当作中文等价。本轮保留 Unknown / needs_review。
- fact:1909e4a15c95a6848e0d9f21：captureRules.beastmaster.randomSkillPool；旧 adapter 将未证明的 raw 引用变化当作中文等价。本轮保留 Unknown / needs_review。

## 4. 失败收口与通用修复

Exact reviewed source SHA is the sole scope. Unreviewed source retains pending_scope_verification/applied=false; fingerprint/version cannot extend scope. Tests preserve all original fields and verify positive exact-SHA application.

2 original-W3X-backed unknown binding events are retained as supplemental needs_review. Counts follow the migration fixture and exact event IDs, with uncertain/runtimeEffectState unknown assertions.

全套发现的附加失败也已处理：旧主题文件于 2ac60a7 删除，动效测试仍引用旧文件；实际活动样式中部分 shared duration/easing 没有定义。补回通用默认值与末层 reduced/off/系统无动效保护，不改变主题颜色或布局。4 条测试转为验证实际导入链、变量解析、控件状态和用户设置；真实隐藏渲染器校验三主题、标准/减弱/关闭/系统减弱及弹窗 portal。桌面启动器权限失败通过沙箱外只读冒烟及最终全套确认。没有 skip/xfail。

更深的反向检查发现 3 条旧观察消失被归为 ambiguous，而反向归 added；另有 4 条跨地图 Phase 1 知识回升被旁路丢弃。通用修复新增 unknown_observation_removed，仅表达静态观察未再发现，不确认玩法删除；来源不完整或存在候选仍 ambiguous。Phase 1 知识事件双向传递，不进入玩法。新增 2 条人工小样本测试，刷新 schema/adapter 身份并重解析隔离样本。原始中间 FAIL 收据保留，未降低 inverse 门禁。

## 5. 门禁

| 条件 | 结果 |
|---|---|
| 21 historical final dispositions | PASS |
| no migrated event disappears | PASS |
| 2 historical extra reviews | PASS |
| Known-Good actual 726 | PASS |
| candidate reviewed Gold | PASS |
| fresh false positives remain unconfirmed | PASS |
| 36 legal empty members | PASS |
| genuine failure detection intact | PASS |
| all formal Python suites | PASS |
| all formal TypeScript tests | PASS |
| build | PASS |
| full Worker/cache/new-process equality | PASS |
| bidirectional all buckets | PASS |
| Snapshot/Parser identity | PASS |
| 44 formal files and new source unchanged | PASS |
| no map-specific production exception | PASS |
| no Gold suppression | PASS |
| no skip/xfail/weaken | PASS |

## 6. 性能、身份、存储与保护

冻结 V9.0.3 完整解析 226.614s；scope/write index 1.670s，operand proof 0.026s。一次索引，复用 proof cache；历史审查索引属于离线工具，不引入每事件全图扫描。

Fresh forward 10.998s，Worker 11.832s；V9.0.3 cache 12.456s。性能受并发验证影响，不能解读为受控提速。

Parser build SHA：`c91350275ab64a69e9e646655a192a2b4a3927a52d2fc9069b6cdb823e7f26d3`（Python 实现未再变）；fact schema SHA：`2cd806e59125180c0dfd98c4f2d646bce133ca8644cf0c171d89eb855f2ca512`；adapter SHA：`f20e86897053b2a0907ffedbd59ea829e9cffb66d3ab6093827387d7d798dd1b`。冻结 Parser 已重新构建；901/902/903 工件全使用刷新后的真实身份，没有改标签伪造。

冻结解析工件备份恢复：5375 文件 / 1492772074 逻辑字节，逐文件 SHA、Canonical Graph、semanticProof 和 ledger 相同。大原始证据、scope 索引、样本及冻结二进制只留 .packaging CAS，不进入源码候选。公开 JSON 包含逐事件值与证据摘要，未放用户绝对路径。

V9.0.3 当前来源/活动工件 535147853 字节；包含旧尝试的保留总量 1492772074 字节。备份逻辑总量是保留历史，不能当作单次 Parser 存储增量。

## 7. 修改与审计轨迹

- config/historical-comparison-gold.json
- config/snapshot-rule-identity.json
- docs/fresh-map-post-phase3-repair.json
- docs/fresh-map-post-phase3-repair.md
- docs/historical-gold-review.json
- docs/historical-gold-review.md
- scripts/analysis/historical-gold-archive-closeout.py
- scripts/analysis/historical-gold-backup-validation.py
- scripts/analysis/historical-gold-closeout-report.py
- scripts/analysis/historical-gold-evidence-review.py
- scripts/analysis/historical-gold-final-regression.ts
- scripts/analysis/historical-gold-inverse-audit.py
- scripts/analysis/historical-gold-motion-smoke.cjs
- scripts/analysis/historical-gold-runtime-validation.py
- scripts/analysis/historical-gold-workspace.py
- scripts/analysis/validate-phase3.ts
- src/app/styles.css
- src/app/styles/motion-accessibility.css
- src/modules/comparison/components/DataCoveragePanel.tsx
- src/modules/comparison/components/__tests__/DataCoveragePanel.test.tsx
- src/modules/comparison/services/__tests__/data-coverage-comparison-service.test.ts
- src/modules/comparison/services/__tests__/real-map-comparison-entry.test.ts
- src/modules/comparison/services/data-coverage-comparison-service.ts
- src/shared/types/data-coverage.ts
- tests/test_interaction_motion_system.py
- tests/test_skill_mechanisms.py

保留此前 Fresh Map FAIL、REVIEW REQUIRED 和本轮更深 inverse FAIL 的证据。旧报告只增加最终审核与重签说明；旧测试结果/来源记录未改写。现有 862 mechanic regression、23 mechanic change、4497 unknown change 仍可见且不算 confirmed gameplay。3 条旧静态观察改为独立 unknown_observation_removed，其余 identity ambiguity 保留。

证据快照：`.packaging/snapshots/historical-gold-review-final-20261003/manifest.json`。最终 JSON 给出每个 scope/ledger/回归收据的 SHA。当前 HEAD `06e1b34f5f3baf473ecc3beeaf9285f375078b33`；没有 staged、tracked 删除、commit、push、正式 DB 写入、地图登记或分享包。

审核和工程门禁通过仍不意味着未知已解释；尚未闭合的动态机制保持 Unknown。到此停止，等待人工最终 Checkpoint 审核。

最终归档校验：13089 文件、4090523213 逻辑字节，12152 个 CAS 对象有效，耗时 136.907 秒。正式保护文件归档后仍 44/44 不变；本轮托管临时目录已安全退役。快照内保留签发时报告，公开报告随后只补充归档收据与收尾脚本清单；两版 SHA 分别记录，未改写证据或门禁。
