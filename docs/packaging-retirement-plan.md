# .packaging 退役与保留计划

审计日期：2026-09-29  
范围：只读依赖与历史价值审计。未删除、移动、改名、压缩或覆盖任何文件；未修改业务代码、数据库、app_data、地图、主题或 release；未运行地图解析、项目构建或测试。

## 结论摘要

- 当前应用运行代码不读取 .packaging。主程序依赖的数据库与地图资料位于 app_data/database 和 app_data/maps；README 的“数据位置”部分也按此说明。
- .packaging 仍是构建、打包、一次性核验与测试的工作区约定：发布脚本会在这里新建产物，历史复核脚本可能显式读取特定基线。它不是当前应用启动所需的数据目录。
- 不能直接移除 .packaging 根目录：tests/test_skill_mechanisms.py:214-225 把它作为 Python 临时目录的父路径。可以在以后清理其内容后保留空根目录。
- 上轮完整空间报告的数据复用如下：18,445,503,263 字节；60 个一级子目录、90 个一级文件。没有重新扫描 18 GB，也没有重新计算全量 SHA-256。
- 三个 release ZIP 做了只读 CRC 与目录清单检查。release-transfer 的分片拼接 SHA 和 v1.0.21 两个同内容 ZIP 的 SHA 结论复用上轮报告，不在本轮重算。
- 仅按本报告列出的、非历史快照类候选，预计经用户批准后可释放 2,572,469,696 字节，约 2.572 GB；其中 v1.0.22 解压目录的 497,777,035 B 候选以继续保留其 ZIP 为前提。另有约 10.790 GB 的整轮快照/旧包可能退役，但需先确认要保留的历史里程碑并把现有审计文档纳入 Git 或独立备份。
- 当前不删除任何内容。

## 一、运行与工具依赖

### A. .packaging 是否为当前运行必须目录

**不是当前应用运行必需目录。** 在 src 的应用运行代码（TypeScript/TSX）中没有发现 .packaging 路径引用。应用数据库、地图仓库与地图解析结果使用 app_data 下的正式位置。数据库恢复工具也要求调用者显式提供备份路径，默认安全副本写到 app_data/backups，而不是从 .packaging 自动选取备份。

**但 .packaging 是本地工程工具约定。** 它承担构建临时目录、发行输出、历史阶段暂存和少数复核脚本的输入位置。删除历史子目录通常不影响已运行的应用；会影响硬编码该目录的专项复核脚本，或清掉其可复用工作副本。

### B. 真实代码与配置引用

| 文件与位置 | 读取/写入关系 | 对退役的影响 |
|---|---|---|
| scripts/build-map-parser.ps1:5-13, 49-100 | 从 config/map-parser.json、tools/ 当前源码构建；在 .packaging/parser-build、spec、parser-runtime-tools、parser-dist 写入 PyInstaller 中间物与解析器。 | 这些是源码可重建产物。常规朋友版发布会先重新构建解析器，不需要历史 parser-dist。 |
| scripts/package-friends-release.ps1:3, 24-36, 39-49, 72-86, 88-113, 226-229 | 默认把发行包输出到 .packaging/release；从当前源码重建解析器、从当前 dist 和 app_data 组装新目录，随后将刚组装的目录传给 PackagedApp 门禁。 | 这是当前发布流程的输出位置，不表示旧 release 快照是输入依赖。该流程会对同版本的目标目录/ZIP 重建。 |
| scripts/package-internal-preview.ps1:2, 7-15 | 默认写 .packaging/portable，读取 parser-dist/green-circle-parser。 | 手动内部预览需要先有解析器产物；可运行 build-map-parser.ps1 重建。 |
| scripts/release-gate.ps1:16-17, 206-222 | 将门禁报告和项目数据报告写入 .packaging/gate-reports、.packaging/audits/project-data；PackagedApp 阶段要求并显式传入 PackagedRoot。 | 门禁结果可重新生成。标准朋友版流程传入刚组装的目录，不需要旧解压版。 |
| scripts/cleanup-project-artifacts.ps1:116-170 | 预览/执行清理时扫描 .packaging，列出解析器临时物与过期分享包。 | 这是清理工具本身，不是程序运行依赖。本轮没有调用它。实际清理仍须按本报告的整目录边界和保留策略做。 |
| scripts/analysis/verify-packaged-add-and-compare.ts:21-35, 38-54 | 若未设置 GREEN_CIRCLE_PACKAGED_ROOT，则从 .packaging/release 找最近的 Windows-x64 解压目录；之后读取其 parser、seed-app-data。 | 独立手动调用此脚本时需要该目录。release-gate 的 PackagedApp 阶段会设置该变量；正式打包脚本传入新目录。 |
| tools/verify_release_evidence_gate.py:270-273 | 默认读取 .packaging/audits/project-data/project_data_completeness.json。 | 需要先由门禁生成此报告；不是读取历史快照。 |
| tools/reparse_history.py:20-24 | 只验证传入的 stage 是 .packaging 的子目录，防止 stage 指向 app_data 或正式根目录。 | 这是输出路径保护。它不要求保留既有历史子目录，但要求调用者仍将新 stage 放在约定根目录下。 |
| tests/test_skill_mechanisms.py:214-225 | 测试拒绝非法 stage，并把 TemporaryDirectory 的父目录设为项目根下的 .packaging。 | 保留空的 .packaging 根目录，否则这项测试会因父路径不存在而失败。 |
| scripts/__tests__/cleanup-project-artifacts.test.ts:29-36, 83-122 | 在测试临时项目内创建 .packaging 假目录，核对清理规则。 | 测试依赖规则，不依赖本机 .packaging 的历史内容。 |
| scripts/analysis/verify-latest-five-supplement.py:74-76 | 读取项目根下 .packaging/latest-five-untouched-before.json 作为旧态基线。 | 该根级 JSON 仍被脚本直接引用；保留文件，除非未来把基线迁入受版本控制的位置并同步改脚本。 |
| scripts/analysis/review-latest-five-ui.mjs:11-14, 28 | 新预览输出写入 latest-five-ui-时间戳目录；启动入口硬编码为 .packaging/comparison-selection-check/entry.mjs。 | comparison-selection-check 不是应用运行依赖，但删掉后这项专项复核需重建入口或调整脚本路径。 |
| scripts/analysis/complete-registered-data.py:14-15；refresh-mammoth-damage.py:16-17；refresh-common-fact-contexts.py:14-16；refresh-monster-release-data.py:13-15；report-data-completion.py:10-14 | 各自把运行结果写进 verified-tower-damage-50、mammoth-damage-49、common-fact-contexts-48、monster-release-47、data-completion-2026-09-11。输入来自当前工具代码与 app_data，目录是输出目标。 | 这些是一次性历史施工脚本，不会让应用运行时读取这些历史目录；复跑可重建当前结果，但不能声称逐字节复现旧历史。 |
| tsconfig.electron.json:27 | 将 scripts/analysis/verify-packaged-add-and-compare.ts 纳入 Electron TypeScript 配置。 | 是编译配置引用，不是运行时路径引用。 |
| scripts/migration/restore-database-backup.ts:6-32 | 要求 --backup 显式指定源；恢复目标是 app_data/database/green-circle.db，恢复前安全副本写入 app_data/backups。 | 不会自动扫描 .packaging。不要因此删除 .packaging 内被选中的历史回滚基线；应用恢复逻辑与历史审计留存是两件事。 |

文档/示例中的非运行引用：

- src/modules/comparison/README.md:18 把 .packaging/audits/common-fact-backfill.json 当作人工执行命令的输出位置。
- scripts/assets/growth-model-cards/README.md:14-24 将 .packaging/growth-model-cards、.packaging/hero-model-cards 用作生成中间目录，最终模型图输出到 src/assets。
- tools/audit_uncertainty_source_resolution.py:278 内嵌一条带 .packaging stage 参数的复现命令文本。
- docs/audits/common-fact-layer-closeout.md:32, 42, 48 记录 mechanism-closeout-p42 的通过结果与 formal-backup 路径。
- docs/audits/project-data-2026-09-08/latest-five-supplement.md:31, 36 记录 latest-five-supplement-verified-20260909 的回滚目录及复核命令。
- 文档说明和历史日志证明当时如何施工/发布，不等于当前程序会读取它们。

### C. 分类答复

A. **当前运行必须目录：否。** 当前 app 的业务运行没有 .packaging 路径引用。  
B. **当前运行子目录：无。** 构建与专项验证会临时读写某些子目录；清单见上表。  
C. **历史施工快照：** v901-semantic-history-52、history-v43-v882、mechanism-closeout-p42、latest-five-supplement-verified-20260909 等里程碑和多轮 before/after 目录。  
D. **发布备份：** .packaging/release 中的 ZIP、解压运行目录、校验文件，以及 release-transfer 分片。只有 v1.0.21 的正式发布状态在本地材料中明确。  
E. **临时预览/测试环境：** ui-refinement、latest-five-ui-*、comparison-filters-*、comparison-selection-check、catalog-visual-check-20260904、catalog-captures、model-alpha-*、model-card-trial、comparison-hierarchy 等。

## 二、指定的大目录分类

体积沿用 docs/packaging-size-audit.md 中的上轮精确目录账本。本表分类按目录整体，不按相同 SHA 文件零散拆除。

| 一级目录 | 字节 | 分类 | 判定依据与处置 |
|---|---:|---|---|
| v901-semantic-history-52 | 1,907,935,090 | KEEP ONE MILESTONE | 保存 V9.0.1 最终语义阶段、重解析清单、staged.db 与正式替换前备份。docs/audits/v901-semantic-integrity 有最终业务差异结论；保留这一轮作为 V9.0.1 唯一完整历史节点。 |
| verified-tower-damage-50 | 1,787,771,155 | REBUILDABLE | 完整 before/after 地图树；脚本从当前 app_data 生成结果。小型 verified-tower-damage-audit 与 verified-tower-project-audit 单独保留。删除整轮前先将文档/人工核对结论纳入 Git 或备份。 |
| mammoth-damage-49 | 1,786,663,202 | REBUILDABLE | 解析前后全地图快照；当前工具与 app_data 可重新生成现态。保留小型 mammoth-data-audit 和 docs/screenshots 中的猛犸核验截图；整轮删除前先检查报告已归档。 |
| common-fact-contexts-48 | 1,783,492,461 | REBUILDABLE | 后续已进入当前正式地图资料和 V9.0.1 语义结果；refresh-common-fact-contexts.py 把它当输出目录。四层架构正式里程碑选择 mechanism-closeout-p42，避免保留两套全地图树。 |
| monster-release-47 | 1,780,991,219 | OLD RELEASE | 这是发行阶段的多地图解析快照，不是应用运行数据，也不是 .packaging/release 中的成品。v1.0.21 正式 ZIP 本身留存；整轮快照可能退役，但先核对 docs/audits/release-v1.0.21.json 和正式 ZIP。 |
| monster-rules-46 | 1,740,338,420 | REBUILDABLE | 规则变更进入当前地图数据；docs/audits/monster-rules-2026-09-11 留有规则核对材料。保留最终审计结论，整轮地图快照可作为退役候选。 |
| history-v43-v882 | 1,679,419,401 | KEEP ONE MILESTONE | V8.8.x 历史正式基线，包含版本审计、公共事实发布材料、机制核验和 formal-backup。将此作为 V8.8.x 唯一完整快照。 |
| ui-refinement | 773,795,111 | TEMP | 含旧 Electron/runtime/app_data 预览副本和截图，不是应用数据源。当前 src 与 docs/screenshots 有正式页面材料。整目录可退役，不逐文件删截图/数据库；用户批准前保留。 |
| mechanism-closeout-p42 | 639,141,983 | KEEP ONE MILESTONE | 四层公共事实稳定后的正式基线。docs/audits/common-fact-layer-closeout.md 明确该轮完成 16 图正式替换并保留原资料 formal-backup；它是本项目选定的四层里程碑。 |
| latest-five-supplement-verified-20260909 | 513,467,428 | KEEP ONE MILESTONE | 最近五版正式补充结果，包含 formal-backup、publication 和 reparse-report。现有复核脚本可通过 --baseline-root 读取它；报告也把它列为已发布回滚点。 |
| v901-root-cause | 509,052,482 | REBUILDABLE | 根因定位前后的隔离 DB、地图与解析结果；最终修复结论已由 docs/audits/v901-identity-root-cause 和 v901-semantic-integrity 承接，最终完整节点保留 v901-semantic-history-52。 |
| data-completion-2026-09-11 | 409,410,701 | REBUILDABLE | before/after 修复快照；最终验证/变化报告已保存于 docs/audits/data-completion-2026-09-11，正式结果已进入 app_data。 |
| latest-five-supplement-final-20260908 | 268,443,362 | REBUILDABLE | 被 2026-09-09 的 verified 版本接替；不作为当前复核基线，保留 final verified 轮即可。 |
| release-transfer | 194,325,300 | TEMP | 93 个连续分片串联后的 SHA 与正式 v1.0.21 ZIP 一致；目录还含传输日志/计划。发布记录显示临时 GitHub 资产与工作流已清理；保留发布记录即可，整目录可退役。 |
| completeness-fix | 163,323,668 | REBUILDABLE | 数据完整性修复后的重复地图树；后续数据与核验结果已在 app_data 和 docs/audits/data-completion-2026-09-11。按整轮候选评估。 |
| audits | 132,149,043 | UNKNOWN | 包含 full-v881/v882 结果、生成 ACL 备份、修复脚本和数据库快照。当前尚未证明每份 ACL/审计证据均在 Git 或其他正式归档有副本；禁止删除。 |
| comparison-selection-check | 124,692,252 | TEMP | Electron 对比验收副本，不是 app runtime；但 review-latest-five-ui.mjs:28 硬编码其中的 entry.mjs。重建/改造该专项入口之前先保留。 |
| comparison-hierarchy | 1,043,185 | TEMP | 三张历史主题层级截图；当前正式 UI 截图在 docs/screenshots。没有代码读取它，空间小，作为低优先级整目录候选。 |

## 三、全部 60 个一级子目录分类

以下名称覆盖上轮账本中的全部一级目录；目录容量与文件数详见 docs/packaging-size-audit.md。各组一级目录体积合计与原账本一致；.packaging/release 是混合目录，内部发布物另按第四节拆分，因此不能把其整体大小和内部候选相加。

### KEEP

- release（1,754,689,470 字节）：混有正式 ZIP、待确认 ZIP、可重建解压目录和校验文件。保留目录中的 v1.0.21 正式 ZIP；不要整目录删除。

### KEEP ONE MILESTONE

- v901-semantic-history-52
- history-v43-v882
- mechanism-closeout-p42
- latest-five-supplement-verified-20260909
- mammoth-data-audit
- verified-tower-damage-audit
- verified-tower-project-audit
- latest-five-pet-check
- latest-five-pet-portraits

九个目录合计 4,744,705,727 字节。大体积节点各保留一轮；小型审计/宠物材料保留可追溯的核验结果。若之后确认某个小型目录内容已进入 docs/audits 并纳入 Git，再按整目录评估。

### REBUILDABLE

- verified-tower-damage-50
- mammoth-damage-49
- common-fact-contexts-48
- monster-rules-46
- v901-root-cause
- data-completion-2026-09-11
- latest-five-supplement-final-20260908
- completeness-fix
- target-field-v901
- parser-dist
- hero-model-cards
- growth-model-cards-v901
- growth-model-cards
- parser-build
- growth-model-render-v901
- parser-runtime-tools
- mechanism-closeout-release
- tower-portraits-v901
- growth-model-render-v901-hID1
- spec
- mechanism-closeout-final

二十一个目录合计 8,587,345,492 字节。REBUILDABLE 表示当前功能/当前数据可以从源代码、正式地图资料和构建脚本重新生成，不表示旧阶段逐字节历史可重现。大型历史树须先核对并保存唯一人工结论，不能仅据重复 SHA 删除。

### TEMP

- ui-refinement
- release-transfer
- comparison-selection-check
- latest-five-ui-1788898145180
- latest-five-ui-1788897625524
- latest-five-ui-1788897585817
- latest-five-ui-1788897540019
- latest-five-ui-1788897486107
- model-card-trial
- comparison-filters-1788935092846
- comparison-filters-1788934926289
- comparison-filters-1788934781379
- github-object-transfer
- catalog-visual-check-20260904
- model-alpha-before
- model-alpha-stage
- catalog-captures
- comparison-hierarchy
- screenshots
- latest-five-supplement-20260908
- standalone-closeout-final
- standalone-closeout
- standalone-closeout-p42
- uncertainty-resolution
- mechanism-closeout
- uncertainty-resolution-final

二十五个目录合计 1,433,533,951 字节。TEMP 代表预览/中间环境，不是自动删除授权。comparison-selection-check、screenshots 与部分旧截图仍有单独保留理由，见下一轮清单。

### OLD RELEASE

- monster-release-47（1,780,991,219 字节）：v1.0.21 发布施工阶段的多地图快照。它不是正式 ZIP；正式可交付包保存在 release 中。

### UNKNOWN

- audits
- gate-reports

两目录合计 133,869,762 字节。它们保留到逐份报告/ACL 备份映射完成。

### 一级目录统计

| 分类 | 目录数 | 一级目录合计 |
|---|---:|---:|
| KEEP（混合 release） | 1 | 1,754,689,470 B |
| KEEP ONE MILESTONE | 9 | 4,744,705,727 B |
| REBUILDABLE | 21 | 8,587,345,492 B |
| TEMP | 26 | 1,434,577,136 B |
| OLD RELEASE | 1 | 1,780,991,219 B |
| UNKNOWN | 2 | 133,869,762 B |
| 合计 | 60 | 18,436,178,806 B |

另有一级文件 90 项，合计 9,324,457 B。一级文件不作为本轮删除候选；特别保留 .packaging/latest-five-untouched-before.json，因为 verify-latest-five-supplement.py:74 直接读取它。其余 root-level 脚本、日志、manifest 和报告尚未逐个判定，先保留。

## 四、release 单独审查

本轮对三个版本 ZIP 做了只读归档完整性检查：每个 ZIP 的中央目录均可读，所有成员 CRC 均通过。v1.0.21 与 v1.0.22 的解压目录和 ZIP 成员路径/长度清单完全一致。这个比对证明 ZIP 本身可恢复其成员结构；没有重新逐文件计算 SHA，因此不声称当前解压目录每个文件字节都与 ZIP 完全相同。

| 版本 | Git 证据 | ZIP/解压检查 | 处理建议 |
|---|---|---|---|
| v1.0.20 | Git 有发布源码提交 b29f63c；当前没有 v1.0.20 tag，也没有本地发布记录能证明是否已对外分享。 | ZIP CRC 通过，447 个文件；没有对应解压目录。 | ZIP 178,007,880 B。分享/留档状态 UNKNOWN，先保留并请用户决定。 |
| v1.0.21 | v1.0.21 tag 存在并指向 dcfa015；.packaging/github-publication-v1.0.21.json 记有 GitHub 发布页、sourceCommit dcfa015、发布时间和正式 asset 名称。 | 官方英文名 ZIP CRC 通过，505 个文件、解压长度 488,411,188 B；解压目录 505 项的路径和长度完全匹配。 | 保留正式 asset：release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip。中文名 ZIP 与它 SHA 完全相同（复用上轮审计），只保留官方英文名即可。解压目录可从 ZIP 重建。 |
| v1.0.22 | 当前 HEAD/package.json 仍是 v1.0.21；工作区 package.json 有未提交的 1.0.22 版本号修改；未找到 v1.0.22 tag 或对应版本提交。 | ZIP CRC 通过，532 个文件；现有解压目录的路径/长度清单完全匹配。 | ZIP 201,876,020 B 是否分享过未知，先保留并请用户决定。解压目录 497,777,035 B 可由该 ZIP 重建。 |

其他 release 判断：

- release-transfer 有 93 个连续分片；上轮已验证串联大小为 194,308,447 B 且 SHA 与正式 v1.0.21 ZIP 相等。本轮不重算 SHA。整目录 194,325,300 B 可作为上传暂存物退役候选。
- v1.0.21 两个 ZIP 的审计 SHA 相同：d4a0d8fd…e2e9b11ad17。保留 GitHub 发布记录所列英文名 asset。
- 不必同时长期保留 ZIP 与解压运行目录。ZIP CRC 完整即可在需要验收时恢复目录。v1.0.21 与 v1.0.22 解压目录可列入重建候选；保留相应 ZIP 才能保留其可恢复性。
- .packaging/release 下的 SHA 校验文件很小，建议与相应 ZIP 一并保留；不要单独去重。v1.0.20 与 v1.0.22 的 ZIP 本身保持用户决策状态。
- v1.0.20、v1.0.22 的 CRC 完整只证明本地 ZIP 内部完整，不证明已经分享或应永久保留。

## 五、UI / Preview / Screenshot 副本

- ui-refinement（773,795,111 B）、latest-five-ui-* 五目录（合计 152,419,772 B）、comparison-filters-* 三目录（合计 76,568,996 B）：旧 Electron 与 app_data 预览运行副本。当前页面源代码位于 src，正式截图目录位于 docs/screenshots；这些副本不作为现有应用数据。
- comparison-selection-check（124,692,252 B）：预览验收环境。因为 review-latest-five-ui.mjs:28 仍以它为入口，先不列入安全候选；如下一轮要删除，须先决定不再运行该专项脚本，或准备新的可再生入口。
- catalog-visual-check-20260904（21,499,964 B）、catalog-captures（2,634,530 B）、comparison-hierarchy（1,043,185 B）：历史截图/验收目录。正式截图在 docs/screenshots；保留正式截图，随后按整目录退役。
- model-alpha-before（15,028,285 B）、model-alpha-stage（14,452,788 B）、model-card-trial（31,490,041 B）：模型卡片实验副本。最终图像在 src/assets，源脚本在 scripts/assets；可重建或重做。
- hero-model-cards（21,907,764 B）、growth-model-cards（9,706,958 B）、growth-model-cards-v901（10,123,469 B）、growth-model-render-v901（4,624,688 B）、growth-model-render-v901-hID1（166,125 B）、tower-portraits-v901（599,172 B）：历史生成工作目录/渲染结果；当 src/assets 中正式资源留存后可整目录退役。
- .packaging/screenshots/backup-isolated.png（所在目录 452,068 B）没有被确认是正式截图的副本，列为 UNKNOWN，先保留。

## 六、候选空间估算

候选空间按上轮目录账本的精确字节相加，路径彼此不重叠；release 内部项目按具体文件/子目录计算，不把 release 整体再加一次。

### SAFE TO REMOVE AFTER USER APPROVAL

下列内容没有当前业务运行依赖，可在用户批准后整目录/整项退役。需要保留的正式 ZIP、docs/screenshots 与当前 src/assets 均在候选路径之外。

| 候选项 | 预计空间 |
|---|---:|
| release/无聊的小工具-v1.0.21-Windows-x64 解压目录 | 488,411,188 B |
| release/无聊的小工具-v1.0.22-Windows-x64 解压目录（仅在保留其 ZIP 时） | 497,777,035 B |
| release/无聊的小工具-v1.0.21-Windows-x64.zip（与官方英文名 ZIP SHA 完全相同的别名） | 194,308,447 B |
| release-transfer | 194,325,300 B |
| parser-dist | 24,926,402 B |
| parser-build | 9,193,579 B |
| parser-runtime-tools | 1,295,678 B |
| spec | 1,279 B |
| ui-refinement | 773,795,111 B |
| latest-five-ui-1788898145180、latest-five-ui-1788897625524、latest-five-ui-1788897585817、latest-five-ui-1788897540019、latest-five-ui-1788897486107 | 152,419,772 B |
| comparison-filters-1788935092846、comparison-filters-1788934926289、comparison-filters-1788934781379 | 76,568,996 B |
| catalog-visual-check-20260904 | 21,499,964 B |
| catalog-captures | 2,634,530 B |
| model-alpha-before、model-alpha-stage | 29,481,073 B |
| model-card-trial | 31,490,041 B |
| hero-model-cards | 21,907,764 B |
| growth-model-cards、growth-model-cards-v901 | 19,830,427 B |
| growth-model-render-v901、growth-model-render-v901-hID1 | 4,790,813 B |
| tower-portraits-v901 | 599,172 B |
| comparison-hierarchy | 1,043,185 B |
| github-object-transfer | 26,169,940 B |
| **合计** | **2,572,469,696 B（约 2.572 GB）** |

删除解压目录后，独立手动调用 verify-packaged-add-and-compare.ts 且未设置 GREEN_CIRCLE_PACKAGED_ROOT 时会找不到候选成品；可先从保留 ZIP 解压，或使用发布门禁传入的显式 PackagedRoot。此限制不影响应用本身启动或从源码打包新版本。

### 需用户决策并完成证据归档后再考虑退役

| 整目录/整项 | 预计空间 | 前置条件 |
|---|---:|---|
| verified-tower-damage-50 | 1,787,771,155 B | 确认 verified-tower-damage-audit 和 docs 中已保存需要的人工核验结论。 |
| mammoth-damage-49 | 1,786,663,202 B | 保留 mammoth-data-audit 与正式核验文档/截图。 |
| common-fact-contexts-48 | 1,783,492,461 B | 确认四层正式基线只保留 mechanism-closeout-p42，V9 结果只保留最终 semantic 节点。 |
| monster-release-47 | 1,780,991,219 B | 确认 v1.0.21 正式 ZIP 与发布数据报告覆盖所需历史。 |
| monster-rules-46 | 1,740,338,420 B | 确认 docs/audits/monster-rules-2026-09-11 已纳入 Git 或外部备份。 |
| v901-root-cause | 509,052,482 B | 确认根因分析报告已归档，且保留 v901-semantic-history-52。 |
| data-completion-2026-09-11 | 409,410,701 B | 确认 docs/audits/data-completion-2026-09-11 已纳入 Git 或外部备份。 |
| latest-five-supplement-final-20260908 | 268,443,362 B | 确认 verified-20260909 是唯一保留的最近五版节点。 |
| completeness-fix | 163,323,668 B | 确认修复结论与当前 app_data 正式结果已归档。 |
| target-field-v901 | 54,978,467 B | 确认 docs/audits/v901-target-field 的调查与事实报告已归档。 |
| monster-release-47 等大快照 | 已在对应行计入 | 只按整轮目录退役，不按相同 SHA 拆删每轮内部文件。 |
| release/无聊的小工具-v1.0.20-Windows-x64.zip | 178,007,880 B | 用户确认是否曾分享或是否需作为历史正式版本保留。 |
| release/无聊的小工具-v1.0.22-Windows-x64.zip | 201,876,020 B | 用户确认是否曾分享；本地 ZIP 完整不等于正式发布。 |
| comparison-selection-check | 124,692,252 B | 不再使用现有 UI 复核脚本，或先提供新的入口。 |
| mechanism-closeout-release | 1,314,385 B | docs 表示其为 parser 41 阶段，parser 42 已替代；确认不再需要该旧门禁证据。 |
| mechanism-closeout-final | 12,075 B | docs 表示只完成 6 版本、不可作为正式发布证据；确认无需留作过程记录。 |

本表可退役候选合计 **10,790,367,749 B（约 10.790 GB）**，前提是完成每行归档/版本分享确认。它不是当前批准删除量。

### UNKNOWN / 暂不列删除候选

- audits：132,149,043 B；ACL 备份、审计输入和完整版本核对内容尚未逐份映射到受 Git 管理的等价证据。
- gate-reports：1,720,719 B；有历史正式门禁报告，先选定并保留最终通过节点。
- .packaging/screenshots：452,068 B；当前未确认截图是否已在 docs/screenshots 有等价副本。
- 一级根文件：90 项共 9,324,457 B，先全部保留；至少保留 latest-five-untouched-before.json、v1.0.21 发布说明/发布记录和校验材料。
- 以上 UNKNOWN 合计至少 143,646,287 B（约 0.144 GB，含一级根文件）。UNKNOWN = 禁止删除，不能把它并入安全回收空间。

## 七、永久保留边界与 GitHub

建议永久保留少数完整节点：

1. 四层事实架构最终验收及 formal-backup：mechanism-closeout-p42。
2. V8.8.x 正式历史基线：history-v43-v882。
3. V9.0.1 最终语义结果：v901-semantic-history-52。
4. 最近五版最后一次正式补充/回滚基线：latest-five-supplement-verified-20260909。
5. 已证实正式对外发布的 v1.0.21 ZIP，以及能够证明其来源的发布记录。
6. 无法从当前源码/DB/文档恢复的人工审核材料：在 audits、gate-reports 与小型审计目录逐项核实前一律留存。
7. 当前 app_data/database/green-circle.db、app_data/maps 下正式地图资料和正式截图不属于 .packaging 清理对象，保持原样。

建议 .packaging 清理后的目标约 **5.5 GB**；如果用户确认 v1.0.20 与 v1.0.22 ZIP 从未分享且无需归档，目标可接近 **5.1 GB**。该目标保留四个里程碑目录、正式发布 ZIP、审计保留项和工作目录根；不代表本轮立即达成。

GitHub 只保存 src、scripts、parser 源码、三主题 UI/样式、正式 assets、必要 docs、config、tests 和小型基准数据。不要提交地图历史快照、app_data 全量数据库/地图、release ZIP、Electron runtime、审计临时目录或 .packaging。

当前 .gitignore:4 已包含 .packaging/，无需修改。此规则应继续保留；禁止用强制添加把 .packaging 历史产物推入 GitHub。当前 docs/audits、docs/screenshots 等有大量未提交/未跟踪内容，正式清理前先确认需要保留的报告已经纳入 Git 或独立备份。不要以 git clean/reset/checkout/restore 清理工作区。

## 八、下一轮清单

### SAFE TO REMOVE AFTER USER APPROVAL

- .packaging/release/无聊的小工具-v1.0.21-Windows-x64（解压目录）
- .packaging/release/无聊的小工具-v1.0.22-Windows-x64（解压目录）
- .packaging/release/无聊的小工具-v1.0.21-Windows-x64.zip（保留官方英文名 ZIP）
- .packaging/release-transfer（整目录）
- .packaging/parser-dist、parser-build、parser-runtime-tools、spec
- .packaging/ui-refinement
- .packaging/latest-five-ui-* 五目录
- .packaging/comparison-filters-* 三目录
- .packaging/catalog-visual-check-20260904、catalog-captures、comparison-hierarchy
- .packaging/model-alpha-before、model-alpha-stage、model-card-trial
- .packaging/hero-model-cards、growth-model-cards、growth-model-cards-v901、growth-model-render-v901、growth-model-render-v901-hID1、tower-portraits-v901
- .packaging/github-object-transfer

上述候选总量：**2,572,469,696 B（约 2.572 GB）**。本轮未删除。
该总量包含 v1.0.22 解压目录；只有在用户决定保留 v1.0.22 ZIP 的情况下才适用。若 ZIP 也要退役，不能同时删除 ZIP 和它的最后一份解压副本。

### KEEP

- .packaging 根目录（供当前 Python 临时目录测试使用）
- .packaging/mechanism-closeout-p42
- .packaging/history-v43-v882
- .packaging/v901-semantic-history-52
- .packaging/latest-five-supplement-verified-20260909
- .packaging/mammoth-data-audit
- .packaging/verified-tower-damage-audit
- .packaging/verified-tower-project-audit
- .packaging/latest-five-pet-check、latest-five-pet-portraits
- .packaging/release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip 及其校验文件
- .packaging/latest-five-untouched-before.json
- .packaging/audits、gate-reports，以及未确认等价归档的历史证据
- app_data/database、app_data/maps、源地图与正式 docs/screenshots；它们不在本次清理范围内

### NEEDS USER DECISION

- .packaging/verified-tower-damage-50、mammoth-damage-49、common-fact-contexts-48、monster-release-47、monster-rules-46
- .packaging/v901-root-cause、data-completion-2026-09-11、latest-five-supplement-final-20260908、completeness-fix、target-field-v901
- .packaging/release/无聊的小工具-v1.0.20-Windows-x64.zip 与 v1.0.22 ZIP：先确认是否已分享
- .packaging/comparison-selection-check：先决定是否停用/调整其 UI 复核脚本
- .packaging/screenshots/backup-isolated.png、.packaging/audits、.packaging/gate-reports：UNKNOWN，完成逐项证据映射前禁止删除
- .packaging/mechanism-closeout-release 与 mechanism-closeout-final：低空间收益；确认不需历史验收记录后再整目录退役
- 任何未在本报告安全候选表中列出的一级文件或目录：本轮默认保留

下一轮只依据这份清单做整目录/整包处理，不按相同 SHA 从不同历史树中抽删单个文件。
