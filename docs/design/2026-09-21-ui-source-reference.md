# UI Reference Source Library — 源码级拆解报告

本报告只记录参考源码，不包含 UI 施工方案或代码移植。现有主题样板保持不动，后续必须经人工选定具体参考组件后才能适配。

## 1. 本地参考库与隔离状态

- 位置：`C:\Users\wuhu~\Documents\ui-references`（当前项目的 sibling 目录）。
- 获取方式：全部为 `depth=1`、`filter=blob:none` 的 shallow + sparse clone，只检出与 navigation、button、toolbar、panel、modal、card、breadcrumb、TOC、status 直接有关的目录。
- 隔离：不在当前项目目录中，不进入项目 Git、package dependency、TypeScript、Vite/Electron 打包或测试扫描。
- 状态：所有参考仓库均为 clean worktree；没有修改参考源码。
- Quartz 说明：当前默认分支为 v5，UI 组件已拆到 `@quartz-community/*` 包；为了查看仓库内最后一代 Explorer / ContentMeta / TOC 实现，另建同仓库 `quartz-v4` 浅克隆，只作历史结构证据。

## 2. 版本与许可证边界

| 仓库 | 分支 / commit | License | 参考、修改、再分发 | 若未来复制源码片段 |
| --- | --- | --- | --- | --- |
| `nasa/openmct` | `master` / `e1a65cdbee343d7bed9551c6c281a2782b170842` | Apache-2.0 | 允许使用、修改、分发 | 保留许可证、版权与文件头；标明修改；同时检查仓库 `LICENSES.md` 的附加第三方许可 |
| `microsoft/fluentui` | `master` / `babf26015958505fc6fc0216724f2f61244f829c` | MIT | 允许使用、修改、分发 | 在复制或实质性片段中保留版权和 MIT 许可文本 |
| `carbon-design-system/carbon` | `main` / `8472ccac7c2150ef317617063da6b82058812319` | Apache-2.0 | 允许使用、修改、分发 | 保留许可证和版权/归属声明，标明修改；若后续出现 NOTICE 则随分发保留 |
| `palantir/blueprint` | `develop` / `da8bc148ca040320273c5c15e4b79a0b1443077e` | Apache-2.0 | 允许使用、修改、分发 | 保留许可证、版权和源码文件头，标明修改 |
| `patternfly/patternfly-react` | `main` / `d922b9c2b3e42d12dbc3a4aa04a675a897565907` | MIT | 允许使用、修改、分发 | 保留版权和 MIT 许可文本 |
| `BookStackApp/BookStack` | `development` / `cf133540b13073e18e08f10b65a2aff2be0f155e` | MIT | 允许使用、修改、分发 | 保留版权和 MIT 许可文本 |
| `jackyzha0/quartz` | `v5` / `97a2d05f80c4c50534959b1d0d41cc4b3895625e` | MIT | 允许使用、修改、分发 | 保留版权和 MIT 许可文本；v5 外部组件包还需分别核对其包许可 |
| `jackyzha0/quartz` 历史结构快照 | `v4` / `d25a6eabf96751ffca56f8a8139272def7a65041` | MIT | 允许使用、修改、分发 | 保留版权和 MIT 许可文本 |
| `facebook/docusaurus` | `main` / `714d743f9c461839b7e7d6101e2b65ac43a37956` | MIT | 允许使用、修改、分发 | 保留版权和 MIT 许可文本；文档内容另有 `LICENSE-docs`，本轮不引用文档内容 |
| `vuejs/vitepress` | `main` / `3a49d35002f54531b121c99ee1b35239b99b7342` | MIT | 允许使用、修改、分发 | 保留版权和 MIT 许可文本 |

本轮没有复制这些仓库的源码到正式项目，因此当前没有新增 attribution 文件的需要。

## 3. 适配等级

- **A — 可较直接适配**：React + TypeScript，slot/state 结构与当前组件接近；可重写成本项目组件而不引入框架。
- **B — 结构可借**：Vue、Preact 或 Blade/PHP；只借 DOM hierarchy、spacing、state grammar、信息权重。
- **C — 仅作观察**：实现依赖其框架、运行时或业务模型，迁入成本大于收益。

## 4. Tech Component Source Matrix

### T1. Sidebar / Navigation Item — A/B

1. **仓库**：Open MCT + Fluent UI；Carbon 作为活动轨验证。
2. **组件**：Open MCT `TreeItem` / `ObjectLabel`；Fluent `NavItem`；Carbon `SideNavLink`。
3. **源码**：`openmct/src/ui/layout/TreeItem.vue`、`openmct/src/ui/components/ObjectLabel.vue`；`fluentui/packages/react-components/react-nav/library/src/components/NavItem/renderNavItem.tsx`、`useNavItemStyles.styles.ts`；`carbon/packages/react/src/components/UIShell/SideNavLink.tsx`。
4. **样式 / Token**：`openmct/src/ui/layout/mct-tree.scss`、`openmct/src/styles/_constants-darkmatter.scss` 的 `$colorItemTree*`；Fluent `react-nav/.../sharedNavStyles.styles.ts`；Carbon `packages/styles/scss/components/ui-shell/side-nav/_side-nav.scss`。
5. **结构核心**：Open MCT 是 `treeitem > item > view-control + ObjectLabel(type icon + status indicator + name) + loading`；Fluent 是单一 root slot 内的 `icon + children`，selected 状态在 root/indicator/icon 三层统一应用；Carbon 是 `SideNavItem > link > optional icon + text`。
6. **关键原因**：图标、名称、状态属于同一个可点击导航项；selected 是明确状态，不靠把每个图标包成独立盒子。
7. **适合借用**：当前 `button > icon + label + active marker` 可直接映射 Fluent 状态模型，并借 Open MCT 的类型图标/状态点分工、Carbon 的活动轨。
8. **绝对不搬**：Open MCT 树的展开控制、拖拽、对象路由和深层缩进；Carbon 整套 UIShell；任何长竖线串联或每项封闭框。

### T2. Primary Button — A

1. **仓库**：Fluent UI + Blueprint。
2. **组件**：Fluent `Button`；Blueprint `Button`。
3. **源码**：`fluentui/.../react-button/library/src/components/Button/renderButton.tsx`、`useButton.ts`；`blueprint/packages/core/src/components/button/buttons.tsx`。
4. **样式 / Token**：Fluent `useButtonStyles.styles.ts` 与 `packages/tokens`；Blueprint `_button.scss`、`_common.scss`。
5. **结构核心**：Fluent 将 root、icon、label 划成稳定 slots；Blueprint 固定 `spinner + leading icon + text + end icon`，loading 时隐藏原内容但保持尺寸。
6. **关键原因**：结构稳定，primary/hover/pressed/focus/disabled/loading 是独立状态；图标关系不会随状态漂移。
7. **适合借用**：保留项目现有 icon/label DOM，建立明确状态表；loading/disabled 不改变按钮宽高。
8. **绝对不搬**：Griffel runtime、Blueprint class 系统、品牌圆角/色板、整套 Spinner 实现。

### T3. Secondary / Ghost Button — A

1. **仓库**：Fluent UI + Blueprint。
2. **组件**：Fluent `Button` 的 secondary/subtle/transparent；Blueprint minimal/outlined Button。
3. **源码**：同 T2，另见 `blueprint/.../buttonProps.ts` 的 variant 定义。
4. **样式 / Token**：Fluent `useButtonStyles.styles.ts` 的 `secondary`、`subtle`、`transparent`；Blueprint `_common.scss` 的 minimal/outlined mixin。
5. **结构核心**：共用 Button slots，只切换 appearance 状态，不复制另一套 DOM。
6. **关键原因**：主次由表面、边界和按压反馈区分，仍保留同一高度、focus 和 disabled 行为。
7. **适合借用**：把项目 secondary 与 ghost 纳入同一状态矩阵，ghost 只在 hover/focus 出现局部表面。
8. **绝对不搬**：默认品牌阴影、全套 intent 色、仅靠透明度区分 disabled。

### T4. Section Header — B

1. **仓库**：Open MCT + Carbon。
2. **组件**：Open MCT `ObjectName` / `InspectorTabs` / Inspector property headers；Carbon StructuredList header row。
3. **源码**：`openmct/src/ui/inspector/ObjectName.vue`、`InspectorTabs.vue`；`carbon/packages/react/src/components/StructuredList/StructuredList.tsx`。
4. **样式 / Token**：`openmct/src/ui/inspector/inspector.scss` 的 `propertiesHeader()` 与 inspector tabs；Carbon `packages/styles/scss/components/structured-list/_structured-list.scss`。
5. **结构核心**：对象身份区、tab/section identity、正文是连续层级；StructuredList 将 header row 与 data rows 分开定义。
6. **关键原因**：标题说明“当前数据区是什么”，metadata 从属于标题；分隔服务层级而非装饰。
7. **适合借用**：项目 section heading 保持 `title + metadata`，增加状态/编号时必须来自真实数据，并用短分隔而非 HUD 四角。
8. **绝对不搬**：Open MCT inspector 的编辑模式、tabs 业务；Carbon 表格化所有标题。

### T5. Homepage Module Entry — B

1. **仓库**：Open MCT + Fluent UI。
2. **组件**：Open MCT `TreeItem` / `ObjectLabel`；Fluent `NavItem` / `NavCategoryItem`。
3. **源码**：同 T1；Fluent `react-nav/library/src/components/NavCategoryItem/*`。
4. **样式 / Token**：Open MCT `mct-tree.scss`；Fluent `sharedNavStyles.styles.ts` 与 `NavCategoryItem/useNavCategoryItemStyles.styles.ts`。
5. **结构核心**：`identity icon + content label + actual status + interaction target` 是一个条目；类别和条目状态分层。
6. **关键原因**：模块入口先是系统对象，再是点击卡片；状态只在有真实状态时出现。
7. **适合借用**：现有 module id、icon、name、metadata、arrow 保持，交互反馈集中到完整条目。
8. **绝对不搬**：把首页改成树、折叠导航或增加虚构状态/编号；不改变 2×3 布局。

### T6. Entity / Data Record — A

1. **仓库**：Carbon + Blueprint；Fluent Card 作 slot 参考。
2. **组件**：Carbon `StructuredListRow/Cell`；Blueprint `Card`；Fluent `CardHeader/CardPreview/CardFooter`。
3. **源码**：`carbon/.../StructuredList/StructuredList.tsx`；`blueprint/.../card/card.tsx`；`fluentui/.../react-card/library/src/components/Card*/render*.tsx`。
4. **样式 / Token**：Carbon `_structured-list.scss`；Blueprint card SCSS；Fluent Card 的 `useCard*Styles.styles.ts`。
5. **结构核心**：identity、preview/content、metadata/action 是稳定槽；interactive/selected 是显式状态，不把每个字段变成子卡片。
6. **关键原因**：主数据和次级 metadata 权重明确，整条记录共享一个交互面。
7. **适合借用**：塔模型作为 preview 主体，类别/编号作为 metadata，名称/主数值作为 identity，动作提示从属。
8. **绝对不搬**：Carbon 表格 DOM、Fluent/Blueprint Card 依赖、升高阴影作为唯一 hover 反馈。

### T7. Info Panel — B

1. **仓库**：Open MCT + Carbon。
2. **组件**：Open MCT `PropertiesComponent` / Inspector properties；Carbon StructuredList。
3. **源码**：`openmct/src/plugins/inspectorViews/properties/PropertiesComponent.vue`、`openmct/src/ui/inspector/inspector.scss`；Carbon StructuredList 同 T6。
4. **样式 / Token**：Open MCT inspector 的 `grid-template-columns: 1fr 2fr` 和 section header mixin；Carbon `_structured-list.scss`。
5. **结构核心**：section header 跨两列；label/value 两列对齐；新 section 通过 spacing 分组，而非每行套框。
6. **关键原因**：高密度数据仍可扫读，主值与标签不争夺同一视觉权重。
7. **适合借用**：当前地图库保留既定排列，把版本作为主 identity、统计作为并列 readout、状态说明作 metadata。
8. **绝对不搬**：把卡片扩成 Inspector、增加编辑控件或改变当前布局高度。

### T8. Detail Modal / Detail Layout — A

1. **仓库**：Fluent UI + Carbon + Blueprint。
2. **组件**：Fluent `DialogSurface/DialogBody/DialogTitle/DialogActions`；Carbon `Modal`；Blueprint `DialogBody/DialogFooter`。
3. **源码**：`fluentui/.../react-dialog/library/src/components/Dialog*`；`carbon/.../Modal/Modal.tsx`；`blueprint/.../dialog/dialogBody.tsx`、`dialogFooter.tsx`。
4. **样式 / Token**：Fluent 各 `useDialog*Styles.styles.ts`；Carbon `packages/styles/scss/components/modal/_modal.scss`；Blueprint dialog SCSS。
5. **结构核心**：Fluent Body 是 `title? + content + actions?` 的显式 grid area；Carbon 为 label/heading/body/footer 建独立 id、focus trap、scroll state；Blueprint 将 body/footer 拆成职责单一容器。
6. **关键原因**：上下文、标题、关闭、滚动内容、动作区边界明确；可访问性状态不依赖视觉装饰。
7. **适合借用**：保留项目 header/body/footer，补强 section hierarchy，并维持现有 focus/close/scroll 行为。
8. **绝对不搬**：Carbon 巨型 Modal 逻辑、Fluent provider/slot runtime、Blueprint portal/overlay 体系。

### T9. Toolbar / Status Area — A/B

1. **仓库**：Open MCT + Fluent UI；PatternFly 仅作状态命名辅助。
2. **组件**：Open MCT `ToolbarContainer/ToolbarButton/StatusIndicators`；Fluent `Toolbar/ToolbarGroup/ToolbarDivider/ToolbarToggleButton`。
3. **源码**：`openmct/src/ui/toolbar/*`、`openmct/src/ui/layout/status-bar/StatusIndicators.vue`；`fluentui/.../react-toolbar/library/src/components/*`；PatternFly `packages/react-core/src/components/Toolbar/*`、`Label/*`。
4. **样式 / Token**：Open MCT `indicators.scss` 与 control mixins；Fluent `useToolbarStyles.styles.ts`、`useToolbarToggleButtonStyles.styles.ts`。
5. **结构核心**：toolbar 是有 `role=toolbar` 的 controls group；toggle/selected 与普通 action 分开；status 由 icon/label/count 构成并可在窄空间缩减。
6. **关键原因**：命令、筛选、状态各自成组；状态文本只在有意义时出现。
7. **适合借用**：当前 Topbar/Toolbar 保持位置，按语义分 group，真实选中项使用 `aria-pressed/selected`，状态区保持紧凑。
8. **绝对不搬**：Open MCT `role=menuitem` 的非原生 div button、PatternFly 全套 token/class、常驻动画指示。

## 5. Tech 最终组合建议（待人工确认，未施工）

- **Sidebar**：Open MCT 的 `TreeItem + ObjectLabel` 信息关系，配 Fluent `NavItem` 的 root/icon/indicator selected state；Carbon 只提供活动轨尺度参考。
- **Button**：Fluent 的 slots 与完整状态矩阵，配 Blueprint 的 compact size、loading 尺寸稳定和 minimal/outlined 分层。
- **Section / Panel**：Open MCT Inspector 的对象身份与 property grid，配 Carbon StructuredList 的 header/data 权重。
- **Module / Entity**：Open MCT 对象条目语义，配 Fluent Card slots 或 Blueprint interactive state；不引入新 Card system。
- **Modal**：Fluent Dialog 的 title/content/actions grid，配 Carbon 的 label/heading/focus/scroll 规则。
- **Toolbar / Status**：Fluent Toolbar group 语义，配 Open MCT 的状态 icon/label/count 缩减逻辑。

## 6. Fantasy Archive Component Source Matrix

### F1. Sidebar / Chapter Navigation — A/B

1. **仓库**：BookStack + Docusaurus；Quartz v4 作为阅读树对照。
2. **组件**：BookStack `entity-list-item` / book tree；Docusaurus `DocSidebarItemLink/Category`；Quartz `Explorer`。
3. **源码**：`bookstack/resources/views/entities/list-item-basic.blade.php`、`chapters/parts/list-item.blade.php`；`docusaurus/.../DocSidebarItem/Link/index.tsx`、`Category/index.tsx`；`quartz-v4/quartz/components/Explorer.tsx`。
4. **样式 / Token**：BookStack `resources/sass/_lists.scss`；Docusaurus `Category/styles.module.css`（active link 主样式来自外部 Infima 的 `menu__link--active`）；Quartz `components/styles/explorer.scss`。
5. **结构核心**：BookStack 是 `type rail/icon + content(name + excerpt/children)`；Docusaurus 是 `li > Link(label + external marker)`，activePath 产生 `aria-current=page`；Quartz 是 title toggle + grouped explorer content + folder/file templates。
6. **关键原因**：层级与当前路径来自真实内容树；当前章节状态不是装饰标签。
7. **适合借用**：项目现有完整 nav item 保持，类型/章节标记与 label 共处一项，当前项由 active route 驱动。
8. **绝对不搬**：BookStack 的长目录树、Docusaurus 的 Infima class 依赖、Quartz 的客户端模板和保存折叠状态。

### F2. Section / Chapter Header — B

1. **仓库**：Quartz v4 + Docusaurus。
2. **组件**：Quartz `Explorer` title、`TableOfContents` header；Docusaurus category link / DocCard heading。
3. **源码**：`quartz-v4/quartz/components/Explorer.tsx`、`TableOfContents.tsx`；`docusaurus/.../DocSidebarItem/Category/index.tsx`、`DocCard/Heading/index.tsx`。
4. **样式 / Token**：Quartz `explorer.scss`、`toc.scss`；Docusaurus Category/Heading CSS modules。
5. **结构核心**：真实 title 放在 heading 元素中，fold/metadata 是独立从属项，内容组由 `aria-controls/expanded` 关联。
6. **关键原因**：章节感来自标题与内容组关系、层级和阅读节奏，不来自额外写“章节”两个字。
7. **适合借用**：项目 Section Header 使用真实标题 + 真实 metadata + 简短章节标记；若无折叠行为就不出现 fold cue。
8. **绝对不搬**：虚构章节号、无功能折叠箭头、知识库默认字体与横线皮肤。

### F3. Homepage Module Entry — A/B

1. **仓库**：BookStack + Docusaurus。
2. **组件**：BookStack book/chapter list item；Docusaurus `DocCardLayout`。
3. **源码**：`bookstack/resources/views/books/parts/list-item.blade.php`、`chapters/parts/list-item.blade.php`；`docusaurus/.../DocCard/Layout/index.tsx`。
4. **样式 / Token**：BookStack `_lists.scss`；Docusaurus `DocCard/Layout/styles.module.css`。
5. **结构核心**：BookStack 用 cover/type + name + excerpt；Docusaurus 用单一 link 容器内的 Heading + optional Description。
6. **关键原因**：入口是“可打开的条目”，身份和摘要优先，hover 只改变边界/深度。
7. **适合借用**：现有 icon、name、detail、archive number 作为一个入口，不改变六项顺序或 2×3 位置。
8. **绝对不搬**：Docusaurus 标准 card 外观、BookStack 封面比例、任何假书封/羊皮纸贴图。

### F4. Archive Entry / Entity Item — B

1. **仓库**：BookStack。
2. **组件**：`entity-list-item-basic`、Book list item、Chapter list item。
3. **源码**：`resources/views/entities/list-item-basic.blade.php`、`books/parts/list-item.blade.php`、`chapters/parts/list-item.blade.php`。
4. **样式 / Token**：`resources/sass/_lists.scss` 中 entity item、book tree、selected 和 4px type rail。
5. **结构核心**：实体类型标记/封面与 `content(name + excerpt + optional children)` 分离；子页按需展开。
6. **关键原因**：实体身份靠真实类型和内容素材，metadata 不抢主标题。
7. **适合借用**：塔模型继续作主体，塔类/编号为索引，名称和主数据为正文身份。
8. **绝对不搬**：Blade 数据模型、章节展开逻辑、默认知识库配色，以及把所有塔都做成书封。

### F5. Button / Action Control — B

1. **仓库**：BookStack + VitePress（克制基准）。
2. **组件**：BookStack `.button/.outline/.text-button`；VitePress `VPButton`。
3. **源码**：`bookstack/resources/sass/_buttons.scss`；`vitepress/src/client/theme-default/components/VPButton.vue`。
4. **样式 / Token**：BookStack `_buttons.scss` 的 120ms background/filter/shadow；VitePress `styles/vars.css` 的 brand/alt/active tokens 与 VPButton scoped CSS。
5. **结构核心**：单一 action label，可选 link/button 语义；primary/outline/text 是明确层级；hover/focus/active/disabled 分开。
6. **关键原因**：按钮身份来自动作层级和可用状态，不需要宝石或厚金边。
7. **适合借用**：项目 Primary/Secondary/Ghost 共用结构，以小型真实 icon 和克制表面区分层级。
8. **绝对不搬**：BookStack brightness 滤镜原样照搬、VitePress 胶囊外形、任何 RPG 商城按钮语言。

### F6. Detail Reading Hierarchy — B

1. **仓库**：Quartz v4 + Docusaurus。
2. **组件**：Quartz `ArticleTitle/ContentMeta/TableOfContents`；Docusaurus `DocItem/TOC`。
3. **源码**：`quartz-v4/quartz/components/ArticleTitle.tsx`、`ContentMeta.tsx`、`TableOfContents.tsx`；`docusaurus/.../DocItem/TOC/*`、`TOCItems/Tree.tsx`。
4. **样式 / Token**：Quartz `contentMeta.scss`、`toc.scss`；Docusaurus `TOC/styles.module.css` 及外部 Infima TOC tokens。
5. **结构核心**：title、日期/阅读信息、正文、目录是相邻但职责独立的阅读层；TOC 深度由真实 heading depth 驱动。
6. **关键原因**：阅读感来自信息次序、弱化 metadata 和稳定正文宽度，不来自纸张纹理。
7. **适合借用**：详情 Modal 保留 identity → metadata → section → facts/skills 的顺序；章节导航仅在真实内容足够长时使用。
8. **绝对不搬**：博客日期/阅读时长、网页 sticky TOC、把 Electron Modal 做成文章站页面。

### F7. Breadcrumb / Current Path — A/B

1. **仓库**：Docusaurus + BookStack。
2. **组件**：Docusaurus `DocBreadcrumbs`；BookStack `entities/breadcrumbs`。
3. **源码**：`docusaurus/.../DocBreadcrumbs/index.tsx`；`bookstack/resources/views/entities/breadcrumbs.blade.php`、`breadcrumb-listing.blade.php`。
4. **样式 / Token**：Docusaurus `DocBreadcrumbs/styles.module.css` + Infima breadcrumbs；BookStack breadcrumb/list utility styles。
5. **结构核心**：`nav > ul > breadcrumb items`，最后一项是非链接 active；BookStack 每层可带真实 entity type icon。
6. **关键原因**：当前位置由真实层级推导，末级与可回退层级语义不同。
7. **适合借用**：需要路径时只显示真实“类别 → 实体 → 技能/详情”关系，并给当前项 `aria-current`。
8. **绝对不搬**：为装饰而伪造路径、过长全局 breadcrumbs、每层都加徽章。

### F8. Badge / Metadata — A/B

1. **仓库**：BookStack + Docusaurus。
2. **组件**：BookStack tag item；Docusaurus `Tag` 与 `DocVersionBanner`。
3. **源码**：`bookstack/resources/views/entities/tag.blade.php`；`docusaurus/.../Tag/index.tsx`、`Tag/styles.module.css`、`DocVersionBanner/index.tsx`。
4. **样式 / Token**：BookStack tag SCSS；Docusaurus Tag CSS module，banner 采用 alert/admonition 语义。
5. **结构核心**：tag 分 name/value；version banner 只在版本状态真实存在时显示，并区分 unmaintained/unreleased。
6. **关键原因**：badge 和 status 都绑定真实 metadata；没有状态就不出现装饰章。
7. **适合借用**：塔类、版本、确认状态、技能数量分别使用 Tag/Status 语义，不把 Tag 做成按钮。
8. **绝对不搬**：无意义 archive seal、静态“稀有”徽章、把普通说明都做成告警 banner。

### F9. Info Panel — B

1. **仓库**：Quartz v4 + BookStack + Docusaurus。
2. **组件**：Quartz `ContentMeta`；BookStack entity list content；Docusaurus `DocCard`/version banner。
3. **源码**：`quartz-v4/quartz/components/ContentMeta.tsx`；BookStack entity files同 F4；Docusaurus DocCard/VersionBanner 同 F3/F8。
4. **样式 / Token**：Quartz `contentMeta.scss`；BookStack `_lists.scss`；Docusaurus Card CSS module。
5. **结构核心**：metadata 是短 inline segments；主 identity 单独成层；secondary panel 只在有独立状态时存在。
6. **关键原因**：当前记录主值清晰，次级信息连续呈现，避免把每一项统计装进盒子。
7. **适合借用**：当前地图库保持既定版本/文件名/三统计/动作顺序，只将其解释为 Current Archive。
8. **绝对不搬**：博客 reading-time、知识库 card 默认阴影、额外增加“档案印章”或改变卡片高度。

## 7. Fantasy 最终组合建议与充分性结论（待人工确认，未施工）

- **Sidebar**：Docusaurus activePath/`aria-current` 语义 + BookStack entity type/content hierarchy；Quartz Explorer 只提供 title/group/active 层级证据。
- **Section Header**：Quartz TOC/Explorer 的真实标题—内容组关系 + Docusaurus category/heading 结构。
- **Module / Entity**：BookStack 的 type/cover/name/excerpt 分工 + Docusaurus 单一可点击 DocCard 结构。
- **Button**：BookStack 的 primary/outline/text 状态层级 + VitePress 的 token 克制，不采用其默认外观。
- **Detail / Path / Metadata**：Quartz 阅读顺序 + Docusaurus Breadcrumb/TOC/current path + BookStack 实体类型路径。

### 是否足以支撑真正的 Fantasy Archive？

**不够。** BookStack、Quartz、Docusaurus 足以提供成熟的章节组织、阅读层级、active path、metadata 和条目结构，但它们本质上仍是知识库/文档系统。源码中没有成熟的 RPG Codex、冒险图鉴、游戏资料册所需的组件构造证据。VitePress只适合作为克制基准。

因此下一轮如果要让 Fantasy 超越“暖色知识库”，应先由人工批准第二轮 GitHub 搜索，专门寻找许可证清晰、含真实组件源码的 Fantasy / RPG Codex / Game Encyclopedia UI；在找到来源以前，不再用“米白 + 金线 + 绿色”自行补设计。

## 8. 本轮停止点

- 已建立本地只读源码库。
- 已记录许可证、commit、源码、样式、DOM/state 结构、可借部分、禁用部分和适配等级。
- 未修改 Sidebar、Homepage、Button、Tech/Fantasy 主题、Detail Modal 或任何业务逻辑。
- 等待人工选定具体参考组件；本轮不进入适配施工。
