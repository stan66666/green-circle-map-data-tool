# Tech / Fantasy 源码适配样板

日期：2026-09-21

本轮只适配 Sidebar、首页六入口、Button、Section Header、成长塔 Entity Card、当前地图库 Info Panel 与成长塔 Detail Modal。Minimal、页面顺序、2×3 布局、Sidebar 宽度和业务数据逻辑保持不变。

## Tech — Precision Archive Terminal

| 当前组件 | Source Matrix 来源 | 借用结构 | 本项目重写 | 主动排除 |
|---|---|---|---|---|
| Sidebar | Open MCT `TreeItem/ObjectLabel`；Fluent `NavItem`；Carbon `SideNavLink` | icon、label、状态属于同一点击项；active rail 与尾部状态标记 | 使用现有 route、Lucide 图标和 Core token 重写 | 树缩进、长竖线、Carbon UIShell、品牌样式 |
| Module Entry | Open MCT Object identity；Fluent `NavCategoryItem` | 模块身份、真实名称、摘要、序号和动作在同一记录面 | 保持 2×3，改为切角记录槽、短状态线和局部状态光 | 折叠树、虚构状态、HUD 四角与常驻动画 |
| Button | Fluent Button slots；Blueprint compact/minimal Button | leading icon、label、end cue 共用稳定尺寸；primary/secondary/ghost 独立状态 | 使用现有 Button DOM 和 CSS 状态矩阵重写 | Griffel、Blueprint class、框架依赖与品牌色 |
| Section Header | Open MCT Inspector header；Carbon Structured List header | title 与真实 metadata 同轴，短 datum rail 表示数据区边界 | 用 Core heading 和局部分隔重写 | 把全部标题表格化、伪编号和伪 HUD 文案 |
| Entity Card | Carbon Structured List；Blueprint/Fluent Card slots | preview、identity、metadata、action 是固定槽 | 塔模型继续作 preview，档案序号与主数值固定位置 | 外部 Card 依赖和仅靠阴影的 hover |
| Info Panel | Open MCT Properties；Carbon Structured List | 主身份值高于标签，三个 readout 并列 | 保留当前地图库内部顺序，版本号为主记录 | Inspector 编辑控件和额外嵌套卡片 |
| Detail Modal | Fluent Dialog；Carbon Modal；Blueprint Dialog body/footer | header/body/footer 职责分离，section 使用统一数据轨 | 保留现有 Portal、焦点和关闭行为，仅重写表面与分区 | 外部 overlay/provider、Carbon 巨型 Modal 逻辑 |

截图：

- [Tech 首页、Sidebar、按钮、Section Header、当前地图库](../screenshots/design-system/source-adaptation-tech-home.png)
- [Tech 成长塔 Entity Card](../screenshots/design-system/source-adaptation-tech-entity.png)
- [Tech 冰龙塔 Detail Modal](../screenshots/design-system/source-adaptation-tech-modal.png)
- [Tech 首页灰度检查](../screenshots/design-system/source-adaptation-tech-home-grayscale.png)

## Fantasy — Adventure Codex

| 当前组件 | Source Matrix 来源 | 借用结构 | 本项目重写 | 主动排除 |
|---|---|---|---|---|
| Sidebar | PF2e Bestiary Tracking bookmark navigation；D&D5e/PF2e selected rail | 当前章节与正文方向相连，徽记、标题和状态在一个条目中 | 使用墨绿侧栏、旧金章节签和现有路由重写 | GM 控件、多层边框、Foundry 品牌图标 |
| Module Entry | PF2e Bestiary Tracking category entry；Monster Compendium artwork relation | 图鉴类别先建立身份，编号和动作退到角落 | 以现有模块图标形成原创徽记，保留图鉴编号与 2×3 | GPL 源码、Material 卡片、第三方怪物素材 |
| Button | D&D5e `gold-button` | 实体表面、内层细边、固定图标槽和完整状态 | 改为翡翠表面、细旧金动作边和现有文字按钮 | D&D 美术、金色 glow、品牌徽章与厚重游戏按钮 |
| Section Header | D&D5e items header；PF2e NPC identity header | 章节标题、列语义、category/rank metadata 分层 | 使用原创菱形徽记和不对称旧金分隔 | Pathfinder 术语、原色标签和 Foundry 编辑动作 |
| Entity Card | D&D5e Compendium entry；PF2e result item | 素材、主副标题、类别、rank/level 固定位置 | 使用绿色循环圈塔模型、图鉴索引与纸页层次 | D&D/PF2e 官方资产、购买与拖拽动作 |
| Info Panel | D&D5e/PF2e 实体身份与统计分区 | 主记录、元数据、统计索引分层 | 当前地图库改为档案主记录与三项索引 | 仿羊皮纸、厚金框和字段逐项套卡 |
| Detail Modal | D&D5e NPC header/sidebar/tooltip；PF2e NPC sheet | 素材身份、关键统计、正文、属性按阅读顺序分层 | 使用冰龙塔自身素材与 Core Modal 重写 | 官方纹理、圆形角色卡、规则专用控件 |

截图：

- [Fantasy 首页、Sidebar、按钮、Section Header、当前地图库](../screenshots/design-system/source-adaptation-fantasy-home.png)
- [Fantasy 成长塔 Entity Card](../screenshots/design-system/source-adaptation-fantasy-entity.png)
- [Fantasy 冰龙塔 Detail Modal](../screenshots/design-system/source-adaptation-fantasy-modal.png)
- [Fantasy 首页灰度检查](../screenshots/design-system/source-adaptation-fantasy-home-grayscale.png)

## 灰度与许可证检查

灰度截图中，Tech 仍由切角、单侧活动轨、矩形数据槽、等宽读数和精确短分隔识别；Fantasy 仍由章节签、徽记、纸页边缘、衬线标题与档案阅读节奏识别。两者不依赖青色、墨绿或旧金才能区分。

正式项目没有复制 D&D/PF2e 官方美术、商标或内容，没有复制 Monster Compendium 的 GPL 源码，也没有安装 Fluent、Carbon、Blueprint、Foundry 或其它参考框架。
