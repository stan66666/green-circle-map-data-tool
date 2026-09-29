# Theme Reinforcement Reference Mapping

> 源码级拆解已升级到 [2026-09-21-ui-source-reference.md](./2026-09-21-ui-source-reference.md)。本文件保留为上一阶段设计映射记录，不作删除或覆盖。

本记录限定 2026-09-21 主题样板强化的参考来源与转换边界。所有引用均来自实际仓库源码，不复制品牌 DOM/CSS，不引入新依赖，不改变现有信息架构。

## Tech — Precision Archive Terminal

| 本项目组件 | 已核对的真实实现 | 提取的设计语言 | 转换到本项目 |
| --- | --- | --- | --- |
| Sidebar | NASA Open MCT `src/ui/layout/TreeItem.vue`、`src/ui/layout/mct-tree.scss`；IBM Carbon `packages/react/src/components/UIShell/SideNavLink.tsx` 与 side-nav SCSS | Open MCT 将控制、图标、名称放在同一个 tree item；Carbon 以活动轨道、完整点击面、hover/focus/active 区分当前项 | 保留现有按钮 DOM 与宽度；以短活动轨、右侧状态节点和图标响应表示“模块正在工作”，不串联各项，不给图标加独立方框 |
| Button | Fluent UI `react-button/.../Button/renderButton.tsx`、`useButtonStyles.styles.ts`；Blueprint `packages/core/src/components/button/buttons.tsx`、`_button.scss` | leading icon / label / end icon 是同一控件；primary、secondary、subtle、disabled、pressed、focus 各有独立状态；loading 隐藏原内容而不改尺寸 | 保留现有 Button 结构；Primary 增加局部执行轨和方向反馈，Secondary 保持精确边缘，Ghost 只做轻量唤醒；所有反馈控制在 160ms 内 |
| Section Header | Open MCT panel/tree hierarchy；Carbon structured-list 与 side-nav 的短分隔/活动边 | 状态标记与标题形成单一识别单元；分隔线只覆盖需要强调的区段 | 使用短 datum rail、标题、真实 metadata 和局部分隔，删除伪 HUD 角标，不添加无意义编号 |
| Homepage Module Entry | Open MCT `TreeItem.vue` 的 object label/view control 关系；Blueprint `Card` 的 `interactive`/`selected` 状态 | 条目自身承载 identity、状态和动作；interactive 只在可操作项出现 | 现有 2×3 位置不变；用模块编号、数据节点、短状态边和箭头响应组成 System Module Entry，弱化完整卡片边框 |
| Entity Card | Blueprint `Card` 的 compact/interactive/selected；Carbon 内容卡的分层与明确 focus | 实体记录优先呈现 identity，交互态才增加边缘与深度 | 模型素材继续是主体；分类、编号、名称、主数值形成稳定记录层，hover 只点亮记录边与动作提示 |
| 当前地图库 / Info Panel | Carbon structured data/readout 的标签-值层级；Open MCT panel 的局部状态边 | 主身份值强于标签；统计并列；状态光只附着于活动记录 | 不改内部顺序和高度；版本号作为 Active Dataset 主值，三项统计作为 readout，Primary action 使用同一 Command Button 语法 |
| Detail Modal | Carbon `ModalHeader` 的 label/heading/close 分工；Blueprint Dialog 的 header/body/footer 结构 | 标题、上下文、关闭与动作区职责清楚；内容标题使用一致层级 | 保留现有 Modal 信息结构；Header、Section、Footer 统一 datum rail 与局部分隔，去掉伪装饰文字 |

## Fantasy — Adventure Codex / Fantasy Archive

| 本项目组件 | 已核对的真实实现 | 提取的设计语言 | 转换到本项目 |
| --- | --- | --- | --- |
| Sidebar | BookStack `resources/views/entities/list-item-basic.blade.php`、`resources/sass/_lists.scss`；Docusaurus `DocSidebarItem/Link/index.tsx`、`Category/index.tsx` | BookStack 的实体条目把类型轨与内容合成一项；Docusaurus 根据真实 active path 标记当前章节 | 保留现有按钮 DOM；当前项表现为“翻开的章节”：细旧金书签轨、轻纸页面、右侧章节标记，不采用整块绿色背景 |
| Button | BookStack `resources/sass/_buttons.scss`；Quartz `Explorer.tsx` 的 title/folder buttons | 120ms 状态反馈、清楚的 outline/focus/disabled；阅读工具按钮保持轻量，图标与文字从属明确 | Primary 使用成熟翡翠表面、细旧金动作边和图标分隔；Secondary/ Ghost 保持档案控件感，不做宝石或厚金边 |
| Section Header | Quartz `Explorer.tsx` / `explorer.scss` 的 title + group；Docusaurus Breadcrumbs 与 active item | 章节标题与其内容组有明确归属，metadata 作为索引而非装饰 | 使用档案徽记、真实标题、右侧 metadata 和不对称索引线；删除“章节”等伪造附加文字 |
| Homepage Module Entry | BookStack `entity-list-item` 的 icon/content；Docusaurus `DocCard/Layout/styles.module.css` 的快速 hover 状态 | 条目由身份标记、标题和摘要构成；hover 只改变边缘/深度 | 现有六入口顺序和 2×3 不变；转为图鉴章节条目，以 archive number、徽记、标题、描述和翻页提示组成，不做六张普通 SaaS 卡 |
| Entity Card | BookStack book/chapter entity list 的封面/类型/名称层级；Docusaurus DocCard 的内容优先 | 真实内容素材优先于装饰；类型轨与标题形成档案身份 | 保持塔模型为最大视觉主体；编号、塔类和名称作为 Codex Entry 索引，使用局部旧金线与纸页层次，不给字段逐个套框 |
| 当前地图库 / Info Panel | BookStack 的 book/chapter hierarchy；Quartz Explorer 的当前项与次级内容层级 | 当前记录清楚，标签弱、主值强，章节索引作为导航线索 | 不改信息排列；版本号表现为 Current Archive 主记录，统计是档案索引，操作按钮沿用 Archive Button 语法 |
| Detail Modal | BookStack 实体页的名称/路径/内容层级；Docusaurus Breadcrumbs + DocItem 内容结构 | 上下文先于标题，章节标题与正文连续，工具动作独立 | 保留现有 Modal；Header 作为档案扉页，Section Header 使用章节徽记和不对称线，Footer 动作保持现代可用 |

## 明确排除

- 不复制 Open MCT、Carbon、Fluent、Blueprint、BookStack、Quartz、Docusaurus 的品牌外观或源码片段。
- 不引入任何 UI 框架依赖。
- 不改变 Sidebar 宽度、Topbar 高度、首页模块顺序、2×3 位置、当前地图库内容与内部排列。
- 不修改 Minimal，除非共享样式造成回归。
- 不触碰 parser、comparison、public facts、identity、历史数据或地图解析。
