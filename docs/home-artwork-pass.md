# 首页视觉素材填充（2026-09-28）

原始下载留在系统临时目录；正式项目只包含裁切、改色、压缩或重组后的少量小文件。没有引入 UI 依赖，也没有修改业务数据。素材仅作背景和装饰，所有文字与控件仍由真实 DOM 绘制。后续颜色精装修同步延展到成长塔与英雄塔目录。

## 来源与许可

| 原始素材 | 原始文件 | 许可 | 改造后文件 | 处理与用途 |
|---|---|---|---|---|
| [Poly Haven Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate) | `blue_metal_plate_diff_1k.jpg` | CC0，作者 Rob Tuytel；允许修改、商用和再分发 | `src/assets/theme/tech/home/console-metal.webp` | 640×480 裁切，降对比并调为蓝灰；Tech Hero、局部 Sidebar、模块、地图库材质 |
| [Wikimedia Commons White Printed Circuit Board](https://commons.wikimedia.org/wiki/File:White_Printed_Circuit_Board.JPG) | `White Printed Circuit Board.JPG`，作者 gunthercox | CC0；作者自行发布，允许修改、商用和再分发 | `src/assets/theme/tech/home/circuit-fragment.webp` | 裁切、提取电路线条、重着青色和透明度；Hero 观测区、模块、地图库局部图案 |
| [Poly Haven Book Pattern](https://polyhaven.com/a/book_pattern) | `book_pattern_col1_1k.jpg` | CC0，作者 Rob Tuytel；允许修改、商用和再分发 | `src/assets/theme/fantasy/home/archive-cloth.webp` | 512×512 裁切、去饱和、调为墨绿；Fantasy 侧栏品牌铭牌及馆藏状态区 |
| [Wikimedia Commons 1835 Celestial Planisphere](https://commons.wikimedia.org/wiki/File:A_celestial_planisphere,_or_map_of_the_heavens_LOC_2013593157.jpg) | 美国国会图书馆馆藏扫描，1835 年星图 | Public Domain Mark；公开领域原作及其忠实扫描 | `src/assets/theme/fantasy/home/celestial-plate.webp` | 取中央星图、去旧纸色、提取墨线和透明度；Fantasy Hero、模块底纹、地图库索引区 |
| [Kenney Board Game Icons](https://kenney.nl/assets/board-game-icons) | `Vector/Icons/` 下的 `structure_tower`, `resource_wood`, `character`, `sword`, `hexagon_tile`, `cards_collection`, `skull`, `exploding`, `pawns`, `suit_hearts`, `cards_shift`, `hourglass`, `book_open`, `shield`, `crown_a` | CC0；官方素材页明确标注，可修改及再分发 | 两主题 `home/*-motif.svg`，每主题 6 个；`src/assets/theme/fantasy/home/archive-crest.svg` | 图形重组、分主题和分业务类别改色。图鉴徽记由书册、守护纹章和冠饰组合，替代了语义不贴切的植物图版；不是原样贴图 |
| [ambientCG Paper 001](https://ambientcg.com/view?id=Paper001) | 已在项目内的 `paper-001-soft.webp` | CC0，见 [ambientCG 许可](https://docs.ambientcg.com/license/) | 沿用 `src/assets/theme/fantasy/paper/paper-001-soft.webp` | Fantasy Hero、入口卡、地图库及极轻章节头纸面；本轮没有重复下载 |

来源中没有官方游戏美术、商标、NC/ND 素材或限制不明的图片。Kenney、Poly Haven、ambientCG 均保留来源记录，公开领域星图另留原作出处。素材包和原图均未进入正式构建。曾试用的 CC0 葡萄植物图版因与地图档案语义不合，已从页面和正式项目中移除。

## 素材使用地图

| 区域 | Tech | Fantasy |
|---|---|---|
| Sidebar | 蓝灰金属纹只进入顶部铭牌、选中项与底部状态舱 | 书封布纹只进入顶部、选中书签与底部馆藏状态 |
| Hero | 金属表面 + 渐隐的电路摄影线条 + 系统观测图 + 青蓝及微暖节点光；电路低频呼吸 | 纸面 + 渐隐 1835 星图 + 书册守护纹章 + 罗盘；稀疏微光 |
| 六模块 | 六枚不同的 Kenney 重组图案 + 弱电路底纹；悬停时图案显现 | 六枚不同的 Kenney 重组图鉴图案 + 淡星图、纸纤维；悬停时图案和已有星点显现 |
| 当前地图库 | 金属表面、局部电路与蓝色读数层次；版本号仍清晰 | 纸面、书册守护纹章、星图索引；统计数字仍清晰 |
| 最近版本 | 仅标题条极轻金属纹 | 仅标题条极轻纸纹，表格正文保持安静 |

素材层样式集中在 `src/app/styles/home-texture-artwork.css`，颜色精装修在 `src/app/styles/theme-color-finish.css`。首页选择器限定 `route-home` 且仅应用于 Tech / Fantasy；后者仅延伸到成长塔与英雄塔目录。六模块分别使用克制的类别色，没有加入新文字或改变业务内容。Tech 电路仅低频呼吸；既有 Fantasy 星点和交互反馈沿用原 CSS。系统偏好或软件设置为减少动态效果时，新增呼吸与悬停过渡停止。

## 本轮颜色精装修与实拍

本轮没有增加新的外部来源，也没有新增依赖。Tech 的六个入口按业务类别分配冷青、蓝紫、冷蓝、铜橙、青绿和淡紫点缀；Fantasy 则使用草木绿、酒红、蓝灰、陶土、青玉和淡紫。类别色进入图案、图标底座和卡面局部氛围，不新增目录数据或编号。Hero、当前地图库、最近版本标题与 Sidebar 使用同一套色彩关系。

成长塔目录仍是横向记录，英雄塔目录仍是纵向陈列；两页只加强卡面材质与色彩。实际截图复查后，移除了塔模型承载区中过强的电路及星图底纹，避免与游戏模型争夺视线；书册纹章也缩小并降低透明度。

1440×900 实拍：`docs/screenshots/design-system/color-finish/` 下的 `tech-home.png`、`fantasy-home.png`、`tech-growth.png`、`fantasy-growth.png`、`tech-hero.png`、`fantasy-hero.png`。
