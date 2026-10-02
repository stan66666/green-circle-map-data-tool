# GitHub Final Preflight

**READY FOR COMMIT**。2026-10-03；范围为已通过的 Comparison Phase 1、Data Coverage A1/A2/A3、Hardening、Phase 3 聚合 checkpoint。此前 NOT READY 属于上传治理问题；保留旧报告，不改写历史结论。

## 1. 实时 Git 状态

- Branch：`main`；起始/当前 HEAD：`2bed62fbc0e5dffd3c60f8dfdc00e6ab6685c1e0`。
- 已实际 fetch `origin/main`：`2bed62fbc0e5dffd3c60f8dfdc00e6ab6685c1e0`；ahead/behind=0/0。GitHub API 确认 private=true，default_branch=main，具有 push 权限。
- 生成前 staged=175，unstaged tracked=6，untracked=379；两个本轮交付报告随后进入明确候选清单。
- tracked delete=0，rename=0，conflict=0，gitlink=0；无 submodule。原有脏工作区不作重置。
- 最终暂存按下面逐文件 allowlist 执行；暂存后必须校验完全一致、cached diff/check、全部文本内容与大小，才能 commit。

## 2. 应提交文件：精确 allowlist

175 个文件：保留原 preflight 的实现/测试/配置候选、小型 audit 20 文件，加上 Phase 3 正式模块/测试/7 个小型摘要及本轮治理文件。类型、调用入口、Worker 和测试同一 commit，避免无法构建的阶段拆分。

- `.gitignore`
- `config/release-evidence-baseline.json`
- `config/snapshot-rule-identity.json`
- `docs/audits/data-coverage-phase-a1/final-checks.json`
- `docs/audits/data-coverage-phase-a1/real-backup-final-results.json`
- `docs/audits/data-coverage-phase-a1/standalone-comparison-results.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-after.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-before.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-worker-after.json`
- `docs/audits/data-coverage-phase2-hardening/benchmark-worker-before.json`
- `docs/audits/data-coverage-phase2-hardening/hardening-real-audit.json`
- `docs/audits/data-coverage-phase2-hardening/python-tests.json`
- `docs/audits/data-coverage-phase2-hardening/real-map-clusters.json`
- `docs/audits/data-coverage-phase2-hardening/recovery-results.json`
- `docs/audits/data-coverage-phase2-hardening/source-integrity.json`
- `docs/audits/data-coverage-phase2-hardening/storage-compare.json`
- `docs/audits/data-coverage-phase2-hardening/v901-hardening-result.json`
- `docs/audits/data-coverage-phase2-hardening/v902-hardening-result.json`
- `docs/audits/data-coverage-phase2/a2-gate-final.json`
- `docs/audits/data-coverage-phase2/a3-gate.json`
- `docs/audits/data-coverage-phase2/candidate-normalization-proof.json`
- `docs/audits/data-coverage-phase2/official-final.json`
- `docs/audits/data-coverage-phase2/real-ts-result.json`
- `docs/audits/data-coverage-phase3/README.md`
- `docs/audits/data-coverage-phase3/formal-data-integrity.json`
- `docs/audits/data-coverage-phase3/gate.json`
- `docs/audits/data-coverage-phase3/performance-storage.json`
- `docs/audits/data-coverage-phase3/reconciliation-summary.json`
- `docs/audits/data-coverage-phase3/unknown-density-summary.json`
- `docs/audits/data-coverage-phase3/validation-summary.json`
- `docs/audits/github-checkpoint-artifact-summary.json`
- `docs/changes/v1.0.23.md`
- `docs/comparison-final-accuracy-gate.md`
- `docs/comparison-root-cause-repair.md`
- `docs/comparison-system-audit-v2.json`
- `docs/comparison-system-audit-v2.md`
- `docs/comparison-system-phase1-repair.json`
- `docs/comparison-system-phase1-repair.md`
- `docs/data-coverage-phase-a1-repair.json`
- `docs/data-coverage-phase-a1-repair.md`
- `docs/data-coverage-phase2-hardening.json`
- `docs/data-coverage-phase2-hardening.md`
- `docs/data-coverage-phase2-report.json`
- `docs/data-coverage-phase2-report.md`
- `docs/data-coverage-phase3-report.json`
- `docs/data-coverage-phase3-report.md`
- `docs/github-checkpoint-preflight.md`
- `docs/github-final-checkpoint-report.md`
- `docs/github-final-preflight.md`
- `docs/latest-map-comparison-root-cause-audit.json`
- `docs/latest-map-comparison-root-cause-audit.md`
- `docs/packaging-storage-v2.md`
- `docs/storage-lifecycle-v1.md`
- `package-lock.json`
- `package.json`
- `scripts/StorageLifecycle.psm1`
- `scripts/analysis/comparison-final-accuracy-gate.ts`
- `scripts/analysis/comparison-phase1-repair-gate.ts`
- `scripts/analysis/complete-registered-data.py`
- `scripts/analysis/refresh-common-fact-contexts.py`
- `scripts/analysis/refresh-data-coverage-a1.py`
- `scripts/analysis/refresh-mammoth-damage.py`
- `scripts/analysis/refresh-monster-release-data.py`
- `scripts/analysis/refresh-staged-common-facts.py`
- `scripts/analysis/report-coverage-hardening.py`
- `scripts/analysis/report-data-completion.py`
- `scripts/analysis/restore-hardening-samples.py`
- `scripts/analysis/validate-coverage-hardening.py`
- `scripts/analysis/validate-coverage-hardening.ts`
- `scripts/analysis/validate-data-coverage-a1.py`
- `scripts/analysis/validate-data-coverage-phase2.py`
- `scripts/analysis/validate-data-coverage-phase2.ts`
- `scripts/analysis/validate-phase3.py`
- `scripts/analysis/validate-phase3.ts`
- `scripts/analysis/verify-hardening-recovery.ts`
- `scripts/analysis/verify-packaged-add-and-compare.ts`
- `scripts/build-map-parser.ps1`
- `scripts/package-friends-release.ps1`
- `scripts/package-internal-preview.ps1`
- `scripts/release-gate.ps1`
- `src/electron/__tests__/comparison-worker.test.ts`
- `src/modules/backup/services/__tests__/coverage-fact-retention.test.ts`
- `src/modules/comparison/components/DataCoveragePanel.tsx`
- `src/modules/comparison/components/__tests__/DataCoveragePanel.test.tsx`
- `src/modules/comparison/pages/ComparisonPage.tsx`
- `src/modules/comparison/services/__tests__/announcement-audit-service.test.ts`
- `src/modules/comparison/services/__tests__/common-fact-comparison-service.test.ts`
- `src/modules/comparison/services/__tests__/comparison-service.test.ts`
- `src/modules/comparison/services/__tests__/data-coverage-comparison-service.test.ts`
- `src/modules/comparison/services/__tests__/mechanic-comparison-service.test.ts`
- `src/modules/comparison/services/__tests__/new-content-extreme.test.ts`
- `src/modules/comparison/services/__tests__/phase1-snapshot-identity.test.ts`
- `src/modules/comparison/services/__tests__/real-map-comparison-entry.test.ts`
- `src/modules/comparison/services/__tests__/real-map-comparison-regression.test.ts`
- `src/modules/comparison/services/__tests__/tower-comparison-service.test.ts`
- `src/modules/comparison/services/__tests__/unknown-hardening.test.ts`
- `src/modules/comparison/services/classified-tower-comparison-service.ts`
- `src/modules/comparison/services/common-fact-comparison-service.ts`
- `src/modules/comparison/services/common-fact-domain-adapter.ts`
- `src/modules/comparison/services/comparison-service.ts`
- `src/modules/comparison/services/data-coverage-comparison-service.ts`
- `src/modules/comparison/services/legacy-proof-boundary.ts`
- `src/modules/comparison/services/mechanic-comparison-service.ts`
- `src/modules/comparison/services/snapshot-identity.ts`
- `src/modules/comparison/services/tower-comparison-service.ts`
- `src/modules/comparison/services/unknown-identity-matcher.ts`
- `src/modules/comparison/types/comparison.ts`
- `src/modules/comparison/types/map-artifact.ts`
- `src/modules/comparison/utils/__tests__/comparison-change-deduplication.test.ts`
- `src/modules/comparison/utils/__tests__/comparison-inversion.test.ts`
- `src/modules/comparison/utils/__tests__/phase1-formula-contract.test.ts`
- `src/modules/comparison/utils/change-assessment.ts`
- `src/modules/comparison/utils/change-magnitude.ts`
- `src/modules/comparison/utils/comparison-change-deduplication.ts`
- `src/modules/comparison/utils/comparison-inversion.ts`
- `src/modules/comparison/utils/data-coverage-presentation.ts`
- `src/modules/comparison/utils/fact-knowledge.ts`
- `src/modules/maps/services/__tests__/canonical-coverage-service.test.ts`
- `src/modules/maps/services/__tests__/coverage-ledger-service.test.ts`
- `src/modules/maps/services/__tests__/map-artifact-readiness.test.ts`
- `src/modules/maps/services/__tests__/map-artifact-runner.test.ts`
- `src/modules/maps/services/__tests__/map-artifact-service.test.ts`
- `src/modules/maps/services/__tests__/mechanic-fact-service.test.ts`
- `src/modules/maps/services/canonical-coverage-service.ts`
- `src/modules/maps/services/coverage-ledger-service.ts`
- `src/modules/maps/services/map-artifact-runner.ts`
- `src/modules/maps/services/map-artifact-service.ts`
- `src/modules/maps/services/map-file-service.ts`
- `src/modules/maps/services/mechanic-fact-service.ts`
- `src/modules/maps/types/map-artifact.ts`
- `src/shared/types/common-fact-layer.ts`
- `src/shared/types/data-coverage.ts`
- `src/shared/types/mechanic-fact.ts`
- `src/shared/types/snapshot-identity.ts`
- `tests/test_backfill_common_fact_layers.py`
- `tests/test_build_monster_repository.py`
- `tests/test_comparison_phase1_contract.py`
- `tests/test_coverage_ledger.py`
- `tests/test_data_coverage_a2.py`
- `tests/test_jass_static_graph.py`
- `tests/test_mechanic_domains.py`
- `tests/test_mechanic_facts.py`
- `tests/test_mechanic_persistence.py`
- `tests/test_packaging_history.py`
- `tests/test_parse_registered_map.py`
- `tests/test_release_gate_scripts.py`
- `tests/test_skill_mechanisms.py`
- `tests/test_snapshot_identity.py`
- `tests/test_storage_lifecycle.py`
- `tests/test_verified_tower_damage_text.py`
- `tests/test_verify_friend_release_package.py`
- `tools/analyze_w3x.py`
- `tools/backfill_common_fact_layers.py`
- `tools/build_common_fact_layer.py`
- `tools/build_coverage_evidence.py`
- `tools/build_coverage_facts.py`
- `tools/build_mechanic_facts.py`
- `tools/build_monster_repository.py`
- `tools/build_player_tower_modules.py`
- `tools/build_raw_evidence_layer.py`
- `tools/build_script_index.py`
- `tools/build_source_inventory.py`
- `tools/coverage_ledger.py`
- `tools/data/comparison-proof-policy.json`
- `tools/extract_tower_profiles.py`
- `tools/import_map_version.py`
- `tools/jass_static_graph.py`
- `tools/packaging_history.py`
- `tools/parse_registered_map.py`
- `tools/reparse_history.py`
- `tools/skill_source_decisions.py`
- `tools/snapshot_identity.py`
- `tools/storage_lifecycle.py`
- `tools/verified_tower_damage_text.py`
- `tools/verify_friend_release_package.py`

## 3. 不应提交文件

`.packaging`、CAS 对象/快照/managed workspace、app_data 运行数据、DB/备份、W3X/W3M/MPQ/candidate、dist/node_modules、TEMP/cache/validation、Parser 冻结二进制、release ZIP、完整 comparison/mechanic/resolution、ledger samples、截图、运行日志、私有绝对路径清单均不提交。既有 tracked `.gitkeep` 保持。

旧 UI review 改动 `scripts/analysis/review-latest-five-ui.mjs`、两份 tracked `docs/audits/version-data-integrity.md/json` 明确留本地，按原 preflight 搁置；不属于漏提交的源码候选。其余未列入 allowlist 的 audit/截图亦未选择、未删除。

## 4. 大文件与二进制检查

全部候选 >1 MiB=0、>10 MiB=0、>50 MiB=0、>100 MiB=0；无二进制、数据库、地图、CAS 实体。最大候选仍小于 1 MiB。无需 Git LFS。

## 5. 敏感与本机内容检查

逐文件扫描 GitHub/service token、API key、private key、credential/password assignment、authenticated URL、private IP、实际用户名、用户/下载绝对路径；真实凭据命中=0。人工复核安全匹配：隐私负例为 FixtureUser；生产代码的 Users 模式是检测器；Windows 路径 fixture、解析器 token、依赖 registry URL 均为合法源码/示例，不是机器凭据。

两个已确认下载目录入口已消除：Phase 1 Gate 读取隔离 `source/`；A1 验证接受显式 `--workspace` 与 `--candidate` 并拒绝非运行中 managed workspace。Phase 3 验证可通过 `GREEN_CIRCLE_VALIDATION_WORKSPACE` 指定新的受控恢复目录。

## 6. 文档与 ignore 治理

原报告先归档本地 CAS `github-checkpoint-original-reports-20261003`（49 文件，1,717,914 B），再导出 7 份可移植视图。仅转换路径/引用并附原件 SHA；JSON 递归对照确认所有其他结果不变。不存在失效本地 Markdown 链接；未提交完整工件改成明确的 local audit/CAS 描述。正文不伪造当年成功，不修改 FAIL/Unknown/知识或玩法结论。

[小型工件索引](audits/github-checkpoint-artifact-summary.json) 保留大工件 role、SHA、logical bytes、事件统计及 retained location class；不复制原件。

`.gitignore` 保留既有规则，增加 app_data 整体运行数据保护并保留 3 个占位文件，TEMP/validation/cache/parser-build/release/releases/env，以及精确完整 audit 路径。14 个禁交路径探针全部被忽略；9 个源码/fixture/env-example/小型审计探针仍可提交。没有全局 json/exe/zip 或整个 docs/audits 忽略。

## 7. 本轮实际回归

| 门禁 | 结果 |
|---|---|
| npm run build | PASS，typecheck、renderer、Electron/Worker 完成；未制分享包 |
| TypeScript Comparison/Maps/Backup/Worker/Phase 3/Hardening | 339/339 PASS，0 failure |
| Python Phase 1/A1/A2/Phase 3/Snapshot/Parser/Lifecycle/Mechanic | 184/184 PASS，0 failure/error/skip |
| 隐私负例验证 | 5/5 PASS，断言未降低 |
| A1 参数保护 | help 正常；非 managed workspace 被拒绝，exit=2 |
| Known-Good 实际重比较 | legacySemanticChanges=726 |
| V9.0.1 → V9.0.2 candidate | gameplay=75 / projection=9 / provenance=2 / knowledge=5 |
| 完整已知结果 | SHA `acde76269e1578568765d896b28d9d8f0e3fff6981fea0fe615240046e44fd4c`，与已验收结果一致 |
| 真实 Worker | 完整结果与直接 Comparison 相等 |
| Unknown / 身份候选 | 8,813 events 保留；9,200,508 关系并集未截断 |
| Phase 3 | 44 mechanic changes / 907 knowledge gains / 905 coverage regressions；NEWLY_DISCOVERED_GAMEPLAY_CHANGE=0 |
| git diff --check | PASS；无意外删除或冲突 |

仅恢复现成 CAS 的 4,139 文件、1,528,030,393 B，逐项 SHA 校验。第一次恢复与比较没有执行 Parser；随后 cached diff 审核发现 3 处尾部空白并清理，其中 Unknown matcher 仅删除一个尾空格，逐行 rstrip 对照证明逻辑未变。严格字节身份因此正常更新：仅对 v901/v902 隔离副本按现有 Parser 重新提取，对 v882 只补新 source_only 观察；旧运行及 Unknown 工件不覆盖，已重新验证业务身份、值和原未知记录保留。没有全历史重解析或正式数据写入。原 Phase 3 门禁与性能测量保留；本轮完整回归输出在本地受控归档，不提交机器日志。集成测试依赖本地私有数据；仓库无数据 clone 只运行 fixture 测试，不能把正式数据提交来伪造 CI 可用性。

复现：`npm run build`；原 Phase 3 报告列出的 Vitest 范围，使用 `--exclude .packaging/** --maxWorkers=1`；设置上述 managed workspace 环境参数后运行 `python scripts/analysis/validate-phase3.py tests` 和 `npx tsx --tsconfig tsconfig.electron.json scripts/analysis/validate-phase3.ts`（后者需恢复隔离工件及 hardening-report）。隐私测试：`python -m unittest discover -s tests -p test_verify_friend_release_package.py`。

## 8. Snapshot Identity

`config/snapshot-rule-identity.json` 为 packaged TypeScript fallback，随源码提交；已用 `python tools/snapshot_identity.py config/snapshot-rule-identity.json` 正常刷新，逐字段等于 live source。Python Build SHA `e2d855971243f77dfb6b8fe1c07f888e2686841c75fdb9eec9f670dbcdcad6d6`，Adapter SHA `64e957d5a16d4d49cb03bac509503e66f2b3c18df192d8a93329f621df0fdf74`。业务源码未因治理修改。

源码检出后若字节/换行/规则变动，按原契约重新生成冻结身份并构建；正式打包另需核对 Electron fallback 与独立 Parser runtime identity 一致，不冒用此 checkpoint 的旧 SHA。

## 9. 正式数据完整性

44/44 正式 DB、历史地图、candidate、既有备份 SHA 与既有保护基线及本轮运行前后全相同；DB 仅只读，V9.0.2 未登记。

- DB：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。
- V9.0.1：`6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938`。
- candidate：`5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417`。

[Phase 3 可移植完整性摘要](audits/data-coverage-phase3/formal-data-integrity.json) 列出原有 44 项逻辑角色与 SHA；实际绝对路径清单仅本地保留。

## 10. Commit 与停止点

一个完整 checkpoint：`feat: checkpoint comparison safety and data coverage architecture`。只精确暂存上述文件，cached diff 最终一致后 commit，再正常 push 私有 origin/main 并 fetch/实时核实 0/0。远端分歧则停止，不 rebase/reset/force/history rewrite。推送后停止；不制分享包或 GitHub Release。
