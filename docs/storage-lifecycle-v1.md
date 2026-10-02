# 项目长期存储生命周期 V1

## 目标与边界

本机制阻止普通解析、比较、预览和验收把整套临时工件永久留在项目中。当前既有 `.packaging` 内容不迁移、不删除、不重排；没有生命周期标记的 legacy 路径永远不会成为自动清理候选。

| 生命周期 | 放置方式 | 默认保留规则 | 自动清理权限 |
|---|---|---|---|
| TEMP | `.packaging/work/managed/<id>/data`，旁边有 `.lifecycle.json` | 成功立即删除；失败最多 3 个、14 天；运行中超过 7 天才可列为过期 | 仅该托管根直接子目录 |
| CACHE | `.packaging/cache/managed/<identity-sha>/payload`，marker 记录输入身份和 payload SHA | 默认 30 天；同一 identity 内容不一致时拒绝覆盖 | 仅过期且 marker、payload 校验通过的缓存 |
| AUDIT | `.packaging/audits/` 中的小型 JSON / 报告 | 保留轻量结论，不存整树 artifacts、运行时和数据库副本 | 不由 workspace cleanup 删除 |
| MILESTONE | 现有 CAS `snapshots/` + `milestones/` reference | 仅显式选择后长期保留；相同内容共享 SHA 对象 | 永不由 lifecycle cleanup 删除 |
| RELEASE | 现有正式 `release/` ZIP、SHA 和 metadata | 正式分享包保留；中间运行时应放 TEMP | 永不由 lifecycle cleanup 删除 |

`tools/packaging_history.py create` 与 `migrate` API 现在都拒绝隐式创建长期 snapshot。调用者必须显式传 `--keep-milestone`（Python API 必须传 `keep_milestone=True`）。需要保留最终指针时，仍须再显式执行 `promote`。这使普通临时工作与长期历史证据有代码级分界。

## 用法

从项目根目录运行：

```powershell
npm run storage:status
npm run storage:cleanup
npm run storage:cleanup -- --execute
```

`storage:cleanup` 默认只列候选。`--execute` 只能移除 `.packaging/work/managed` 下过期的 TEMP，或 `.packaging/cache/managed` 下过期的 CACHE。目录必须是直接子项、marker 字段必须完整、整棵树不能含符号链接、junction 或其他 reparse point。无 marker、坏 marker、路径越界、reparse、legacy work、milestone、release、正式数据库和地图目录一律跳过或停止。

新脚本通过 `TaskWorkspace` context manager 或生命周期 CLI `begin` / `finish` 建立 workspace。脚本成功退出自动删除临时目录；异常结束保留诊断目录并执行失败保留上限。长任务应把整棵临时运行环境、临时 DB、浏览器 profile 和截图放在 workspace 内，只把小型结论另存为 AUDIT。

## 缓存身份与复用

已有正式 artifacts 继续以正式 map workspace 中的不可变结果为准。新生成的派生缓存可通过 `StorageLifecycle.cache_store()` 登记；identity 必须包含：

- source map SHA-256；
- parser 版本与 parser config/schema 版本；
- common fact schema / identity 版本；
- domain adapter 源码版本或 SHA-256。

`cache_store()` 会验证上述字段及 source map SHA-256 格式。cache key 是 identity 的规范 JSON SHA-256，payload 另算目录清单 SHA-256。命中且 payload 相同则返回现有路径，不复制；同 key 下内容不同则 fail closed。当前没有把正式地图 artifacts 改成 cache，也没有迁移现有 3 GB 历史。

## 容量保护

`storage:status` 返回项目、`.packaging`、work、cache、milestone、release、audit 的 byte 数，列出 `.packaging` 一级目录体积和最近的托管 workspace。警戒阈值：2 GiB caution、3 GiB warning、4 GiB high。阈值只提示，不触发删除，也不豁免人工确认。

Git 忽略规则已包含 `.packaging/`、正式 `app_data` 数据、`dist/`、`node_modules/`、`tmp/` 和 Python cache；本轮没有改 `.gitignore`。生命周期工具、测试、策略文档和小型报告可以正常进 Git。当前用户已有的 untracked 审计资料和截图不会被工具添加、删除或移动。

### 本轮容量快照

2026-09-30 最终核对 `npm run storage:status` 的结果：项目 5,976,311,882 bytes，`.packaging` 3,024,190,686 bytes（约 2.82 GiB，caution）；managed work 1,590 bytes，managed cache 0 bytes。最大项仍为 CAS objects（2,141,737,174 bytes）、release（574,192,800 bytes）和 audits（132,150,549 bytes）。本轮此前执行的 `npm run storage:cleanup` 默认 dry-run 找到 0 个候选、释放 0 bytes。本轮没有迁移、清理或重排现有历史目录。

当前有 3 个本轮 worker 环境尝试失败后留下的诊断 workspace，总计 1,590 bytes；均有 TEMP marker，保留上限 3 个，expiry 按 UTC 记为 2026-10-13。成功的 worker 测试 workspace 已自动退役。这些小型诊断目录是 retention 机制的预期结果，不属于历史 milestone。

### 普通数据任务的空间预算

以历史观察的约 50 MB/地图 artifacts 作为规划量级（不是当前每张地图的保证值）：只更新一张地图时，临时工作区约为一个地图产物集，约 50 MB 再加任务自己的 staging DB/runtime；显式跑完整 18 张地图时，临时 peak 约为单份产物集 0.9 GB，再加一个 staging DB/runtime。peak 取决于实际地图和工具输出，任务必须复用当前正式结果或 identity 相同的缓存，禁止复制 before/after/formal-backup 整树；即使全量任务 peak 接近 1 GB，也不会按历史做法再乘以多套快照。

成功后 TEMP 工作区自动删除；普通 CACHE 最迟 30 天过期。永久保留只剩任务明确输出的小型 audit/manifest 和生命周期事件：当前 6 条 workspace 事件合计 1,506 bytes，平均约 251 bytes/条。因此一次不晋升 milestone 的普通更新，预期永久增量是一个约数百 bytes 的生命周期记录，加该任务实际必要的 KB 到少量 MB 级结论文件；准确 retained size 应以任务输出文件逐项实测为准。被显式批准的 MILESTONE/正式 RELEASE 不属于普通任务预算。

## 已调整的写入入口

- `complete-registered-data.py`、`refresh-common-fact-contexts.py`、`refresh-mammoth-damage.py`、`refresh-monster-release-data.py`：staging 使用托管 TEMP；默认不创建 before/after CAS；显式 `--keep-milestone` 才保留。
- `tools/reparse_history.py`：正式重解析结果需要 `--snapshot-id` 和 `--keep-milestone`；临时 stage 必须位于受管理 workspace。
- `tools/backfill_common_fact_layers.py --execute` 由 CLI 建立托管 workspace 保存构建 staging；直接 API 在实际 rebuild 时必须传入 workspace 路径。`refresh-staged-common-facts.py` 复用其已受管的重解析 stage。
- `review-latest-five-ui.mjs`、parser build、internal preview、friends release runtime、packaged-add comparison verification 和正式 ZIP 验收 CLI 都将临时运行时、数据库副本、浏览器资料、ZIP 解压和 parser build 放入托管 TEMP；成功自动退役，失败走有上限的诊断保留策略。
- `tools/parse_registered_map.py` 是随成品运行的解析器，不依赖开发机 `.packaging`；它把短期解析 staging 放在 OS temp 并在 `finally` 清理，正式输出仍按地图 workspace 提交。测试和小型 SLK 临时解码也使用自动清理的 test/system temp，不复制项目级数据库或历史树。
- `release-gate.ps1` 写入的是 AUDIT / gate report；正式 release ZIP 由独立发布脚本负责，不能交给 TEMP cleanup。

## 不在本轮范围内

- `.packaging` 当前 legacy 历史目录没有被批量重排或迁移；cleanup 不会触碰它们。
- 不复制 before/after/formal-backup 完整地图树做本轮测试。
- 不自动清理旧 release runtime、legacy cache、审计目录或用户保留的唯一证据。
- 正式 app_data、SQLite、地图原件与 artifacts 不属于 workspace lifecycle 的删除根。

## 测试范围

`tests/test_storage_lifecycle.py` 的 18 项 fixture 测试覆盖 workspace 创建、成功自动退役与删除重试、失败上限、milestone / release 保护、cache identity 校验 / 同内容复用 / 冲突拒绝 / 过期、dry-run、execute 范围、路径穿越、reparse 拒绝、app_data / project root / `.git` / milestones / releases 防护和容量状态。Windows 当前账户不允许创建真实 symlink/junction；测试通过注入 reparse 判定确定性验证 fail-closed 分支。
