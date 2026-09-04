# 数据对比模块

阶段五实现。所有字段对比与百分比计算放在本模块 Service，不写入页面组件。

## 公共事实四层链路

1. `tools/build_common_fact_layer.py` 从各模块的正式解析工件构建实体、关系、事实和来源，保留逐字段原始变化。
2. `common-fact-comparison-service.ts` 校验地图身份、压缩包和图内容哈希，再比较原始事实、业务事实和结构。
3. `common-fact-domain-adapter.ts` 将变化归属到英雄塔、成长塔、分类塔、怪物、宠物，与已有展示去重，补充未展示的变化。
4. `common-fact-release-audit-service.ts` 检查正式历史版本链、覆盖状态、领域归属和不确定变化基线；`scripts/release-gate.ps1` 将其设为打包前的强制检查。

## 第四层运行

历史工件回填默认只预览，不修改文件：

```powershell
python tools/backfill_common_fact_layers.py
python tools/backfill_common_fact_layers.py --execute --output .packaging/audits/common-fact-backfill.json
npm run audit:common-facts
```

回填只补充公共事实图及其外层清单、审计覆盖标记，不修改正式数据库和原始地图。构建在暂存目录完成，写入失败会恢复旧图和已写入的旧清单。不得通过略过无法读取的地图来完成回填。

`config/common-fact-release-baseline.json` 固定正式版本身份、构建器版本和历史不确定变化的身份/状态摘要。新版本、历史版本丢失、未归属变化、只有原始变化却没有业务解释的工件、缺失或损坏的公共事实图都会阻止发布。疑点增加或消失也必须复核，不能只放宽数量阈值。

当前正式基线包含17个版本。常规门禁按地图修改日期取最新5版，公共事实检查其中4组相邻版本并锁定7条不确定变化签名；全历史模式仍锁定16组相邻版本和313条不确定变化签名。它们不等于独立技能错误，也不代表已经确认正确；仍保留推断、冲突或待确认状态。逐项对账见 `docs/audits/common-fact-closeout-reconciliation.json` 及同名说明，当前门禁报告见 `docs/audits/common-fact-release.json`，报告时间、审计模式和 `passed` 必须一起核对。

`npm run audit:version-data` 默认执行最新5版的10组完整组合，并追加 `config/version-audit-policy.json` 中的固定历史回归对；`npm run audit:version-data:full` 才执行全部历史组合。公共事实对应使用 `audit:common-facts` 与 `audit:common-facts:full`。成品门禁还会检查真实添加、解析、对比以及备份恢复后的公共事实摘要一致性。

## 读取与边界

桌面端由 `BackgroundComparisonService` 调度完整对比和解析完成后的校验，独立的 `comparison-worker.js` 执行原有 `ComparisonService`。主进程只保留轻量地图列表及结果，不展开事实图。一次只运行一个任务，最多接收四个待完成任务；单次执行超过180秒会停止线程并返回可重试错误。线程终止后才发布结果，不保留跨任务的整图缓存。恢复备份先等待后台读取停止，退出程序同时取消任务。

原 `ComparisonService` 仍用于命令行审计和数据回归。单次服务实例最多缓存两份已验证事实图；每次读取仍重新读取清单和压缩文件并校验哈希，避免同一地图重新解析后读到旧值。地图列表仅逐张检查清单、版本和工件可用性，正式对比才执行完整校验。后台执行不减省数据、比较字段或校验步骤。

`app_data/logs/comparison.jsonl` 记录任务开始、完成、失败、耗时及窗口无响应事件；分享版位于用户运行数据目录的同名位置。大批量补充结果只在展开时挂载，切换数据类型时复用未变化的补漏区域。后台结果返回时核对当前地图选择，重置前的任务不能覆盖新状态。

Windows 发布工件时先在正式库父目录下创建新目录，再复制内容、原子更名。不能直接将 `TemporaryDirectory` 中的目录移动进正式库，否则会带入临时目录权限。这个处理不重置已有工件的权限；已有访问错误必须另行核实和授权处理。

防漏覆盖的输入是已解析的模块工件，不是对任意未来地图脚本写法的无条件理解。原始字段变化和未解释内容应保留供核查；原有解析完整性门禁与新内容极限测试仍必须通过。不要将“当前覆盖检查通过”表述为“任何未来改写都绝不会漏”。
