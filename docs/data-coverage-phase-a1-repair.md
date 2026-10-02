# Data Coverage Phase A1 Repair

本轮 A1 Gate：**PASS（12 / 12）**。A1-01 ～ A1-07 按序完成；新增来源清单、持久 Raw Evidence 和 Processing Result 旁路账本。未实施 A2/A3，未修改 Common Fact/Comparison 业务规则，未提交、推送或制作正式分享包。

验收日期：2026-10-02。机器报告：[docs/data-coverage-phase-a1-repair.json](<data-coverage-phase-a1-repair.json>)。报告中的 PASS 指本轮 A1 门禁；项目全量 Python 测试并非全绿，见第 6 节。

## 1. 完成范围与阶段

| 任务 | 状态 | 实际结果 |
| --- | --- | --- |
| A1-01 契约与账本基础 | DONE | schemaVersion=1；独立 runId、三类记录、JSON/JSONL、严格引用校验。 |
| A1-02 来源接收记录 | DONE | 接收副本独立保存；登记失败/回滚和 Parser 启动失败仍有根来源。 |
| A1-03 MPQ 来源清单 | DONE | 枚举活跃 hash slot；缺 listfile、未知名称、加密/读取失败、未分类区域有账。 |
| A1-04 原始证据持久化 | DONE | source 字节区间引用与 blobs SHA；清洗后文件标为 derived；原字节不引用 working。 |
| A1-05 Processing Result 与吞异常点诊断 | DONE | 已登记调用有结果；W3A/SLK/W3I/CSV/脚本异常留存；内部未观察范围明确标记。 |
| A1-06 生命周期、缓存、中断、发布与回滚 | DONE | 缓存独立补账；legacy_missing；新 run 重试；coverage 不进入业务替换删除；备份恢复验证。 |
| A1-07 独立 Parser 与回归验收 | DONE | 冻结 Parser 完整/来源补账/损坏输入；Phase 1、Known-Good、Worker、build 均完成。 |

现有链仍为地图 → 原 Parser → 业务工件/Common Fact → 现有 Comparison。新增支路从接收、MPQ 发现、输入读取、已登记 Parser 调用和工件发布边界收集证据。塔、技能、怪物、宠物识别规则与玩法统计未重写。

## 2. 实际修改文件

工作区进入本轮时已有大量未提交 Phase 1 等修改。下表仅列本轮修改/新增；未把既有 Comparison 文件、正式数据或历史修改算成本轮成果。机器报告保存可获得的施工前 SHA 与当前 SHA，施工前副本随验收归档保留。

| 文件/目录 | 本轮作用 |
| --- | --- |
| [tools/coverage_ledger.py](<../tools/coverage_ledger.py>) | 新增 A1 契约、运行账本、内容散列、诊断、校验及中断恢复；不生成业务事实。 |
| [tools/build_source_inventory.py](<../tools/build_source_inventory.py>) | 新增 MPQ 哈希表/块表来源枚举、未知名称、读取失败和未分类区域登记。 |
| [tools/build_coverage_evidence.py](<../tools/build_coverage_evidence.py>) | 新增字节保真文本、持久派生证据及旧缓存仅补来源账本入口。 |
| [tools/analyze_w3x.py](<../tools/analyze_w3x.py>) | 增加解包诊断与边界/解压大小保护；保留正常地图既有解包结果。 |
| [tools/import_map_version.py](<../tools/import_map_version.py>) | 给已确认 W3A/SLK/W3I 吞异常点增加旁路诊断。 |
| [tools/extract_tower_profiles.py](<../tools/extract_tower_profiles.py>) | 给 SLK/W3A 输入失败增加旁路证据及结果；不改识别规则。 |
| [tools/build_raw_evidence_layer.py](<../tools/build_raw_evidence_layer.py>) | 缺 CSV 与元数据损坏不再只表现为空；将既有派生证据归档进 A1。 |
| [tools/build_script_index.py](<../tools/build_script_index.py>) | 缺脚本来源有 not_attempted 记录。 |
| [tools/parse_registered_map.py](<../tools/parse_registered_map.py>) | 外围 A1 接入、独立 coverage-only、工具调用结果、发布/回滚保护 coverage。 |
| [src/modules/maps/services/coverage-ledger-service.ts](<../src/modules/maps/services/coverage-ledger-service.ts>) | 新增接收记录、共享原字节留存、根来源与 Parser 进程边界账本。 |
| [src/modules/maps/services/map-file-service.ts](<../src/modules/maps/services/map-file-service.ts>) | 接收/登记前留存，登记回滚保留接收失败记录。 |
| [src/modules/maps/services/map-artifact-runner.ts](<../src/modules/maps/services/map-artifact-runner.ts>) | 启动 Parser 前确保根来源；可仅补 A1；启动失败有进程结果。 |
| [src/modules/maps/services/map-artifact-service.ts](<../src/modules/maps/services/map-artifact-service.ts>) | 业务缓存命中时独立补 A1，不强制业务重解析。 |
| [src/modules/maps/types/map-artifact.ts](<../src/modules/maps/types/map-artifact.ts>) | 增加可选 ensureCoverage Runner 能力。 |
| [scripts/build-map-parser.ps1](<../scripts/build-map-parser.ps1>) | 独立 Parser 显式收集新增 Python 模块。 |
| [tests/test_coverage_ledger.py](<../tests/test_coverage_ledger.py>) | 新增 16 项 A1 字节、来源、失败、安全、缓存、发布、中断测试。 |
| [tests/test_parse_registered_map.py](<../tests/test_parse_registered_map.py>) | 失败路径验收改为无业务工件但必须保留 coverage，不再要求目录全空。 |
| [src/modules/maps/services/__tests__/coverage-ledger-service.test.ts](<../src/modules/maps/services/__tests__/coverage-ledger-service.test.ts>) | 新增 5 项接收/跨语言/启动失败/真实 BackupService 测试。 |
| [src/modules/maps/services/__tests__/map-artifact-runner.test.ts](<../src/modules/maps/services/__tests__/map-artifact-runner.test.ts>) | 旧 Runner 单测隔离新增旁路文件边界，账本由专用集成测试验收。 |
| [src/modules/maps/services/__tests__/map-artifact-service.test.ts](<../src/modules/maps/services/__tests__/map-artifact-service.test.ts>) | 验证缓存只调用 ensureCoverage，不调用业务 run。 |
| [scripts/analysis/validate-data-coverage-a1.py](<../scripts/analysis/validate-data-coverage-a1.py>) | 三份隔离地图有/无 A1 对照；正式 DB 只读。 |
| [scripts/analysis/refresh-data-coverage-a1.py](<../scripts/analysis/refresh-data-coverage-a1.py>) | 构建身份变化后只更新本轮隔离样本，验证事实与缓存。 |
| [docs/data-coverage-phase-a1-repair.md](<data-coverage-phase-a1-repair.md>) | 本轮人工审核报告。 |
| [docs/data-coverage-phase-a1-repair.json](<data-coverage-phase-a1-repair.json>) | 本轮机器可读门禁报告。 |
| docs/audits/data-coverage-phase-a1/（本地审计工件，未提交；retained in local CAS：`docs/audits/data-coverage-phase-a1`） | 本轮日志、结果、完整性证明及账本样例的可读副本。 |

## 3. 工件与处理约定

每个地图目录使用 `artifacts/coverage/manifest.json`，其 `runs/<runId>/` 保存 `manifest.json`、`source_inventory.json`、`evidence.jsonl`、`processing_results.jsonl`、`diagnostics.jsonl`、`validation.json`、`blobs/`、`text/`、`legacy_evidence/`。普通 JSON / JSONL，无新增压缩格式。

Source Inventory 包含 snapshotId、memberId、sourceName、sourceKind、archiveLocator、discoveryStatus、readStatus、hash、诊断及证据关联。MPQ 以活跃 hash slot/块定位登记，不以已知文件名作为发现边界；未知名称保留 `null` 与哈希定位，整个根文件及未分类字节区域均可追溯。

Raw Evidence 包含 evidenceId、source、location、rawBytesRef、rawHash、parserIdentity、parseStatus、diagnosticIds。引用使用地图相对路径及字节区间；原储存字节优先引用 `source/`，解码字节保存在 run 的 `blobs/`，文本表示保存在 `text/`，清洗后的旧 CSV/JSON/索引复制到 `legacy_evidence/` 并标记 `derived_evidence`。文本解码失败使用可逆字节表示，不覆盖原字节。登记前接收记录位于地图库 `.coverage-intake/`，共享内容散列副本独立于登记回滚；这是确保接收失败可恢复的一次额外留存。

Processing Result 包含 attemptId、runId、stage、processorId、parserIdentity、status、reasonCode、inputEvidenceIds、outputRefs、outputCount、diagnosticIds、observationScope。`success + outputCount=0` 是合法空；`parse_failed`、`read_failed`、`unsupported`、`not_attempted`、`outcome_unobserved`、`interrupted` 分别保存。started 与终态是同一 attemptId 的不同事件，不是两次尝试。

已确认吞异常辅助入口保留旧业务返回形状以保护既有行为，同时增加失败结果与诊断。下游账本因此不会把这些回退空值当作已成功解释。外层 success 只证明该调用结束；未逐项观察的子模块内部留 `outcome_unobserved`，不宣称全部结构已经处理。

缓存分别维护：业务缓存可复用，A1 缺失时 `--coverage-only` 只补来源/字节账本。旧工件的历史处理记 `legacy_missing`，新发现来源证据只代表本次读取。重试用新 runId；原 started 日志与截断尾部不改写，恢复写独立 `recovery.json`。业务发布/回滚排除 `coverage/`，失败运行也不删除。

## 4. A1 门禁与故障注入

| 条件 | 要求 | 结果 | 证据 |
| --- | --- | --- | --- |
| 1 | 每个收到地图都有根来源 | PASS | 接收、登记回滚、缺源与启动失败测试 |
| 2 | 可发现成员都有来源账本 | PASS | hash/block 枚举及真实 inventory 校验 |
| 3 | 缺 listfile/未知名/读取失败不静默 | PASS | 合成 MPQ 故障与真实 36 个失败成员留存 |
| 4 | 原字节可恢复、验 SHA、不依赖 TEMP | PASS | 原字节引用、三份真实及冻结 run validation |
| 5 | 派生与原字节明确区分 | PASS | stored_bytes/decoded_bytes/decoded_text/derived_evidence |
| 6 | 已登记处理尝试均有结果 | PASS | 终态校验、中断恢复、新 run 重试 |
| 7 | 已确认吞异常入口不只返回空 | PASS | SLK/W3A/W3I/CSV/缺脚本的旁路诊断 |
| 8 | 合法空/不支持/未尝试/不可观察区分 | PASS | 状态契约及专用验收 |
| 9 | Processing Result 不夸大范围 | PASS | observationScope；内部未观测 outcome_unobserved |
| 10 | 缓存/重试/发布/回滚/备份保护 Ledger | PASS | 独立缓存、故障发布、真实备份恢复、生命周期测试 |
| 11 | 独立 Parser 可生成并读取 Ledger | PASS | 冻结环境完整、coverage-only 与损坏样本 |
| 12 | Comparison Phase 1 无业务回归 | PASS | 38 文件 266 项 TS；123 项 Python 定向；历史/候选/冻结比较门禁；build |

| 验收案例 | 结果 | 实际执行证据 | 观察结果 / 禁止行为 |
| --- | --- | --- | --- |
| 1. 正常地图 | PASS | test_normal_and_no_listfile；三份真实隔离地图 | 每个已发现 hash slot 有成员记录、证据 SHA 与处理结果；不声称全部机制已解释。 |
| 2. 没有 listfile | PASS | test_normal_and_no_listfile | 仍遍历 hash/block table；未知名称使用 locator 身份，不把不存在 listfile 当作全图没有未知。 |
| 3. 成员无法读取/解密 | PASS | test_oversized_and_failed_read；test_unknown_encrypted_and_unattempted_member | read_failed/unsupported + 原储存字节 + 诊断；禁止成员消失。 |
| 4. 损坏地图 | PASS | test_damaged_map_root_survives；standalone-damaged-final | 根来源 1、证据 1、处理记录 14；冻结 Parser 退出 1，运行 failed。 |
| 5. Parser 内部异常 | PASS | test_confirmed_swallowed_parser_failures；test_outer_success_never_overwrites_swallowed_inner_failure | 旧业务回退表示保留，但 parse_failed 同步留存；外层 success 不覆盖内层失败。 |
| 6. 合法空结果 | PASS | test_bytes_roundtrip_and_legal_empty | success + outputCount=0；与 parse_failed/not_attempted 区分。 |
| 7. 中断恢复 | PASS | test_interruption_and_truncated_tail；test_retry_preserves_interrupted_run_and_uses_new_identity | 未结束 started -> recovery interrupted；新 runId；旧日志不覆盖。 |
| 8. 原始字节完整性 | PASS | test_bytes_roundtrip_and_legal_empty；test_named_member_requires_exact_input_bytes；所有真实/冻结 run 校验 | 字节还原与 SHA 一致；同名不同语言成员不能假借另一个输入证据。 |
| 9. 未尝试处理来源 | PASS | test_unknown_encrypted_and_unattempted_member | not_attempted 与 outcome_unobserved 不伪装 success。 |
| 10. 旧工件与缓存 | PASS | test_legacy_cache_only_and_retry；map-artifact-service.test.ts；三个真实样本缓存 | 只补 A1，业务 bytes 不改；历史处理 legacy_missing，缓存命中不伪造当年成功。 |
| 11. 发布失败与回滚 | PASS | test_publish_failure_rollback_preserves_ledger | 故障注入失败后旧业务树恢复；失败与成功发布都保留 coverage。 |
| 12. 独立 Parser 及备份恢复 | PASS | 冻结完整/来源补账/损坏样本；coverage-ledger-service.test.ts；real-backup-final-results.json | 独立进程生成/读取有效 Ledger；真实 V9.0.1 副本经 BackupService 恢复全部引用。 |
| 13. 路径穿越 | PASS | test_path_traversal_bounds_and_disk_failure | ../ 越界引用拒绝；不读写范围外来源。 |
| 14. 字节引用越界 | PASS | test_path_traversal_bounds_and_disk_failure | 引用长度超过文件大小拒绝；不伪造证据。 |
| 15. 超大解压声明 | PASS | test_oversized_and_failed_read | 300 MiB 声明超过 256 MiB 限制；unsupported，保留储存字节，不分配超大解压结果。 |
| 16. 磁盘写入失败 | PASS | test_path_traversal_bounds_and_disk_failure | 注入 fsync OSError；抛出 LedgerWriteError，不返回空结果/成功工件。 |
| 17. JSONL 尾部截断 | PASS | test_interruption_and_truncated_tail | 保留原损坏日志；recovery 记录错误行，validation=false，禁止缓存复用。 |

磁盘不可写时明确抛出并停止成功路径，不转成空结果。物理介质持续不可写时无法保证新增诊断仍能持久写入；已经留存的接收/根记录不删除，不把这种运行当作成功 Ledger。JSONL 损坏也必须校验失败，不能静默修剪后声称有效。

## 5. 真实地图、性能与存储

只在隔离工作区解析 V8.8.2（已知正常）、V9.0.1 和 V9.0.2 candidate，未批量重解析历史。以相同业务代码关闭旁路的隔离工件为对照，再启用 A1 验证身份、领域值和归一化业务内容。

| 样本 | 无 Ledger 基线 | A1 | 时间增量 | 业务缓存 | 单次完整 Ledger | 成员 / 证据 / Processing 行 | 结果 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| V8.8.2 | 103.39s | 144.15s | +40.76s | 3.34s | 206.16 MiB | 1680 / 1748 / 532 | PASS |
| V9.0.1 | 123.32s | 172.44s | +49.12s | 3.22s | 208.77 MiB | 1719 / 1803 / 580 | PASS |
| V9.0.2 | 132.71s | 173.81s | +41.10s | 3.25s | 208.40 MiB | 1719 / 1803 / 580 | PASS |

这是本机单次观察；最终身份刷新部分样本并行执行，存在调度/文件系统缓存影响，不作为稳定性能基准。存储为最新完整 run 的实际文件字节，不含已有 W3X；接收共享副本和旧运行另计。三个地图累计保留的覆盖账本分别为 412.33 / 417.54 / 416.80 MiB。较大的新增存储主要是完整保留已有派生证据，不做清洗或丢弃来降低数字。

| 样例 | 完整 runId | 未知名称 | Diagnostic 行 | Evidence 类型计数 |
| --- | --- | --- | --- | --- |
| known-normal | `f8081fc0cbeb491792e6cbad448e64b7` | 37 | 97 | {"stored_bytes": 90, "decoded_bytes": 51, "decoded_text": 17, "derived_evidence": 1590} |
| v901 | `329c8bb4b717433d8d6c89bf5b13694a` | 53 | 97 | {"stored_bytes": 106, "decoded_bytes": 67, "decoded_text": 17, "derived_evidence": 1613} |
| v902 | `fed3e4b101cd471796aafd7569facbe4` | 53 | 97 | {"stored_bytes": 106, "decoded_bytes": 67, "decoded_text": 17, "derived_evidence": 1613} |

V8.8.2 有 87 个归档成员，V9.0.1/candidate 各 103 个；另有根文件、2 个未分类区域及既有派生证据。每份实际地图保留 36 个成员 `read_failed`，均有来源/字节与诊断。Processing 行中同时包含内层失败和汇总结果，不把行数当作独立故障数或“地图坏了”的判定。

三份地图事实 ID、领域事实及归一化业务工件一致，缓存命中时业务工件散列不变。跨进程字典输出顺序导致 2 个已有 `comparable=false` 的 `artifact.sha256` 字段字节散列不同，已核对 JSON 值与 comparableSha256 一致，未伪称全部工件逐字节相等。实际源码 Parser 与冻结 Parser 对同一 V9.0.1 比较：原始/语义/玩法/塔变化均为 0，身份均 verified，coverage regression 为 0。

独立 Parser 最终可执行文件 SHA：`5534df9b14414f62639f3c506e48c7c51335bdba0ba828759820767839a5b885`。完整解析 165.82s，成员 1719、证据 1803、Processing 580，身份与源码版一致；coverage-only 2.64s，成员 106、证据 190、Processing 338；损坏样本退出 1、failed，根证据仍有效。独立构建最初相对 WorkspacePath 调用失败，改用绝对路径后的最终构建与上述执行均通过，未把失败构建计为通过。

真实 V9.0.1 副本使用现有 BackupService 创建、校验、预恢复和正式应用隔离恢复：3608 个文件，494259819 字节，38.81s；恢复后原字节/全部 Ledger 引用校验通过。使用新建隔离 SQLite，不使用正式 DB 进行写操作。

## 6. 测试与 Phase 1 回归

- A1 Python：16 / 16。额外明确验证缺源接收、外层成功保留内层失败、中断重试保留旧 run。
- Python 定向回归：123 / 123，覆盖 A1、Comparison Phase 1 契约、Snapshot Identity、解析/证据/发布、Storage Lifecycle、怪物/宠物相关路径。与 16 项 A1 有重叠，不相加宣称总数。
- A1 相关 TypeScript：4 文件、33 / 33；属于下面的定向范围。
- Comparison / Worker / Maps / Backup：38 文件、266 / 266，涵盖 knowledgeState、sourcePresence、lineage、coverage regression、provenance/technical 隔离、formula direction/fail-closed 和 worker identity transport。
- 应用 `npm run build`：PASS；独立 Parser 构建和实际运行：PASS。
- 实际 Phase 1 门禁：17 相邻对 + 2 跨版本对，38 个方向；issues=[]；Known-Good legacySemanticChanges=726，复跑相等，gold source 演进校验通过。
- V9.0.1 → candidate：legacy 88、玩法 75、投影 9、provenance 2、knowledge events 5；现有 4 个 coverage regression 保留为 unknown direction。旧玩法统计没有被 A1 改写；candidate 两侧身份 verified。

额外执行项目全量 Python 测试 433 项，结果 **FAIL：5 failures + 3 errors**。其中 3 个技能人工确认测试用施工前 tools 副本复现同样失败；4 个样式契约问题涉及本轮未改的缺失/不符样式；1 个桌面启动测试由 CScript Access is denied 失败。本轮不修复这些范围外问题，也不把全量测试报告为通过。A1 必需定向契约及真实 Phase 1 门禁均通过，因此 A1 Gate 不以这些既有范围外问题冒充回归。

原始日志与结果：docs/audits/data-coverage-phase-a1/（本地审计工件，未提交；retained in local CAS：`docs/audits/data-coverage-phase-a1`）。关键文件为 python-a1-final.log、python-targeted-final.log、vitest-targeted-final.log、phase1-gate-final.log、parser-build-final.log、build-final.log、python-tests.log、python-baseline-repro.log、real-map-results.json、standalone-full-results.json、real-backup-final-results.json。

## 7. 正式 DB / W3X 完整性与留存

施工前/收尾对 44 个正式 DB、地图源和外部 candidate 文件逐项 SHA-256 比较，**44 / 44 不变**。完整路径及前后散列见 docs/audits/data-coverage-phase-a1/official-integrity-results.json（本地审计工件，未提交；retained in local CAS：`docs/audits/data-coverage-phase-a1/official-integrity-results.json`）。正式 DB 前后均为 `4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。

V9.0.1 SHA：`6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938`；candidate SHA：`5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417`。真实验证只改隔离副本。Parser 源文件新增造成 parserBuildSha256 按原契约改变，隔离快照以新身份生成；未冒用旧构建身份、未改写历史事实身份。

可读日志、门禁结果、原始完整性清单及三个 Ledger JSON/JSONL 样例复制在 audit 目录。样例是查看副本，其 rawBytesRef 仍按原地图目录解析，不能把 audit 副本误当可独立恢复的原字节包。完整隔离来源、blobs、旧 run、冻结 Parser 和备份使用项目已有 Storage Lifecycle/HistoryStore 留存为内部验收里程碑 `data-coverage-a1-review-20261002` / snapshot `data-coverage-a1-validation-20261002`；收尾记录见 audit 的 lifecycle-retention.json。它是本轮验证工件归档，不是正式分享包，A1 活跃账本仍使用普通 JSON/JSONL。

首次归档被既有 HistoryStore 的 Windows 普通长路径属性读取限制阻止，文件未丢失、工作区未删除。最终归档调用在独立验证脚本中给 HistoryStore 提供 Windows 扩展路径名称，保留原来的来源边界、reparse、SHA、晋升与删除保护。没有修改生产 HistoryStore 或 Parser 身份；初次失败日志也保留。这个既有工具的普通长路径限制仍应在未来单独处理，不能声称本轮已修复它。

最终归档成功并通过既有 SHA 校验后才退役临时工作区：30,120 个文件、逻辑字节 4,349,094,489，引用去重对象实际文件字节 254,608,818。这里包含隔离对照工件、保留运行、冻结 Parser 和备份，不是生产单次 Ledger 成本。里程碑索引：data-coverage-a1-review-20261002.json（本地审计工件，未提交；retained in local CAS：`.packaging/milestones/data-coverage-a1-review-20261002.json`）。

## 8. 尚未解决与停止点

本轮只证明来源与已登记处理边界可追溯。未知 JASS、调用关系、绑定与未解释结构仍存在；`originalMapCoverageComplete=false` 保持不变。未知事实/覆盖缺口尚未接入 Common Fact，未增加 Comparison Event，也未增加 Buff/物品/经济解释器。A1 为后续审查保留数据，不能把持久账本等同于完整玩法理解。

每次完整运行约 206–209 MiB，旧 run 不覆盖；后续优化必须保留证据完整性。全量 Python 的范围外 8 项问题仍未解决。跨进程 2 个非比较用工件字节散列存在排序差异，已验证不产生玩法变化。

**A1 Gate：PASS。到此停止，等待下一轮审核；不进入 A2。**


公开视图说明：只调整路径与工件引用。原始报告 SHA-256：`db6f9799f89aa06fcb99a4288ac421e8c6913f55534cd1f78d51c1c3e4f17841`；原件字节数：23702。原件保存在本地 CAS `github-checkpoint-original-reports-20261003`，不随源码提交；Gate、计数、SHA 和失败历史保留。
