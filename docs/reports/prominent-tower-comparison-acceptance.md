# 醒目塔数据对比验收报告

验收日期：2026-07-15

## 玩家看到的变化

- 对比完成后默认只显示有变化或需要确认的塔。
- 取消“只看有变化”后，无变化塔显示在列表末尾。
- 已确认的新增、删除和修改使用红色强调。
- 旧值显示为灰色删除线。
- 短数值和短文本的新值整体显示为红色粗体。
- 长技能描述只突出真正变化的文字或完整数字。
- 每座变化塔显示具体变化项数量。
- 页面顶部显示确认变化的塔数量和具体改动数量。
- 无法确认的数据使用黄色，不作为红色确定变化展示。
- 页面继续隐藏代码、内部编号、来源文件、行号、可信度和人工核对字段。

## 修改文件

- `src/modules/comparison/store/comparison-store.ts`
- `src/modules/comparison/pages/ComparisonPage.tsx`
- `src/modules/comparison/utils/text-diff.ts`
- `src/app/styles.css`
- `src/modules/comparison/__tests__/comparison-store.test.ts`
- `src/modules/comparison/__tests__/ComparisonPage.test.tsx`
- `src/modules/comparison/utils/__tests__/text-diff.test.ts`
- `docs/superpowers/specs/2026-07-15-prominent-tower-comparison-design.md`
- `docs/superpowers/plans/2026-07-15-prominent-tower-comparison.md`

## 验证结果

- 对比模块：5 个测试文件、21 项测试通过。
- 新项目：53 个测试文件、244 项测试通过。
- 旧 Python 数据工程：86 项测试通过。
- TypeScript 严格检查：通过。
- React 渲染端构建：通过。
- Electron 主进程构建：通过。
- Electron 预加载构建：通过。
- Electron 实际窗口：当前没有运行，未执行自动窗口截图验收。

## 正式数据库保护

本轮开始和结束时数据库 SHA-256 均为：

`7CFD1F279931FF8A43D9137F87DD18FC4D7E89032076B3CEE5ACDC75E587A735`

最终状态：Migration 6；地图 4；成长塔 17；英雄塔 34；对局 0；对局塔明细 0；快照 0；外键异常 0；完整性检查 ok。

本轮没有修改正式数据库、地图文件、塔数据或解析结果。
