# Tech 主题终端精装修（2026-09-28）

本轮只调整 Tech 主题的表现层。保留首页、地图管理、成长塔、英雄塔和详情弹窗现有信息结构与操作。Fantasy 与 Minimal 不变。

## 视觉规则

- 深蓝灰设备母底；首页偏冷青、地图管理偏电蓝、成长塔偏青绿、英雄塔偏蓝紫。其他页面只继承轻量类别色变量，没有进行逐页精修。
- 页面头部、表格标题、卡片和弹窗共用低对比金属材质与局部冷光；不是每个区域叠完整描边。
- 操作分为主命令、次级工具和轻量文字操作。主操作使用明亮分段表面，次级操作使用暗色内嵌面板，危险的“移出”在悬停时转为暖色提示。
- 首页六个模块移除 Tech 专用小图标，只保留标题、副标题和现有业务图案。类别色进入图案、表面及交互反馈，不增加无意义编号。
- 成长塔仍为横向实体记录，英雄塔仍为纵向人物陈列；游戏模型保持视觉优先。详情中的基础档案和技能档案采用同一设备表面，正文保留安静阅读区。
- 新增的过渡效果遵循系统和应用内“减少动态效果”设置。

## 使用的视觉素材

| 来源 | 许可 | 项目内文件 | 本轮使用位置与方式 |
|---|---|---|---|
| [Poly Haven Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate) | CC0 | `src/assets/theme/tech/home/console-metal.webp` | 复用此前裁切、压缩、重着色的蓝灰金属贴图；用于 Tech 页头、地图管理表头、详情标题表面 |
| [Wikimedia Commons White Printed Circuit Board](https://commons.wikimedia.org/wiki/File:White_Printed_Circuit_Board.JPG) | CC0 | `src/assets/theme/tech/home/circuit-fragment.webp` | 沿用既有 Tech 首页局部电路纹样；本轮未新增外部下载 |
| [Kenney Board Game Icons](https://kenney.nl/assets/board-game-icons) | CC0 | `src/assets/theme/tech/home/*-motif.svg` | 沿用此前按六个功能重组、改色的模块图案；无第三方商标或受限游戏美术 |
| 项目内原创系统观测图 | 项目自有 | `src/assets/theme/tech/ambience/system-orbit.svg` | 页头低透明度设备图案 |

本轮没有引入依赖，也没有原样搬入外部 UI 组件。具体页面 CSS 在 `src/app/styles/technology-terminal-finish.css`；Tech 首页模块的小图标移除在 `src/modules/maps/pages/ArchiveHomePage.tsx`。

## 实际渲染

1440×900 截图存于 `docs/screenshots/design-system/tech-terminal-finish/`：

- `home.png`：首页
- `maps.png`：地图管理
- `growth.png`：成长塔
- `hero.png`：英雄塔
- `hero-detail.png`：英雄塔详情弹窗

未覆盖的逐页深度精修：分类塔、怪物、宠物、数据对比、解析检查、备份恢复、界面设置。本轮这些页面只受 Tech 共用色彩、按钮和页头规则影响，业务数据与布局均未修改。
