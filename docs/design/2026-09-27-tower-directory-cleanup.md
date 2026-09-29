# Tech / Fantasy 目录层去数据化

本轮沿用上一轮主题方向和既有 Theme Asset Kit，没有增加外部参考、第三方组件或素材。Sidebar 删除导航编号属性和对应伪元素；当前分组、图标、选中轨道仍用于定位。

成长塔目录卡片在组件结构中仅保留模型与名称，并重新做成 136px 高的横向记录。英雄塔目录卡片仅保留角色图像与名称，采用 230px 高的纵向图鉴陈列。编号、等级、攻击、状态和入口文字不再由 Tech/Fantasy 目录卡片渲染，详情的数据与交互未改。Minimal 仍用原来的卡片分支。

| 1440 × 900 | Tech | Fantasy |
|---|---|---|
| 首页与 Sidebar | [截图](../screenshots/design-system/directory-cleanup/tech-home.png) | [截图](../screenshots/design-system/directory-cleanup/fantasy-home.png) |
| 成长塔目录 | [截图](../screenshots/design-system/directory-cleanup/tech-growth.png) | [截图](../screenshots/design-system/directory-cleanup/fantasy-growth.png) |
| 英雄塔目录 | [截图](../screenshots/design-system/directory-cleanup/tech-hero.png) | [截图](../screenshots/design-system/directory-cleanup/fantasy-hero.png) |

另以 1366 × 768 抽查了 [Tech 成长塔](../screenshots/design-system/directory-cleanup/tech-growth-1366.png) 和 [Fantasy 英雄塔](../screenshots/design-system/directory-cleanup/fantasy-hero-1366.png)，卡片与操作区域未溢出。截图由生产前端和本地 V9.0.1 数据库的只读临时预览生成，主要验证视觉布局；不作为 Electron 数据服务的端到端验证。

本地数据库中部分塔名含乱码，截图忠实呈现原始名称。本轮未修改解析或历史数据。
