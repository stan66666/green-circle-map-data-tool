# Fantasy / RPG Codex UI 源码专项搜索

日期：2026-09-21

本报告只记录源码搜索和拆解结果。没有修改当前项目 UI、主题、设计系统、业务数据或依赖。

## 结论

**YES**

现在已有足够成熟的 Fantasy 源码参考，可以进入下一阶段的“小范围 UI 适配样板”。依据不是候选数量，而是已经找到两套持续维护、真实投入使用、源码和状态实现都可核查的 A 级系统，以及两套能补足图鉴导航和素材卡片的 B 级实现：

- `foundryvtt/dnd5e`：负责按钮表面、实体身份、徽章、详情标题、属性分区与展开式条目。
- `foundryvtt/pf2e`：负责数据密集型图鉴列表、标签体系、实体头部与紧凑详情层级。
- `WBHarry/pf2e-bestiary-tracking`：只负责真正的 Bestiary 分类书签、条目目录与详情切换语义。
- `alexandregpereira/Monster-Compendium`：只负责游戏素材主导的怪物卡片、等级/类别标记和详情首屏构图。

这个 YES 有明确边界：下一阶段应先做 `Sidebar + Entity Card + Detail Panel` 三个小样板，不应直接铺全站；不得复制 D&D 官方资产，也不得复制 GPL 项目的实现代码。

## 搜索范围

### 搜索方向

本轮围绕以下方向进行组合检索，并继续沿高相关项目的 topics、相关模块和同类系统追踪：

- RPG codex / game codex / game compendium
- bestiary UI / bestiary interface / monster compendium
- game encyclopedia / creature encyclopedia
- adventure journal / quest journal / lore codex
- spellbook UI / item compendium / character compendium
- React / TypeScript / JavaScript / CSS / SCSS fantasy UI
- Foundry VTT compendium / bestiary / actor sheet
- 开源 TTRPG campaign manager / worldbuilding UI

### 筛选重点

只有同时满足以下条件的来源才进入 A、B 级：

- 仓库中有真实运行的 UI 源码，而非概念图或截图集合。
- 能定位组件、模板、样式和交互状态。
- 至少有一个可用于当前项目的真实数据型组件。
- 视觉身份主要由组件结构、信息层级和素材关系形成，而非只靠背景贴图。
- 许可明确；非宽松许可只能作为结构观察，不能成为复制来源。

## 初筛结果

初筛结果中大量项目属于以下几类，均未进入正式施工来源：

- 普通 React/Tailwind 管理界面，仅将背景换成暗色、金色或紫色。
- 战斗 HUD、技能栏、玻璃态 JRPG 菜单，缺少资料型页面的阅读层级。
- 木板、羊皮卷、皮革、石头边框和厚重金框主导的旧式 Fantasy 皮肤。
- 只有 Landing Page 或角色展示，缺少列表、详情和交互状态。
- 只有 Figma、Photoshop 或截图，没有可阅读实现。
- 许可证未知、限制商业使用，或素材版权无法拆分。

本轮没有因为名称中包含 `codex`、`bestiary` 或 `fantasy` 就自动提高评级。最终 A、B 级只保留 4 个仓库。

## 本地只读源码库

高相关候选已使用浅层、部分克隆保存到：

`C:\Users\wuhu~\Documents\ui-references\fantasy-candidates\`

目录包括：

- `dnd5e`
- `pf2e`
- `pf2e-bestiary-tracking`
- `monster-compendium`

这些仓库位于正式项目之外，没有加入当前项目 Git、依赖、TypeScript、测试或打包流程。本轮没有构建外部项目，也没有修改候选源码。

## A 级候选

### 1. foundryvtt/dnd5e

- Repository：`foundryvtt/dnd5e`
- URL：https://github.com/foundryvtt/dnd5e
- License：程序代码 MIT。复制或修改代码时需保留版权和 MIT 许可文本。
- 资产边界：`ui/official/LICENSE` 明确限制 Wizards of the Coast 官方美术只能用于 Foundry 内的 D&D5e 系统。**不得复制官方纹理、徽章、怪物分类图或产品图到当前项目。**
- Tech stack：ES Modules、JavaScript、Handlebars、LESS，运行于 Foundry VTT。
- Revision：`ffdf35109a682b0ee7e170ec12ba77f755845e80`
- Revision date：2026-09-18
- Maintained：活跃；当前浅克隆所在分支为 `6.0.x`，提交、发布和问题修复持续进行。
- 视觉定位：成熟的现代 D&D 资料页。它的 Fantasy 感来自实体头像、等级/AC 等身份徽章、字体分工、分区标题和紧凑数据行，而不只来自羊皮纸背景。

#### 最值得借的组件

**实体 / 图鉴条目**

- Template：`templates/compendium/browser-entry.hbs`
- Container：`templates/compendium/browser-results.hbs`
- Style：`less/v2/compendium-browser.less`
- 结构：`gold-icon` 素材槽 + `name-stacked` 主标题/副标题 + 来源 + 状态 + 控件。
- 关键点：条目用名称和副标题建立身份，来源和操作退到固定列；选中态只用左侧 4px 状态轨，不重画整张卡。

**详情头部 / 实体身份**

- Template：`templates/actors/npc-header.hbs`
- Sidebar template：`templates/actors/npc-sidebar.hbs`
- Style：`less/v2/npc.less`、`less/v2/actors.less`
- 结构：素材头像为第一视觉层；名称、类型、阵营等身份信息组成第二层；AC、HP、挑战等级等关键统计拥有专用轮廓；普通字段进入后续列表。
- 关键点：不同信息使用不同几何和字号，不把所有字段放成等权重的小方框。

**按钮 / 图标动作**

- Style：`less/v2/apps.less` 中 `.gold-button`、`.gold-icon`。
- Actual use：`templates/actors/group/header.hbs`、`templates/actors/encounter/header.hbs`、`templates/actors/character-header.hbs`、`templates/actors/npc-header.hbs`。
- 状态：默认、hover、focus、disabled 均由同一按钮结构承载。
- 关键点：外层按钮提供深色实体表面，内层 `::after` 只提供一圈克制的细边；图标居中，尺寸固定。

**Section Header / 信息段落**

- Template：`templates/actors/parts/actor-features.hbs`、`templates/actors/parts/actor-spellbook.hbs`。
- Style：`less/v2/items.less`、`less/v2/inventory.less`、`less/v2/sheets.less`。
- 结构：`items-section → items-header → item-list → expandable item-summary`。
- 关键点：标题行同时声明本段的数据列；条目展开后才显示长说明，避免详情页所有内容同时抢权重。

**Detail / Info Panel**

- Template：`templates/items/parts/item-tooltip.hbs`
- Style：`less/v2/blocks.less`、`less/v2/apps.less`。
- 结构：素材与 `name-stacked` 身份头部、价格/次数/重量元数据行、正文、属性 pills、操作提示。
- 关键点：正文和元数据被清楚分层；纹样仅出现在局部 callout 或分隔，不包围所有内容。

#### 为什么适合绿色循环圈 Fantasy Archive

- 当前项目同样是数据密集型实体浏览器，塔、怪物、宠物、技能都可对应条目和详情结构。
- 其“身份区 → 关键统计 → 分类标签 → 可展开长说明”适合解决当前技能/详情页层级模糊的问题。
- `.item.selected` 的单侧状态轨可用于 Fantasy 列表选中态，避免回到彩色整框。
- `.name-stacked` 可直接转译为“塔名/怪物名 + 类型/版本/来源”的两级身份。

#### 不能借的部分

- 不复制 `ui/official` 下的任何官方资产。
- 不复制 D&D 商标、字体品牌识别、龙形徽章和专属职业/怪物图标。
- 不采用 `glow` 式 hover；当前项目应把它改成颜色、位移或内边缘变化。
- 不照搬圆形角色卡、战斗资源表或 Foundry 专用编辑控件。
- 不把 `.gold-button` 的发光阴影原样带入；只借“双层边缘 + 固定图标槽”的构造。

- 候选等级：A
- 适配等级：B（模板和 LESS 结构可借，需要在 React/Core Design System 中重写）
- 适配难度：中

### 2. foundryvtt/pf2e

- Repository：`foundryvtt/pf2e`
- URL：https://github.com/foundryvtt/pf2e
- License：HTML、CSS、JavaScript 代码为 Apache-2.0。复制代码时需保留许可证和 notice，修改文件需说明变更；Apache 还包含专利授权条款。
- 内容边界：Pathfinder 文本、商标、规则数据和部分美术分别受 ORC、OGL、Community Use Policy 或单独资产许可约束。后续只借代码结构，不复制规则内容和美术资产。
- Tech stack：TypeScript、Svelte、Handlebars、SCSS，运行于 Foundry VTT。
- Revision：`a93344cbf185dd6dd976f1ddd2bcf1b03bc69565`
- Revision date：2026-09-20
- Maintained：高度活跃；当前浅克隆分支为 `v14-dev`。
- 视觉定位：高密度 Pathfinder 资料系统。Fantasy 身份主要来自 trait/rarity 语法、实体等级、素材和清晰的侧栏统计，而不是大面积装饰。

#### 最值得借的组件

**数据型 Entity / Codex Entry**

- Component：`src/module/apps/compendium-browser/components/result-item.svelte`
- Parent：`src/module/apps/compendium-browser/components/browser-tab.svelte`
- State root：`src/module/apps/compendium-browser/components/app.svelte`
- 结构：32px 素材 + 名称动作 + action glyph + rarity tag + price/level/rank + 局部动作。
- 状态：active tab、hover、focus、drag、take/buy/open 等状态都在组件层表达。
- 关键点：图鉴条目很紧凑，但每种元数据有稳定位置；不会把一条数据拆成许多小卡。

**筛选章节**

- Component：`src/module/apps/compendium-browser/components/filters/filter-container.svelte`
- 结构：`fieldset → legend → expand button → clear action → content`。
- 状态：`aria-expanded` 明确记录展开状态，清除动作只在有值时出现。
- 关键点：标题、展开控制和清除动作在同一个章节头中，适合怪物/塔筛选区。

**实体头部与标签**

- Template：`static/templates/actors/npc/partials/header.hbs`
- Style：`src/styles/actor/npc/_index.scss`、`src/styles/_tags.scss`。
- 结构：名称与等级同轴；rarity/size 形成一组身份标记；traits 单独成行；blurb 最弱。
- 关键点：等级和稀有度不是普通 Tag，而是实体身份的一部分。

**详情侧栏 / 属性阅读**

- Template：`static/templates/actors/npc/partials/sidebar.hbs`
- Style：`src/styles/actor/npc/_sidebar.scss`。
- 结构：素材在顶部，AC/HP/先攻/豁免/免疫等按 subsection 排列；每段只用一条底部线建立节奏。
- 状态：raised、broken、disabled、adjusted-higher、adjusted-lower、selected 等均有语义类。
- 关键点：图标、标题和值共用一条基线，详情区密集但仍可扫描。

**技能 / 动作条目**

- Template：`static/templates/actors/npc/partials/action.hbs`
- Structure：技能名 + action glyph + traits + 操作 + frequency + 折叠摘要。
- 关键点：技能本体、施放成本、标签和长说明按使用顺序排列，适合当前塔技能详情。

#### 为什么适合绿色循环圈 Fantasy Archive

- 数据密度和当前项目最接近，尤其适合英雄塔、成长塔、怪物和技能详情。
- rarity、size、traits 的身份组合可以转译为塔分类、护甲类型、怪物类别和技能类型。
- 侧栏 subsection 能减少当前详情页“每个字段都像一个盒子”的问题。
- 组件去色后仍能通过等级位置、标签语法、素材槽和标题排版保留 RPG 身份。

#### 不能借的部分

- 不复制 Pathfinder 文本、图标、徽章纹理和其他受单独许可保护的素材。
- `src/styles/actor/_nav.scss` 中圆形导航、缩放和发光过于接近游戏菜单，不适合作为当前 Sidebar。
- Compendium 顶部 `border-image` 和图案背景依赖专用资产，不应直接带入。
- 不采用 Foundry 拖拽、购买、物品发放等与当前软件无关的交互。
- 不照搬所有 trait 颜色；当前项目仍应维持克制的翡翠绿和旧金强调。

- 候选等级：A
- 适配等级：B（Svelte/Handlebars/SCSS 只能拆结构和状态语法）
- 适配难度：中

## B 级候选

### 3. WBHarry/pf2e-bestiary-tracking

- Repository：`WBHarry/pf2e-bestiary-tracking`
- URL：https://github.com/WBHarry/pf2e-bestiary-tracking
- License：MIT；复制或修改代码时保留版权和 MIT 许可文本。
- Tech stack：JavaScript、Handlebars、LESS、Rollup，Foundry VTT 模块。
- Revision：`eaebe85b641d7419a5c1faef49bf5abe29daa52b`
- Revision date：2026-04-22
- Maintained：仍有维护，仓库有 500 余次提交；规模小于官方系统。
- 视觉定位：真正的玩家 Bestiary，不是普通后台。它提供分类入口、右侧书签、怪物目录、怪物详情、可逐项揭示信息等完整流程。

#### 最值得借的组件

**Bestiary Sidebar / Chapter Navigation**

- Template：`templates/bestiary.hbs` 的 `.right-bookmark-container`、`.bookmark-container`、`.bookmark`。
- Style：`styles/stylesheets/bestiary.less`。
- State：`active`、`expanded`、`empty`、`draggable`、hidden visibility。
- 借用：右缘章节书签的导航语义；选中章节从边缘向内容区建立连续关系；空章节与可用章节可区分。

**Module Entry**

- Template：`templates/bestiary.hbs` 的 `.main-page-category-card`、`.main-page-category-image-container`。
- Style：`styles/stylesheets/bestiary.less` 对应 546 行附近。
- 借用：真实游戏素材作为入口主体，标题覆盖在素材上方；类别入口不依赖普通 SaaS 图标卡。

**Bestiary Entity Card**

- Template：`templates/bestiary.hbs` 的 `.type-overview-container > .type-container`。
- Style：`styles/stylesheets/bestiary.less`。
- 借用：图像、名称、隐藏/删除/击败状态叠加在同一条目，而非在卡片外再造工具栏。

**Detail / Info Panel**

- Template：`templates/partials/monsterView.hbs`。
- Style：`styles/stylesheets/bestiary.less` 的 `.monster-container`、`.left-monster-container`、`.right-monster-container`、`.data-section`。
- State：tab active/empty、expanded description、revealed、hidden、misinformation、automatic-lock。
- 借用：左侧素材和核心统计、右侧名称/特征/详细数据的两列关系；长技能说明按需展开。

#### 为什么只列 B 级

- 它的“图鉴流程”高度相关，但视觉实现中仍有大量 1px/2px/3px 完整边框、容器套容器和通用主题变量。
- 分类入口本身仍是标准矩形图片卡，不能直接解决当前首页“六个格子”的问题。
- 详情中 `primary-container / secondary-container / tertiary-container` 使用过密，直接照搬会复现当前盒子感。

#### 不能借的部分

- 不复制多层边框和全字段容器化。
- 不复制 `misinformation` 的发光、波浪下划线和全小型大写等复杂状态叠加。
- 不照搬 GM 专用揭示/伪信息逻辑。
- 不把右侧书签原样塞进全局 Sidebar；只借“章节形态与活动页相连”的关系。

- 候选等级：B
- 适配等级：B
- 适配难度：中

### 4. alexandregpereira/Monster-Compendium

- Repository：`alexandregpereira/Monster-Compendium`
- URL：https://github.com/alexandregpereira/Monster-Compendium
- License：GPL-3.0。
- License implication：可研究、修改和再分发，但衍生作品分发需要遵守 GPL-3.0 和完整对应源码义务。**不建议复制实现代码进入当前项目，仅做结构和视觉观察。**
- Tech stack：Kotlin Multiplatform、Compose Multiplatform、Material。
- Revision：`0920c1ee68a5f4c8d359a4678166672a4d0b8796`
- Revision date：2026-09-16
- Maintained：活跃；持续发布并维护桌面、Android 和 iOS。
- 视觉定位：真实怪物图鉴。整体偏现代 Material，但素材、等级和类别被组织成明确的怪物身份。

#### 最值得借的组件

**Monster / Entity Card**

- Source：`ui/core/src/commonMain/kotlin/br/alexandregpereira/hunter/ui/compose/MonsterCard.kt`
- List integration：`ui/monster-compendium/src/commonMain/kotlin/br/alexandregpereira/hunter/ui/compendium/monster/MonterCompendium.kt`
- State：pressed animation、long-click、selected scale、adaptive grid、横竖素材比例。
- 结构：素材占满卡面；名称只在底部渐变区出现；挑战等级和怪物类型图标由素材层承担；卡片比例随素材方向改变。
- 借用：游戏素材必须先于 UI 装饰；等级和类别标记固定在素材角落；名称覆盖区只占必要空间。

**Detail Hero / Info Panel**

- Shared components：`ui/core/src/commonMain/kotlin/br/alexandregpereira/hunter/ui/compose/ScreenHeader.kt`、`SectionTitle.kt`、`ChallengeRatingCircle.kt`、`MonsterImage.kt`。
- 实际截图：`media/screen-monster-detail.png`、`media/screen-spell-detail.png`。
- 借用：详情首屏用大素材建立对象身份，正文从下方独立阅读面开始；法术图案只作为局部水印。

#### 为什么只列 B 级

- 组件结构清楚，但整体视觉是 Material bestiary，不足以独立提供 Fantasy Archive 的按钮、章节和桌面 Sidebar 语言。
- 移动端构图与当前 Electron 桌面工具差异较大。
- GPL-3.0 不适合作为当前项目的代码复制来源。

#### 不能借的部分

- 不复制 Kotlin/Compose 代码。
- 不照搬底部移动导航、FAB、Android 系统布局和大面积圆角。
- 不复制项目自带怪物剪影、法术图案或第三方图标。
- 不采用选中时缩放到 0.8 的强烈动效；桌面列表应使用更克制的状态表达。

- 候选等级：B
- 适配等级：C（只借结构和素材关系）
- 适配难度：高

## C 级 / 反例

### ChristineTham/adventure

- URL：https://github.com/ChristineTham/adventure
- 结论：有完整源码和较强世界观，但主要依赖木纹、皮革、卷轴、羊皮纸与装饰字体。它正好落入本轮明确排除的旧式 Fantasy 皮肤，不进入施工来源。

### zq52xy/crystal-menu-ui

- URL：https://github.com/zq52xy/crystal-menu-ui
- 结论：React/TypeScript 组件数量较多，但定位为 JRPG 玻璃态菜单、战斗面板和 HUD。适合作为“不要把资料工具做成战斗 HUD”的反例。

### lanathlor/rpg

- URL：https://github.com/lanathlor/rpg
- 结论：有 React/TypeScript 的 web codex，但主要建立在 shadcn/Tailwind 的通用组件语法上。信息功能相关，灰度下的 Fantasy 组件身份不足，不进入 A/B。

### FeyNote/FeyNote

- URL：https://github.com/FeyNote/FeyNote
- 结论：产品成熟度和 TTRPG 编辑能力较强，但主体是笔记/知识库；视觉结构未补足当前缺失的 Bestiary Card、RPG Button 和 Codex Module Entry。许可证为带额外商业限制的双许可方案，明确不作为代码复制来源。

### alexandregpereira/Monster-Compendium 的 Material 部分

- 结论：实体卡和素材层级可借，但其普通 Top App Bar、Bottom Navigation、FAB、圆角白面板属于 Material 应用语言，不能用来定义 Fantasy 主题。

### RPGUI、Diablo inventory clone、WoW addon clone

- 结论：像素、木板、石框、战斗技能栏或背包复刻依赖特定游戏皮肤，无法服务当前高信息密度的资料工具，未进入克隆范围。

## Fantasy Source Matrix

适配等级定义：

- A：可较直接适配现有 React 组件结构。
- B：结构和状态语法可借，需要在 Core Design System 中重写。
- C：只做视觉和信息关系观察，不复制代码。

| 当前目标 | 推荐项目 | 具体组件 | 源码路径 | 借用内容 | 不采用内容 | 适配等级 |
|---|---|---|---|---|---|---|
| Sidebar | pf2e-bestiary-tracking | Right Bookmark Navigation | `templates/bestiary.hbs`；`styles/stylesheets/bestiary.less` | 章节书签、active/empty、选中项与正文边缘相连 | 多层边框、GM 控件、照搬右侧位置 | B |
| Button | foundryvtt/dnd5e | Gold Button | `less/v2/apps.less`；实际用例见 `templates/actors/*-header.hbs` | 实体表面、内层细边、固定图标槽、统一状态模型 | 金色发光、D&D 资产、仅图标无文字的全局滥用 | B |
| Section Header | foundryvtt/dnd5e | Items Section Header | `templates/actors/parts/actor-features.hbs`；`templates/actors/parts/actor-spellbook.hbs`；`less/v2/items.less` | 标题同时声明列语义、操作靠右、下方直接接数据行 | 表格化所有页面、Foundry 编辑按钮 | B |
| Section Header | foundryvtt/pf2e | NPC Identity Header | `static/templates/actors/npc/partials/header.hbs`；`src/styles/actor/npc/_index.scss` | 名称+等级主轴、rarity/size/traits 分层、blurb 降权 | Pathfinder 标签配色和专有术语 | B |
| Module Entry | pf2e-bestiary-tracking | Main Page Category Card | `templates/bestiary.hbs`；`styles/stylesheets/bestiary.less` | 游戏素材作为入口主体、类别标题覆盖、状态叠加 | 标准方形卡、完整描边、固定 200px | B |
| Module Entry | Monster-Compendium | Adaptive Monster Card | `ui/core/.../MonsterCard.kt`；`ui/monster-compendium/.../MonterCompendium.kt` | 素材主导、角落身份标记、自适应横竖比例 | Material 圆角、移动端 FAB、GPL 代码 | C |
| Entity Card | foundryvtt/dnd5e | Compendium Browser Entry | `templates/compendium/browser-entry.hbs`；`less/v2/compendium-browser.less` | 素材、主副标题、来源、状态列、4px selected rail | 官方资产、购买/勾选等无关动作 | B |
| Entity Card | foundryvtt/pf2e | Result Item | `src/module/apps/compendium-browser/components/result-item.svelte` | 紧凑素材槽、名称、rarity、level/rank 的固定位置 | 拖拽透明动画、购买动作、边框图片 | B |
| Detail Panel | foundryvtt/dnd5e | NPC Header + Sidebar + Item Tooltip | `templates/actors/npc-header.hbs`；`templates/actors/npc-sidebar.hbs`；`templates/items/parts/item-tooltip.hbs`；`less/v2/npc.less` | 素材身份、关键统计专用几何、元数据/正文/属性分层 | 圆形角色卡、D&D 徽章和官方纹理 | B |
| Detail Panel | foundryvtt/pf2e | NPC Sheet | `static/templates/actors/npc/sheet.hbs`；`partials/sidebar.hbs`；`src/styles/actor/npc/_sidebar.scss` | 左侧核心统计、右侧数据正文、单线 subsection、语义状态 | 圆形发光导航、规则专用编辑控件 | B |
| Badge / Category | foundryvtt/pf2e | Paizo-style Tags | `src/styles/_tags.scss`；`static/templates/actors/npc/partials/header.hbs` | rarity/size/trait 三种身份层次，紧凑且位置稳定 | 原色板、Pathfinder 名称和图标 | B |
| Artwork Integration | Monster-Compendium | Monster Card / Detail Hero | `ui/core/.../MonsterCard.kt`；`media/screen-monster-detail.png` | 素材优先、名称渐变区、等级和类型角标 | 项目素材、Material 页面骨架、GPL 实现 | C |

## 下一阶段推荐组件组合

### Fantasy Sidebar

使用 `pf2e-bestiary-tracking` 的章节书签关系作为骨架：导航项本身拥有章节形态，active 项与正文边缘建立联系。交互状态参考 D&D5e/PF2e 的单侧状态轨和语义类。不要复制书签的完整边框与主题颜色。

### Fantasy Module Entry

使用 `pf2e-bestiary-tracking` 的“素材即入口”语义，结合 `Monster-Compendium` 的素材裁切、等级角标和名称覆盖区。六个首页入口仍保持当前 2×3 信息结构，但卡片内部应让真实游戏素材承担主体，不再依赖一排通用图标盒。

### Fantasy Button

使用 D&D5e `.gold-button` 的“双层表面 + 内边缘 + 固定图标槽”结构，重写为当前 Core Button 的文字按钮版本。保留现有高度、位置、焦点可见性和 disabled 逻辑；去掉发光和 D&D 专属金黑配色。

### Fantasy Section Header

使用 D&D5e `items-header` 的“章节标题兼列定义”结构，并加入 PF2e 的“名称 + 等级 + traits”身份层次。章节感来自标题结构和不对称信息关系，不新增卷轴、金框或大纹样。

### Fantasy Entity / Codex Card

使用 D&D5e `browser-entry` 的固定信息列与 selected rail，结合 Monster Compendium 的素材主导方式。PF2e 的 rarity/level/rank 固定位置用于分类塔、怪物、宠物和塔类型。

### Fantasy Detail / Info Panel

使用 D&D5e NPC Header 的实体身份区、PF2e NPC Sidebar 的核心统计 subsection、D&D5e Item Tooltip 的“元数据 → 正文 → 属性”阅读顺序。长技能说明采用展开式条目，不把每个字段包装成独立 Card。

## 许可证执行边界

- 可以从 D&D5e 的 MIT 代码、PF2e 的 Apache-2.0 代码和 Bestiary Tracking 的 MIT 代码中学习结构；如未来直接复制实质性代码，必须保留相应版权、许可证和修改说明。
- D&D5e `ui/official` 资产明确禁止移出 Foundry D&D5e 系统使用。
- PF2e 的游戏内容、美术和数据有独立许可；Apache-2.0 结论只适用于其 HTML/CSS/JavaScript 等代码范围。
- Monster Compendium 为 GPL-3.0，本项目只做视觉与结构研究，不复制其 Kotlin/Compose 实现。
- 下一阶段优先“按源码证据重写现有 Core 组件”，不引入 Foundry、Svelte、Handlebars、LESS、Compose 或任何外部 UI 框架依赖。

## 停止点

本轮只完成搜索、浅克隆、源码阅读和 Source Matrix。没有开始 Fantasy UI 施工，也没有修改 Tech、Minimal、Sidebar、Button、CSS、Core Design System 或业务代码。
