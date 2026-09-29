# Tech / Fantasy Typography System 与首页编号清理

本轮将文字角色集中在 `src/app/styles/typography-system.css`。Tech 使用系统无衬线字和等宽数字；Fantasy 只在标题、章节和条目名使用现有中文宋体系统栈，正文与控件仍用清晰的系统无衬线字。没有下载或引入字体文件。Minimal 沿用原样。

两主题分别定义并复用：品牌、页眉眉题、页面标题、页面说明、章节标题、实体名称、正文、次级正文、元数据、标签、状态、主/次数字读数、按钮文字、Sidebar 分组和导航项。成长塔和英雄塔名称各有单独角色，继承同一体系但允许横向索引与纵向肖像的权重不同。普通正文保持 1.55～1.6 行高；数字主要使用 tabular-nums，Fantasy 的版本号采用档案式衬线数字。

首页六入口在 React 组件中删除 `模块 01～06` / `图鉴 01～06` 文字和编号属性，同时移除相关旧 CSS。卡片改为图标、模块名称、次级说明三层，箭头只表达悬停/入口状态。Sidebar 编号在上轮已删除，本轮测试再次验证不会出现。

## Before / After（1440 × 900）

| 页面 | Tech Before | Tech After | Fantasy Before | Fantasy After |
|---|---|---|---|---|
| 首页 | [查看](../screenshots/design-system/directory-cleanup/tech-home.png) | [查看](../screenshots/design-system/typography-system/tech-home.png) | [查看](../screenshots/design-system/directory-cleanup/fantasy-home.png) | [查看](../screenshots/design-system/typography-system/fantasy-home.png) |
| 成长塔 | [查看](../screenshots/design-system/directory-cleanup/tech-growth.png) | [查看](../screenshots/design-system/typography-system/tech-growth.png) | [查看](../screenshots/design-system/directory-cleanup/fantasy-growth.png) | [查看](../screenshots/design-system/typography-system/fantasy-growth.png) |
| 英雄塔 | [查看](../screenshots/design-system/directory-cleanup/tech-hero.png) | [查看](../screenshots/design-system/typography-system/tech-hero.png) | [查看](../screenshots/design-system/directory-cleanup/fantasy-hero.png) | [查看](../screenshots/design-system/typography-system/fantasy-hero.png) |

1366 × 768 抽查：[Tech 首页](../screenshots/design-system/typography-system/tech-home-1366.png)、[Fantasy 首页](../screenshots/design-system/typography-system/fantasy-home-1366.png)、[Tech 成长塔](../screenshots/design-system/typography-system/tech-growth-1366.png)、[Fantasy 英雄塔](../screenshots/design-system/typography-system/fantasy-hero-1366.png)。未发现新换行、裁切或横向溢出。

截图使用生产前端和本地 V9.0.1 数据库的只读临时预览。截图中的部分塔名乱码来自当前本地数据，本轮没有改动地图解析或业务数据。完整 TypeScript、正式构建和相关 UI 测试均通过（3 个测试文件，42 项）。
