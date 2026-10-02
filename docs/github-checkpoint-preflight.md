# GitHub Checkpoint Preflight

**NOT READY**。代码与指定回归通过，上传候选的文档可移植性、忽略规则和少数验证脚本仍需处理。本轮仅检查/规划，未 commit、push、stage、重写历史或制作发布包。

## 1. 当前 Git 状态

- Branch：`main`；HEAD：`2bed62fbc0e5dffd3c60f8dfdc00e6ab6685c1e0`。
- 本地 `origin/main`：`2bed62fbc0e5dffd3c60f8dfdc00e6ab6685c1e0`；ahead/behind = 0/0。未 fetch，不能把本地缓存 ref 当作已核实的远端实时状态。
- 暂存：0；未暂存 tracked 修改：68；untracked 文件：483（以逐文件扫描计数，不是目录折叠计数）。
- tracked 删除：0；rename：0；冲突：0；gitlink / submodule：0；没有 `.gitmodules`。
- 当前 Git shim 的 `git submodule status` 缺少 shell 辅助程序；改用 index mode=160000 与 `.gitmodules` 检查，二者均无条目。没有因此修改 Git 安装。
- 运行前后暂存区均为空，HEAD、branch 和所有既有候选内容 SHA 不变；本轮只新增本报告。执行前工作区并非干净，不把历史修改算成本轮变更。

逐文件分类：源码/测试/配置 112，正文文档 17，待筛选 audit 文本 189，二进制/截图 233。

## 2. 应提交文件

以下是**候选清单，不是已暂存清单**。112 个实现/测试/配置文件中，UI review 脚本单独搁置；其余 111 个优先进入整体验证 checkpoint。17 个正文文档中含本机路径者需先准备可移植公开视图。下列 20 个小型 audit 摘要可单独选择，不能对整个目录递归加入。

### 2.1 实现、测试、必要脚本及配置（按目录列出完整候选）

**config/**

- `config/release-evidence-baseline.json` — modified，13,894 B。
- `config/snapshot-rule-identity.json` — untracked，747 B。

**package**

- `package-lock.json` — modified，140,131 B。
- `package.json` — modified，3,382 B。

**scripts/**

- `scripts/StorageLifecycle.psm1` — untracked，2,770 B。
- `scripts/analysis/comparison-final-accuracy-gate.ts` — untracked，48,173 B。
- `scripts/analysis/comparison-phase1-repair-gate.ts` — untracked，15,866 B。
- `scripts/analysis/complete-registered-data.py` — modified，4,247 B。
- `scripts/analysis/refresh-common-fact-contexts.py` — modified，4,049 B。
- `scripts/analysis/refresh-data-coverage-a1.py` — untracked，3,773 B。
- `scripts/analysis/refresh-mammoth-damage.py` — modified，5,703 B。
- `scripts/analysis/refresh-monster-release-data.py` — modified，3,646 B。
- `scripts/analysis/refresh-staged-common-facts.py` — modified，1,903 B。
- `scripts/analysis/report-coverage-hardening.py` — untracked，23,933 B。
- `scripts/analysis/report-data-completion.py` — modified，6,425 B。
- `scripts/analysis/restore-hardening-samples.py` — untracked，1,921 B。
- `scripts/analysis/validate-coverage-hardening.py` — untracked，5,594 B。
- `scripts/analysis/validate-coverage-hardening.ts` — untracked，14,003 B。
- `scripts/analysis/validate-data-coverage-a1.py` — untracked，4,568 B。
- `scripts/analysis/validate-data-coverage-phase2.py` — untracked，4,635 B。
- `scripts/analysis/validate-data-coverage-phase2.ts` — untracked，6,811 B。
- `scripts/analysis/verify-hardening-recovery.ts` — untracked，1,744 B。
- `scripts/analysis/verify-packaged-add-and-compare.ts` — modified，18,305 B。
- `scripts/build-map-parser.ps1` — modified，6,796 B。
- `scripts/package-friends-release.ps1` — modified，18,922 B。
- `scripts/package-internal-preview.ps1` — modified，5,205 B。
- `scripts/release-gate.ps1` — modified，15,761 B。

**src/**

- `src/electron/__tests__/comparison-worker.test.ts` — modified，4,174 B。
- `src/modules/backup/services/__tests__/coverage-fact-retention.test.ts` — untracked，2,741 B。
- `src/modules/comparison/components/DataCoveragePanel.tsx` — untracked，2,802 B。
- `src/modules/comparison/components/__tests__/DataCoveragePanel.test.tsx` — untracked，1,884 B。
- `src/modules/comparison/pages/ComparisonPage.tsx` — modified，67,384 B。
- `src/modules/comparison/services/__tests__/announcement-audit-service.test.ts` — modified，13,650 B。
- `src/modules/comparison/services/__tests__/common-fact-comparison-service.test.ts` — modified，17,981 B。
- `src/modules/comparison/services/__tests__/comparison-service.test.ts` — modified，21,089 B。
- `src/modules/comparison/services/__tests__/data-coverage-comparison-service.test.ts` — untracked，13,425 B。
- `src/modules/comparison/services/__tests__/new-content-extreme.test.ts` — modified，15,024 B。
- `src/modules/comparison/services/__tests__/phase1-snapshot-identity.test.ts` — untracked，2,632 B。
- `src/modules/comparison/services/__tests__/real-map-comparison-entry.test.ts` — modified，8,885 B。
- `src/modules/comparison/services/__tests__/real-map-comparison-regression.test.ts` — modified，34,360 B。
- `src/modules/comparison/services/__tests__/tower-comparison-service.test.ts` — modified，26,678 B。
- `src/modules/comparison/services/__tests__/unknown-hardening.test.ts` — untracked，14,483 B。
- `src/modules/comparison/services/classified-tower-comparison-service.ts` — modified，11,737 B。
- `src/modules/comparison/services/common-fact-comparison-service.ts` — modified，27,929 B。
- `src/modules/comparison/services/common-fact-domain-adapter.ts` — modified，30,134 B。
- `src/modules/comparison/services/comparison-service.ts` — modified，23,455 B。
- `src/modules/comparison/services/data-coverage-comparison-service.ts` — untracked，19,017 B。
- `src/modules/comparison/services/legacy-proof-boundary.ts` — untracked，1,805 B。
- `src/modules/comparison/services/snapshot-identity.ts` — untracked，2,868 B。
- `src/modules/comparison/services/tower-comparison-service.ts` — modified，30,025 B。
- `src/modules/comparison/services/unknown-identity-matcher.ts` — untracked，19,280 B。
- `src/modules/comparison/types/comparison.ts` — modified，9,974 B。
- `src/modules/comparison/types/map-artifact.ts` — modified，4,534 B。
- `src/modules/comparison/utils/__tests__/comparison-change-deduplication.test.ts` — untracked，1,876 B。
- `src/modules/comparison/utils/__tests__/comparison-inversion.test.ts` — untracked，1,233 B。
- `src/modules/comparison/utils/__tests__/phase1-formula-contract.test.ts` — untracked，1,294 B。
- `src/modules/comparison/utils/change-assessment.ts` — modified，1,134 B。
- `src/modules/comparison/utils/change-magnitude.ts` — modified，7,187 B。
- `src/modules/comparison/utils/comparison-change-deduplication.ts` — modified，1,577 B。
- `src/modules/comparison/utils/comparison-inversion.ts` — untracked，1,467 B。
- `src/modules/comparison/utils/data-coverage-presentation.ts` — untracked，949 B。
- `src/modules/comparison/utils/fact-knowledge.ts` — untracked，1,735 B。
- `src/modules/maps/services/__tests__/canonical-coverage-service.test.ts` — untracked，4,923 B。
- `src/modules/maps/services/__tests__/coverage-ledger-service.test.ts` — untracked，4,943 B。
- `src/modules/maps/services/__tests__/map-artifact-readiness.test.ts` — modified，3,043 B。
- `src/modules/maps/services/__tests__/map-artifact-runner.test.ts` — modified，2,811 B。
- `src/modules/maps/services/__tests__/map-artifact-service.test.ts` — modified，29,297 B。
- `src/modules/maps/services/canonical-coverage-service.ts` — untracked，10,261 B。
- `src/modules/maps/services/coverage-ledger-service.ts` — untracked，18,012 B。
- `src/modules/maps/services/map-artifact-runner.ts` — modified，5,079 B。
- `src/modules/maps/services/map-artifact-service.ts` — modified，19,906 B。
- `src/modules/maps/services/map-file-service.ts` — modified，5,408 B。
- `src/modules/maps/types/map-artifact.ts` — modified，1,122 B。
- `src/shared/types/common-fact-layer.ts` — modified，3,475 B。
- `src/shared/types/data-coverage.ts` — untracked，6,475 B。
- `src/shared/types/snapshot-identity.ts` — untracked，469 B。

**tests/**

- `tests/test_backfill_common_fact_layers.py` — modified，8,852 B。
- `tests/test_build_monster_repository.py` — modified，41,021 B。
- `tests/test_comparison_phase1_contract.py` — untracked，5,927 B。
- `tests/test_coverage_ledger.py` — untracked，13,712 B。
- `tests/test_data_coverage_a2.py` — untracked，9,260 B。
- `tests/test_packaging_history.py` — modified，8,428 B。
- `tests/test_parse_registered_map.py` — modified，35,640 B。
- `tests/test_release_gate_scripts.py` — modified，7,445 B。
- `tests/test_skill_mechanisms.py` — modified，15,498 B。
- `tests/test_snapshot_identity.py` — untracked，1,790 B。
- `tests/test_storage_lifecycle.py` — untracked，11,728 B。
- `tests/test_verified_tower_damage_text.py` — modified，2,344 B。
- `tests/test_verify_friend_release_package.py` — modified，5,764 B。

**tools/**

- `tools/analyze_w3x.py` — modified，55,265 B。
- `tools/backfill_common_fact_layers.py` — modified，12,857 B。
- `tools/build_common_fact_layer.py` — modified，81,965 B。
- `tools/build_coverage_evidence.py` — untracked，4,208 B。
- `tools/build_coverage_facts.py` — untracked，22,734 B。
- `tools/build_monster_repository.py` — modified，114,024 B。
- `tools/build_player_tower_modules.py` — modified，208,131 B。
- `tools/build_raw_evidence_layer.py` — modified，30,548 B。
- `tools/build_script_index.py` — modified，9,106 B。
- `tools/build_source_inventory.py` — untracked，5,290 B。
- `tools/coverage_ledger.py` — untracked，20,880 B。
- `tools/data/comparison-proof-policy.json` — untracked，218 B。
- `tools/extract_tower_profiles.py` — modified，37,252 B。
- `tools/import_map_version.py` — modified，99,283 B。
- `tools/packaging_history.py` — modified，53,566 B。
- `tools/parse_registered_map.py` — modified，52,755 B。
- `tools/reparse_history.py` — modified，12,370 B。
- `tools/skill_source_decisions.py` — modified，6,769 B。
- `tools/snapshot_identity.py` — untracked，2,145 B。
- `tools/storage_lifecycle.py` — untracked，27,727 B。
- `tools/verified_tower_damage_text.py` — modified，9,142 B。
- `tools/verify_friend_release_package.py` — modified，10,278 B。

`package.json` 与 lockfile 必须一起选择：当前版本 1.0.23、Electron 43.7.6，以及 storage/audit 命令均已进入本次构建验证；不能只选一份 lockfile。release/Parser 构建脚本是正式源码，不等同于发布包或冻结二进制。

### 2.2 阶段完整性

| 阶段 | 必须一起保留的模块 | 检查 |
|---|---|---|
| Comparison Phase 1 | snapshot-identity、legacy-proof-boundary、fact-knowledge、comparison-inversion、common-fact comparator/adapter、类型、proof policy、回归 Gate | 全部已列入候选 |
| A1 | coverage_ledger、build_source_inventory、build_coverage_evidence、Parser 调用诊断、map file/artifact runner/service、备份保护、生命周期、独立 Parser 构建脚本 | 全部已列入候选 |
| A2 | build_coverage_facts、canonical-coverage、Data Coverage 类型、Unknown Fact/Gap 测试 | 全部已列入候选 |
| A3 | Coverage comparator、ComparisonService 调用、Worker 契约、DataCoveragePanel、presentation 和对应测试 | 全部已列入候选 |
| Hardening | unknown-identity-matcher、proof/pool/lineage 契约、分类与懒展开、15 条门禁及额外拒绝路径 | 全部已列入候选 |

这里的“完整”是源码依赖候选齐备，不是已经执行 `git add`。不通过临时排除 Unknown 类型、Coverage services 或必要 tests 让旧业务勉强构建。

### 2.3 正文文档

- `docs/changes/v1.0.23.md` — 656 B。
- `docs/comparison-final-accuracy-gate.md` — 7,388 B。
- `docs/comparison-root-cause-repair.md` — 12,124 B。
- `docs/comparison-system-audit-v2.json` — 198,593 B；**本机内容待公开导出**。
- `docs/comparison-system-audit-v2.md` — 42,886 B。
- `docs/comparison-system-phase1-repair.json` — 464,608 B。
- `docs/comparison-system-phase1-repair.md` — 10,955 B。
- `docs/data-coverage-phase-a1-repair.json` — 47,567 B；**本机内容待公开导出**。
- `docs/data-coverage-phase-a1-repair.md` — 23,702 B；**本机内容待公开导出**。
- `docs/data-coverage-phase2-hardening.json` — 36,170 B；**本机内容待公开导出**。
- `docs/data-coverage-phase2-hardening.md` — 13,905 B。
- `docs/data-coverage-phase2-report.json` — 404,814 B；**本机内容待公开导出**。
- `docs/data-coverage-phase2-report.md` — 10,772 B。
- `docs/latest-map-comparison-root-cause-audit.json` — 19,116 B；**本机内容待公开导出**。
- `docs/latest-map-comparison-root-cause-audit.md` — 20,058 B。
- `docs/packaging-storage-v2.md` — 10,166 B。
- `docs/storage-lifecycle-v1.md` — 8,321 B。
- `docs/github-checkpoint-preflight.md` — 本轮新增；保存筛选依据与回归摘要。

### 2.4 可直接审核的小型 audit 摘要白名单

- `docs/audits/data-coverage-phase-a1/final-checks.json` — 261 B。
- `docs/audits/data-coverage-phase-a1/real-backup-final-results.json` — 452 B。
- `docs/audits/data-coverage-phase-a1/standalone-comparison-results.json` — 1,024 B。
- `docs/audits/data-coverage-phase2/a2-gate-final.json` — 683 B。
- `docs/audits/data-coverage-phase2/a3-gate.json` — 386 B。
- `docs/audits/data-coverage-phase2/candidate-normalization-proof.json` — 144 B。
- `docs/audits/data-coverage-phase2/official-final.json` — 151 B。
- `docs/audits/data-coverage-phase2/real-ts-result.json` — 2,099 B。
- `docs/audits/data-coverage-phase2-hardening/benchmark-before.json` — 1,101 B。
- `docs/audits/data-coverage-phase2-hardening/benchmark-after.json` — 1,141 B。
- `docs/audits/data-coverage-phase2-hardening/benchmark-worker-before.json` — 1,106 B。
- `docs/audits/data-coverage-phase2-hardening/benchmark-worker-after.json` — 1,140 B。
- `docs/audits/data-coverage-phase2-hardening/hardening-real-audit.json` — 2,242 B。
- `docs/audits/data-coverage-phase2-hardening/python-tests.json` — 111 B。
- `docs/audits/data-coverage-phase2-hardening/real-map-clusters.json` — 70,346 B。
- `docs/audits/data-coverage-phase2-hardening/source-integrity.json` — 19,461 B。
- `docs/audits/data-coverage-phase2-hardening/v901-hardening-result.json` — 2,686 B。
- `docs/audits/data-coverage-phase2-hardening/v902-hardening-result.json` — 2,684 B。
- `docs/audits/data-coverage-phase2-hardening/recovery-results.json` — 578 B。
- `docs/audits/data-coverage-phase2-hardening/storage-compare.json` — 266 B。

现有候选总计 148 文件、3,428,318 B（不含本报告及后续公开摘要导出）；最大为 `docs/comparison-system-phase1-repair.json`，464,608 B。实际提交前以明确路径清单复核，**不得使用整仓或整 audit 目录的一键全选**。

## 3. 不应提交文件

- `.packaging/`：managed workspace、验证快照、CAS objects、Parser build/cache/frozen executable、历史验证和 backup 实体全部留在本地。
- `app_data/` 中的运行内容、正式 DB、备份 DB、正式地图、candidate；W3X/W3M/MPQ；dist、node_modules、release ZIP、TEMP、cache、运行日志和 validation 实体。
- `app_data/.gitkeep`、`app_data/database/.gitkeep`、`app_data/maps/.gitkeep` 已 tracked，是空目录占位；不是运行数据，无须删除。除它们外未发现禁交运行实体已经 tracked。
- `docs/screenshots/**` 本轮 233 个新截图/图像全部不进入此数据层 checkpoint；不删除已有 tracked 展示资产。
- `docs/audits/data-coverage-phase-a1/ledger-samples/**` 是完整来源/证据/processing 样本，保持本地，不能把持久证据搬进 Git 代替正式数据存储。
- 所有未列入第 2.4 节的 audit 文件暂不加入，特别是 94 MiB 原始 comparison 报告、全量 candidate report、官方绝对路径 SHA 清单、Vitest 机器路径结果、退出码文件、日志、CSV/SLK/Notebook 样本。
- 8,597,597 B `unknown-hardening-reconciliation.json` 有审计价值，但本次建议留在既有 CAS，以事件守恒统计、完整账本 SHA 和明确未公开说明形成小型公开摘要。不能把未公开写成不存在，也不能删除旧账本。
- `scripts/analysis/review-latest-five-ui.mjs` 的历史 UI 审查改动单独搁置。其余必要维护/验证脚本随依赖审核，不能执行任何补数据/发布脚本来准备 checkpoint。

当前 `docs/audits/` 物理内容约 210.08 MiB，包含已经被忽略的日志。Git 可见的待筛选 audit 是 189 文件。二者统计口径不同。

## 4. 大文件检查

最终推荐源码/正文/摘要候选：>1、>10、>50、>100 MiB **均为 0**。但未筛选工作区中如下文件可能被误加入：

| 路径 | MiB | 处理 |
|---|---:|---|
| `docs/audits/comparison-coverage-2026-09-10/report.json` | 1.404 | 本地保留，不加入当前 checkpoint |
| `docs/audits/comparison-root-cause-diagnostics.json` | 1.305 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-completeness-2026-09-10/pages/skill-data-audit.json` | 2.545 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-completeness-2026-09-10/towers/tower_skill_completeness.json` | 1.332 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-completion-2026-09-11/comparison-report.json` | 1.404 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-completion-2026-09-11/page-audit.json` | 2.569 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase-a1/ledger-samples/known-normal/evidence.jsonl` | 2.453 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase-a1/ledger-samples/known-normal/source_inventory.json` | 1.081 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase-a1/ledger-samples/v901/evidence.jsonl` | 2.529 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase-a1/ledger-samples/v901/source_inventory.json` | 1.111 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase-a1/ledger-samples/v902/evidence.jsonl` | 2.530 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase-a1/ledger-samples/v902/source_inventory.json` | 1.111 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase2-hardening/unknown-hardening-reconciliation.json` | 8.199 | 本地保留，不加入当前 checkpoint |
| `docs/audits/data-coverage-phase2/candidate-report.json` | 8.044 | 本地保留，不加入当前 checkpoint |
| `docs/audits/monster-rules-2026-09-11/8.7.7-to-8.8.2.json` | 1.621 | 本地保留，不加入当前 checkpoint |
| `docs/audits/monster-rules-2026-09-11/8.7.8-to-8.8.2.json` | 1.621 | 本地保留，不加入当前 checkpoint |
| `docs/audits/page-skills-2026-09-10/skill-data-audit.json` | 2.545 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-identity-root-cause/after-final-report.json` | 3.286 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-identity-root-cause/after-related-units-report.json` | 3.370 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-identity-root-cause/after-report.json` | 5.684 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-identity-root-cause/before-report.json` | 94.055 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-identity-root-cause/final-forward-report.json` | 3.098 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-identity-root-cause/final-reverse-report.json` | 3.107 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-semantic-integrity/after-report.json` | 3.820 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-semantic-integrity/after-reverse-report.json` | 3.830 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-semantic-integrity/history-v858-v871.json` | 1.864 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-semantic-integrity/history-v879-v881.json` | 1.131 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-semantic-integrity/staged-forward-report.json` | 3.820 | 本地保留，不加入当前 checkpoint |
| `docs/audits/v901-semantic-integrity/staged-reverse-report.json` | 3.830 | 本地保留，不加入当前 checkpoint |

- >1 MiB：29；>10 MiB：1；>50 MiB：1；>100 MiB：0。
- >10 与 >50 MiB 的唯一文件是 `docs/audits/v901-identity-root-cause/before-report.json`，98,623,881 B。已停止将它纳入候选，不为其默认启用 Git LFS，不删除审计原件。

## 5. 敏感 / 本机内容检查

扫描 UTF-8 文本中的高置信度 token/private-key/API-key 模式、凭据赋值、带认证 URL、数据库连接串、私网地址和本机绝对路径。未发现高置信度密钥、凭据赋值或私有连接命中；425 条本机内容命中，分布于 31 文件。此处不复制任何敏感匹配值。

代码中的项目相对数据库路径、test TEMP API、Managed Workspace 引用及 CAS ID 可以保留；它们与真实用户名/磁盘下载路径不同。下面是需要明确处理的文件，不自动改写原始审计真相：

| 文件 | 命中行数 | 处理 |
|---|---:|---|
| `docs/audits/common-fact-context-48.json` | 3 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-completeness-2026-09-10/all-versions/project_data_completeness.json` | 2 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-completion-2026-09-11/完成内容与剩余缺口.md` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/known-normal-final-results.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/official-integrity-before.json` | 44 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/official-integrity-results.json` | 44 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/real-map-results-initial.json` | 3 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/real-map-results.json` | 3 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/standalone-damaged-results.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/v901-final-results.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase-a1/v902-final-results.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2-hardening/final-typescript-tests.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2-hardening/official-after.json` | 44 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2-hardening/official-before.json` | 44 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2-hardening/restore-retirement.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2-hardening/storage-results.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2/final-delivery-checks.json` | 2 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2/official-before.json` | 44 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/data-coverage-phase2/retention-result.json` | 1 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/v901-semantic-integrity/common-fact-full.json` | 3 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/v901-target-field/common-fact-full.json` | 3 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/audits/version-data-integrity.json` | 2 | 本地原始证据；不纳入白名单，必要时另外导出 role/relative-path + SHA 公开摘要 |
| `docs/comparison-system-audit-v2.json` | 2 | 另做可移植公开视图；保留原报告、SHA、原 Gate 和失败记录，避免绝对文件链接 |
| `docs/data-coverage-phase-a1-repair.json` | 73 | 另做可移植公开视图；保留原报告、SHA、原 Gate 和失败记录，避免绝对文件链接 |
| `docs/data-coverage-phase-a1-repair.md` | 29 | 另做可移植公开视图；保留原报告、SHA、原 Gate 和失败记录，避免绝对文件链接 |
| `docs/data-coverage-phase2-hardening.json` | 1 | 另做可移植公开视图；保留原报告、SHA、原 Gate 和失败记录，避免绝对文件链接 |
| `docs/data-coverage-phase2-report.json` | 65 | 另做可移植公开视图；保留原报告、SHA、原 Gate 和失败记录，避免绝对文件链接 |
| `docs/latest-map-comparison-root-cause-audit.json` | 2 | 另做可移植公开视图；保留原报告、SHA、原 Gate 和失败记录，避免绝对文件链接 |
| `scripts/analysis/comparison-phase1-repair-gate.ts` | 1 | 将候选下载路径/工作区输入参数化；不把本机下载目录写成通用入口 |
| `scripts/analysis/validate-data-coverage-a1.py` | 1 | 将候选下载路径/工作区输入参数化；不把本机下载目录写成通用入口 |
| `tests/test_verify_friend_release_package.py` | 1 | 隐私泄漏负例；改为虚构用户名，保持同一负例行为 |

具体代码定位：`scripts/analysis/comparison-phase1-repair-gate.ts:108`、`scripts/analysis/validate-data-coverage-a1.py:23` 是真实下载目录绑定；`tests/test_verify_friend_release_package.py:99` 是含真实本机用户名的合成隐私负例。建议修正的是输入/测试样例的可移植性，不能修改 actual source SHA、历史 726 或审计结论。
公开报告还需检查引用闭包：一些正文链接到本轮被排除的 full ledger、机器结果或本地 CAS。应明确标注“本地未公开工件”，或链接到新的公开摘要；不能留下看似已提交、实际不存在的链接。

## 6. .gitignore 检查

现有规则已覆盖 `.packaging/`、dist、node_modules、tmp、Python cache、log、W3X/W3M/MPQ、既有 app_data 子目录和 DB sidecar。没有修改现有规则。实际探针显示下面仍可能误进入 Git：

| 路径探针 | 当前忽略 |
|---|---|
| `.packaging/probe` | 是 |
| `app_data/probe` | 否 |
| `app_data/database/probe.db` | 是 |
| `dist/probe` | 是 |
| `node_modules/probe` | 是 |
| `TEMP/probe` | 否 |
| `validation/probe` | 否 |
| `parser-build/probe.exe` | 否 |
| `release/probe.zip` | 否 |
| `cache/probe` | 否 |
| `evidence/probe.json` | 否 |
| `local-probe.log` | 是 |
| `probe.w3x` | 是 |
| `probe.w3m` | 是 |
| `.env` | 否 |
| `.env.local` | 否 |
| `credentials.json` | 否 |

建议最小追加如下（**仅建议，尚未应用**；保留已有规则，不全局忽略 docs/source/test，也不使用全局 zip/json/exe 忽略掩盖正式 fixture）：

```gitignore
/app_data/**
!/app_data/.gitkeep
!/app_data/database/
!/app_data/database/.gitkeep
!/app_data/maps/
!/app_data/maps/.gitkeep
/TEMP/
/validation/
/cache/
/parser-build/
/release/
/releases/
/.env
/.env.*
!/.env.example
!/.env.sample
```

`credentials.json` 类敏感文件不应创建在源码根；如确需本机配置，应使用明确的本地目录并专门忽略，不一刀切忽略全部包含 credentials 的源码。生成 Evidence 必须落在已忽略的运行/managed 目录，不能全局忽略 `evidence/` 而误伤源码 fixture。
对现有高风险 raw audit，可在公开导出后追加**精确文件/样本子目录**规则；不要直接忽略整个 `docs/audits/`，否则长期小型摘要也会消失。第 4 节大文件和第 3 节样本目录是最小排除清单。

## 7. 回归结果

| 门禁 | 本轮实际结果 |
|---|---|
| npm run build | PASS，typecheck、renderer、Electron/Worker 构建完成；未制作正式包 |
| TypeScript comparison/maps/backup/Worker | 324/324 PASS，48 文件，maxWorkers=1 |
| Python A1/A2/Phase1/Snapshot/Parser/Lifecycle | 130 PASS |
| Hardening 独立契约 | 15/15 PASS，包含 proof/candidate/presentation/determinism/JSON/order 门禁 |
| Known-Good 实际重比较 | 726 legacySemanticChanges |
| V9.0.1 → V9.0.2 candidate | gameplay=75，projection=9，provenance=2，knowledge=5 |
| 完整已知 report SHA | `acde76269e1578568765d896b28d9d8f0e3fff6981fea0fe615240046e44fd4c`，与 Hardening 已验收结果一致 |
| 原始证据/Canonical | 两份恢复副本分别 6609/6646 Unknown 和 Gap；各 1803 evidence 可核验 |
| Unknown audit | 8813 events；4508 ambiguity、4040 unknown change、36 unread、225 provenance、4 regression |
| 候选完整并集 | 9,200,508，不截断 |
| 真实 Worker | 完整 JSON 与直接 Comparison 一致，包括 proof、候选池、identity、lineage |
| Snapshot Identity | 两份候选均 verified，Python/TypeScript 规则一致性与失配拒绝测试通过 |
| 正常 git diff --check | PASS；仅原有 CRLF 转换提示 |

没有全历史重解析，也没有运行补数据脚本。仅从已验证 Hardening CAS 精确恢复 3832 个文件（584,612,825 B），逐文件 SHA 校验，然后读取现成工件重跑 Known-Good/candidate/Worker。没有运行地图 Parser。
本轮重点 gate 是源码与既有本机受控数据的验收，不宣称无数据 clone 可以直接运行所有集成测试。`real-map-comparison-*` 和真实 Worker 集成测试依赖私有/本地 DB 与版本数据：源码仓库应明确纯 fixture 测试与 opt-in real integration 路径，不能为了 CI 把正式 DB/W3X 提交进来。
运行日志与完整机器测试 JSON 保持在忽略目录；本报告记录可读摘要。既有 Phase 1 38 方向的历史验收保留，本轮没有再做全历史扫描，只重跑关键契约、Known-Good 与 candidate。
另有发布风险：`config/snapshot-rule-identity.json` 的 frozen parser/schema/adapter SHA 与 live source 当前值不同；开发模式会从源码动态计算，当前门禁通过。该配置是 TypeScript 必要 import，不能直接漏提交。未来制作正式包前必须按既有身份契约刷新/核验冻结构建身份；本轮未制作包，也未把新源码伪装成旧身份。

## 8. 正式数据完整性

- 正式 DB / 历史 W3X / candidate / 既有 DB 备份共 44 文件，在本轮开始、回归后与 Hardening 基线之间 SHA 全一致。
- 正式 DB SHA：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。
- V9.0.1 source SHA：`6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938`。
- V9.0.2 candidate SHA：`5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417`。
- V9.0.2 未登记。DB 仅只读查询，正式 W3X 未改，未新增数据库迁移。
- tracked 文件没有删除；暂存区为空；无禁交 DB/地图/binary 被 staged。三份既有 app_data `.gitkeep` 占位例外已说明。
- 本轮没有修改源码、测试、package/lock、审计原件或 .gitignore；所有初始候选内容 SHA 一致。只有该 preflight 报告新增。

## 9. 推荐 commit 方案

**首选一个完整 checkpoint commit**，拟 message：

```text
feat: checkpoint comparison safety and data coverage hardening
```

文件范围：第 2.1 节 111 个必要实现/测试/配置与支撑脚本；审查后的第 2.3 文档；第 2.4 小型摘要白名单；公开导出索引/摘要；最小 .gitignore 整理；本报告。不包含第 3/4 节工件或搁置 UI 脚本。
理由：当前是聚合 working diff，共享类型、ComparisonService、Parser 管道、SnapshotIdentity、CoverageReader、打包依赖已耦合到最终状态；直接按文件拆成 Phase1/A1/A2/A3/Hardening 五次提交会出现早期 commit import 尚未提交模块的风险。未取得各历史中间点的独立构建证明，不能承诺强拆后可构建。源码、契约测试和对应类型应同一 checkpoint，不能把 tests 最后补。
如审核后另作拆分，仅建议先拆不影响导入图的忽略/文档整理；主体仍保持上述完整 checkpoint。若要按阶段拆，必须另行恢复各阶段独立树并逐个 build/test，本阶段不做 reset/rebase/history rewrite。
对 package 版本/Electron 更新和旧数据维护脚本先逐项审核；当前 Gate 使用的是最终 package 与全部支撑代码，不能未经复验就抽掉 lockfile/StorageLifecycle 或 Parser bridge。

## 10. 是否 READY FOR COMMIT

**NOT READY**。指定代码/数据回归均 PASS；未完成的是上传前内容治理。必须处理：

1. 完成可移植公开文档/摘要导出与引用闭包：尤其 A1 repair、Phase2 JSON、本机 SHA 清单、真实测试路径；保留原始审计和失败证据，以原件 SHA/角色路径追溯，不篡改实际 Gate 或未知数量。对账原件/全报告/账本样本/94 MiB JSON 明确留在本地，不进入提交白名单。
2. 应用并核验第 6 节最小 ignore 保护及精确 raw audit 排除清单，或提供等效、可重复执行的精确 allowlist。不能让后续整目录选择带入 runtime/TEMP/release/env 或完整验证工件。
3. 处理第 5 节两个验证入口的本机下载目录输入与一个隐私测试中的真实用户名；必要脚本应接受参数/相对项目路径，隐私负例使用虚构用户名。修改后只重跑受影响契约与完整性检查，不重解析正式历史地图。
完成上述整理后再重新检查候选大小/路径/暂存区并审核 commit 清单。此报告不授权现在 commit/push，也没有创建 GitHub Release 或正式分享包。
