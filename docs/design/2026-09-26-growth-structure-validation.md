# 成长塔页面：结构级主题验证

本轮仅处理成长塔页面的 Tech 与 Fantasy Archive 表现。页面标题、搜索、地图版本选择、数量、列表、模型、基础属性和详情入口保留原位；Minimal 与其他页面未铺开。结构依据是 [Tech 源码矩阵](2026-09-21-ui-source-reference.md) 和 [Fantasy 源码矩阵](../2026-09-21-fantasy-source-search.md)，参考仓库位于项目外的 `../ui-references/`。

## 源码到当前组件

| 当前组件 | 真实参考组件与源码路径 | 旧结构 → 本轮结构 | 采用原因与边界 |
|---|---|---|---|
| Tech 目录区 | Open MCT `ObjectName`：`openmct/src/ui/inspector/ObjectName.vue`、`src/ui/inspector/inspector.scss`；Carbon `StructuredList`：`carbon/packages/react/src/components/StructuredList/StructuredList.tsx`、`packages/styles/scss/components/structured-list/_structured-list.scss` | 普通标题、数量、卡片容器 → 档案区身份、来源说明、独立数量读数、实体记录列表 | 采用对象身份高于属性、header 与记录分层的组织方式。保留本项目搜索和地图筛选；不移入 Open MCT 编辑器或 Carbon 表格 DOM。 |
| Tech 成长塔实体 | Carbon `StructuredListRow/Cell`（同上）；Fluent `CardHeader/CardPreview/CardFooter`：`fluentui/packages/react-components/react-card/library/src/components/CardHeader/renderCardHeader.tsx` 等同目录组件；Blueprint `Card`：`blueprint/packages/core/src/components/card/card.tsx` | 旧卡片的 header、居中模型、底部标题/按钮 → 实体头、模型槽、身份与主数值、状态、整行操作 | 借鉴稳定信息槽与整条记录的点击状态。React/CSS 全部按当前项目重写，未引入组件库。hover 改变记录面和模型呈现，selected 保留状态，focus/active 独立。 |
| Tech 详情 | Open MCT `PropertiesComponent`：`openmct/src/plugins/inspectorViews/properties/PropertiesComponent.vue`、`src/ui/inspector/inspector.scss`；Carbon `StructuredList`（同上） | 均匀属性格与连续技能卡 → 身份头、核心三值、次级属性、来源状态、连续技能记录 | 主数值优先，来源状态降级为审阅信息；保留原 Portal、关闭行为和技能等级控件。没有复制 Inspector 业务逻辑。 |
| Fantasy 目录区 | D&D5e `items-header`：`dnd5e/templates/actors/parts/actor-features.hbs`、`dnd5e/less/v2/items.less`；BookStack chapter/list hierarchy：`bookstack/resources/sass/_lists.scss` | 普通列表标题 → 章节身份、目录名称、来源说明和条目总数 | 章节标题兼目录索引，不添加假章节或官方术语；保留原目录顺序与搜索。 |
| Fantasy 成长塔实体 | D&D5e `browser-entry`：`dnd5e/templates/compendium/browser-entry.hbs`、`dnd5e/less/v2/compendium-browser.less`；PF2e `result-item`：`pf2e/src/module/apps/compendium-browser/components/result-item.svelte` | 旧模型居中、文字压在底部 → 图鉴条目头、与文字并置的本项目模型、实体身份、等级/攻击、档案动作 | 借素材与身份、等级、类别同属一个条目的关系；selected 是当前条目的书页边缘与动作状态。不使用 D&D/PF2e 插画、徽章、商标、游戏内容，也不复制 Svelte/Handlebars 源码。 |
| Fantasy 详情 | D&D5e `npc-header`、`npc-sidebar`：`dnd5e/templates/actors/npc-header.hbs`、`dnd5e/templates/actors/npc-sidebar.hbs`；PF2e NPC sidebar：`pf2e/static/templates/actors/npc/partials/sidebar.hbs`、`pf2e/src/styles/actor/npc/_sidebar.scss` | 通用详情格 → 实体身份页眉、核心属性索引、次级属性、游戏说明、技能篇章 | 采用实体页的阅读顺序与图像/身份关系；仍用绿色循环圈自己的模型与档案数据，不照搬 Foundry 专用控件或外部资产。 |

实现集中在 `src/shared/components/towers/TowerManagementPage.tsx`、`TowerModelCard.tsx`、`TowerPlayerProfileDialog.tsx` 和 `src/app/styles/growth-tower-structure-validation.css`。成长塔组件仅在 Tech/Fantasy 启用新结构；Minimal 走原分支。详情弹窗的重组也只在这两个主题的成长塔档案启用。没有改数据解析、公共事实、版本对比或英雄塔行为。

## 同尺寸实际渲染截图

全部截图为 1440 × 900 的生产前端渲染。视觉核验使用本地 V9.0.1 数据库中的成长塔记录和同版本 `player_profiles.json`；通过临时只读浏览器适配层提供给前端，因此这些截图验证界面结构与主题状态，不充当 Electron 数据服务的端到端测试。临时适配文件位于构建输出目录，不纳入正式源码或发布包。

| 状态 | Tech | Fantasy Archive |
|---|---|---|
| 完整页面 | [截图](../screenshots/design-system/structure-tech-growth-page.png) | [截图](../screenshots/design-system/structure-fantasy-growth-page.png) |
| 冰龙塔条目近图 | [截图](../screenshots/design-system/structure-tech-growth-card.png) | [截图](../screenshots/design-system/structure-fantasy-growth-card.png) |
| 冰龙塔已选中 | [截图](../screenshots/design-system/structure-tech-growth-selected.png) | [截图](../screenshots/design-system/structure-fantasy-growth-selected.png) |
| 冰龙塔详情 | [截图](../screenshots/design-system/structure-tech-growth-modal.png) | [截图](../screenshots/design-system/structure-fantasy-growth-modal.png) |

两主题在同尺寸下保留相同的操作位置。Tech 通过实体记录、数据槽、状态轨和等宽档案读数组织内容；Fantasy 通过章节索引、实体素材并置、纸页阅读分区和条目状态组织内容。差异来自内部结构与阅读节奏，不仅来自换色。

## 验证

- `npm run build` 通过，包含 TypeScript、生产前端构建、资源可达性校验与 Electron 构建。
- `npx vitest run src/shared/components/towers/TowerModelCard.test.tsx src/app/__tests__/TowerPages.test.tsx`：2 个文件、19 项通过。
- 八张截图均已人工查看。未发现溢出、错位或 Tech/Fantasy 主题串色。卡片近图通过只读预览样式放大单条记录；正式页面不包含该放大样式。
- 未引入新 UI 框架或复制参考项目的官方素材、品牌内容、受限游戏资产。

## 框架精修（同日续）

仅调整成长塔 Tech/Fantasy 的样式，没有改变 DOM、数据字段或交互。检查实际渲染时发现旧全局卡片规则的优先级高于本页样式，使紧凑高度和部分边界调整没有生效；现将覆盖范围严格限定到 `.tower-page-growth`，并提高专属规则优先级。保留实体头、模型、身份、主数值、状态、操作和详情的顺序。

- 条目从旧全局规则下的约 286px 视觉高度收至 192px；1440×900 下可同时看到更多条目，1366×768 仍保持两列。
- Tech 删除默认完整围框、模型贯穿分隔线、数值单元格边线和独立底栏背景；状态与主数值并列，选中时才强化轨道和角标。
- Fantasy 删除四边式边缘、模型区与文字区的硬竖线、重复菱形和表格线；模型与条目身份共享纸页表面，选中时才显现条目标记。
- 两主题的详情弹窗减去多余的主数值单元格线和侧栏双线；保留身份、属性、技能与来源层级。

| 截图（1440×900） | Tech | Fantasy Archive |
|---|---|---|
| 完整页面 | [查看](../screenshots/design-system/polish-tech-growth-page.png) | [查看](../screenshots/design-system/polish-fantasy-growth-page.png) |
| 单条近图 | [查看](../screenshots/design-system/polish-tech-growth-card.png) | [查看](../screenshots/design-system/polish-fantasy-growth-card.png) |
| 已选中 | [查看](../screenshots/design-system/polish-tech-growth-selected.png) | [查看](../screenshots/design-system/polish-fantasy-growth-selected.png) |
| 详情弹窗 | [查看](../screenshots/design-system/polish-tech-growth-modal.png) | [查看](../screenshots/design-system/polish-fantasy-growth-modal.png) |

窗口缩放复核：[Tech 1366×768](../screenshots/design-system/polish-tech-growth-1366.png)；[Fantasy 1366×768](../screenshots/design-system/polish-fantasy-growth-1366.png)。截图仍采用上述生产前端与本地地图数据快照的只读预览方式。
