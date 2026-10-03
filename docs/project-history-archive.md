# 项目历史与恢复索引

2026-10-04 的项目清理保留正式地图、数据库、备份、源码历史、解析/对比证据和最终界面验收。旧界面阶段报告、截图和临时诊断已集中存放，原相对路径保存在 ZIP 内。

当前维护入口：

- [最终界面报告](theme-final-art-finish-report.md)
- [最终界面图册](theme-final-art-finish-gallery.html)
- [全项目清理报告](final-project-cleanup-report.md)
- 当前界面验证脚本：`scripts/validation/theme-final-art-finish.mjs`、`theme-final-art-gallery.mjs`、`theme-final-art-protection.mjs`、`theme-final-art-optional-cost.mjs`。

## 恢复档案

归档根目录为 `.packaging/archives/final-cleanup-20261004/`。

| 档案 | 内容与验证记录 |
| --- | --- |
| `pre-cleanup-project.zip` | 清理前 3062 个已跟踪/未忽略文件，包含当时未提交的源码、报告、截图；`_recovery/manifest.json` 保存文件 SHA、HEAD、工作区状态与补丁。整包 CRC 和逐文件 SHA 均已验证。对应 `checkpoint.json`。 |
| `ignored-historical-ui.zip` | 前述恢复档案未包含的 126 个被忽略的旧 UI 文件。对应 `extra-ui-archive.json`。 |
| `transient-diagnostics.zip` | 294 个临时诊断、失败日志、工作区生命周期标记等，保留原路径。对应 `diagnostic-archive.json`。 |
| `earlier-ui-history.zip` | 48 个更早的纯 UI 截图及设计说明。对应 `earlier-ui-archive.json`。 |

上述验证记录与逐项清理计划位于 `.packaging/cleanup-final-20261004/`。`cleanup-plan.json`、`execution-results.json` 和 `earlier-ui-archive.json` 可按原路径查找去向。旧 `docs/github-final-audit.md` 中的历史体积列表仍描述当时状态；其中已归档路径通过本索引恢复。

恢复时先将所需条目解压到独立目录并核对 SHA，再选择需要恢复的文件；不要直接覆盖当前工作区或正式数据库。旧验证脚本可能引用当时的样式和资源，应连同同一阶段的资源一起取出。

## 仍在原位的历史证据

`docs/audits/`、`docs/reports/`、`.packaging/audits/`、`.packaging/gate-reports/`、`.packaging/objects/`、`.packaging/snapshots/`、`.packaging/milestones/` 与已发布 ZIP 继续保留。真实模型/头像、数据模块验收截图和 `2026-09-08-session-recovery.md` 有独立的来源与恢复价值，未按“旧 UI”处理。

最终图册仍依赖的 8 张历史对照图继续位于 `docs/screenshots/theme-art-direction/`，最终验收目录 `docs/screenshots/theme-final-art-finish/` 未迁移。

本轮没有创建正式分享包、提交或推送 Git，也没有重写历史。清理执行脚本是本轮的操作记录，不能对当前工作区直接重复执行。
