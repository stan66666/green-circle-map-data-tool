# 底层冻结

**BOTTOM LAYER FROZEN**

冻结日期：2026-10-03（Asia/Shanghai）。功能完工、精装修前稳定版，package version 1.0.23。

底层恢复点：`74bf33fd16ce37ff60173c36f2040672639130f4`。稳定源码提交为本文件最新所属提交，可用 `git log -1 --format=%H -- docs/bottom-layer-freeze.md` 精确查询；发布 ZIP metadata 另记录 literal SHA。

冻结范围：Parser、Common Fact、Comparison、Coverage、Unknown、Mechanic、Snapshot Identity、Gold、Evidence、Storage Lifecycle 和 Backup。

## Gold 与边界

- Known-Good legacySemanticChanges = 726。
- V9.0.1 → V9.0.2 当前 Gold：54 / 9 / 2 / 26。历史 75 / 9 / 2 / 5 保留在 migration ledger 和旧验收文档。
- V8.7.9 → V8.8.1：94 / 91 / 3 / 3；正式真实地图全套测试继续验证。
- V9.0.2 → V9.0.3 confirmed gameplay = 0。21 条争议继续 Unknown / needs_review，不承诺全地图运行时无变化。
- 36 / 36 合法空成员为 read_ok_empty；真正 source/member failure = 0。

## 规则与快照身份

| 身份 | 值 |
|---|---|
| identitySchemaVersion | `1` |
| parserVersion | `52` |
| parserBuildSha256 | `6061ddb6a276ce9cbffb19ca972968d6e9167906af8ed369e2dc030151c1582f` |
| parserConfigVersion | `4` |
| configSha256 | `0d98ac9901244743fa033693bbb870e45aef717eda5630afbd4f43cf972495d3` |
| factSchemaVersion | `1` |
| factSchemaSha256 | `2cd806e59125180c0dfd98c4f2d646bce133ca8644cf0c171d89eb855f2ca512` |
| domainAdapterVersion | `phase1-1` |
| adapterSha256 | `66bcc99ed95ff59986a2fa93fbc3fc451a9f685d22d373594f4932235daea349` |
| manualDecisionVersion | `source-scoped-1` |
| decisionSetSha256 | `ca904e5048cb9ea3b84af9216bef8797bb69ea4a912d83ef5a0dc1d686cbbb9b` |
| defaultsSha256 | `2a7bff54f36945de7c52893dfb53ad8776b04bf0d917186187f1ac521c99bccd` |
| mechanic rule | `mechanic-rule:770ffeaf66c10356f256480a53b07cdd6f0db2d47ca56380ddf94c1315181fd4` |
| Electron | 43.7.6 |

每个快照身份为下列 source SHA 加上上述完整规则身份；不得给旧工件改标签。

| 样本 | source SHA-256 |
|---|---|
| v901 | `6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938` |
| v902 | `5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417` |
| v903 | `a08f17b630867d635ed382401246c9640b7fffa8dc43d107777096cfbcf26182` |

## 回归与正式数据

Python 531/531 PASS，0 FAIL / ERROR / SKIP；TypeScript 549/549 PASS，0 FAIL / pending；build PASS。当前身份的完整正反向、Worker、新进程/cache、全桶 inverse、Snapshot 和备份恢复通过。当前身份完整备份恢复重新核验 1,949 个文件、536,862,052 逻辑字节，Graph/semanticProof/ledger 相同。

44/44 正式保护文件 SHA 不变；V9.0.2/V9.0.3 外部原图 SHA 不变。没有登记新图或写正式 DB。私有路径与机器收据仅在 `.packaging/audits/stable-final-20261003/`。

## 解冻条件

只有明确且可复现的功能 Bug（误报/漏报 confirmed gameplay、Parser 错误、数据损坏或正式功能不可用）才允许解冻最小相关范围。先保存复现、失败回归、来源/Snapshot 身份和保护 SHA，再修复并重新验证后冻结。研究型 Unknown 只记录。

下一轮 UI/UX 精装修默认禁止修改上述底层模块，不得顺手重构、去复杂化、改 Gold、丢证据、改身份规则或放宽 fail-closed。主题、首页、Sidebar 和详情页精装修另开窗口。

精确发布源码版本以本文件最新所属提交及分享包 metadata 为准；当前规则身份列于上表，正式保护数据保持不变。

成品基座重解析后，发布脚本剥离 Parser 自动保存的原图副本；不改变事实、规则身份或正式数据。

分享基座的人类可读 pipeline 摘要脱敏本机路径；原始事实与不可变证据账本不改写。

发布门禁与本冻结范围一致：Known-Good 726 必须通过；已提取工件 coverage 必须完整，unresolved artifacts/unassigned domains 和真实 source/member failure 必须为 0，36 个合法空成员必须保留。不同地图之间的知识状态退化保留为 unknown；同一源图/快照的 Parser 或采集退化仍拒绝。原地图覆盖仍为 false，Unknown 与 review issues 保留，禁止为发布把它们改为完整覆盖。

## 本次最小功能解冻与重新冻结

成品实测发现：有当前 Snapshot Identity 的内置基座按隐私要求剥离原图后，比较入口读取“内置数据基座”原图占位字段而发生 ENOENT，正式功能不可用。按本文件允许的可复现 Bug 条款，只修正 Comparison 原图核对入口：仅 dataRole=baseline、repositoryFilePath=null、filePath=内置数据基座 且快照来源/规则身份匹配的基座允许使用已核验工件；记录原图不可用说明，仍不宣称原地图覆盖。普通用户地图原图缺失/篡改继续拒绝，正反向测试通过。

该最小修复会改变 adapter 身份，因此重新提取三个隔离样本、重新核验完整 Gold/Worker/cache/reverse/backup；没有给旧快照改身份标签。新增一项回归，正式 TypeScript 数量从 548 增至 549。原底层恢复点和旧身份验收轨迹继续保留。功能修复验收通过后按相同边界重新冻结，UI 阶段仍禁止顺手修改底层。

冻结解析器实际解析在深层 Windows 工件目录发生长路径失败。仅修正 MapArtifactRunner 的冻结进程参数：Windows 使用扩展路径，源码 Python 模式保留原调用。普通解析和 coverage-only 均覆盖；真实冻结解析、比较、备份恢复与正式全量回归再次通过。解析算法/规则、Snapshot 身份及已通过的当前 Gold 保持不变。

最终成品验收的基座来源清单检查使用重定位后的隔离目录，修正验收脚本的旧路径引用。底层实现与规则身份保持不变，完整 Python 531/531、TypeScript 549/549 与构建再次通过。

分享数据库副本虽然已匿名化并删除个人历史，SQLite 未使用页面仍保留旧路径。修复仅对发布副本执行 VACUUM 后再截断 WAL；已有回归关闭 secure_delete 并检查整个 DB 文件字节，修复前 FAIL、修复后 PASS。正式 DB 与正式地图不改写，底层规则身份不受该发布副本处理影响。

最终发布工具按标准文件 URI 编码只读数据库路径，兼容 Windows 扩展路径。工具目录计入 Parser 内容摘要，按新摘要重新生成三个隔离样本并重验 Gold/Worker/cache/reverse/backup，旧快照与收据保留。Parser 运行源码和比较逻辑未改，完整 Python 531/531、TypeScript 549/549 与构建再次通过；按同样的最小功能解冻边界重新冻结。
