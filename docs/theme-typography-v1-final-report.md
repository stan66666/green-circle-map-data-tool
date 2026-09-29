# Three-theme Typography V1 Final Report

日期：2026-09-28；范围：Tech 与 Fantasy 字体系统收尾，Minimal 字体冻结。仅处理字体、字重、字距、行高、数字格式与字体导致的局部断行。

## 1. Tech Font Stack

- Display / Command：`Bahnschrift` → `Segoe UI Variable` → `Segoe UI` → `Microsoft YaHei UI` → `sans-serif`。
- Interface / Reading：`Segoe UI Variable` → `Segoe UI` → `Microsoft YaHei UI` → `Microsoft YaHei` → `sans-serif`。
- Numeric / Machine：`Cascadia Mono` → `Consolas` → `Microsoft YaHei UI` → `monospace`。
- Windows 当前确认安装 Bahnschrift、Segoe UI、Cascadia Mono。中文混排依靠系统 fallback；预览中未观察到明显基线错位。

## 2. Fantasy Font Stack

- Display / Codex：`Songti SC` → `STSong` → `Noto Serif CJK SC` → `Noto Serif SC` → `Georgia` → `SimSun` → `serif`。
- Interface / Reading / Data：`Segoe UI Variable` → `Segoe UI` → `Microsoft YaHei UI` → `Microsoft YaHei` → `sans-serif`。
- Technical metadata only：`Cascadia Mono` → `Consolas`，再回退到 Fantasy UI 栈。
- Windows 当前确认安装 SimSun 与 Segoe UI；其余候选字体未作为运行前提。
- Fantasy 首页章节入口字阶从 20px 收到 18px，修复“版本对比”标题的局部折行；未改变卡片尺寸或结构。

## 3. Minimal 是否保持不变

保持。未修改 Minimal 的字体声明或字阶；Minimal 没有匹配本轮 Tech / Fantasy 的主题选择器。Minimal 成长塔预览用于回归对照。

## 4. Semantic Typography Tokens

已统一为主题作用域的语义字阶：Page Title、Page Eyebrow、Section Title、Entity Name、Card Title、Skill Name、Body、Secondary Body、Metadata、Label、Status、Numeric Readout、Primary Numeric、Inline Numeric、Mono Data、Button Label、Sidebar Group / Item，以及入口、成长塔、英雄塔名称。`typography-system.css` 在 Tech / Fantasy 主题样式之后加载；其选择器不命中 Minimal。

## 5. Numeric / Mono Strategy

- Tech：版本、编号、hash、机器读数与技术 metadata 使用 Cascadia Mono / Consolas；普通正文仍用 UI Sans。适用数值开启 tabular / lining numerals。
- Fantasy：主要数值使用 UI Sans 与 tabular / lining numerals；只有版本、hash、文件路径、技能编号等技术字段使用 Mono。
- Fantasy 的对比数值与正文保持 Sans，不随 Serif 标题切换。

## 6. Font Weight / Spacing Strategy

- Tech：标题与实体名通常为 600；正文 400；导航选中态 600。中文标题字距接近正常，英文 eyebrow 仅轻微 tracking。
- Fantasy：卷册标题与实体名通常为 500；正文 400；章节入口 18px；长说明保持 Sans 与较宽松行高。中文正文不加 tracking。
- 两主题的标题权重均避免统一使用 700–900；按钮和导航保留 UI Sans。

## 7. Added Font Assets

没有新增字体资源。扫描 `src/assets` 未发现项目内 `.woff`、`.woff2`、`.ttf` 或 `.otf` 字体文件。

## 8. Font License

没有复制或打包系统字体，也没有新增可再分发字体文件；运行时使用 Windows 已安装字体栈，不产生本轮新增字体资产的再分发许可记录。

## 9. Layout Regression Check

检查了 Tech / Fantasy 首页、成长塔、英雄塔、成长塔或英雄详情、实际对比页，以及 Minimal 成长塔页。当前可用截图实测为 **1270×714**。可见区域中侧栏项目未折行、成长塔名称未发生异常换行、详情仍在现有滚动容器中滚动，未发现横向溢出迹象。

Fantasy 首页“版本对比”入口曾出现单字折行；已通过 2px 字号微调修复，并重新截图确认单行。其余页面结构、卡片尺寸、颜色、按钮、动效、数据和解析逻辑未在本轮改动。

## 10. 1366×768 Check

未完成目标尺寸实测。当前 in-app 预览只提供 1270×714 截图；Electron 本地截图入口对 localhost 与 file 页面均返回 `ERR_FAILED (-2)`。因此不能把现有图当作 1366×768 验收证据。

## 11. Tech / Fantasy / Minimal Comparison

相同成长塔页在三个主题下分别呈现 Tech 的几何无衬线与机器数字、Fantasy 的宋体实体名与无衬线资料、Minimal 的中性无衬线与规整数值。Minimal 保持原字体声明。

![Tech 成长塔字体对照](screenshots/theme-typography-v1/after/tech-growth-1270x714.jpg)

![Fantasy 成长塔字体对照](screenshots/theme-typography-v1/after/fantasy-growth-1270x714.jpg)

![Minimal 成长塔字体对照](screenshots/theme-typography-v1/after/minimal-growth-1270x714.jpg)

## 12. Build / Tests

- `npm run build`：通过；包含 app / Electron TypeScript 检查、renderer build、renderer 产物检查（127/127 可达）及 Electron / preload build。
- 指定 5 组 UI 测试：通过，5 个测试文件、55 项测试。
- `git diff --check`：无空白错误；Git 对已有工作区修改给出 LF / CRLF 规范化提示。
- 未执行地图全量解析；预览只读使用既有本地数据库记录与归档产物，并调用现有对比服务。

## 13. Screenshot Paths

以下均为当前预览实际捕获的 **1270×714 JPEG**，文件扩展名与编码格式一致：

- Tech：首页 `screenshots/theme-typography-v1/after/tech-home-1270x714.jpg`；成长塔 `screenshots/theme-typography-v1/after/tech-growth-1270x714.jpg`；英雄塔 `screenshots/theme-typography-v1/after/tech-hero-1270x714.jpg`；成长详情 `screenshots/theme-typography-v1/after/tech-growth-detail-1270x714.jpg`；实际对比 `screenshots/theme-typography-v1/after/tech-comparison-1270x714.jpg`。
- Fantasy：首页 `screenshots/theme-typography-v1/after/fantasy-home-1270x714.jpg`；成长塔 `screenshots/theme-typography-v1/after/fantasy-growth-1270x714.jpg`；英雄塔 `screenshots/theme-typography-v1/after/fantasy-hero-1270x714.jpg`；伏魔详情 `screenshots/theme-typography-v1/after/fantasy-hero-detail-1270x714.jpg`；实际对比 `screenshots/theme-typography-v1/after/fantasy-comparison-1270x714.jpg`。
- Minimal：成长塔 `screenshots/theme-typography-v1/after/minimal-growth-1270x714.jpg`。

## 14. Remaining Issues

- 1440×900 主验收与 1366×768 抽查均缺少目标尺寸截图证据；这是当前冻结判定的唯一未完成验收项。
- 在现有 1270×714 预览中，三个主题的字体角色已经区分，Minimal 未被污染，未发现明显布局回归。
- **冻结判定：暂不推荐 Three-theme Typography V1 冻结。** 取得 1440×900 与 1366×768 截图并确认无回归后，再按验收条件作最终冻结判断。
