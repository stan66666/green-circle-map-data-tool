# GitHub 远端清理计划

日期：2026-09-29（Asia/Shanghai）

## 远端核验

目标 remote 为 `https://github.com/v4zpvrn9nf-commits/green-circle-map-data-tool.git`。通过只读 GitHub API 确认仓库为 private，默认分支 `main` 当前提交为 `068adbdbaf9723f27b0a725072de25179e4141c7`，远端仅有 `main` 分支与 `v1.0.21` tag。递归 tree 有 833 个文件且未截断，与本地 HEAD 路径集合完全一致。远端有 push 权限。

GitHub Releases / 附件接口两次超时，故附件与发布记录状态保持 `UNKNOWN`；不修改 releases、tags 或 branches。远端树只在本次提交后随正常更新变化，不做网页端手工删除或历史重写。

| 远端路径/范围 | 远端存在 | 本地情况 | 源码引用 | 构建/运行必需 | 可重建 | 历史价值 | 建议 |
|---|---|---|---|---|---|---|---|
| `.packaging/**` | 否 | 本地存在，约 3.024 GB，已忽略；远端当前 tree 无此路径、本地历史可达对象中也无 | 否 | 否 | CAS manifest 可恢复已迁移 snapshot | 高，本地恢复档案 | KEEP LOCAL；不上传、不删除 |
| `tmp/**` | 否 | 本地有 3,678 个 profile/cache 文件，71,272,615 B；HEAD 不含且已忽略 | 否 | 否，预览 profile 可重建 | 是 | 低；远端历史有少量其他缓存 blob | KEEP LOCAL / IGNORE；无远端当前文件可清理 |
| `node_modules/**`、`dist/**`、`coverage/**` | 否 | 本地可有忽略的构建/依赖目录；HEAD 无 tracked path | 否，构建由 package manifest 复现 | 构建时需依赖，但不应进源码树 | 是 | 低 | IGNORE；无远端当前文件可清理 |
| `app_data/database/*.db*` | 否；远端 `app_data` 仅三个 `.gitkeep` | 本机正式数据库与 sidecar 被 ignore | app runtime 读取本地运行数据 | 本机运行需要；不应上传正式库和 sidecar | 用户数据不可随意重建 | 高 | 保留本地数据；远端占位文件保留 |
| `app_data/maps/**`、`backups/**`、`logs/**`、`temp/**` | 否（远端仅有目录占位 `.gitkeep`） | 本机数据按目录规则忽略 | app runtime/用户数据 | 运行期需部分内容 | 用户数据未必可重建 | 高或未知 | KEEP local；远端只有占位文件，不清理 |
| `.zip`、Electron runtime / EXE / DLL | 源码树否；Release 附件未知 | Git 当前 tree 未发现；正式 ZIP 留在 `.packaging/release/` | 否 | 发布 ZIP 可作为 Release 附件，不属于源码树 | 正式发布物不应只靠重建替代 | 高 | 不改 Release；附件审计仍为 UNKNOWN |
| `docs/audits/v901-identity-root-cause/before-report.json` | 当前 tree 否 | 本地 untracked 98,623,881 B；当前 HEAD 无 | 否 | 否 | 重跑成本/语义未确认 | 高，历史审计证据 | KEEP LOCAL / UNKNOWN；不提交、不删除 |
| 其它 `docs/audits/**/*.json` 原始报告 | 当前 tree 否（这些路径为本地新增） | 本地原始报告未跟踪 | 通常不是运行导入；逐项确认前不作确定结论 | 不属于 app build | 有些可重跑、有些含人工核验 | 可能高/未知 | UNKNOWN；不批量上传或删除 |
| `docs/screenshots/**` 中已跟踪的 curated 验收图 | 是，当前 remote tree 与 HEAD 一致 | HEAD 已跟踪多轮验收图 | 不参与 app runtime | 否 | 可重拍，验收语义有历史价值 | 中 | KEEP 已跟踪证据 |
| 本轮文档引用的最终主题截图 | 当前 tree 否，本地新文件 | 本地截图有多个历史轮次；只纳入最终文档明确引用的截图 | 文档引用 | 否 | 可重拍，但留档有验收价值 | 中 | KEEP 选定的最终截图；不批量 stage 旧轮次或运行 profile |
| `src/assets/theme/**`、主题 CSS 和 typography system | 当前 tree 否，本地新文件 | 正式资源/代码；CSS entry 已引用 | 是 | 是，构建依赖 | 原创素材应保留 | 高 | ADD / KEEP |
| `tools/packaging_history.py`、tests 和 `docs/packaging-storage-v2*.md` | 当前 tree 否，本地新文件 | 存储治理工具、测试、规范和报告；CAS payload 分离且被忽略 | 维护/恢复流程引用 | 不是 app runtime，但项目维护需要 | 可由仓库版本恢复 | 高 | ADD；实际 `.packaging` payload 不上传 |
| 当前工作树已删除的 14 个旧主题 CSS/动效文件 | 是，仍在远端 main 与本地 HEAD | 新主题入口不再引用；本地已删除 | 当前样式入口无引用，测试断言旧动效层不渲染 | 否 | 历史 commit 可恢复 | 中 | REMOVE FROM CURRENT BRANCH；正常提交删除，不重写历史 |

## 本轮远端操作

- 审计时没有直接操作或删除远端路径。随后本地创建提交 `2ac60a72852702da996b2f0cc0e4fc53964f1adf`，parent 为审计时确认的远端 `main` SHA `068adbdbaf9723f27b0a725072de25179e4141c7`。
- 普通 `git push origin main` 在 HTTPS/TLS 握手阶段失败，GitHub 未确认接收提交；因此没有可确认的远端当前分支删除或文件新增。最近一次成功核对的远端 main SHA 仍为 `068adb...`，推送失败后未能重新读取远端 SHA。
- 没有修改远端 tag、Release 或附件；Release 附件状态仍未知。
- 未执行 force push、历史重写、GitHub 页面逐个删除。

若后续恢复安全 TLS 连接，推送前先重新读取远端 main SHA；若 main 已前进，不覆盖远端，先按实际差异重新判断。Release 查询不可用不影响源码分支核验，但不对正式发布附件作任何删除决策。
