# Tech / Fantasy 精装修：源码参考与验收

本轮沿用既有信息架构、路由、数据字段和 Core 组件。Minimal 保持原样。参考仓库均位于项目外的 `../ui-references/`；以下只记录本轮实际查阅并用于视觉结构的源码，不复制实现或游戏资产。

| 当前部位 | 实际参考源码 | 借用的结构 / 状态语法 | 未采用 |
|---|---|---|---|
| Tech Sidebar / 模块入口 | Open MCT `openmct/src/ui/layout/TreeItem.vue` | 单条导航项承载图标、名称和选中轨道；当前模块比普通模块拥有更高权重 | Vue 组件、对象树业务逻辑、连成电路图的长线 |
| Tech 按钮 / 工具操作 | Fluent UI `fluentui/packages/react-components/react-button/library/src/components/Button/renderButton.tsx` | 图标与文字作为同一动作槽，区分 primary、secondary、ghost 与 focus/disabled 状态 | Fluent 依赖、组件源码及品牌样式 |
| Tech 列表 / 属性读数 | Carbon `carbon/packages/react/src/components/StructuredList/StructuredList.tsx` | 记录头、主要数值、次级信息与状态按固定槽阅读；减少同权重卡片套卡片 | Carbon 表格结构、React 实现和完整样式 |
| Fantasy 章节入口 / 实体 | D&D5e `fantasy-candidates/dnd5e/templates/compendium/browser-entry.hbs` | 素材、名称、类别、来源、操作共同形成一条图鉴记录 | D&D 内容、美术、商标、Handlebars 源码 |
| Fantasy 实体状态 / 目录 | PF2e `fantasy-candidates/pf2e/src/module/apps/compendium-browser/components/result-item.svelte` | 条目素材与身份并置、元数据降级、选中态归属于整个条目 | PF2e 规则内容、图标、Svelte 源码 |

本轮没有新增或复制第三方素材。首页罗盘、纸纹、科技坐标纹样和封印沿用项目既有 Theme Asset Kit。改动由本项目 React 与 CSS 重新实现；参考文件仅用于理解结构和状态。

## 完成范围

- **精装修级增强**：Tech/Fantasy 首页封面与六入口、Sidebar、当前地图库和最近版本；成长塔记录、英雄塔肖像式条目；怪物摘要与随机技能池、宠物列表与详情；成长塔档案弹窗。
- **轻量跟进**：分类塔、数据对比、解析检查、备份恢复、界面设置的表面层级与标题/状态。它们沿用既有 DOM 和功能，未单独重构。
- **未修改**：Minimal、地图解析、公共事实、版本比较、identity、历史数据及随机技能池数据内容。

成长塔保留横向记录的阅读节奏；英雄塔改为以单位图片和身份为主体的肖像条目。两者在同一主题中不再只是更换标题的同构卡片。Tech 使用模块读数、状态轨和更明确的命令操作；Fantasy 使用章节入口、图鉴条目与纸页阅读层级。布局位置与点击区域沿用现有页面。

## 实际渲染核验

截图来自生产前端在 Chrome 中的实际渲染，使用本地 V9.0.1 数据库及 `player_profiles.json` 的**只读临时适配层**提供数据；它验证主题与布局，不等同于 Electron 数据服务的端到端测试。预览适配文件未进入正式源码或构建产物。

| 页面，1440 × 900 | Tech | Fantasy |
|---|---|---|
| 首页、Sidebar、当前地图库 | [截图](../screenshots/design-system/finished-surfaces/tech-home.png) | [截图](../screenshots/design-system/finished-surfaces/fantasy-home.png) |
| 成长塔 | [截图](../screenshots/design-system/finished-surfaces/tech-growth.png) | [截图](../screenshots/design-system/finished-surfaces/fantasy-growth.png) |
| 英雄塔 | [截图](../screenshots/design-system/finished-surfaces/tech-hero.png) | [截图](../screenshots/design-system/finished-surfaces/fantasy-hero.png) |
| 怪物 | [截图](../screenshots/design-system/finished-surfaces/tech-monsters.png) | [截图](../screenshots/design-system/finished-surfaces/fantasy-monsters.png) |
| 宠物 | [截图](../screenshots/design-system/finished-surfaces/tech-pets.png) | [截图](../screenshots/design-system/finished-surfaces/fantasy-pets.png) |
| 随机技能池打开 | [截图](../screenshots/design-system/finished-surfaces/tech-pool.png) | [截图](../screenshots/design-system/finished-surfaces/fantasy-pool.png) |
| 冰龙塔详情 | [截图](../screenshots/design-system/finished-surfaces/tech-detail.png) | [截图](../screenshots/design-system/finished-surfaces/fantasy-detail.png) |

1366 × 768 抽查：[Tech 首页](../screenshots/design-system/finished-surfaces/tech-home-1366.png)、[Fantasy 首页](../screenshots/design-system/finished-surfaces/fantasy-home-1366.png)、[Fantasy 英雄塔](../screenshots/design-system/finished-surfaces/fantasy-hero-1366.png)、[Tech 宠物](../screenshots/design-system/finished-surfaces/tech-pets-1366.png)。侧栏在较矮窗口内滚动，正文未横向溢出。

## 验证与剩余问题

- TypeScript、相关 UI 测试和生产构建通过；具体命令与结果见本轮交付说明。
- Electron 原生截图命令在本机加载本地预览地址时出现 `ERR_FAILED (-2)`；上述截图采用生产前端浏览器渲染，因此原生窗口视觉差异尚未单独验证。
- 当前本地地图数据库的部分成长塔、英雄塔和波次名称含乱码，截图忠实显示了原始数据。本轮是纯 UI 工作，未改写来源数据；这些名称的修复需单独追踪数据来源。
- 分类塔与系统工具页只完成视觉收口，细节密度仍弱于核心六区，可留待下一轮人工视觉验收后再精修。
