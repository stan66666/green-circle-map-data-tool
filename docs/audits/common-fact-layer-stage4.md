# 公共事实第四层收尾记录

日期：2026-09-03（Asia/Shanghai）。

本文记录第四层初次预检时点，后续来源核查与最终基线以[公共事实四层最终收尾](common-fact-layer-closeout.md)为准；下文测试数量和未提交状态均为历史快照。

状态：第四层代码实现与完整 PrePackage 发布预检通过。未打包、未提交 Git、未上传 GitHub。本次使用 `-AllowDirtyWorktree` 验证当前工作区，不等于已建立新的 Git 发布基线，也不包含新成品和 ZIP 的验收。

## 已实现

- 16个正式历史版本的公共事实回填工具，默认预览；执行模式更新图及清单，失败时恢复旧数据。
- 15组相邻版本的公共事实发布审计，和现有120组全版本组合及正反向审计并存。
- 版本身份、构建器、源变化解释、领域归属、不确定变化身份/状态摘要的强制校验。
- 成品真实解析、对比和备份恢复阶段的公共事实覆盖与摘要校验。
- 对比资料不再重复加载，事实图使用两份容量的内容校验缓存，版本列表逐张读取。
- 无法读取的地图仍保留在审计清单，明确失败，不通过过滤数据掩盖错误。
- 修复新工件从临时目录直接移动所导致的 Windows 权限继承风险；经用户确认和 Windows 管理员授权，恢复15处已有生成目录的权限继承并备份原权限。

## 最终验证

执行时间：2026-09-03 00:55:31 至 01:05:20（Asia/Shanghai）。为减少与用户直播争用资源，门禁以 BelowNormal 优先级运行。

- TypeScript：80个测试文件、345项测试全部通过。
- Python：288项测试全部通过，共计633项测试通过。
- 全版本审计：16个版本、120组组合、240次正反向字段回归、120次正式软件入口对比；0失败、0警告。
- 第四层防漏：15组相邻版本全部完成，8646条原始变化、5343条语义变化，未解释工件0、未归属变化0。
- 全项目数据完整性审计及已确认证据缺口精确核对通过；V8.2.4、V8.2.9两版的历史 REVIEW 状态按精确基线保留。
- 273条历史不确定变化的数量和身份/状态摘要与基线完全一致，没有增加、移除或放宽；它们仍不是已经确认正确的数据。
- 类型检查、依赖安全审计、完整构建与渲染资产检查通过；依赖漏洞0。
- 正式数据库审计前后 SHA-256 均为 `f63ca23a5da337c39707cd02a1ddf249e935263d11c4884e69f12c389c176005`。

最终报告：

- `.packaging/gate-reports/release-gate-prepackage-2026-09-02T16-55-31-147Z.json`
- `.packaging/gate-reports/common-fact-release-2026-09-02T16-55-31-147Z.json`
- `docs/audits/version-data-integrity.json`
- `docs/audits/common-fact-release.json`

## 权限故障记录

此前 V8.8.1 的 `artifacts` 目录及多个历史版本的 `common_facts` 目录返回 `EPERM`，导致真实数据测试和审计失败。失败报告保留在 `.packaging/gate-reports/`，没有删除或将其改为通过。

用户确认后，只对预览清单中的15处生成目录恢复权限继承；没有修改原始地图和数据库内容，没有重启电脑、关闭直播软件或改动网络及系统服务。修复报告为 `.packaging/audits/generated-directory-inheritance-admin.json`，原权限备份位于 `.packaging/audits/generated-acl-backup-20260902T165503Z/`。

新解析与回填的发布流程已避免直接将临时目录移动进正式库，防止再次带入临时目录权限。机制依据：[Python 的 Windows mkdir 权限规则](https://docs.python.org/3/library/os.html#os.mkdir)、[Windows 文件安全描述符规则](https://learn.microsoft.com/en-us/windows/win32/fileio/file-security-and-access-rights)。
