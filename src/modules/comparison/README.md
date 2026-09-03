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

当前基线包含16个版本、15组相邻版本，以及313条不确定变化签名。原273条冻结证据中187条保留、86条因来源修正或状态明确退出；另有124条新增条件机制记录及2条历史未知到用户确认的消耗记录进入基线。它们不是313个独立技能错误，也不代表已经确认正确；仍保留推断、冲突或待确认状态。逐项对账见 `docs/audits/common-fact-closeout-reconciliation.json` 及同名说明，当前门禁报告见 `docs/audits/common-fact-release.json`，报告时间和 `passed` 必须一起核对。

原有 `npm run audit:version-data` 的120组全版本组合及正反向回归继续保留。第四层相邻版本审计并不替代它。成品门禁还会检查真实添加、解析、对比以及备份恢复后的公共事实摘要一致性。

## 读取与边界

正式对比每张地图只加载一次资料。服务实例最多缓存两份已验证事实图；每次读取仍重新读取清单和压缩文件并校验哈希，避免同一地图重新解析后读到旧值。版本列表逐张校验，避免同时展开整个历史库。

Windows 发布工件时先在正式库父目录下创建新目录，再复制内容、原子更名。不能直接将 `TemporaryDirectory` 中的目录移动进正式库，否则会带入临时目录权限。这个处理不重置已有工件的权限；已有访问错误必须另行核实和授权处理。

防漏覆盖的输入是已解析的模块工件，不是对任意未来地图脚本写法的无条件理解。原始字段变化和未解释内容应保留供核查；原有解析完整性门禁与新内容极限测试仍必须通过。不要将“当前覆盖检查通过”表述为“任何未来改写都绝不会漏”。
