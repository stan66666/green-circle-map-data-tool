# Tech / Fantasy 主题素材清单

## 首页素材重编排（2026-09-28）

这次只调整首页的素材分配；下方历史条目保留的是素材进入项目时的来源与首次用途。具体首页规则集中在 `src/app/styles/home-asset-recomposition.css`，所有选择器限定在 `route-home`。成长塔、英雄塔及其它页面继续使用此前样式。

| 区域 | Tech 首页 | Fantasy 首页 | 默认密度／交互 |
|---|---|---|---|
| Sidebar | 安静深色底板、当前项状态轨道 | 墨绿书脊底板、当前页书签 | 中低；不再铺满设备／纸张纹理 |
| Hero | 原创 `system-orbit.svg`、局部扫描网格 | 原创 `codex-compass.svg`、ambientCG Paper 001 | 唯一主要视觉焦点；低频动态保留 |
| 六个模块 | Kenney Sci-Fi 图标插槽 | 简洁印记，悬停才显示 Kenney Adventure 徽框 | 默认干净；悬停时局部亮起／闪光 |
| 当前地图库 | 单层数据舱面、版本主读数 | 单层馆藏索引卡、版本主编号 | 次重点；悬停只加强边缘反馈 |
| 最近版本 | 纯色分区和表格 | 安静纸面和轻章节头 | 阅读区；移除重复纹理与持续闪光 |

所有 Kenney、ambientCG 素材及 Magic UI 的动效参考仍按下文许可记录保留；本次没有下载、复制或新增外部素材。模块默认态不再重复使用整张设备面板、章节纸片、边饰和读数条。系统或软件设置减少动态效果时，已有扫描与微光动画停止。

## 首页与塔目录材质深化（2026-09-28）

本轮定向复查了 Kenney 的 Sci-Fi / Adventure 素材包、ambientCG 的纸面素材和开源动效实现。只新纳入下列两件 CC0 图形，重着色后作为**模型背后的框景**；不会覆盖游戏模型、塔名，也不引入素材包依赖。页面其余材质使用此前已登记的 Paper 001 与本项目现有资源。

| 项目内文件 | 原始来源与文件 | 许可／版本 | 使用位置与改造 | 署名 |
|---|---|---|---|---|
| `src/assets/theme/tech/effects/kenney-focus-reticle.svg` | [Kenney UI Pack – Sci-Fi](https://kenney.nl/assets/ui-pack-sci-fi)，`Vector/Blue/crosshair_color_a.svg` | CC0；包内 `License.txt`：2.0，2024-08-19 | 白、蓝改为柔青与深青；成长塔模型槽、英雄塔展陈背景 | 无强制要求，保留本记录 |
| `src/assets/theme/fantasy/effects/kenney-codex-ring.svg` | [Kenney UI Pack – Adventure](https://kenney.nl/assets/ui-pack-adventure)，`Vector/minimap_ring_brown_detail.svg` | CC0；包内 `License.txt`：1.1，2024-08-13 | 棕、灰改为墨绿、暖金；成长塔记录槽、英雄塔图鉴卡的模型背板 | 无强制要求，保留本记录 |

实现集中在 `src/app/styles/theme-deep-finish.css`：首页加强控制台／书页表面层；成长塔保持横向记录，英雄塔保持纵向陈列，并各自增加模型背板、材质及短时悬停反馈。动效是本项目 CSS；系统或软件选择减少动态效果时停止。没有复制开源组件源码、官方游戏内容或品牌素材。

## 首页外部素材与效果层（2026-09-27）

本轮在此前原创素材基础上加入了经过筛选和改色的外部 CC0 素材。只将下表实际使用的五个处理后文件放入项目；下载的完整素材包和原始纸张图仅放在系统临时目录，不参与构建或发布。

| 项目内文件 | 原始来源与文件 | 许可／版本 | 本项目处理与用途 | 署名 |
|---|---|---|---|---|
| `src/assets/theme/tech/effects/kenney-module-socket.svg` | [Kenney UI Pack – Sci-Fi](https://kenney.nl/assets/ui-pack-sci-fi)，`Vector/Blue/button_square_header_notch_square.svg` | CC0，包内 `License.txt` 标记 2.0（2024-08-19） | 将蓝白按钮插槽改为深青设备插槽，供首页六模块的图标承载区使用 | 无强制要求，保留本记录 |
| `src/assets/theme/tech/effects/kenney-signal-readout.svg` | 同上，`Vector/Blue/bar_square_gloss_large.svg` | CC0，同上 | 改为低饱和青绿读数条，用于当前地图库统计槽、模块信号位 | 无强制要求，保留本记录 |
| `src/assets/theme/fantasy/effects/kenney-chapter-medallion.svg` | [Kenney UI Pack – Adventure](https://kenney.nl/assets/ui-pack-adventure)，`Vector/panel_brown_corners_a.svg` | CC0，包内 `License.txt` 标记 1.1（2024-08-13） | 重着色为墨绿、暖白、旧金，作为六个图鉴入口的徽记底座 | 无强制要求，保留本记录 |
| `src/assets/theme/fantasy/effects/kenney-seal-border.png` | [Kenney Fantasy UI Borders](https://kenney.nl/assets/fantasy-ui-borders)，`PNG/Default/Border/panel-border-026.png` | CC0，包内 `License.txt` 标记 1.0（2023-12-03） | 仅保留透明边饰并改为旧金，用于 Hero 档案索引的小型印记 | 无强制要求，保留本记录 |
| `src/assets/theme/fantasy/paper/paper-001-soft.webp` | [ambientCG Paper 001](https://ambientcg.com/view?id=Paper001)，`Paper001_1K-JPG_Color.jpg`（1K-JPG 包） | [CC0](https://docs.ambientcg.com/license/)，素材页发布日 2018-01-20 | 裁剪为 384×384、压缩为 WebP、调成暖白低对比，供首页局部纸面覆层使用 | 无强制要求，保留本记录 |

动效参考 [Magic UI Animated Grid Pattern](https://github.com/magicuidesign/magicui/blob/main/apps/www/registry/magicui/animated-grid-pattern.tsx)、[Border Beam](https://github.com/magicuidesign/magicui/blob/main/apps/www/registry/magicui/border-beam.tsx)、[Sparkles Text](https://github.com/magicuidesign/magicui/blob/main/apps/www/registry/magicui/sparkles-text.tsx) 的网格、沿边扫光和星点节奏。该仓库是 [MIT](https://github.com/magicuidesign/magicui/blob/main/LICENSE.md)。项目内的 `src/app/styles/theme-effects.css` 是按现有 DOM 和主题样式重新写的 CSS，没有复制其 React 组件、安装 `motion` 或纳入库中的图片。

效果分为三档：Hero 低频扫描／星点属于 Ambient；导航、模块、按钮的扫光与闪光属于 Interactive；模块按下的短反馈属于 Execute。系统或软件设置为减少动态效果时，动画停止，静态选中态仍保留。

下文记录的是之前的原创素材阶段；其中“没有引入第三方图片”的陈述只适用于该阶段。

本轮只为现有信息结构提供小尺寸主题材料。没有引入新 UI 框架、第三方图片或游戏美术。`src/assets/theme/` 下的 10 个 SVG 均为本项目用基本几何图形重新绘制；没有从候选仓库复制路径数据。GitHub 候选仅用于核对小尺寸图形的密度、线宽和许可边界。

## 定向筛选与许可边界

| 方向 | 候选仓库及目标文件 | 许可与复用边界 | 本轮结果 |
|---|---|---|---|
| Tech / Fantasy | [Lucide](https://github.com/lucide-icons/lucide)，`icons/*.svg`；本项目已有 `lucide-react@1.24.0` | 已安装包为 ISC；保留其许可证文字。现有页面图标继续使用该依赖。 | 沿用已安装图标，不增加素材包 |
| Tech | [Tabler Icons](https://github.com/tabler/tabler-icons)，`icons/outline/*.svg` | MIT，复制或改动后再分发须保留版权与许可声明；排除品牌图标。 | 只研究 24×24 线性图标在技术标记中的比例，未复制 |
| Tech | [Iconoir](https://github.com/iconoir-icons/iconoir)，`icons/regular/*.svg` | MIT，复制或改动后再分发须保留声明；排除品牌图标。 | 只研究状态与动作图标的留白，未复制 |
| Tech | [svg-patterns](https://github.com/derhuerst/svg-patterns)，`src/`、`p/` 中的几何 pattern 实现 | ISC，复制或改动后再分发须保留许可声明。 | 只研究可缩放、低密度图案；坐标图由本项目重画 |
| Tech | [pattern.css](https://github.com/bansal/pattern.css)，CSS pattern 实现 | MIT，复制或改动后再分发须保留声明。 | 只研究小尺寸重复图案，不引入库或源码 |
| Fantasy | [Phosphor Core](https://github.com/phosphor-icons/core)，`assets/regular/*.svg` | MIT，复制或改动后再分发须保留声明；排除第三方品牌符号。 | 只研究章节、书签、书册符号的线条密度，未复制 |
| Fantasy | Tabler Icons、Lucide，见上 | 同上。 | 用现有 Lucide 表示业务类别；封印、书签与分隔均重画 |
| 排除 | [game-icons/icons](https://github.com/game-icons/icons)；[kenney-icon-font](https://github.com/nicodinh/kenney-icon-font) | 前者 CC-BY 需逐图署名；后者含受使用政策约束的品牌图标。 | 没有纳入正式素材库 |

候选仓库未 clone 或复制进项目，因此没有本轮外部素材的固定 commit。将来若直接纳入某个外部 SVG，必须先核实并记录具体 commit、原始文件、版权声明与修改记录；本轮不得把动态 `main` 当作可追溯版本。

## 正式进入项目的文件

| 素材 | 当前项目文件 | 身份/用途 | 来源、许可、修改与署名 |
|---|---|---|---|
| 坐标域 | `src/assets/theme/tech/patterns/coordinate-field.svg` | 首页终端环境、档案标题状态 | 本项目原创 SVG；无外部源文件或 commit；无需外部署名 |
| 模块插槽 | `src/assets/theme/tech/module/icon-slot.svg` | 六入口图标容器 | 本项目原创 SVG；无外部署名 |
| 信号分隔 | `src/assets/theme/tech/dividers/signal-rule.svg` | Tech 章节及资料区层级 | 本项目原创 SVG；无外部署名 |
| 指令标记 | `src/assets/theme/tech/markers/command-cue.svg` | Tech Action Kit 备选小标记；本轮未放入高密度页面 | 本项目原创 SVG；无外部署名 |
| 系统轨道图 | `src/assets/theme/tech/ambience/system-orbit.svg` | Tech 样板首页、成长塔、详情的主体视觉锚点 | 本项目原创 SVG；无外部署名 |
| 图鉴印记 | `src/assets/theme/fantasy/emblems/archive-seal.svg` | 封面、章节入口与详情身份 | 本项目原创 SVG；无外部署名 |
| 图鉴罗盘图 | `src/assets/theme/fantasy/ornaments/codex-compass.svg` | Fantasy 样板首页、成长塔、详情的章节视觉锚点 | 本项目原创 SVG；无外部署名 |
| 章节书签 | `src/assets/theme/fantasy/chapters/chapter-marker.svg` | 当前章节、波次标题与小节入口 | 本项目原创 SVG；无外部署名 |
| 章节分隔 | `src/assets/theme/fantasy/dividers/chapter-rule.svg` | Fantasy 章节、实体详情阅读顺序 | 本项目原创 SVG；无外部署名 |
| 纸纤维 | `src/assets/theme/fantasy/patterns/paper-fiber.svg` | 低对比纸页材质 | 本项目原创 SVG；无外部署名 |

### Tech Asset Kit 的十个零件

1. Module marker：现有真实模块编号 + `icon-slot.svg`。
2. Active marker：导航当前项的短轨道。
3. Status symbol：现有状态点与文字并列，不独靠颜色。
4. Command cue：现有 Lucide 动作图标，`command-cue.svg` 保留为可选小标记。
5. Section divider：`signal-rule.svg`。
6. Panel edge：CSS 局部切角与单侧强调边。
7. Icon container：`icon-slot.svg` 包装现有业务图标。
8. Background pattern：`coordinate-field.svg`，只在少数身份区出现。
9. Data readout marker：版本号的等宽排版与短状态线。
10. Selected state：单轨道 + 轻表面变化。

### Fantasy Asset Kit 的十个零件

1. Chapter marker：`chapter-marker.svg`。
2. Archive emblem：`archive-seal.svg`。
3. Category crest：现有业务 Lucide 图标置于图鉴印记中；不引入未经确认的游戏美术。
4. Section ornament：`chapter-rule.svg`。
5. Index tab：现有图鉴编号的纸签处理。
6. Bookmark marker：`chapter-marker.svg`，只标当前章节与波次。
7. Entry number：现有真实编号的衬线/等宽排版。
8. Divider：`chapter-rule.svg` 与细线搭配。
9. Paper surface：`paper-fiber.svg`，低透明度重复纹理。
10. Selected chapter：书签 + 单侧轨道，位置仍与 Tech 相同。

素材集中在 `src/assets/theme/`，业务模型与宠物图仍保留原路径。样式位于 `src/app/styles/theme-asset-kit.css`，只对 `data-theme='technology'` 和 `data-theme='anime'` 生效；Minimal 未主动修改。SVG 没有脚本、字体或外部 URL。

## 高强度视觉方向样板（2026-09-27）

仅在首页、Sidebar、当前地图库、成长塔条目与成长塔详情中使用上述主体图。样式位于 `src/app/styles/visual-direction-sample.css`；图案是本项目原创基础几何绘制，未新增 GitHub 来源、第三方许可或归属要求。该轮不修改 Minimal、业务数据与对比语义。

