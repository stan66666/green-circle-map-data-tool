# GitHub Final Checkpoint Report

提交前验收：**READY FOR COMMIT**。本报告随唯一主体 checkpoint 预先提交；业务与 Phase 3 门禁继续 PASS。推送属于提交后操作，执行结果以实际远端验证为准，不在提交前预写成功。

## 1. 提交与远端身份

- 起始 HEAD：`2bed62fbc0e5dffd3c60f8dfdc00e6ab6685c1e0`，branch=main。
- Commit message：`feat: checkpoint comparison safety and data coverage architecture`。
- 提交文件数：175，逐项范围见 [Final Preflight](github-final-preflight.md)。所有阶段依赖同一可构建 checkpoint，未强拆中间状态。
- 最终 commit SHA：**本文件所在的 checkpoint commit**。确定性查询：`git log -1 --format=%H -- docs/github-final-checkpoint-report.md`。
- GitHub origin SHA：推送完成后实时 `git ls-remote origin refs/heads/main` 与上述 SHA 核对；本轮提交前实际 fetch 结果为起始 HEAD。
- 推送结果、最终 literal SHA、文件/增删统计、local/origin 一致性：提交后写入本地执行回执 `.packaging/audits/github-final-checkpoint-20261003/execution-receipt.json` 与同目录最终执行报告（local audit artifact not committed），并在本轮最终回复给出。

同一个 commit 的文件无法包含它自身完整 SHA：写入 SHA 会再次改变 commit。这里用文件所属提交精确指认，避免二次 docs commit、amend、虚构推送结果或提交后留下改动的正式报告。上面的 Git 查询及本地回执提供真实身份与后验记录。

## 2. 安全上传边界

明确排除 .packaging/CAS/验证快照/managed、DB/备份/地图/candidate、运行 app_data、dist/node_modules、TEMP/cache/validation、冻结 Parser、release ZIP、完整证据/图/对账账本、截图及机器日志。旧 UI review 脚本及两份 version-data-integrity 原始本地 audit 的已有修改按原 preflight 搁置，不回滚、不误提交。

候选 >1/>10/>50/>100 MiB 均为 0；无运行二进制。真实 token/key/password/private key/authenticated URL/私有连接/实际用户名命中=0。安全 fixture 与检测规则已人工区分，FixtureUser 隐私负例断言保持。

## 3. 本轮治理

两处真实下载路径改为隔离 source 或明确 CLI；Phase 3 重验可以指定新的受控目录。原报告 49 文件/1,717,914 B 先归档本地 CAS，再导出 7 个路径与引用可移植视图；原结论/数值/SHA/失败历史未变。大审计通过 [工件摘要](audits/github-checkpoint-artifact-summary.json) 引用角色、散列、大小与统计，不把完整内容搬入 Git。

最小 ignore 新增运行 app_data、TEMP/validation/cache/parser-build/release/releases/env 和精确 audit 保护，保留空目录占位、env example、fixture 和小型 audits。14 个排除探针与 9 个保留探针全通过，没有全局忽略 json/exe/zip 或整个 audit 树。

冻结 Snapshot Identity 已正常刷新并与 live rules 完全一致；无 Phase 1 业务身份改写、正式数据库迁移或 candidate 登记。

## 4. 本轮实际回归与正式完整性

| 检查 | 结果 |
|---|---|
| build / typecheck / renderer / Electron / Worker | PASS |
| TypeScript 主体范围 | 339/339 PASS |
| Python 指定 16 suites | 184/184 PASS |
| 隐私负例 | 5/5 PASS |
| 非 managed A1 输出拒绝 | PASS，exit=2 |
| Known-Good legacySemanticChanges | 726 |
| candidate gameplay / projection / provenance / knowledge | 75 / 9 / 2 / 5 |
| 完整已知 report SHA / 实际 Worker 相等 | PASS |
| Unknown 事件 / 完整候选并集 | 8,813 / 9,200,508，未截断 |
| NEWLY_DISCOVERED_GAMEPLAY_CHANGE | 0 |
| 正式 DB/W3X/candidate/备份 SHA | 44/44 不变 |
| 删除 / rename / conflict / 意外二进制 | 0 |

本轮恢复 4,139 个既有 CAS 文件（1,528,030,393 B），逐项 SHA 可验证；为通过严格 cached whitespace check，仅清理了 Unknown matcher 一个尾空格（逻辑不变）和审计文档两处行尾；Adapter SHA 正常更新为 `64e957d5a16d4d49cb03bac509503e66f2b3c18df192d8a93329f621df0fdf74`。只重新提取 v901/v902 隔离副本、v882 新 source_only 观察，不改旧运行身份；业务事实、历史 Unknown 及 Known-Good/完整报告结果再次验证。没有全历史或正式地图重解析。原 Phase 3 有界 PASS、Unknown/partial 事实与未证明运行效果边界保持，具体实现及性能见 [Phase 3 Report](data-coverage-phase3-report.md)。

DB SHA `4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`；V9.0.1 SHA `6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938`；candidate SHA `5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417`。正式 DB 全程只读；保护清单本机路径不上传。

## 5. 后续正式打包

本阶段推送成功后停止。正式包属于下一阶段：重验 frozen Electron/Parser 身份一致、独立 Parser 与包基座、隐私和备份/恢复，以及真实启动；不要把本轮 build/源码 Gate 当作正式分享包验收。不修改版本号，不创建 GitHub Release。
